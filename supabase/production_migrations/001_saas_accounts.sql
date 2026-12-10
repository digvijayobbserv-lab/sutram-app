-- SaaS account lifecycle and tenant-scoped account data.
-- Server-only provisioning uses the Supabase service role after independently
-- validating the caller. Never expose the service-role key to the browser.
-- This is a standalone baseline for a fresh Supabase project. Do not apply it
-- after the legacy drafts in supabase/legacy_drafts/.
create extension if not exists pgcrypto;
create schema if not exists app;

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text not null,
  website text not null,
  industry text not null default '',
  services text[] not null default '{}',
  public_contact jsonb not null default '{}'::jsonb,
  country text not null,
  time_zone text not null,
  currency char(3) not null,
  logo_url text not null default '',
  plan text not null default 'Trial' check (plan in ('Trial','Starter','Growth','Scale','Enterprise')),
  status text not null default 'Active' check (status in ('Active','Suspended')),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index agencies_name_uq on public.agencies (lower(name));
create unique index agencies_website_uq on public.agencies (lower(website));

create table public.account_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  phone text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index account_profiles_email_uq on public.account_profiles (lower(email));

create table public.agency_memberships (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in (
    'super_admin','account_manager','project_manager','seo_tl','content_tl','tech_tl','outreach_tl',
    'seo_exec','content_exec','tech_exec','outreach_exec','qa_exec','finance_exec','reddit_exec','scrub_exec','people_exec'
  )),
  department text not null default '',
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now(),
  unique (agency_id, user_id)
);
create index agency_memberships_user_idx on public.agency_memberships(user_id, agency_id);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name text not null,
  legal_name text not null default '',
  website text not null default '',
  industry text not null default '',
  country text not null default '',
  status text not null default 'Active' check (status in ('Active','Inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agency_id, id)
);
create unique index clients_name_uq on public.clients (agency_id, lower(name));

create table public.client_memberships (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  client_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('client_admin','client_viewer')),
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now(),
  unique (client_id, user_id),
  unique (agency_id, client_id, user_id),
  foreign key (agency_id, client_id) references public.clients(agency_id, id) on delete cascade
);
create index client_memberships_user_idx on public.client_memberships(user_id, client_id);

-- Employee Master records are intentionally not authentication accounts.
create table public.employee_directory (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name text not null,
  department text not null,
  designation text not null,
  work_email text,
  employee_code text,
  user_id uuid references auth.users(id) on delete set null,
  source_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agency_id, source_key),
  unique (agency_id, user_id),
  -- Required target for the composite tenant foreign key in employee_client_access.
  unique (agency_id, id)
);
create unique index employee_directory_email_uq on public.employee_directory(agency_id, lower(work_email))
  where work_email is not null;
create unique index employee_directory_code_uq on public.employee_directory(agency_id, lower(employee_code))
  where employee_code is not null;

create table public.employee_client_access (
  agency_id uuid not null references public.agencies(id) on delete cascade,
  employee_id uuid not null,
  client_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (employee_id, client_id),
  foreign key (agency_id, employee_id) references public.employee_directory(agency_id, id) on delete cascade,
  foreign key (agency_id, client_id) references public.clients(agency_id, id) on delete cascade
);

