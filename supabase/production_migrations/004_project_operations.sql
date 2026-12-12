-- Apply in order after 003. No seed tenants, project records or operational data.
begin;
create table app.project_limits (
  plan text primary key,
  max_active integer not null check(max_active between 0 and 100000)
);
insert into app.project_limits values ('Trial',3);
revoke all on app.project_limits from public, anon, authenticated, service_role;

create table public.op_projects (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null, client_id uuid not null,
  name text not null check(length(trim(name)) between 1 and 200),
  status text not null default 'draft' check(status in ('draft','active','hold','archived')),
  slot integer check(slot > 0),
  created_at timestamptz not null default now(),
  unique(agency_id,id), unique(agency_id,slot),
  foreign key(agency_id,client_id) references public.clients(agency_id,id)
);
create index op_clients_idx on public.op_projects(agency_id,client_id);

-- Serialize starts/resumes per agency. The unique slot also protects against stale snapshots.
create function app.allocate_slot() returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer; agency_plan text;
begin
  new.slot := null;
  if new.status <> 'active' then return new; end if;
  select plan into strict agency_plan from public.agencies where id=new.agency_id and status='Active' for update;
  select max_active into cap from app.project_limits where plan=agency_plan for share;
  if cap is null and agency_plan='Trial' then raise exception 'Trial plan configuration missing'; end if;
  if cap is null then return new; end if;
  if (select count(*) from public.op_projects where agency_id=new.agency_id and status='active' and id<>new.id) >= cap then
    raise exception 'Active project limit reached';
  end if;
  select n into new.slot from generate_series(1,cap) n where not exists
    (select from public.op_projects where agency_id=new.agency_id and slot=n and id<>new.id) order by n limit 1;
  if new.slot is null then raise exception 'Active project limit reached'; end if;
  return new;
end $$;
create trigger op_slot before insert or update on public.op_projects for each row execute function app.allocate_slot();

create table public.op_team (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  user_id uuid not null, assignment text not null check(length(trim(assignment)) between 1 and 100),
  active boolean not null default true, created_at timestamptz not null default now(),
  unique(agency_id,project_id,user_id),
  foreign key(agency_id,user_id) references public.agency_memberships(agency_id,user_id),
  foreign key(agency_id,project_id) references public.op_projects(agency_id,id)
);
create index op_team_user on public.op_team(agency_id,user_id,project_id) where active;

create function app.op_role(a uuid,p uuid) returns text language sql stable security definer set search_path='' as $$
  select m.role from public.agency_memberships m
  where m.agency_id=a and m.user_id=auth.uid() and app.is_agency_member(a)
    and (m.role='super_admin' or exists(select from public.op_team t
      where t.agency_id=a and t.project_id=p and t.user_id=m.user_id and t.active))
$$;
create function app.op_client(a uuid,p uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.op_projects where agency_id=a and id=p and app.is_client_member(a,client_id))
$$;
create function app.op_finance(a uuid,p uuid) returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(app.op_role(a,p) in ('super_admin','finance_exec'),false)
$$;
-- Restrict the original broad agency-member policy to assigned clients.
drop policy clients_read_scope on public.clients;
create policy clients_read_scope on public.clients for select to authenticated using (
  app.is_agency_super_admin(agency_id) or app.is_client_member(agency_id,id)
  or exists (select from public.op_projects p where p.agency_id=clients.agency_id and p.client_id=clients.id
    and app.op_role(p.agency_id,p.id) is not null)
);

create table public.op_files (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  category text not null check(category in ('contract','evidence','invoice','receipt')),
  object_key text not null unique, uploader uuid not null, created_at timestamptz not null default now(),
  unique(agency_id,project_id,id),
  foreign key(agency_id,project_id) references public.op_projects(agency_id,id)
);

