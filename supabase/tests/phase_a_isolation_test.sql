-- Sutram Phase A: tenant-isolation and account-lifecycle tests.
-- Run in the Supabase SQL editor of the STAGING project after applying
-- 001_saas_accounts.sql and 002_phase_a_auth_isolation.sql.
--
-- Everything runs in one transaction that ends in ROLLBACK: the fictional test
-- users, agencies and clients below are never kept. Any violated rule stops the
-- script with an error that starts with "FAIL:" (or a PostgreSQL error). The result
-- "Sutram Phase A isolation tests: all checks passed" appears only if every check passed.
-- All emails use the reserved .test domain; no email is sent.

begin;

-- ---------- Fictional fixtures (created as the database owner) ----------
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin-a@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin-b@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'employee-a@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'client-a1@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'client-a2@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'client-b1@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000ee', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@sutram-isolation.test', now()),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'invitee@sutram-isolation.test', now());

insert into public.account_profiles(user_id, name, email)
  select id, split_part(email, '@', 1), email from auth.users where email like '%@sutram-isolation.test';
insert into public.platform_owners(user_id) values ('00000000-0000-4000-8000-000000000001');

insert into public.agencies(id, name, legal_name, website, country, time_zone, currency, owner_user_id) values
  ('10000000-0000-4000-8000-00000000000a', 'Isolation Agency A', 'Isolation Agency A Ltd', 'https://agency-a.sutram-isolation.test', 'IN', 'Asia/Kolkata', 'INR', '00000000-0000-4000-8000-0000000000a1'),
  ('10000000-0000-4000-8000-00000000000b', 'Isolation Agency B', 'Isolation Agency B Ltd', 'https://agency-b.sutram-isolation.test', 'IN', 'Asia/Kolkata', 'INR', '00000000-0000-4000-8000-0000000000b1');
