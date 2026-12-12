-- Private foundations only. No browser grants, new public endpoints or generated work.
begin;
create function app.valid_stages(stages jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare stage jsonb; seen text[]:='{}'; key text; dep jsonb;
begin
  if jsonb_typeof(stages) is distinct from 'array' then return false; end if;
  for stage in select value from jsonb_array_elements(stages) loop
    key:=stage->>'key';
    if key is null or key !~ '^[a-z][a-z0-9_]{0,63}$' or key=any(seen) then return false; end if;
    if stage ? 'after' and jsonb_typeof(stage->'after')<>'array' then return false; end if;
    for dep in select value from jsonb_array_elements(stage->'after') loop
      if jsonb_typeof(dep)<>'string' or not ((dep#>>'{}')=any(seen)) then return false; end if;
    end loop;
    seen:=array_append(seen,key);
  end loop;
  return cardinality(seen)>0;
end $$;
revoke all on function app.valid_stages(jsonb) from public,anon,authenticated,service_role;

create table app.service_versions (
  agency_id uuid references public.agencies(id), service text check(trim(service)<>''), version integer check(version>0),
  packages jsonb not null check(jsonb_typeof(packages)='array'),
  stages jsonb not null check(app.valid_stages(stages)),
  created_at timestamptz not null default now(),
  primary key(agency_id,service,version)
);
-- One instance per purchased service version and contract. Scope is a snapshot, never a live catalogue price.
create table app.project_workflows (
  agency_id uuid not null, project_id uuid not null, id uuid default gen_random_uuid(),
  contract_id uuid not null, service text not null, version integer not null,
  purchased_scope jsonb not null check(jsonb_typeof(purchased_scope)='object' and purchased_scope<>'{}'),
  stages jsonb not null check(app.valid_stages(stages)),
  created_at timestamptz not null default now(),
  primary key(agency_id,project_id,id),
  foreign key(agency_id,service,version) references app.service_versions,
  foreign key(agency_id,project_id,contract_id) references public.op_contracts(agency_id,project_id,id)
);
-- A shared project task key deduplicates overlapping services and retried materialization.
create table app.workflow_occurrences (
  agency_id uuid not null, project_id uuid not null, workflow_id uuid not null,
  task_key text check(trim(task_key)<>''), occurrence_key text check(trim(occurrence_key)<>''),
  frequency text not null check(frequency in ('once','daily','weekly','monthly','quarterly','event','adhoc')),
  scheduled_on date not null, work_id uuid not null unique, effort_minutes integer check(effort_minutes>0),
  primary key(agency_id,project_id,task_key,occurrence_key),
  foreign key(agency_id,project_id,workflow_id) references app.project_workflows,
  foreign key(agency_id,project_id,work_id) references public.op_work(agency_id,project_id,id)
);
create table app.employee_capacity (
  agency_id uuid, employee_id uuid, work_day date, skills text[] not null,
  available_minutes integer not null check(available_minutes between 0 and 1440),
  primary key(agency_id,employee_id,work_day),
  foreign key(agency_id,employee_id) references public.employee_directory(agency_id,id)
);
-- New observations supersede rather than overwrite older evidence. Project determines the client.
create table app.observations (
  agency_id uuid not null, project_id uuid not null, id uuid default gen_random_uuid(),
  kind text not null check(kind in ('research','kpi')), metric text not null check(trim(metric)<>''),
  finding text not null check(trim(finding)<>''), measured numeric, unit text,
  observed_at timestamptz not null, recorded_at timestamptz not null default now(),
  source_url text check(source_url ~ '^https://[^[:space:]]+$'), evidence_id uuid,
  interpretation boolean not null default false, reviewed_by uuid, reviewed_at timestamptz,
  check(source_url is not null or evidence_id is not null),
  check(kind<>'kpi' or (measured is not null and unit is not null and trim(unit)<>'' and not interpretation)),
  check((reviewed_by is null)=(reviewed_at is null)),
  primary key(agency_id,project_id,id),
  foreign key(agency_id,project_id) references public.op_projects(agency_id,id),
  foreign key(agency_id,project_id,evidence_id) references public.op_files(agency_id,project_id,id),
  foreign key(agency_id,reviewed_by) references public.agency_memberships(agency_id,user_id)
);
create index observations_reuse on app.observations(agency_id,project_id,metric,observed_at desc);
create table app.opportunities (
  agency_id uuid not null, project_id uuid not null, id uuid default gen_random_uuid(),
  workflow_id uuid not null, observation_id uuid not null, proposed_scope text not null check(trim(proposed_scope)<>''),
  state text not null default 'identified' check(state in ('identified','review','ready','pitched','negotiation','won','lost','hold')),
  currency char(3) not null, monthly_increment_minor bigint check(monthly_increment_minor>=0),
  monthly_cost_minor bigint check(monthly_cost_minor>=0),
  annual_potential_minor numeric generated always as (monthly_increment_minor::numeric*12) stored,
  contribution_minor numeric generated always as (monthly_increment_minor::numeric-monthly_cost_minor) stored,
  primary key(agency_id,project_id,id),
  foreign key(agency_id,project_id,workflow_id) references app.project_workflows,
  foreign key(agency_id,project_id,observation_id) references app.observations
);
do $$
declare t text;
begin
  foreach t in array array['service_versions','project_workflows','workflow_occurrences','employee_capacity','observations','opportunities'] loop
    execute format('alter table app.%I enable row level security',t);
    execute format('revoke all on app.%I from public,anon,authenticated,service_role',t);
  end loop;
end $$;
commit;
