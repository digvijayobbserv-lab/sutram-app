-- Local candidate after 011. Current assignee is the optimistic concurrency token.
begin;
create function public.assign_reviewed_task(a uuid,p uuid,task uuid,member uuid,previous uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if member is null or member is not distinct from previous
     or app.is_agency_super_admin(a) is not true or not app.onboarding_allowed(a,'projects')
    then raise exception 'Assignment unavailable'; end if;

  -- Serialize with op_command and pilot_request, then lock authorization rows.
  perform from public.op_projects where agency_id=a and id=p and status='active' for update;
  if not found then raise exception 'Assignment unavailable'; end if;
  perform from public.agencies g
    join app.onboarding_access o on o.agency_id=g.id
    join public.agency_memberships m on m.agency_id=g.id
    join public.account_profiles u on u.user_id=m.user_id
    where g.id=a and g.status='Active' and o.enabled and 'projects'=any(o.modules)
      and (g.plan<>'Trial' or o.until_date is null or o.until_date>=(now() at time zone g.time_zone)::date)
      and u.active and m.user_id=auth.uid() and m.status='active' and m.role='super_admin'
    for share of g,o,m,u;
  if not found then raise exception 'Assignment unavailable'; end if;
  perform from public.op_team t
    join public.agency_memberships m on m.agency_id=t.agency_id and m.user_id=t.user_id
    join public.account_profiles u on u.user_id=m.user_id
    where t.agency_id=a and t.project_id=p and t.user_id=member
      and t.active and m.status='active' and u.active
    for share of t,m,u;
  if not found then raise exception 'Assignment unavailable'; end if;

  -- The existing op_journal trigger records old/new values and the authenticated actor.
  update public.op_work set assignee=member
    where agency_id=a and project_id=p and id=task and kind='task' and state in ('open','rework')
      and assignee is not distinct from previous;
  if not found then raise exception 'Task changed or unavailable'; end if;
  return task;
end $$;
revoke all on function public.assign_reviewed_task(uuid,uuid,uuid,uuid,uuid) from public,anon,service_role;
grant execute on function public.assign_reviewed_task(uuid,uuid,uuid,uuid,uuid) to authenticated;
commit;