insert into public.agency_memberships(agency_id, user_id, role, department) values
  ('10000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 'super_admin', 'Management'),
  ('10000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-0000000000b1', 'super_admin', 'Management'),
  ('10000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a2', 'seo_exec', 'SEO');
insert into public.clients(id, agency_id, name) values
  ('20000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-00000000000a', 'Client A1'),
  ('20000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-00000000000a', 'Client A2'),
  ('20000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-00000000000b', 'Client B1');
insert into public.client_memberships(agency_id, client_id, user_id, role) values
  ('10000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c1', 'client_admin'),
  ('10000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000c2', 'client_viewer'),
  ('10000000-0000-4000-8000-00000000000b', '20000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c3', 'client_admin');
insert into public.employee_directory(id, agency_id, name, department, designation, work_email, source_key, user_id) values
  ('30000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-00000000000a', 'Employee A', 'SEO', 'Executive', 'employee-a@sutram-isolation.test', 'a-1', '00000000-0000-4000-8000-0000000000a2'),
  ('30000000-0000-4000-8000-0000000000a9', '10000000-0000-4000-8000-00000000000a', 'Invitee A', 'Content', 'Writer', 'invitee@sutram-isolation.test', 'a-9', null),
  ('30000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-00000000000b', 'Employee B', 'SEO', 'Executive', null, 'b-1', null);
insert into public.account_invitations(id, agency_id, invite_type, email, name, role, department, status, created_by, sent_at, expires_at, employee_id) values
  ('40000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-00000000000a', 'employee', 'invitee@sutram-isolation.test', 'Invitee A', 'content_exec', 'Content', 'sent', '00000000-0000-4000-8000-0000000000a1', now(), now() + interval '1 day', '30000000-0000-4000-8000-0000000000a9'),
  ('40000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-00000000000a', 'employee', 'late@sutram-isolation.test', 'Late', 'seo_exec', 'SEO', 'sent', '00000000-0000-4000-8000-0000000000a1', now() - interval '3 days', now() - interval '2 days', null),
  ('40000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-00000000000b', 'employee', 'b-invite@sutram-isolation.test', 'B Invite', 'seo_exec', 'SEO', 'draft', '00000000-0000-4000-8000-0000000000b1', null, null, null);
insert into public.platform_subscriptions(agency_id, plan, status, currency) values
  ('10000000-0000-4000-8000-00000000000a', 'Trial', 'trialing', 'INR'),
  ('10000000-0000-4000-8000-00000000000b', 'Trial', 'trialing', 'INR');
insert into public.agency_registration_requests(id, name, legal_name, website, country, time_zone, currency, administrator_name, administrator_email) values
  ('50000000-0000-4000-8000-000000000001', 'Pending Agency', 'Pending Agency Ltd', 'https://pending.sutram-isolation.test', 'IN', 'Asia/Kolkata', 'INR', 'Pending Admin', 'outsider@sutram-isolation.test');
insert into public.account_audit_events(agency_id, action) values
  ('10000000-0000-4000-8000-00000000000a', 'test.a'), ('10000000-0000-4000-8000-00000000000b', 'test.b');

-- ---------- Agency A Super Admin ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
do $$
declare n int;
begin
  if (select count(*) from public.agencies) <> 1 then raise exception 'FAIL: agency A admin sees another agency'; end if;
  if (select count(*) from public.clients) <> 2 or exists (select 1 from public.clients where agency_id <> '10000000-0000-4000-8000-00000000000a') then
    raise exception 'FAIL: agency A admin client scope is wrong'; end if;
  if exists (select 1 from public.employee_directory where agency_id <> '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: agency A admin reads agency B employees'; end if;
  if exists (select 1 from public.account_invitations where agency_id <> '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: agency A admin reads agency B invitations'; end if;
  if exists (select 1 from public.client_memberships where agency_id <> '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: agency A admin reads agency B client memberships'; end if;
  if exists (select 1 from public.platform_subscriptions where agency_id <> '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: agency A admin reads agency B subscription'; end if;
  if exists (select 1 from public.account_audit_events where agency_id <> '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: agency A admin reads agency B audit'; end if;
  if exists (select 1 from public.agency_registration_requests) then raise exception 'FAIL: agency admin reads registration requests'; end if;
  begin
    insert into public.clients(agency_id, name) values ('10000000-0000-4000-8000-00000000000b', 'Injected');
    raise exception 'FAIL: agency A admin created a client in agency B';
  exception when insufficient_privilege then null; end;
  update public.clients set name = 'Hijacked' where id = '20000000-0000-4000-8000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: agency A admin updated an agency B client'; end if;
  begin
    update public.clients set agency_id = '10000000-0000-4000-8000-00000000000b' where id = '20000000-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: tenant key of a client can be changed from the browser';
  exception when insufficient_privilege then null; end;
  begin
    perform owner_user_id from public.agencies;
    raise exception 'FAIL: agencies.owner_user_id is readable from the browser';
  exception when insufficient_privilege then null; end;
  begin
    update public.employee_directory set user_id = '00000000-0000-4000-8000-0000000000ee' where id = '30000000-0000-4000-8000-0000000000a9';
    raise exception 'FAIL: an employee directory login link can be set from the browser';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.agency_memberships(agency_id, user_id, role) values ('10000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-0000000000a1', 'super_admin');
    raise exception 'FAIL: a browser session granted itself an agency membership';
  exception when insufficient_privilege then null; end;
  begin
    update public.platform_subscriptions set plan = 'Enterprise';
    raise exception 'FAIL: an agency admin can change a platform subscription';
  exception when insufficient_privilege then null; end;
  begin
    perform public.activate_agency_registration('50000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: a browser session can activate an agency registration';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------- Agency A employee (non-admin) ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
do $$
begin
  if (select count(*) from public.agencies) <> 1 then raise exception 'FAIL: employee agency scope is wrong'; end if;
  if (select count(*) from public.clients) <> 2 then raise exception 'FAIL: employee cannot see own agency clients'; end if;
  if exists (select 1 from public.clients where agency_id <> '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: employee sees agency B clients'; end if;
  if exists (select 1 from public.account_invitations) then raise exception 'FAIL: non-admin employee reads invitations'; end if;
  if exists (select 1 from public.employee_directory where user_id is distinct from '00000000-0000-4000-8000-0000000000a2') then
    raise exception 'FAIL: non-admin employee reads other directory rows'; end if;
  begin
    insert into public.clients(agency_id, name) values ('10000000-0000-4000-8000-00000000000a', 'Employee-created');
    raise exception 'FAIL: non-admin employee created a client';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------- Client A1 admin ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
do $$
begin
  if (select count(*) from public.clients) <> 1 or not exists (select 1 from public.clients where id = '20000000-0000-4000-8000-0000000000a1') then
    raise exception 'FAIL: client A1 sees a client other than its own'; end if;
  if (select count(*) from public.agencies) <> 1 then raise exception 'FAIL: client A1 agency scope is wrong'; end if;
  if exists (select 1 from public.employee_directory) then raise exception 'FAIL: client reads the employee directory'; end if;
  if exists (select 1 from public.account_invitations) then raise exception 'FAIL: client reads invitations'; end if;
  if exists (select 1 from public.client_memberships where user_id <> '00000000-0000-4000-8000-0000000000c1') then raise exception 'FAIL: client reads other client memberships'; end if;
  if exists (select 1 from public.agency_memberships) then raise exception 'FAIL: client reads agency memberships'; end if;
  if exists (select 1 from public.platform_subscriptions) then raise exception 'FAIL: client reads the platform subscription'; end if;
  begin
    perform public.accept_invitation('40000000-0000-4000-8000-0000000000a1');
    raise exception 'FAIL: a user accepted an invitation addressed to another email';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;

-- ---------- Client B1 and an outsider ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.clients where agency_id = '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: client B1 sees agency A clients'; end if;
  if exists (select 1 from public.agencies where id = '10000000-0000-4000-8000-00000000000a') then raise exception 'FAIL: client B1 sees agency A'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ee","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.agencies) or exists (select 1 from public.clients) or exists (select 1 from public.employee_directory)
     or exists (select 1 from public.account_invitations) or exists (select 1 from public.agency_registration_requests) then
    raise exception 'FAIL: a user with no membership can read tenant data'; end if;
end $$;
reset role;

-- ---------- Anonymous key ----------
set local role anon;
do $$
begin
  begin
    perform 1 from public.agencies;
    raise exception 'FAIL: anonymous visitors can query agencies';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.employee_directory;
    raise exception 'FAIL: anonymous visitors can query the employee directory';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------- Platform owner ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  if (select count(*) from public.agencies where name like 'Isolation Agency %') <> 2 then raise exception 'FAIL: platform owner cannot see both agencies'; end if;
  if not exists (select 1 from public.agency_registration_requests where id = '50000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL: platform owner cannot review registrations'; end if;
end $$;
reset role;

-- ---------- Invitation acceptance ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
do $$
begin
  if public.accept_invitation('40000000-0000-4000-8000-0000000000a1') <> 'accepted' then raise exception 'FAIL: valid invitation was not accepted'; end if;
  if public.accept_invitation('40000000-0000-4000-8000-0000000000a1') <> 'accepted' then raise exception 'FAIL: repeated acceptance is not idempotent'; end if;
  if (select count(*) from public.clients) <> 2 then raise exception 'FAIL: accepted employee did not receive agency A access'; end if;
  if exists (select 1 from public.clients where agency_id = '10000000-0000-4000-8000-00000000000b') then raise exception 'FAIL: accepted employee sees agency B'; end if;
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.agency_memberships where user_id = '00000000-0000-4000-8000-0000000000f1'
                 and agency_id = '10000000-0000-4000-8000-00000000000a' and role = 'content_exec') then
    raise exception 'FAIL: acceptance did not create the membership with the invited role'; end if;
  if (select user_id from public.employee_directory where id = '30000000-0000-4000-8000-0000000000a9') is distinct from '00000000-0000-4000-8000-0000000000f1' then
    raise exception 'FAIL: acceptance did not link the Employee Master record'; end if;
  if (select status from public.account_invitations where id = '40000000-0000-4000-8000-0000000000a1') <> 'accepted' then
    raise exception 'FAIL: invitation status not updated'; end if;
  if (select app.accept_invitation('00000000-0000-4000-8000-0000000000ee', '40000000-0000-4000-8000-0000000000a2')) is not null then
    raise exception 'FAIL: mismatched email accepted an invitation'; end if;
exception when sqlstate 'P0002' then null;
end $$;
do $$
begin
  update auth.users set email = 'late@sutram-isolation.test' where id = '00000000-0000-4000-8000-0000000000ee';
  if app.accept_invitation('00000000-0000-4000-8000-0000000000ee', '40000000-0000-4000-8000-0000000000a2') <> 'expired' then
    raise exception 'FAIL: an expired invitation was accepted'; end if;
  if exists (select 1 from public.agency_memberships where user_id = '00000000-0000-4000-8000-0000000000ee') then
    raise exception 'FAIL: expired invitation created a membership'; end if;
end $$;

-- ---------- Registration verification ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.claim_agency_registration('50000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: a different user claimed an agency registration';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;

-- ---------- Last Super Admin protection ----------
do $$
begin
  begin
    update public.agency_memberships set status = 'suspended'
      where agency_id = '10000000-0000-4000-8000-00000000000a' and user_id = '00000000-0000-4000-8000-0000000000a1';
    raise exception 'FAIL: the last active Super Admin was suspended';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%at least one active Super Admin%' then raise; end if;
  end;
end $$;

-- ---------- Server secret key (service_role), after 003_server_role_grants.sql ----------
-- The server key bypasses RLS by design; the server checks the caller's agency first.
-- Here we prove it has exactly the access server/accounts.ts needs, and nothing destructive.
set local role service_role;
do $$
declare n int;
begin
  -- Reads used for authorization and account screens.
  perform 1 from public.platform_owners; perform 1 from public.account_profiles; perform 1 from public.agencies;
  perform 1 from public.agency_memberships; perform 1 from public.client_memberships; perform 1 from public.clients;
  perform 1 from public.employee_directory; perform 1 from public.account_invitations;
  perform 1 from public.agency_registration_requests; perform 1 from public.platform_subscriptions;
  -- Writes the server makes.
  insert into public.account_audit_events(agency_id, action) values ('10000000-0000-4000-8000-00000000000a', 'test.server');
  insert into public.clients(agency_id, name) values ('10000000-0000-4000-8000-00000000000a', 'Server-created');
  insert into public.employee_directory(agency_id, name, department, designation, source_key)
    values ('10000000-0000-4000-8000-00000000000a', 'Employee A renamed', 'SEO', 'Executive', 'a-1')
    on conflict (agency_id, source_key) do update set name = excluded.name, department = excluded.department,
      designation = excluded.designation, agency_id = excluded.agency_id, source_key = excluded.source_key;
  update public.account_invitations set status = 'revoked' where id = '40000000-0000-4000-8000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: server cannot revoke an invitation'; end if;
  update public.agency_registration_requests set status = 'rejected', rejection_reason = 'test', reviewed_at = now()
    where id = '50000000-0000-4000-8000-000000000001';
  update public.agency_memberships set role = 'content_exec' where user_id = '00000000-0000-4000-8000-0000000000a2';

  -- Nothing destructive and nothing outside the server's needs.
  begin delete from public.account_audit_events; raise exception 'FAIL: server key can delete audit history';
  exception when insufficient_privilege then null; end;
  begin delete from public.platform_subscription_payments; raise exception 'FAIL: server key can delete payment records';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.platform_subscription_payments; raise exception 'FAIL: server key can read payment records';
  exception when insufficient_privilege then null; end;
  begin delete from public.clients; raise exception 'FAIL: server key can delete clients';
  exception when insufficient_privilege then null; end;
  begin delete from public.agency_memberships; raise exception 'FAIL: server key can delete memberships';
  exception when insufficient_privilege then null; end;
  begin truncate public.account_invitations; raise exception 'FAIL: server key can truncate a table';
  exception when insufficient_privilege then null; end;
  begin update public.agencies set owner_user_id = '00000000-0000-4000-8000-0000000000ee'; raise exception 'FAIL: server key can change an agency owner';
  exception when insufficient_privilege then null; end;
  begin update public.account_invitations set role = 'super_admin'; raise exception 'FAIL: server key can rewrite an invitation role';
  exception when insufficient_privilege then null; end;
  begin update public.employee_directory set user_id = '00000000-0000-4000-8000-0000000000ee'; raise exception 'FAIL: server key can set an employee login link directly';
  exception when insufficient_privilege then null; end;
  begin insert into public.platform_owners(user_id) values ('00000000-0000-4000-8000-0000000000ee'); raise exception 'FAIL: server key can create a Product Owner';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- No table may be deleted or truncated by any API key, and browser keys keep only their Phase A grants.
do $$
declare bad text;
begin
  select string_agg(format('%s:%s:%s', r.rolname, c.relname, p.priv), ', ') into bad
  from pg_class c join pg_namespace s on s.oid = c.relnamespace
  cross join (values ('anon'), ('authenticated'), ('service_role')) r(rolname)
  cross join (values ('DELETE'), ('TRUNCATE')) p(priv)
  where s.nspname = 'public' and c.relkind = 'r'
    and c.relname in ('account_audit_events', 'platform_subscription_payments', 'platform_owners', 'agencies')
    and has_table_privilege(r.rolname, c.oid, p.priv);
  if bad is not null then raise exception 'FAIL: destructive privilege present: %', bad; end if;

  select string_agg(c.relname, ', ') into bad
  from pg_class c join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and c.relkind = 'r'
    and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('anon', c.oid, 'INSERT')
      or has_table_privilege('anon', c.oid, 'UPDATE') or has_table_privilege('anon', c.oid, 'DELETE'));
  if bad is not null then raise exception 'FAIL: anonymous visitors have table access: %', bad; end if;

  if has_table_privilege('authenticated', 'public.agency_memberships', 'INSERT')
     or has_table_privilege('authenticated', 'public.account_invitations', 'INSERT')
     or has_table_privilege('authenticated', 'public.platform_owners', 'INSERT')
     or has_table_privilege('authenticated', 'public.platform_subscriptions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.account_audit_events', 'INSERT')
     or has_column_privilege('authenticated', 'public.agencies', 'owner_user_id', 'SELECT') then
    raise exception 'FAIL: browser sessions gained privileges beyond Phase A';
  end if;
  if exists (select 1 from pg_class c join pg_namespace s on s.oid = c.relnamespace
             where s.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) then
    raise exception 'FAIL: a public table has row level security turned off';
  end if;
end $$;

-- Undo every fixture above. Nothing from this script is kept.
rollback;

-- Reached only if no check failed (any failure stops the script before this line).
select 'Sutram Phase A isolation tests: all checks passed; test data rolled back' as result;
