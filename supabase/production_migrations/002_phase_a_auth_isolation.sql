-- Sutram Phase A: verified account lifecycle and default-deny tenant isolation.
-- Apply AFTER 001_saas_accounts.sql, to a fresh STAGING project only.
-- Forward-only and non-destructive: no rows are deleted. Every change below adds or
-- replaces a definition. See SUPABASE-STAGING-SETUP.md for the order and the test script.

-- ---------------------------------------------------------------------------
-- 1. Account audit trail (written by the server API and security-definer functions).
-- ---------------------------------------------------------------------------
create table if not exists public.account_audit_events (
  id bigint generated always as identity primary key,
  agency_id uuid references public.agencies(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists account_audit_events_agency_idx on public.account_audit_events(agency_id, created_at desc);
alter table public.account_audit_events enable row level security;
drop policy if exists account_audit_events_read_scope on public.account_audit_events;
create policy account_audit_events_read_scope on public.account_audit_events for select to authenticated
  using (app.is_platform_owner() or (agency_id is not null and app.is_agency_super_admin(agency_id)));

-- ---------------------------------------------------------------------------
-- 2. Registration requests expire if the email is not verified in time, so a
--    pending request cannot reserve an agency website or email indefinitely.
-- ---------------------------------------------------------------------------
alter table public.agency_registration_requests
  add column if not exists expires_at timestamptz not null default (now() + interval '48 hours'),
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz;
alter table public.agency_registration_requests drop constraint if exists agency_registration_requests_status_check;
alter table public.agency_registration_requests add constraint agency_registration_requests_status_check
  check (status in ('awaiting_email','email_verified','activated','rejected','expired'));
drop index if exists public.agency_registration_website_uq;
create unique index agency_registration_website_uq on public.agency_registration_requests(lower(website))
  where status in ('awaiting_email','email_verified','activated');

-- ---------------------------------------------------------------------------
-- 3. Invitations: one person may hold memberships in several agencies/clients,
--    and an employee invitation can point at its Employee Master record.
-- ---------------------------------------------------------------------------
alter table public.account_invitations drop constraint if exists account_invitations_auth_user_id_key;
alter table public.account_invitations add column if not exists employee_id uuid;
alter table public.account_invitations drop constraint if exists account_invitations_employee_fk;
alter table public.account_invitations add constraint account_invitations_employee_fk
  foreign key (agency_id, employee_id) references public.employee_directory(agency_id, id)
  on delete set null (employee_id);
alter table public.account_invitations drop constraint if exists account_invitations_employee_only_chk;
alter table public.account_invitations add constraint account_invitations_employee_only_chk
  check (employee_id is null or invite_type = 'employee');
create index if not exists account_invitations_email_idx on public.account_invitations(lower(email), status);

-- Shared acceptance logic, used by the Auth trigger (new users) and by the
-- accept_invitation RPC (existing users who are already signed in).
create or replace function app.accept_invitation(p_user_id uuid, p_invitation_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  u auth.users;
  inv public.account_invitations;
begin
  select * into u from auth.users where id = p_user_id;
  if not found or u.email is null or u.email_confirmed_at is null then
    raise exception 'A verified email address is required to accept this invitation.' using errcode = 'P0001';
  end if;
  select i.* into inv from public.account_invitations i where i.id = p_invitation_id for update;
  if not found or lower(inv.email) <> lower(u.email) then
    raise exception 'Invitation not found for this account.' using errcode = 'P0002';
  end if;
  if inv.status = 'accepted' and inv.auth_user_id = p_user_id then
    return 'accepted';
  end if;
  if inv.status <> 'sent' then
    raise exception 'This invitation is no longer pending.' using errcode = 'P0001';
  end if;
  if inv.expires_at <= now() then
    update public.account_invitations set status = 'expired' where id = inv.id;
    return 'expired';
  end if;
  if not exists (select 1 from public.agencies a where a.id = inv.agency_id and a.status = 'Active') then
    raise exception 'This agency is not active.' using errcode = 'P0001';
  end if;

  insert into public.account_profiles(user_id, name, email)
    values (p_user_id, inv.name, lower(u.email))
    on conflict (user_id) do nothing;

  if inv.invite_type = 'employee' then
    insert into public.agency_memberships(agency_id, user_id, role, department)
      values (inv.agency_id, p_user_id, inv.role, inv.department)
      on conflict (agency_id, user_id) do nothing;
    update public.employee_directory e
      set user_id = p_user_id, updated_at = now()
      where e.agency_id = inv.agency_id and e.user_id is null
        and ((inv.employee_id is not null and e.id = inv.employee_id)
          or (inv.employee_id is null and lower(e.work_email) = lower(u.email)))
        and not exists (
          select 1 from public.employee_directory x where x.agency_id = inv.agency_id and x.user_id = p_user_id
        );
  else
    insert into public.client_memberships(agency_id, client_id, user_id, role)
      values (inv.agency_id, inv.client_id, p_user_id, inv.role)
      on conflict (client_id, user_id) do nothing;
  end if;

  update public.account_invitations
    set status = 'accepted', auth_user_id = p_user_id, accepted_at = now()
    where id = inv.id;
  insert into public.account_audit_events(agency_id, actor_user_id, action, target_type, target_id, details)
    values (inv.agency_id, p_user_id, 'invitation.accepted', 'invitation', inv.id::text,
            jsonb_build_object('invite_type', inv.invite_type, 'role', inv.role));
  return 'accepted';
end
$$;

create or replace function public.accept_invitation(p_invitation_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to accept this invitation.' using errcode = '28000';
  end if;
  return app.accept_invitation(auth.uid(), p_invitation_id);
end
$$;

-- ---------------------------------------------------------------------------
-- 4. Registration verification for administrators who already have a Sutram
--    account (sign-up does not send a new confirmation email to them).
-- ---------------------------------------------------------------------------
create or replace function public.claim_agency_registration(p_registration_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  u auth.users;
  r public.agency_registration_requests;
begin
  if auth.uid() is null then
    raise exception 'Sign in to verify this registration.' using errcode = '28000';
  end if;
  select * into u from auth.users where id = auth.uid();
  if u.email_confirmed_at is null then
    raise exception 'A verified email address is required.' using errcode = 'P0001';
  end if;
  select * into r from public.agency_registration_requests where id = p_registration_id for update;
  if not found or lower(r.administrator_email) <> lower(u.email) then
    raise exception 'Registration not found for this account.' using errcode = 'P0002';
  end if;
  if r.status = 'email_verified' and r.requested_user_id = u.id then
    return 'email_verified';
  end if;
  if r.status <> 'awaiting_email' or r.expires_at <= now()
     or (r.requested_user_id is not null and r.requested_user_id <> u.id) then
    raise exception 'This registration is not awaiting verification.' using errcode = 'P0001';
  end if;
  update public.agency_registration_requests
    set requested_user_id = u.id, status = 'email_verified', updated_at = now()
    where id = r.id;
  return 'email_verified';
end
$$;

-- ---------------------------------------------------------------------------
-- 5. Auth trigger: validated metadata, expiry-aware registration linking, and
--    invitation acceptance that can never block a user's email confirmation.
-- ---------------------------------------------------------------------------
create or replace function app.handle_account_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  uuid_pattern constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_registration text := new.raw_user_meta_data ->> 'registration_id';
  v_invitation text := new.raw_user_meta_data ->> 'invitation_id';
begin
  if new.email is null then return new; end if;

  if v_registration ~ uuid_pattern then
    update public.agency_registration_requests r
      set requested_user_id = new.id,
          status = case when new.email_confirmed_at is null then r.status else 'email_verified' end,
          updated_at = now()
      where r.id = v_registration::uuid
        and lower(r.administrator_email) = lower(new.email)
        and (r.requested_user_id is null or r.requested_user_id = new.id)
        and ((r.status = 'awaiting_email' and r.expires_at > now())
          or (r.status = 'email_verified' and r.requested_user_id = new.id));
  end if;

  if v_invitation ~ uuid_pattern and new.email_confirmed_at is not null then
    begin
      perform app.accept_invitation(new.id, v_invitation::uuid);
    exception when others then
      raise warning 'Sutram invitation % was not accepted automatically: %', v_invitation, sqlerrm;
    end;
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- 6. Every active agency keeps at least one active Super Admin.
-- ---------------------------------------------------------------------------
create or replace function app.protect_last_super_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'super_admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.status <> 'active' or new.agency_id <> old.agency_id)
     and exists (select 1 from public.agencies a where a.id = old.agency_id)
     and not exists (
       select 1 from public.agency_memberships m
       where m.agency_id = old.agency_id and m.id <> old.id and m.role = 'super_admin' and m.status = 'active'
     ) then
    raise exception 'An agency must keep at least one active Super Admin.' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
drop trigger if exists sutram_protect_last_super_admin on public.agency_memberships;
create trigger sutram_protect_last_super_admin
  before update or delete on public.agency_memberships
  for each row execute function app.protect_last_super_admin();

-- ---------------------------------------------------------------------------
-- 7. Default-deny privileges. Browser sessions (anon/authenticated) get only the
--    columns and verbs listed here; RLS policies then limit rows to the tenant.
--    Account writes go through the server API (service role) after it has
--    verified the caller.
-- ---------------------------------------------------------------------------
revoke all on public.agencies, public.account_profiles, public.agency_memberships, public.clients,
  public.client_memberships, public.employee_directory, public.employee_client_access,
  public.agency_registration_requests, public.account_invitations, public.platform_owners,
  public.platform_subscriptions, public.platform_subscription_payments, public.account_audit_events
  from anon, authenticated;

-- owner_user_id is deliberately not readable from the browser.
grant select (id, name, legal_name, website, industry, services, public_contact, country, time_zone,
  currency, logo_url, plan, status, created_at, updated_at) on public.agencies to authenticated;
grant select on public.account_profiles, public.agency_memberships, public.clients, public.client_memberships,
  public.employee_directory, public.employee_client_access, public.account_invitations,
  public.agency_registration_requests, public.platform_owners, public.platform_subscriptions,
  public.account_audit_events to authenticated;
grant update (name, phone, updated_at) on public.account_profiles to authenticated;
-- Tenant keys (agency_id) and login links (user_id) cannot be changed from the browser.
grant insert (agency_id, name, legal_name, website, industry, country, status) on public.clients to authenticated;
grant update (name, legal_name, website, industry, country, status, updated_at) on public.clients to authenticated;
grant delete on public.clients to authenticated;
grant insert (agency_id, name, department, designation, work_email, employee_code, source_key) on public.employee_directory to authenticated;
grant update (name, department, designation, work_email, employee_code, updated_at) on public.employee_directory to authenticated;
grant delete on public.employee_directory to authenticated;
grant insert, delete on public.employee_client_access to authenticated;

-- Future tables in public start with no browser access until explicitly granted.
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- Function execution.
revoke all on function app.accept_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function app.protect_last_super_admin() from public, anon, authenticated;
revoke all on function app.handle_account_auth_user() from public, anon, authenticated;
revoke all on function public.accept_invitation(uuid) from public, anon;
grant execute on function public.accept_invitation(uuid) to authenticated;
revoke all on function public.claim_agency_registration(uuid) from public, anon;
grant execute on function public.claim_agency_registration(uuid) to authenticated;