create table public.agency_registration_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text not null,
  website text not null,
  industry text not null default '',
  services text[] not null default '{}',
  public_contact jsonb not null default '{}'::jsonb,
  country text not null,
  time_zone text not null,
  currency char(3) not null,
  logo_url text not null default '',
  administrator_name text not null,
  administrator_email text not null,
  administrator_phone text not null default '',
  research_evidence jsonb not null default '{}'::jsonb,
  requested_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'awaiting_email' check (status in ('awaiting_email','email_verified','activated','rejected')),
  rejection_reason text not null default '',
  agency_id uuid unique references public.agencies(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agency_registration_email_idx on public.agency_registration_requests(lower(administrator_email), status);
create unique index agency_registration_website_uq on public.agency_registration_requests(lower(website))
  where status <> 'rejected';
create unique index agency_registration_pending_email_uq
  on public.agency_registration_requests(lower(administrator_email))
  where status in ('awaiting_email','email_verified');

create table public.account_invitations (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  client_id uuid,
  invite_type text not null check (invite_type in ('employee','client')),
  email text not null,
  name text not null,
  role text not null,
  department text not null default '',
  status text not null default 'draft' check (status in ('draft','sent','send_failed','accepted','revoked','expired')),
  created_by uuid not null references auth.users(id) on delete restrict,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  sent_at timestamptz,
  expires_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (status not in ('sent','accepted','expired') or (sent_at is not null and expires_at is not null)),
  check (
    (invite_type = 'employee' and client_id is null and role in (
      'super_admin','account_manager','project_manager','seo_tl','content_tl','tech_tl','outreach_tl',
      'seo_exec','content_exec','tech_exec','outreach_exec','qa_exec','finance_exec','reddit_exec','scrub_exec','people_exec'
    ))
    or (invite_type = 'client' and client_id is not null and role in ('client_admin','client_viewer'))
  ),
  foreign key (agency_id, client_id) references public.clients(agency_id, id) on delete cascade
);
create unique index account_invitations_pending_email_uq
  on public.account_invitations(agency_id, lower(email))
  where status in ('draft','sent','send_failed');

create table public.platform_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.platform_subscriptions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null unique references public.agencies(id) on delete cascade,
  plan text not null check (plan in ('Trial','Starter','Growth','Scale','Enterprise')),
  status text not null check (status in ('trialing','active','past_due','cancelled','suspended')),
  currency char(3) not null,
  monthly_amount numeric(12,2) not null default 0 check (monthly_amount >= 0),
  current_period_start timestamptz,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table public.platform_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  currency char(3) not null,
  status text not null check (status in ('paid','refunded','failed')),
  provider_reference text not null unique,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);

create or replace function app.is_platform_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_owners po where po.user_id = auth.uid() and po.active)
$$;

create or replace function app.is_agency_member(p_agency_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agency_memberships m
    join public.account_profiles p on p.user_id = m.user_id and p.active
    join public.agencies a on a.id = m.agency_id and a.status = 'Active'
    where m.user_id = auth.uid() and m.agency_id = p_agency_id and m.status = 'active'
  )
$$;

create or replace function app.is_agency_super_admin(p_agency_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agency_memberships m
    join public.account_profiles p on p.user_id = m.user_id and p.active
    join public.agencies a on a.id = m.agency_id and a.status = 'Active'
    where m.user_id = auth.uid() and m.agency_id = p_agency_id
      and m.role = 'super_admin' and m.status = 'active'
  )
$$;

create or replace function app.is_client_member(p_agency_id uuid, p_client_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.client_memberships cm
    join public.account_profiles p on p.user_id = cm.user_id and p.active
    join public.agencies a on a.id = cm.agency_id and a.status = 'Active'
    join public.clients c on c.id = cm.client_id and c.agency_id = cm.agency_id and c.status = 'Active'
    where cm.user_id = auth.uid() and cm.agency_id = p_agency_id and cm.client_id = p_client_id and cm.status = 'active'
  )
$$;

