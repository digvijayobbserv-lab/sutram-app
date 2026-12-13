begin;
-- Extend both existing role allowlists without changing client invitations.
do $$
declare c record;
begin
 for c in select conrelid::regclass as rel,conname,pg_get_constraintdef(oid) as def
 from pg_constraint where conrelid in ('public.agency_memberships'::regclass,'public.account_invitations'::regclass)
 and contype='c' and pg_get_constraintdef(oid) like '%finance_exec%' loop
  execute format('alter table %s drop constraint %I, add constraint %I %s',c.rel,c.conname,c.conname,
    replace(c.def,'''finance_exec''::text','''finance_exec''::text, ''finance_lead''::text, ''cod''::text'));
 end loop;
end $$;
create or replace function app.op_finance(a uuid,p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(app.op_role(a,p) in ('super_admin','finance_exec','finance_lead'),false)
$$;
create table app.shared_proofs(
 agency_id uuid,project_id uuid,file_id uuid primary key,work_id uuid unique not null,shared_by uuid not null,shared_at timestamptz default now(),
 foreign key(agency_id,project_id,file_id) references public.op_files(agency_id,project_id,id),
 foreign key(agency_id,project_id,work_id) references public.op_work(agency_id,project_id,id)
);
alter table app.shared_proofs enable row level security;
revoke all on app.shared_proofs from public,anon,authenticated,service_role;
create or replace function app.file_access(f public.op_files,writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select case when writing and f.uploader<>auth.uid() then false
    when app.op_finance(f.agency_id,f.project_id) and f.category<>'evidence' then true
    when f.category='evidence' and not writing and app.op_client(f.agency_id,f.project_id)
      and exists(select from app.shared_proofs where file_id=f.id and project_id=f.project_id and agency_id=f.agency_id) then true
    when f.category='evidence' then app.op_role(f.agency_id,f.project_id) is not null
      and (f.uploader=auth.uid() or app.op_role(f.agency_id,f.project_id) in ('super_admin','qa_exec','cod','project_manager','account_manager'))
    when f.category='receipt' then f.uploader=auth.uid() and app.op_client_admin(f.agency_id,f.project_id)
    when f.category='invoice' and not writing then app.op_client(f.agency_id,f.project_id)
      and exists(select from public.op_invoices i where i.file_id=f.id and i.state='historical')
    else false end
$$;
create policy cod_work on public.op_work for select to authenticated using(app.op_role(agency_id,project_id)='cod');
alter function app.work_command(uuid,uuid,text,jsonb,text) rename to original_work;
create function app.work_command(a uuid,p uuid,cmd text,d jsonb,r text) returns uuid
language plpgsql set search_path='' as $$
begin
 if r='cod' and cmd='work' and d->>'kind'='qa' then r:='qa_exec'; end if;
 return app.original_work(a,p,cmd,d,r);
end $$;
revoke all on function app.work_command(uuid,uuid,text,jsonb,text) from public,anon,authenticated,service_role;

-- A won opportunity is advisory. Only the existing signed onboarding path may append terms.
create function app.limit_withholding() returns trigger language plpgsql security definer set search_path='' as $$
declare expected bigint;
begin
 if new.verified_at is not null and old.verified_at is null and exists(select from app.onboarding_access where agency_id=new.agency_id) then
  select expected_tds_minor into strict expected from public.op_invoices where id=new.invoice_id for update;
  if new.tds_minor+(select coalesce(sum(tds_minor),0) from public.op_payments where invoice_id=new.invoice_id and verified_at is not null)>expected
  then raise exception 'Withholding exceeds the invoice terms'; end if;
 end if;
 return new;
end $$;
revoke all on function app.limit_withholding() from public,anon,authenticated,service_role;
create trigger limit_withholding before update on public.op_payments for each row execute function app.limit_withholding();

create function app.amendment_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.supersedes is not null and exists(select from app.onboarding_access where agency_id=new.agency_id) then
  if app.is_agency_super_admin(new.agency_id) is not true or exists(
    select from public.op_contracts where project_id=new.project_id and file_id=new.file_id)
    or new.effective_on<(select (now() at time zone time_zone)::date from public.agencies where id=new.agency_id)
  then raise exception 'New signed document and effective date required'; end if;
 end if;
 return new;
end $$;
revoke all on function app.amendment_guard() from public,anon,authenticated,service_role;
create trigger amendment_guard before insert on public.op_contracts for each row execute function app.amendment_guard();

create table app.staff_plan(
 agency_id uuid, employee_id uuid, reports_to uuid, skills text[] not null,
 minutes int not null check(minutes between 1 and 1440), weekdays int[] not null check(weekdays <@ array[1,2,3,4,5,6,7]),
 primary key(agency_id,employee_id),
 foreign key(agency_id,employee_id) references public.employee_directory(agency_id,id),
 foreign key(agency_id,reports_to) references public.employee_directory(agency_id,id)
);
create table app.acceptance(
 agency_id uuid,project_id uuid,work_id uuid primary key,actor uuid not null,accepted_at timestamptz default now(),
 foreign key(agency_id,project_id,work_id) references public.op_work(agency_id,project_id,id)
);
alter table app.staff_plan enable row level security;
alter table app.acceptance enable row level security;
revoke all on app.staff_plan,app.acceptance from public,anon,authenticated,service_role;
alter table app.opportunities add column target_service text, add column pitch text, add column demand_minutes integer check(demand_minutes>0);

create function app.free_minutes(a uuid,u uuid,day_on date,skill text,skip_id uuid) returns integer
language sql stable set search_path='' as $$
 select coalesce(x.available_minutes,case when extract(isodow from day_on)::int=any(s.weekdays) then s.minutes else 0 end)
 -coalesce((select sum(o.effort_minutes) from app.workflow_occurrences o join public.op_work w on w.id=o.work_id
   where o.agency_id=a and w.assignee=u and o.scheduled_on=day_on and w.id is distinct from skip_id),0)::int
 from app.staff_plan s join public.employee_directory e on e.agency_id=s.agency_id and e.id=s.employee_id
 left join app.employee_capacity x on x.agency_id=a and x.employee_id=s.employee_id and x.work_day=day_on
 where s.agency_id=a and e.user_id=u and (skill is null or regexp_split_to_array(lower(skill),'\s*,\s*') <@ s.skills)
$$;

create function app.ready_for_work(w public.op_work) returns boolean language sql stable set search_path='' as $$
 select exists(select from app.workflow_occurrences o join app.project_workflows f on f.id=o.workflow_id
 join public.op_contracts c on c.id=f.contract_id
 where o.work_id=w.id and w.due_on between c.effective_on and coalesce(c.ends_on,w.due_on)
 and not exists(select from public.op_contracts n where n.project_id=w.project_id and n.effective_on>c.effective_on and n.effective_on<=w.due_on)
 and not exists(select from jsonb_array_elements_text(w.details->'after') dep(key)
 where not exists(select from app.workflow_occurrences prior join public.op_work pw on pw.id=prior.work_id
 where prior.project_id=w.project_id and prior.task_key=dep.key and prior.work_id=(select x.work_id from app.workflow_occurrences x join app.project_workflows xf on xf.id=x.workflow_id
     where x.project_id=w.project_id and xf.contract_id=f.contract_id and x.task_key=dep.key and x.scheduled_on<=w.due_on
     order by x.scheduled_on desc,x.occurrence_key desc limit 1) and pw.state='approved')))
$$;
create function app.check_assignment() returns trigger language plpgsql security definer set search_path='' as $$
declare cost int;
begin
 if new.kind<>'task' then return new; end if;
 select effort_minutes into cost from app.workflow_occurrences where work_id=new.id;
 if not found then return new; end if;
 if new.assignee is distinct from old.assignee or new.state='complete' then
  perform pg_advisory_xact_lock(hashtextextended(new.agency_id::text,14));
  if not app.ready_for_work(new) then raise exception 'Scope or dependencies unavailable'; end if;
  if new.assignee is distinct from old.assignee and
    coalesce(app.free_minutes(new.agency_id,new.assignee,new.due_on,new.details->>'skills',new.id),0)<cost
    then raise exception 'Skills or capacity unavailable'; end if;
 end if;
 return new;
end $$;
create trigger check_work before update on public.op_work for each row execute function app.check_assignment();
revoke all on function app.check_assignment(),app.ready_for_work(public.op_work),app.free_minutes(uuid,uuid,date,text,uuid) from public,anon,authenticated,service_role;

-- A delivery is counted only through the purchased workflow and its independent QA chain.
create function app.delivery(a uuid,p uuid) returns table(task uuid,title text,due date,quantity int,verified date,accepted boolean,proof uuid)
language sql stable set search_path='' as $$
 select w.id,w.title,w.due_on,(w.details->>'qty')::int,
 (select min((q.created_at at time zone g.time_zone)::date) from public.op_work e join public.op_work q on q.parent_id=e.id
 where e.parent_id=w.id and e.kind='evidence' and e.file_id is not null and q.kind='qa' and q.state='approved'
 and q.created_by<>e.created_by and w.state='approved'),exists(select from app.acceptance where work_id=w.id),(select file_id from app.shared_proofs where work_id=w.id)
 from app.workflow_occurrences o join public.op_work w on w.id=o.work_id join public.agencies g on g.id=w.agency_id
 join app.project_workflows f on f.id=o.workflow_id join public.op_contracts c on c.id=f.contract_id
 where o.agency_id=a and o.project_id=p and w.details->>'deliverable' is not null
 and not exists(select from public.op_contracts n where n.project_id=p and n.effective_on>c.effective_on and n.effective_on<=w.due_on)
$$;
revoke all on function app.delivery(uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_command(a uuid,p uuid,cmd text,d jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); r text; today date; curr text; result jsonb:='{}'; member uuid; boss uuid;
 target uuid:=(d->>'id')::uuid; chosen date:=(d->>'day')::date; work public.op_work; occ record;
 n int:=0; day_on date; workid uuid; cycle text; src uuid; ref uuid; contract uuid;
 inv public.op_invoices; dept boolean; fin boolean; customer boolean; grow boolean;
begin
 if actor is null or app.onboarding_allowed(a,'projects') is not true or jsonb_typeof(d) is distinct from 'object'
 or length(d::text)>24000 then raise exception 'Access denied'; end if;
 select (now() at time zone g.time_zone)::date,g.currency into strict today,curr from public.agencies g
 join public.op_projects pr on pr.agency_id=g.id where g.id=a and g.status='Active' and pr.id=p and pr.status='active';
 if cmd is distinct from 'view' then
  perform from public.op_projects where agency_id=a and id=p and status='active' for update;
  if not found then raise exception 'Project unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text,14));
 end if;
 r:=coalesce(app.op_role(a,p),'');
 if d->>'client' is not null then
  if not exists(select from public.op_projects where id=p and client_id=(d->>'client')::uuid) then raise exception 'Access denied'; end if;
  r:='';
 end if;
 customer:=coalesce(app.op_client(a,p),false) and r='';
 if not customer and r='' then raise exception 'Access denied'; end if;
 dept:=r in ('super_admin','cod','project_manager','account_manager');
 fin:=not customer and app.onboarding_allowed(a,'finance') and app.op_finance(a,p);
 grow:=r in ('super_admin','account_manager') and app.onboarding_allowed(a,'research') and app.onboarding_allowed(a,'catalogue');
 select id into contract from public.op_contracts where project_id=p and effective_on<=today and coalesce(ends_on,today)>=today order by effective_on desc limit 1;
 if cmd='view' then
  result:=jsonb_build_object('today',today,'role',r,'finance',fin,'growth',grow,'currency',curr,
   'clientAdmin',customer and app.op_client_admin(a,p),'reports',app.onboarding_allowed(a,'reports'));
  if dept or customer then
   result:=result||jsonb_build_object('delivery',coalesce((select jsonb_agg(to_jsonb(t)||case when r='super_admin' then jsonb_build_object('candidate',
     (select e.file_id from public.op_work e join public.op_work q on q.parent_id=e.id
      where e.parent_id=t.task and e.kind='evidence' and q.kind='qa' and q.state='approved' and e.created_by<>q.created_by limit 1))
     else '{}'::jsonb end order by due) from app.delivery(a,p) t
    where not customer or verified is not null),'[]'));
  end if;
  if r<>'' then
   result:=result||jsonb_build_object('work',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'title',w.title,
    'kind',w.kind,'state',w.state,'due',w.due_on,'owner',w.assignee,'effort',o.effort_minutes,'skills',w.details->>'skills',
    'ready',app.ready_for_work(w),'frequency',o.frequency) order by w.due_on,w.id)
    from public.op_work w left join app.workflow_occurrences o on o.work_id=w.id where w.project_id=p
    and (dept or r='qa_exec' or w.assignee=actor) and w.kind in ('task','dependency','backlog')),'[]'));
  end if;
  if r<>'' then
   result:=result||jsonb_build_object('staff',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'user',e.user_id,
     'name',e.name,'department',e.department,'manager',s.reports_to,'skills',s.skills,'minutes',s.minutes,'days',s.weekdays,
     'free',app.free_minutes(a,e.user_id,coalesce(chosen,today),null,null)))
    from public.employee_directory e join public.op_team t on t.agency_id=a and t.user_id=e.user_id and t.project_id=p and t.active
    join public.agency_memberships m on m.agency_id=a and m.user_id=t.user_id and m.status='active'
    left join app.staff_plan s on s.agency_id=a and s.employee_id=e.id
    where e.agency_id=a and (r in ('super_admin','cod') or e.user_id=actor)),'[]'));
  end if;
  if grow then
   result:=result||jsonb_build_object('catalogue',(select jsonb_agg(distinct service) from app.service_versions where agency_id=a),
    'purchased',(select jsonb_agg(service) from app.project_workflows where project_id=p and contract_id=contract),
    'pipeline',(select jsonb_agg(to_jsonb(g)||jsonb_build_object('finding',b.finding,'source',b.source_url,'observed',b.observed_at))
     from app.opportunities g join app.observations b on b.id=g.observation_id where g.project_id=p));
  end if;
  if (fin or customer) and app.onboarding_allowed(a,'finance') then
   result:=result||jsonb_build_object('invoices',(select jsonb_agg(to_jsonb(i)||jsonb_build_object('balance',b.outstanding_minor,'collected',b.received_minor))
    from public.op_invoices i left join public.op_balances b on b.id=i.id where i.project_id=p and (fin or i.state='historical')));
  end if;
  if fin then
   result:=result||jsonb_build_object('expected',(select sum(s.base_minor) from public.op_schedules s where s.contract_id=contract),'fee',(select terms->>'fee' from public.op_contracts where id=contract and terms->>'model'<>'defer'),
    'pending',(select jsonb_agg(jsonb_build_object('id',id,'reference',reference,'cash',cash_minor,'tds',tds_minor,
      'file',file_id,'canVerify',submitted_by<>actor,'invoice',invoice_id)) from public.op_payments where project_id=p and verified_at is null));
  end if;
  return result;
 elsif cmd='plan' and r='super_admin' then
  boss:=nullif(d->>'manager','')::uuid;
  if not exists(select from public.employee_directory e join public.op_team t on t.user_id=e.user_id and t.agency_id=e.agency_id
    where e.id=target and e.agency_id=a and t.project_id=p and t.active)
    or exists(with recursive managers(id) as (select boss union select s.reports_to from app.staff_plan s join managers m on m.id=s.employee_id where s.agency_id=a)
      select from managers where id=target) then raise exception 'Invalid employee or reporting loop'; end if;
  insert into app.staff_plan values(a,target,boss,regexp_split_to_array(lower(trim(d->>'skills')),'\s*,\s*'),
   (d->>'minutes')::int,string_to_array(d->>'days',',')::int[])
   on conflict(agency_id,employee_id) do update set reports_to=excluded.reports_to,skills=excluded.skills,minutes=excluded.minutes,weekdays=excluded.weekdays;
 elsif cmd='capacity' and r='super_admin' then
  insert into app.employee_capacity select a,target,chosen,s.skills,(d->>'minutes')::int from app.staff_plan s where s.agency_id=a and s.employee_id=target
   on conflict(agency_id,employee_id,work_day) do update set available_minutes=excluded.available_minutes,skills=excluded.skills;
  if not found then raise exception 'Set working hours first'; end if;
 elsif cmd='allocate' and r='super_admin' then
  for work in select w.* from public.op_work w where w.project_id=p and w.kind='task' and w.assignee is null and w.state='open'
   and app.ready_for_work(w) order by w.due_on,w.id loop
   select t.user_id into member from public.op_team t join public.agency_memberships m using(agency_id,user_id)
    join public.account_profiles u using(user_id)
    where t.agency_id=a and t.project_id=p and t.active and u.active and m.status='active'
    and app.free_minutes(a,t.user_id,work.due_on,work.details->>'skills',work.id)>=(work.details->>'minutes')::int
    order by app.free_minutes(a,t.user_id,work.due_on,null,work.id) desc,t.user_id limit 1;
   if member is not null then perform public.assign_reviewed_task(a,p,work.id,member,null); n:=n+1; end if;
  end loop;
 elsif cmd='repeat' and r='super_admin' then
  if chosen is null or chosen>today+366 or chosen<today then raise exception 'Invalid horizon'; end if;
  for occ in select o.*,w.title,w.details,c.ends_on,c.id as cid from app.workflow_occurrences o join public.op_work w on w.id=o.work_id
   join app.project_workflows f on f.id=o.workflow_id join public.op_contracts c on c.id=f.contract_id
   where o.project_id=p and o.occurrence_key=c.id::text and o.frequency in ('daily','weekly','monthly','quarterly','event')
    and ((target is null and o.frequency<>'event') or (target=o.work_id and o.frequency='event' and length(trim(d->>'event'))>0))
   order by o.task_key loop
   for i in 1..3660 loop
    day_on:=case occ.frequency when 'daily' then occ.scheduled_on+i when 'weekly' then occ.scheduled_on+7*i
     when 'event' then chosen else (occ.scheduled_on+make_interval(months=>i*case when occ.frequency='quarterly' then 3 else 1 end))::date end;
    exit when day_on>chosen or day_on>occ.ends_on or day_on<=occ.scheduled_on or exists(select from public.op_contracts where project_id=p and effective_on> (select effective_on from public.op_contracts where id=occ.cid) and effective_on<=day_on);
    cycle:=occ.cid::text||':'||case when occ.frequency='event' then 'event:'||trim(d->>'event') else occ.frequency||':'||i end;
    if day_on>=today and not exists(select from app.workflow_occurrences where project_id=p and task_key=occ.task_key and occurrence_key=cycle) then
     workid:=app.work_command(a,p,'work',jsonb_build_object('kind','task','title',occ.title,'due_on',day_on,'details',occ.details||jsonb_build_object('due',day_on)),r);
     insert into app.workflow_occurrences values(a,p,occ.workflow_id,occ.task_key,cycle,occ.frequency,day_on,workid,occ.effort_minutes);
     n:=n+1;
    end if;
    exit when occ.frequency='event';
   end loop;
  end loop;
 elsif cmd='share' and r='super_admin' and app.onboarding_allowed(a,'reports') then
  insert into app.shared_proofs(agency_id,project_id,file_id,work_id,shared_by)
   select a,p,e.file_id,target,actor from app.delivery(a,p) t join public.op_work e on e.parent_id=t.task
    join public.op_work q on q.parent_id=e.id where t.task=target and t.verified is not null and e.kind='evidence'
    and q.kind='qa' and q.state='approved' and q.created_by<>e.created_by and e.file_id=(d->>'file')::uuid;
  if not found then raise exception 'Verified proof required'; end if;
 elsif cmd='accept' and customer and app.op_client_admin(a,p) and exists(select from app.delivery(a,p) where task=target and verified is not null) then
  insert into app.acceptance(agency_id,project_id,work_id,actor) values(a,p,target,actor);

 elsif cmd='report' and r='super_admin' and app.onboarding_allowed(a,'reports') then
  if (d->>'from')::date>(d->>'to')::date or d->>'to' is null then raise exception 'Invalid period'; end if;
  select jsonb_build_object('through',d->>'to','delivery',jsonb_agg(jsonb_build_object('title',title,'quantity',quantity,'verified',verified)))
    into result from app.delivery(a,p) where verified between (d->>'from')::date and (d->>'to')::date;
  if jsonb_typeof(result->'delivery') is distinct from 'array' then raise exception 'No verified work'; end if;
  target:=app.work_command(a,p,'work',jsonb_build_object('kind','report','period_start',d->>'from','title','Verified delivery through '||(d->>'to'),
    'publish',true,'details',result),r);
 elsif cmd='identify' and grow then
  select f.id into src from app.project_workflows f join app.workflow_occurrences o on o.workflow_id=f.id
   join app.delivery(a,p) t on t.task=o.work_id and t.verified is not null where f.project_id=p and f.contract_id=contract and t.task=target;
  if src is null or coalesce((d->>'revenue')::bigint,0) not between 1 and 1000000000000 or coalesce((d->>'cost')::bigint,-1) not between 0 and 1000000000000
   or nullif(trim(d->>'scope'),'') is null or d->>'minutes' is null or chosen>today or not exists(select from app.service_versions where agency_id=a and service=d->>'service')
   then raise exception 'Verified performance and catalogue required'; end if;
  insert into app.observations(agency_id,project_id,kind,metric,finding,observed_at,source_url)
   values(a,p,'research','Performance',d->>'finding',chosen,d->>'source') returning id into ref;
  insert into app.opportunities(agency_id,project_id,workflow_id,observation_id,proposed_scope,currency,monthly_increment_minor,monthly_cost_minor,target_service,demand_minutes)
   values(a,p,src,ref,d->>'scope',curr,(d->>'revenue')::bigint,(d->>'cost')::bigint,d->>'service',(d->>'minutes')::int)
   returning id into target;
 elsif cmd='stage' and grow then
  update app.opportunities g set state=d->>'stage',pitch=d->>'pitch' where g.project_id=p and g.id=target and g.state=d->>'previous'
   and (d->>'stage' in ('hold','lost') or
    (g.state,d->>'stage') in (('identified','review'),('review','ready'),('ready','pitched'),('pitched','negotiation'),
     ('negotiation','won'),('hold','review')) or (g.state=d->>'stage' and g.state<>'won'))
   and g.state not in ('won','lost') and (d->>'stage' in ('review','hold','lost','identified') or
    (nullif(trim(d->>'pitch'),'') is not null and g.monthly_increment_minor is not null and g.monthly_cost_minor is not null
     and exists(select from app.project_workflows where id=g.workflow_id and contract_id=contract)
     and g.demand_minutes<=(select sum(greatest(0,app.free_minutes(a,t.user_id,today,g.target_service,null)))
       from public.op_team t join public.agency_memberships m using(agency_id,user_id) join public.account_profiles u using(user_id)
       where t.project_id=p and t.active and m.status='active' and u.active)));
  if not found then raise exception 'Check scope, capacity, pitch or stage'; end if;
 elsif cmd='drafts' and fin then
  n:=app.billing_check(p);
 elsif cmd='issue' and fin and r='finance_lead' then
  select i.* into strict inv from public.op_invoices i join public.op_schedules s on s.id=i.schedule_id
   join public.op_contracts c on c.id=s.contract_id where i.project_id=p and i.id=target and i.state='draft'
   and s.bill_on<=today and not exists(select from public.op_contracts x where x.project_id=p and x.effective_on>c.effective_on and x.effective_on<=s.service_on)
   and not exists(select from public.op_gates g join public.op_work w on w.id=g.dependency_id where g.schedule_id=s.id and w.state<>'complete')
   and (s.phase not in ('post','milestone') or (exists(select from app.delivery(a,p) where due between c.effective_on and today)
    and not exists(select from app.delivery(a,p) where due between c.effective_on and greatest(s.bill_on,today) and (verified is null or not accepted))))
   for update of i;
  ref:=(d->>'file')::uuid;
  perform app.require_file(a,p,ref,'invoice');
  if not exists(select from public.op_files f join storage.objects o on o.name=f.object_key and o.bucket_id='sutram-operations'
    where f.id=ref and (not (to_jsonb(o) ? 'metadata') or to_jsonb(o)#>>'{metadata,mimetype}'='application/pdf')) then
    raise exception 'A private PDF is required'; end if;
  if exists(select from public.op_invoices where file_id=ref) then raise exception 'PDF already linked'; end if;
  update public.op_invoices set external_no='INV-'||upper(replace(id::text,'-','')),state='historical',file_id=ref where id=target;
 else raise exception 'Access denied'; end if;
 insert into public.op_audit(agency_id,project_id,actor,entity,record_id,action,snapshot)
 values(a,p,actor,'workspace',coalesce(target,p),cmd,d||jsonb_build_object('count',n));
 return jsonb_build_object('count',n,'id',target);
end $$;
revoke all on function public.workspace_command(uuid,uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.workspace_command(uuid,uuid,text,jsonb) to authenticated;
commit;