-- Append-only versions of scopes, plans, evidence, decisions, snapshots and reports.
-- Mutable work items retain every transition in the audit journal.
create table public.op_work (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  kind text not null check(kind in ('sow','monthly_plan','task','dependency','backlog','evidence','qa','weekly_history','monthly_history','report')),
  title text not null check(length(trim(title)) between 1 and 300),
  period_start date, due_on date, assignee uuid, parent_id uuid, file_id uuid,
  state text not null default 'open' check(state in ('open','complete','approved','rework','published')),
  details jsonb not null default '{}' check(jsonb_typeof(details)='object'),
  created_by uuid not null, created_at timestamptz not null default now(),
  unique(agency_id,project_id,id),
  foreign key(agency_id,project_id) references public.op_projects(agency_id,id),
  foreign key(agency_id,project_id,assignee) references public.op_team(agency_id,project_id,user_id),
  foreign key(agency_id,project_id,parent_id) references public.op_work(agency_id,project_id,id),
  foreign key(agency_id,project_id,file_id) references public.op_files(agency_id,project_id,id),
  check(kind not in ('weekly_history','monthly_history','monthly_plan','report') or period_start is not null),
  check(due_on is null or due_on>=period_start)
);
create index op_work_period on public.op_work(agency_id,project_id,kind,period_start);
create index op_work_owner on public.op_work(agency_id,assignee,due_on);
create unique index op_one_decision on public.op_work(parent_id) where kind='qa';

create table public.op_audit (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid,
  actor uuid, entity text not null, record_id uuid not null, action text not null,
  previous jsonb, snapshot jsonb not null, created_at timestamptz not null default clock_timestamp()
);
create index op_audit_history on public.op_audit(agency_id,project_id,created_at);
create function app.op_log() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb := to_jsonb(new);
begin
  insert into public.op_audit(agency_id,project_id,actor,entity,record_id,action,previous,snapshot)
  values(new.agency_id,case when tg_table_name='op_projects' then new.id else (row_data->>'project_id')::uuid end,
    auth.uid(),tg_table_name,new.id,tg_op,case when tg_op='UPDATE' then to_jsonb(old) end,row_data);
  return new;
end $$;
create trigger op_client_log after insert or update on public.clients for each row execute function app.op_log();

create function app.secure_ops(t regclass) returns void language plpgsql set search_path='' as $$
begin
  execute format('alter table %s enable row level security',t);
  execute format('revoke all on %s from public,anon,authenticated,service_role',t);
  execute format('grant select on %s to authenticated',t);
  if t <> 'public.op_audit'::regclass then
    execute format('create trigger op_journal after insert or update on %s for each row execute function app.op_log()',t);
  end if;
end $$;
revoke all on function app.secure_ops(regclass),app.allocate_slot(),app.op_log() from public,anon,authenticated,service_role;
revoke all on function app.op_role(uuid,uuid),app.op_client(uuid,uuid),app.op_finance(uuid,uuid) from public,anon,service_role;
grant execute on function app.op_role(uuid,uuid),app.op_client(uuid,uuid),app.op_finance(uuid,uuid) to authenticated;
select app.secure_ops('public.op_projects');
select app.secure_ops('public.op_team');
select app.secure_ops('public.op_files');
select app.secure_ops('public.op_work');
select app.secure_ops('public.op_audit');
create policy project_read on public.op_projects for select to authenticated using (
  app.op_role(agency_id,id) is not null or app.is_client_member(agency_id,client_id));
create policy team_read on public.op_team for select to authenticated using (
  app.is_agency_super_admin(agency_id) or (user_id=auth.uid() and app.op_role(agency_id,project_id) is not null));
create policy work_read on public.op_work for select to authenticated using (
  app.op_role(agency_id,project_id) in ('super_admin','project_manager','account_manager','qa_exec')
  or (app.op_role(agency_id,project_id) is not null and
    (assignee=auth.uid() or created_by=auth.uid() or kind in ('sow','monthly_plan')))
  or (kind='report' and state='published' and app.op_client(agency_id,project_id)));
create policy audit_read on public.op_audit for select to authenticated using(app.is_agency_super_admin(agency_id));
commit;