create or replace function app.activate_agency_registration(p_registration_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  r public.agency_registration_requests;
  new_agency_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required';
  end if;
  select * into r from public.agency_registration_requests
    where id = p_registration_id and status = 'email_verified' for update;
  if not found or r.requested_user_id is null then
    raise exception 'registration is not email-verified and awaiting activation';
  end if;
  if not exists (
    select 1 from auth.users u where u.id = r.requested_user_id
      and lower(u.email) = lower(r.administrator_email) and u.email_confirmed_at is not null
  ) then
    raise exception 'administrator email is not verified';
  end if;
  insert into public.agencies (
    name, legal_name, website, industry, services, public_contact, country, time_zone, currency,
    logo_url, plan, status, owner_user_id
  ) values (
    r.name, r.legal_name, r.website, r.industry, r.services, r.public_contact, r.country, r.time_zone,
    r.currency, r.logo_url, 'Trial', 'Active', r.requested_user_id
  ) returning id into new_agency_id;
  insert into public.account_profiles(user_id, name, email, phone)
    values (r.requested_user_id, r.administrator_name, lower(r.administrator_email), r.administrator_phone)
    on conflict (user_id) do update set name = excluded.name, email = excluded.email, phone = excluded.phone;
  insert into public.agency_memberships(agency_id, user_id, role, department, status)
    values (new_agency_id, r.requested_user_id, 'super_admin', 'Management', 'active');
  insert into public.platform_subscriptions(agency_id, plan, status, currency, monthly_amount)
    values (new_agency_id, 'Trial', 'trialing', r.currency, 0);
  update public.agency_registration_requests
    set status = 'activated', agency_id = new_agency_id, updated_at = now()
    where id = r.id;
  return new_agency_id;
end
$$;

create or replace function public.activate_agency_registration(p_registration_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required';
  end if;
  return app.activate_agency_registration(p_registration_id);
end
$$;

create or replace function app.handle_account_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  registration_id uuid;
  invitation_id uuid;
  pending public.account_invitations;
begin
  if new.email is null then return new; end if;
  registration_id := nullif(new.raw_user_meta_data ->> 'registration_id', '')::uuid;
  invitation_id := nullif(new.raw_user_meta_data ->> 'invitation_id', '')::uuid;

  if registration_id is not null then
    update public.agency_registration_requests
      set requested_user_id = new.id,
          status = case when new.email_confirmed_at is null then 'awaiting_email' else 'email_verified' end,
          updated_at = now()
      where id = registration_id and lower(administrator_email) = lower(new.email)
        and status in ('awaiting_email','email_verified');
  end if;

  if invitation_id is not null and new.email_confirmed_at is not null then
    select i.* into pending from public.account_invitations i
      join public.agencies a on a.id = i.agency_id and a.status = 'Active'
      where i.id = invitation_id and lower(i.email) = lower(new.email) and i.status = 'sent'
      for update;
    if found then
      if pending.expires_at <= now() then
        update public.account_invitations set status = 'expired' where id = pending.id;
      else
        insert into public.account_profiles(user_id, name, email)
          values (new.id, pending.name, lower(new.email))
          on conflict (user_id) do update set name = excluded.name, email = excluded.email;
        if pending.invite_type = 'employee' then
          update public.employee_directory set user_id = new.id
            where agency_id = pending.agency_id and lower(work_email) = lower(new.email) and user_id is null;
          insert into public.agency_memberships(agency_id, user_id, role, department)
            values (pending.agency_id, new.id, pending.role, pending.department)
            on conflict (agency_id, user_id) do nothing;
        else
          insert into public.client_memberships(agency_id, client_id, user_id, role)
            values (pending.agency_id, pending.client_id, new.id, pending.role)
            on conflict (client_id, user_id) do nothing;
        end if;
        update public.account_invitations
          set status = 'accepted', auth_user_id = new.id, accepted_at = now()
          where id = pending.id;
      end if;
    end if;
  end if;
  return new;
end
$$;

create trigger sutram_account_auth_user
  after insert or update of email_confirmed_at on auth.users
  for each row execute function app.handle_account_auth_user();

alter table public.agencies enable row level security;
alter table public.account_profiles enable row level security;
alter table public.agency_memberships enable row level security;
alter table public.clients enable row level security;
alter table public.client_memberships enable row level security;
alter table public.employee_directory enable row level security;
alter table public.agency_registration_requests enable row level security;
alter table public.account_invitations enable row level security;
alter table public.platform_owners enable row level security;
alter table public.platform_subscriptions enable row level security;
alter table public.platform_subscription_payments enable row level security;

create policy agencies_read_scope on public.agencies for select to authenticated
  using (app.is_platform_owner() or app.is_agency_member(id)
    or exists (select 1 from public.client_memberships cm where cm.agency_id = agencies.id and cm.user_id = auth.uid() and cm.status = 'active'));
create policy agencies_update_platform on public.agencies for update to authenticated
  using (app.is_platform_owner()) with check (app.is_platform_owner());

create policy account_profiles_read_scope on public.account_profiles for select to authenticated
  using (user_id = auth.uid() or app.is_platform_owner()
    or exists (select 1 from public.agency_memberships m where m.user_id = account_profiles.user_id and app.is_agency_super_admin(m.agency_id))
    or exists (select 1 from public.client_memberships cm where cm.user_id = account_profiles.user_id and app.is_agency_super_admin(cm.agency_id)));
create policy account_profiles_update_self on public.account_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy agency_memberships_read_scope on public.agency_memberships for select to authenticated
  using (user_id = auth.uid() or app.is_platform_owner() or app.is_agency_super_admin(agency_id));
create policy agency_memberships_manage_scope on public.agency_memberships for all to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id))
  with check (app.is_platform_owner() or app.is_agency_super_admin(agency_id));

