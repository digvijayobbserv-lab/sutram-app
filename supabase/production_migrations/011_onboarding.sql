begin;

-- Staging enrolment is explicit. No grants on the private records themselves.
create table app.onboarding_access (
  agency_id uuid primary key references public.agencies(id) on delete cascade,
  enabled boolean not null, until_date date, modules text[] not null,
  check(modules <@ array['projects','catalogue','research','finance','reports'])
);
create table app.onboarding_reviews (
  agency_id uuid not null, project_id uuid not null, revision integer not null,
  draft jsonb not null check(jsonb_typeof(draft)='object'), approved_at timestamptz,
  edited_by uuid not null, edited_at timestamptz not null default now(),
  primary key(agency_id,project_id),
  foreign key(agency_id,project_id) references public.op_projects(agency_id,id) on delete cascade
);
alter table app.onboarding_access enable row level security;
alter table app.onboarding_reviews enable row level security;
revoke all on app.onboarding_access,app.onboarding_reviews from public,anon,authenticated,service_role;

create function app.onboarding_allowed(a uuid,feature text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from app.onboarding_access s join public.agencies g on g.id=s.agency_id
    where g.id=a and g.status='Active' and s.enabled and feature=any(s.modules)
    and (g.plan<>'Trial' or s.until_date is null or s.until_date>=(now() at time zone g.time_zone)::date))
$$;
revoke all on function app.onboarding_allowed(uuid,text) from public,anon,authenticated,service_role;

create function app.onboarding_client_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from app.onboarding_access where agency_id=new.agency_id)
    and not app.onboarding_allowed(new.agency_id,'projects') then raise exception 'Client access paused'; end if;
  return new;
end $$;
revoke all on function app.onboarding_client_guard() from public,anon,authenticated,service_role;
create trigger onboarding_client before insert or update on public.clients for each row execute function app.onboarding_client_guard();

