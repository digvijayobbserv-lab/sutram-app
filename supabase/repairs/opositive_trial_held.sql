-- HOLD. Requires verified existing client identity, fresh recovery point,
-- 015 installed, and separate explicit approval. Not a migration.
-- Defaults to a rollback rehearsal. Never infer a trial from a signup timestamp.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $repair$
declare
  a uuid;
  scope_hash text;
  activation constant timestamptz:='2026-12-13 22:59:18.236558+05:30';
  expiry constant timestamptz:='2026-12-27 00:00:00+05:30';
  initial_clients jsonb;
  initial_members jsonb;
  initial_agency jsonb;
  audit_before bigint;
begin
  if current_setting('sutram.opositive_review',true) is distinct from 'scope-confirmed' then
    raise exception 'Hold for client verification and separate authorization';
  end if;
  select g.id,to_jsonb(g) into strict a,initial_agency
    from public.agencies g where lower(trim(g.name))='opositive'
    and g.time_zone='Asia/Calcutta' and g.status='Active' and g.plan='Trial' for update;
  perform pg_advisory_xact_lock(hashtextextended(a::text,14));
  select encode(sha256(convert_to(concat_ws('|',g.id,g.owner_user_id,r.id,s.id,c.id,m.id),'UTF8')),'hex')
    into strict scope_hash
    from public.agencies g
    join public.platform_subscriptions s on s.agency_id=g.id
    join public.agency_registration_requests r on r.agency_id=g.id and r.status='activated'
    join public.clients c on c.agency_id=g.id
    join public.agency_memberships m on m.agency_id=g.id and m.user_id=g.owner_user_id
    join public.account_profiles f on f.user_id=m.user_id and f.active
    where g.id=a and s.plan='Trial' and s.status='trialing'
      and s.current_period_start is null and s.current_period_end is null
      and s.updated_at=activation and r.updated_at=activation
      and m.role='super_admin' and m.status='active' and c.status='Active'
    for update of s,r,c,m,f;
  if scope_hash is distinct from '3566a3680326d59e06af035832a6f40739bdb4a31d66c6c11a2025fdc5283b22'
     or now()<activation or now()>=expiry
     or not exists(select from public.account_audit_events where agency_id=a and action='registration.activated'
                   and created_at between activation and activation+interval '2 seconds')
     or (select count(*) from public.clients where agency_id=a)<>1
     or (select count(*) from public.agency_memberships where agency_id=a)<>1
     or exists(select from app.onboarding_access where agency_id=a)
     or exists(select from app.agency_capacity where agency_id=a and (pilot or project_cap is not null))
     or not exists(select from app.trial_defaults where days=14)
     or exists(select from public.op_audit where agency_id=a and action='TRIAL_START')
  then raise exception 'Scope, eligibility or term changed'; end if;

  select jsonb_agg(to_jsonb(c)) into initial_clients from public.clients c where c.agency_id=a;
  select jsonb_agg(to_jsonb(m)) into initial_members from public.agency_memberships m where m.agency_id=a;
  select count(*) into audit_before from public.op_audit where agency_id=a;
  perform app.enrol_standard_trial(a,activation);
  if not exists(select from public.platform_subscriptions s join app.onboarding_access o using(agency_id)
      where s.agency_id=a and s.current_period_start=activation and s.current_period_end=expiry
      and o.enabled and o.until_date=date '2026-12-26' and app.onboarding_allowed(a,'projects'))
     or app.capacity(a,true) is distinct from 1 or app.capacity(a,false) is distinct from 3
     or (select count(*) from public.op_audit where agency_id=a)<>audit_before+1
     or initial_agency is distinct from (select to_jsonb(g) from public.agencies g where g.id=a)
     or initial_clients is distinct from (select jsonb_agg(to_jsonb(c)) from public.clients c where c.agency_id=a)
     or initial_members is distinct from (select jsonb_agg(to_jsonb(m)) from public.agency_memberships m where m.agency_id=a)
  then raise exception 'Postconditions failed'; end if;
end $repair$;
rollback;
