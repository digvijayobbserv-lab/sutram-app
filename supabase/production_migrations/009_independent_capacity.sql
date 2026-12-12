-- Mandatory after 007. Number 008 is reserved for separately authorized cron.
begin;
create table app.agency_capacity (
  agency_id uuid primary key references public.agencies(id),
  pilot boolean not null default false,
  project_cap integer check(project_cap between 0 and 100000),
  paid_client_cap integer check(paid_client_cap between 0 and 100000),
  authorized_by uuid references auth.users(id),
  authorized_at timestamptz,
  check(not pilot or authorized_by is not null)
);
revoke all on app.agency_capacity from public,anon,authenticated,service_role;
alter table app.agency_capacity enable row level security;

-- Owner-only control. No pilot is inferred from agency name, existing usage or a client request.
create function public.configure_capacity(a uuid,pilot_enabled boolean,projects integer,paid_clients integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not app.is_platform_owner() or not exists(
    select from public.account_profiles where user_id=auth.uid() and active)
    then raise exception 'Product Owner required'; end if;
  perform from public.agencies where id=a for update;
  insert into app.agency_capacity(agency_id,pilot,project_cap,paid_client_cap,authorized_by,authorized_at)
    values(a,pilot_enabled,projects,paid_clients,auth.uid(),now())
  on conflict(agency_id) do update set pilot=excluded.pilot,project_cap=excluded.project_cap,
    paid_client_cap=excluded.paid_client_cap,authorized_by=auth.uid(),authorized_at=now();
  insert into public.op_audit(agency_id,actor,entity,record_id,action,snapshot)
    select a,auth.uid(),'agency_capacity',a,'CONFIGURE',to_jsonb(c) from app.agency_capacity c where agency_id=a;
end $$;
revoke all on function public.configure_capacity(uuid,boolean,integer,integer) from public,anon,service_role;
grant execute on function public.configure_capacity(uuid,boolean,integer,integer) to authenticated;

-- Lock the agency before counting. A real row version change makes stale repeatable-read
-- transactions abort instead of admitting two writers. No operational records are seeded.
create function app.capacity(a uuid,clients boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare tier text; c app.agency_capacity; cap integer;
begin
  perform from public.agencies where id=a and status='Active' for update;
  if not found then raise exception 'Inactive agency'; end if;
  select plan into tier from public.agencies where id=a;
  insert into app.agency_capacity(agency_id) values(a)
    on conflict(agency_id) do update set agency_id=excluded.agency_id returning * into c;
  if clients then
    return case when c.pilot then 3 when tier='Trial' then 1 else c.paid_client_cap end;
  end if;
  select max_active into cap from app.project_limits where plan=tier for share;
  cap:=coalesce(c.project_cap,cap);
  if cap is null and tier='Trial' then raise exception 'Trial plan configuration missing'; end if;
  return cap;
end $$;

create function app.client_capacity_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer;
begin
  if new.status='Active' and (tg_op='INSERT' or old.status<>'Active' or old.agency_id<>new.agency_id) then
    cap:=app.capacity(new.agency_id,true);
    if cap is not null and (select count(*) from public.clients where agency_id=new.agency_id and status='Active')>=cap
      then raise exception 'Active client limit reached'; end if;
  elsif new.status='Inactive' and exists(select from public.op_projects where client_id=new.id and status='active') then
    raise exception 'Put active projects on hold before deactivating this client';
  end if;
  return new;
end $$;
create trigger client_capacity before insert or update on public.clients
  for each row execute function app.client_capacity_guard();

create or replace function app.allocate_slot() returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer;
begin
  new.slot:=null;
  if new.status<>'active' then return new; end if;
  perform from public.clients where agency_id=new.agency_id and id=new.client_id and status='Active' for update;
  if not found then raise exception 'Active client required'; end if;
  cap:=app.capacity(new.agency_id,false);
  if cap is null then return new; end if;
  if (select count(*) from public.op_projects where agency_id=new.agency_id and status='active' and id<>new.id)>=cap
    then raise exception 'Active project limit reached'; end if;
  select n into new.slot from generate_series(1,cap) n where not exists
    (select from public.op_projects where agency_id=new.agency_id and slot=n and id<>new.id) order by n limit 1;
  if new.slot is null then raise exception 'Active project limit reached'; end if;
  return new;
end $$;
revoke all on function app.capacity(uuid,boolean),app.client_capacity_guard() from public,anon,authenticated,service_role;
commit;
