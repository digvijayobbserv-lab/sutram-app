begin;
-- Membership flags can only describe the principal that authenticated this request.
create function public.my_workspaces() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(o.agency_id::text,jsonb_build_object(
      'modules',o.modules,'until',o.until_date,
      'designation',(select d.designation from public.employee_directory d
        where d.agency_id=o.agency_id and d.user_id=auth.uid()))),'{}'::jsonb)
    from app.onboarding_access o
    where app.onboarding_allowed(o.agency_id,'projects')
      and (app.is_agency_member(o.agency_id) or exists(
        select from public.client_memberships c where c.agency_id=o.agency_id and c.user_id=auth.uid()
          and app.is_client_member(c.agency_id,c.client_id)))
$$;

-- Keep pricing and payments separate. The existing owner command validates capacity and journals settings.
create function public.set_agency_subscription(a uuid,d jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare chosen text:=d->>'plan'; result jsonb;
begin
  if app.is_platform_owner() is not true or not exists(select from public.account_profiles where user_id=auth.uid() and active)
    then raise exception 'Product Owner required'; end if;
  if chosen is null or chosen not in ('Trial','Starter','Growth','Scale','Enterprise')
    or (chosen<>'Trial' and (d->>'paid' is null or (d->>'pilot')::boolean))
    then raise exception 'Choose a valid plan and capacity'; end if;
  perform from public.agencies where id=a for update;
  if not found then raise exception 'Agency unavailable'; end if;
  update public.agencies set plan=chosen,updated_at=now() where id=a;
  result:=public.pilot_request(a,null,'configure',d);
  insert into public.platform_subscriptions(agency_id,plan,status,currency)
    select id,chosen,case when status='Suspended' then 'suspended' when chosen='Trial' then 'trialing' else 'active' end,currency
    from public.agencies where id=a
    on conflict(agency_id) do update set plan=excluded.plan,status=excluded.status,updated_at=now();
  return result;
end $$;
revoke all on function public.my_workspaces(),public.set_agency_subscription(uuid,jsonb) from public,anon,service_role;
grant execute on function public.my_workspaces(),public.set_agency_subscription(uuid,jsonb) to authenticated;

-- Additional read restrictions for enrolled agencies only. Existing project, client and file policies still apply.
create function app.workspace_read(a uuid,feature text) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select from app.onboarding_access o where o.agency_id=a)
    or (app.onboarding_allowed(a,'projects') and app.onboarding_allowed(a,feature))
$$;
revoke all on function app.workspace_read(uuid,text) from public,anon,service_role;
grant execute on function app.workspace_read(uuid,text) to authenticated;
do $policies$
declare rel text; feature text;
begin
  foreach rel in array array['op_projects','op_team','op_work','op_files','op_audit','op_contracts','op_schedules','op_gates','op_invoices','op_payments','op_outbox'] loop
    feature:=case when rel in ('op_schedules','op_gates','op_invoices','op_payments','op_outbox') then 'finance' else 'projects' end;
    execute format('create policy workspace_enabled on public.%I as restrictive for select to authenticated using (app.workspace_read(agency_id,%L))',rel,feature);
  end loop;
end $policies$;
create policy workspace_reports on public.op_work as restrictive for select to authenticated
 using(kind<>'report' or app.workspace_read(agency_id,'reports'));
create function app.workspace_object(k text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.op_files f where f.object_key=k and (app.file_access(f,false) or app.file_access(f,true)) and app.workspace_read(f.agency_id,
    case when f.category in ('invoice','receipt') then 'finance' else 'projects' end))
$$;
revoke all on function app.workspace_object(text) from public,anon,service_role;
grant execute on function app.workspace_object(text) to authenticated;
create policy workspace_download on storage.objects as restrictive for select to authenticated
 using(bucket_id<>'sutram-operations' or app.workspace_object(name));
create policy workspace_upload on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'sutram-operations' or app.workspace_object(name));
commit;