create policy clients_read_scope on public.clients for select to authenticated
  using (app.is_platform_owner() or app.is_agency_member(agency_id) or app.is_client_member(agency_id, id));
create policy clients_manage_scope on public.clients for all to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id))
  with check (app.is_platform_owner() or app.is_agency_super_admin(agency_id));

create policy client_memberships_read_scope on public.client_memberships for select to authenticated
  using (user_id = auth.uid() or app.is_platform_owner() or app.is_agency_super_admin(agency_id));
create policy client_memberships_manage_scope on public.client_memberships for all to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id))
  with check (app.is_platform_owner() or app.is_agency_super_admin(agency_id));

create policy employee_directory_agency_scope on public.employee_directory for select to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id) or user_id = auth.uid());
create policy employee_directory_manage_scope on public.employee_directory for all to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id))
  with check (app.is_platform_owner() or app.is_agency_super_admin(agency_id));

alter table public.employee_client_access enable row level security;
create policy employee_client_access_read_scope on public.employee_client_access for select to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id)
    or exists (
      select 1 from public.employee_directory e
      where e.id = employee_client_access.employee_id and e.user_id = auth.uid() and e.agency_id = employee_client_access.agency_id
    ));
create policy employee_client_access_manage_scope on public.employee_client_access for all to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id))
  with check (app.is_platform_owner() or app.is_agency_super_admin(agency_id));

create policy agency_registrations_platform_read on public.agency_registration_requests for select to authenticated
  using (app.is_platform_owner());
create policy agency_registrations_platform_update on public.agency_registration_requests for update to authenticated
  using (app.is_platform_owner()) with check (app.is_platform_owner());

create policy invitations_read_scope on public.account_invitations for select to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id));
create policy invitations_manage_scope on public.account_invitations for all to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id))
  with check (app.is_platform_owner() or app.is_agency_super_admin(agency_id));

create policy platform_owners_self_read on public.platform_owners for select to authenticated
  using (user_id = auth.uid());
create policy platform_subscriptions_read_scope on public.platform_subscriptions for select to authenticated
  using (app.is_platform_owner() or app.is_agency_super_admin(agency_id));
create policy platform_subscriptions_platform_manage on public.platform_subscriptions for all to authenticated
  using (app.is_platform_owner()) with check (app.is_platform_owner());
create policy platform_payments_platform_only on public.platform_subscription_payments for all to authenticated
  using (app.is_platform_owner()) with check (app.is_platform_owner());

revoke all on all tables in schema public from anon;
revoke all on public.account_profiles, public.agency_memberships, public.client_memberships,
  public.agency_registration_requests, public.account_invitations, public.platform_owners
  from authenticated;

grant select on public.agencies, public.account_profiles, public.agency_memberships, public.clients,
  public.client_memberships, public.employee_directory, public.employee_client_access, public.account_invitations,
  public.platform_subscriptions to authenticated;
grant update (name, phone) on public.account_profiles to authenticated;
grant insert, update, delete on public.clients, public.employee_directory,
  public.employee_client_access to authenticated;
grant select on public.agency_registration_requests to authenticated;
grant select on public.platform_owners to authenticated;
grant select, insert, update, delete on public.platform_subscriptions,
  public.platform_subscription_payments to authenticated;
grant usage on schema app to authenticated, service_role;

revoke all on function app.activate_agency_registration(uuid) from public, anon, authenticated;
grant execute on function app.activate_agency_registration(uuid) to service_role;
revoke all on function public.activate_agency_registration(uuid) from public, anon, authenticated;
grant execute on function public.activate_agency_registration(uuid) to service_role;
revoke all on function app.is_platform_owner() from public, anon;
revoke all on function app.is_agency_member(uuid) from public, anon;
revoke all on function app.is_agency_super_admin(uuid) from public, anon;
revoke all on function app.is_client_member(uuid, uuid) from public, anon;
grant execute on function app.is_platform_owner(), app.is_agency_member(uuid),
  app.is_agency_super_admin(uuid), app.is_client_member(uuid, uuid) to authenticated;
revoke all on function app.handle_account_auth_user() from public, anon, authenticated;