-- Keep the existing command checks. Enrolled agencies must use the reviewed path for initial activation.
alter function public.op_command(uuid,uuid,text,jsonb) set schema app;
revoke all on function app.op_command(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.op_command(a uuid,p uuid,cmd text,d jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from app.onboarding_access where agency_id=a) then
    if not app.onboarding_allowed(a,'projects') then raise exception 'Access denied'; end if;
    if cmd in ('schedule','contract','historical_invoice') or
       (cmd='project' and coalesce(d->>'status','draft')<>'draft') or
       (cmd='status' and d->>'status'='active' and not exists(select from app.onboarding_reviews
        where agency_id=a and project_id=p and approved_at is not null))
      then raise exception 'Onboarding review required'; end if;
    if (cmd in ('payment','verify_payment') or (cmd='reserve' and d->>'category' in ('invoice','receipt')))
      and not app.onboarding_allowed(a,'finance') then raise exception 'Access denied'; end if;
    if cmd='work' and d->>'kind'='report' and not app.onboarding_allowed(a,'reports') then raise exception 'Access denied'; end if;
  end if;
  return app.op_command(a,p,cmd,d);
end $$;
revoke all on function public.op_command(uuid,uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.op_command(uuid,uuid,text,jsonb) to authenticated;

-- Finance confirms one cycle at a time. No guessed renewals, add-ons, default taxes or cron.
create function app.onboarding_billing(a uuid,p uuid,c uuid,t jsonb,gate uuid) returns void
language plpgsql set search_path='' as $$
declare m text:=t->>'model'; base bigint:=(t->>'fee')::bigint; setup bigint:=(t->>'setup')::bigint;
  advance bigint; post_on date:=(t->>'post')::date; start_on date:=(t->>'start')::date;
  pre_on date:=(t->>'advance')::date; common jsonb; deps jsonb;
begin
  if not app.onboarding_allowed(a,'finance') or t->>'financeConfirmed' is distinct from 'true'
    or m is null or m not in ('pre','post','split','setup','combined','milestone') or base is null or base<0
    or setup is null or setup<0 or (m<>'setup' and base=0) or (m in ('setup','combined') and setup=0)
    or (m='setup' and base<>0) or (m not in ('combined','setup') and setup<>0)
    or (m in ('post','split','milestone') and (post_on is null or post_on<start_on))
    or (m in ('pre','split','combined','setup') and pre_on is null)
    or (m='split' and (post_on<pre_on or (t->>'split')::int not between 1 and 9999 or t->>'split' is null))
    then raise exception 'Confirm commercial terms'; end if;
  deps:=case when gate is null then '[]'::jsonb else jsonb_build_array(gate) end;
  common:=jsonb_build_object('contract_id',c,'service_on',start_on,'gst_bps',(t->>'gst')::integer,
    'tds_bps',(t->>'tds')::integer,'credit_days',(t->>'credit')::integer);
  advance:=case when m='split' then (base*(t->>'split')::integer+5000)/10000
    when m in ('post','milestone') then 0 else base+setup end;
  if m in ('pre','split','combined','setup') then
    perform app.ledger_command(a,p,'schedule',common||jsonb_build_object('phase',case when m='split' then 'pre' else m end,
      'base_minor',advance,'bill_on',pre_on,'dependencies',case when m='split' then '[]'::jsonb else deps end));
  end if;
  if m in ('post','split','milestone') then
    perform app.ledger_command(a,p,'schedule',common||jsonb_build_object('phase',case when m='split' then 'post' else m end,
      'base_minor',base-advance,'bill_on',post_on,'dependencies',deps));
  end if;
end $$;
revoke all on function app.onboarding_billing(uuid,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;

create function app.approve_onboarding(a uuid,p uuid,d jsonb) returns uuid
language plpgsql set search_path='' as $$
declare t jsonb:=d->'terms'; c uuid; gate uuid; s jsonb; item jsonb; job jsonb; wf uuid; work uuid;
  start_on date:=(t->>'start')::date; end_on date:=(t->>'end')::date; today date; approved text[]:='{}';
  map jsonb:='{}'; cat app.service_versions; expected text[]:='{}'; covered text[]:='{}';
begin
  select (now() at time zone time_zone)::date into strict today from public.agencies where id=a;
  if not app.onboarding_allowed(a,'projects') or d->>'confirmed' is distinct from 'true'
    or (d#>>'{analysis,conflict}'='true' and nullif(trim(d->>'requirements'),'') is null)
    or t->>'validityConfirmed' is distinct from 'true' or nullif(trim(t->>'legal'),'') is null
    or start_on is null or end_on is null or end_on<start_on or end_on<today
    or coalesce(jsonb_array_length(d->'services'),0) not between 1 and 12
    or coalesce(jsonb_array_length(d->'tasks'),0) not between 1 and 150 or not app.valid_stages(d->'tasks')
    or nullif(trim(d->>'strategy'),'') is null then raise exception 'Incomplete review or invalid contract dates'; end if;
  c:=app.ledger_command(a,p,'contract',jsonb_build_object('file_id',d->>'file','effective_on',start_on,
    'ends_on',end_on,'terms',t,'supersedes',d->>'supersedes'));
  for s in select value from jsonb_array_elements(d->'services') loop
    select * into strict cat from app.service_versions where agency_id=a and service=s->>'service' and version=(s->>'version')::int;
    if cat.service=any(approved) or coalesce(jsonb_array_length(s->'items'),0) not between 1 and 50
      or not exists(select from jsonb_array_elements(cat.packages) pack where pack->>'name'=s->>'package')
      then raise exception 'Invalid service selection'; end if;
    approved:=array_append(approved,cat.service);
    for item in select value from jsonb_array_elements(s->'items') loop
      if nullif(trim(item->>'name'),'') is null or not coalesce((item->>'qty')::integer between 1 and 100000,false)
        then raise exception 'Invalid scope'; end if;
      expected:=array_append(expected,cat.service||'/'||(item->>'name')||'/'||(item->>'qty'));
    end loop;
    insert into app.project_workflows(agency_id,project_id,contract_id,service,version,purchased_scope,stages)
      values(a,p,c,cat.service,cat.version,s,d->'tasks') returning id into wf;
    map:=map||jsonb_build_object(cat.service,wf);
  end loop;
  perform app.work_command(a,p,'work',jsonb_build_object('kind','sow','title','Approved contractual scope',
    'details',jsonb_build_object('contract',c,'services',d->'services','strategy',d->>'strategy')),'super_admin');
  perform app.work_command(a,p,'work',jsonb_build_object('kind','monthly_plan','title','First service cycle','period_start',start_on,
    'details',jsonb_build_object('contract',c,'tasks',d->'tasks')),'super_admin');
  for job in select value from jsonb_array_elements(d->'tasks') loop
    wf:=(map->>(job->>'service'))::uuid;
    if wf is null or not coalesce((job->>'due')::date between start_on and end_on,false)
      or nullif(trim(job->>'title'),'') is null or nullif(trim(job->>'skills'),'') is null
      or nullif(trim(job->>'approval'),'') is null or nullif(trim(job->>'evidence'),'') is null
      or nullif(trim(job->>'role'),'') is null or nullif(trim(job->>'reviewer'),'') is null
      or not coalesce((job->>'minutes')::int between 1 and 100000,false)
      then raise exception 'Invalid task assignment or deadline'; end if;
    if job->>'deliverable' is not null then
      covered:=array_append(covered,(job->>'service')||'/'||(job->>'deliverable')||'/'||(job->>'qty'));
    end if;
    work:=app.work_command(a,p,'work',jsonb_build_object('kind','task','title',job->>'title','due_on',job->>'due','details',job),'super_admin');
    insert into app.workflow_occurrences(agency_id,project_id,workflow_id,task_key,occurrence_key,frequency,scheduled_on,work_id,effort_minutes)
      values(a,p,wf,job->>'key',c::text,job->>'frequency',(job->>'due')::date,work,(job->>'minutes')::int);
  end loop;
  if array(select unnest(expected) order by 1) is distinct from array(select unnest(covered) order by 1)
    then raise exception 'Reconcile contractual quantities'; end if;
  if d->>'verified'='true' then
    if not app.onboarding_allowed(a,'research') then raise exception 'Research disabled'; end if;
    insert into app.observations(agency_id,project_id,kind,metric,finding,observed_at,source_url,reviewed_by,reviewed_at)
      values(a,p,'research','Business overview',d->>'finding',coalesce((d->>'observed')::timestamptz,now()),d->>'source',auth.uid(),now());
  end if;
  if nullif(trim(t->>'dependency'),'') is not null then
    gate:=app.work_command(a,p,'work',jsonb_build_object('kind','dependency','title',t->>'dependency'),'super_admin');
  end if;
  if t->>'model' is distinct from 'defer' then perform app.onboarding_billing(a,p,c,t,gate); end if;
  update public.op_projects set status='active' where agency_id=a and id=p;
  return c;
end $$;
revoke all on function app.approve_onboarding(uuid,uuid,jsonb) from public,anon,authenticated,service_role;

create function public.pilot_request(a uuid,p uuid,cmd text,d jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare settings jsonb; r app.onboarding_reviews; next_version int; contract uuid;
begin
  if not exists(select from public.account_profiles where user_id=auth.uid() and active)
    or d is null or jsonb_typeof(d)<>'object' or length(d::text)>500000 then raise exception 'Access denied'; end if;
  if cmd in ('settings','configure') then
    if app.is_platform_owner() is not true then raise exception 'Product Owner required'; end if;
    if cmd='configure' then
      perform public.configure_capacity(a,(d->>'pilot')::boolean,(d->>'projects')::int,(d->>'paid')::int);
      update public.agencies set status=d->>'status' where id=a;
      insert into app.onboarding_access values(a,(d->>'enabled')::boolean,(d->>'until')::date,
        array(select jsonb_array_elements_text(d->'modules')))
      on conflict(agency_id) do update set enabled=excluded.enabled,until_date=excluded.until_date,modules=excluded.modules;
      insert into public.op_audit(agency_id,actor,entity,record_id,action,snapshot)
        values(a,auth.uid(),'onboarding_access',a,'CONFIGURE',d);
    end if;
  elsif app.is_agency_super_admin(a) is not true or not app.onboarding_allowed(a,'projects')
    then raise exception 'Access denied'; end if;
  select jsonb_build_object('enabled',s.enabled,'until',s.until_date,'modules',s.modules,'plan',g.plan,
    'status',g.status,'pilot',c.pilot,'projects',c.project_cap,'paid',c.paid_client_cap,
    'clients',case when c.pilot then 3 when g.plan='Trial' then 1 else c.paid_client_cap end,
    'used',(select count(*) from public.clients where agency_id=a and status='Active'))
    into strict settings from public.agencies g left join app.agency_capacity c on c.agency_id=g.id
    left join app.onboarding_access s on s.agency_id=g.id where g.id=a;
  if cmd in ('settings','configure') then return settings; end if;
  if cmd='snapshot' then
    return settings||jsonb_build_object('catalogue',coalesce((select jsonb_agg(v) from
      (select distinct on(service) * from app.service_versions where agency_id=a order by service,version desc) v),'[]'),
      'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',project_id,'revision',revision,'approved',approved_at))
      from app.onboarding_reviews where agency_id=a),'[]'));
  end if;
  if cmd='catalogue' and app.onboarding_allowed(a,'catalogue') then
    select coalesce(max(version),0)+1 into next_version from app.service_versions where agency_id=a and service=d->>'service';
    if d->>'service' is null or d->>'service' not in ('Reddit Marketing','SEO','GEO','AEO')
      or exists(select from jsonb_array_elements(d->'packages') x where nullif(trim(x->>'name'),'') is null
        or coalesce(jsonb_array_length(x->'items'),0) not between 1 and 50
        or nullif(trim(x->>'skills'),'') is null or nullif(trim(x->>'kpi'),'') is null
        or nullif(trim(x->>'approvals'),'') is null or not coalesce((x->>'minutes')::int>0,false))
      or exists(select from jsonb_array_elements(d->'stages') x where nullif(trim(x->>'title'),'') is null)
      then raise exception 'Check packages and stages'; end if;
    if next_version-1 is distinct from (d->>'version')::int or coalesce(jsonb_array_length(d->'packages'),0)=0
      then raise exception 'Check catalogue version'; end if;
    insert into app.service_versions values(a,d->>'service',next_version,d->'packages',d->'stages',now());
    return to_jsonb(next_version);
  end if;
  perform from public.op_projects where agency_id=a and id=p and (cmd='load' or status in ('draft','active')) for update;
  if not found then raise exception 'Project unavailable'; end if;
  select * into r from app.onboarding_reviews where agency_id=a and project_id=p;
  if cmd='load' then return coalesce(to_jsonb(r),'{}'); end if;
  if cmd='amend' and r.approved_at is not null and r.revision=(d->>'revision')::int then
    select id into strict contract from public.op_contracts where agency_id=a and project_id=p order by effective_on desc limit 1;
    update app.onboarding_reviews set approved_at=null,edited_by=auth.uid(),edited_at=now(),revision=revision+1,
      draft=(draft-'analysis'-'file'-'confirmed'-'terms'-'tasks')||jsonb_build_object('supersedes',contract,'terms','{}'::jsonb,'tasks','[]'::jsonb)
      where agency_id=a and project_id=p;
    return to_jsonb(contract);
  end if;
  if coalesce(r.revision,0) is distinct from (d->>'revision')::int or r.approved_at is not null then raise exception 'Reload review'; end if;
  if cmd='save' then
    if d#>>'{draft,supersedes}' is distinct from r.draft->>'supersedes' then raise exception 'Invalid amendment'; end if;
    insert into app.onboarding_reviews(agency_id,project_id,revision,draft,edited_by)
      values(a,p,coalesce(r.revision,0)+1,d->'draft',auth.uid())
      on conflict(agency_id,project_id) do update set revision=excluded.revision,draft=excluded.draft,
      edited_by=auth.uid(),edited_at=now() returning * into r;
    return to_jsonb(r);
  elsif cmd='approve' and r.revision is not null then
    contract:=app.approve_onboarding(a,p,r.draft);
    update app.onboarding_reviews set approved_at=now(),edited_by=auth.uid() where agency_id=a and project_id=p;
    return to_jsonb(contract);
  end if;
  raise exception 'Invalid request';
end $$;
revoke all on function public.pilot_request(uuid,uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.pilot_request(uuid,uuid,text,jsonb) to authenticated;
commit;
