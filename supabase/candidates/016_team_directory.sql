-- Local candidate only. Apply separately after backup, role checks and approval.
begin;
alter table public.employee_directory
 add column manager_key text,
 add column service_groups text[] not null default '{}',
 add constraint directory_manager_same_agency foreign key(agency_id,manager_key)
   references public.employee_directory(agency_id,source_key) deferrable initially deferred,
 add constraint directory_groups_limit check(cardinality(service_groups)<=100);
create function app.validate_reporting_graph() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.agencies where id=new.agency_id for update;
 if exists(
  with recursive chain(k) as (
    select new.manager_key
    union
    select d.manager_key from public.employee_directory d join chain on chain.k=d.source_key
      where d.agency_id=new.agency_id and d.manager_key is not null
  ) select 1 from chain where k=new.source_key
 ) then raise exception 'Reporting hierarchy cycle'; end if;
 return null;
end $$;
revoke all on function app.validate_reporting_graph() from public,anon,authenticated,service_role;
create constraint trigger check_reporting_graph after insert or update on public.employee_directory
 deferrable initially deferred for each row when (new.manager_key is not null)
 execute function app.validate_reporting_graph();
-- Capacity and scheduling take the same agency lock as workspace_command.
create function public.team_leave(a uuid, employee uuid, first_day date, last_day date, fraction text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s app.staff_plan; member uuid; day_on date; minutes_left integer; collisions jsonb:='[]'; n integer:=0;
begin
 if app.is_agency_super_admin(a) is not true or app.onboarding_allowed(a,'projects') is not true
 or fraction is null or fraction not in ('half','full') or first_day is null or last_day is null
 or last_day-first_day not between 0 and 365 then raise exception 'Invalid leave request';end if;
 perform pg_advisory_xact_lock(hashtextextended(a::text,14));
 select * into strict s from app.staff_plan where agency_id=a and employee_id=employee;
 select user_id into strict member from public.employee_directory where id=employee and agency_id=a and user_id is not null;
 for day_on in select first_day+i from generate_series(0,last_day-first_day) i loop
   if extract(isodow from day_on)::int=any(s.weekdays) then
     minutes_left:=case when fraction='half' then s.minutes/2 else 0 end;
     insert into app.employee_capacity as prev(agency_id,employee_id,work_day,skills,available_minutes)
       values(a,employee,day_on,s.skills,minutes_left)
       on conflict(agency_id,employee_id,work_day) do update
       set available_minutes=least(prev.available_minutes,excluded.available_minutes);
     n:=n+1;
     if app.free_minutes(a,member,day_on,null,null)<0 then collisions:=collisions||jsonb_build_array(day_on);end if;
   end if;
 end loop;
 if n=0 then raise exception 'No scheduled weekdays in this range';end if;
 insert into public.op_audit(agency_id,actor,entity,record_id,action,snapshot)
 values(a,auth.uid(),'capacity',employee,'LEAVE',jsonb_build_object('first',first_day,'last',last_day,'fraction',fraction));
 return jsonb_build_object('days',n,'conflicts',collisions);
end $$;
revoke all on function public.team_leave(uuid,uuid,date,date,text) from public,anon,service_role;
grant execute on function public.team_leave(uuid,uuid,date,date,text) to authenticated;
grant update (manager_key, service_groups) on public.employee_directory to service_role;
commit;
