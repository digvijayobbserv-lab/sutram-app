begin;
-- Fail on a bucket-name collision. Never silently adopt an existing bucket.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sutram-operations','sutram-operations',false,26214400,array['application/pdf','image/jpeg','image/png']);
create function app.op_client_admin(a uuid,p uuid) returns boolean language sql stable security definer set search_path='' as $$
  select app.op_client(a,p) and exists(select from public.client_memberships m
    join public.op_projects pr on pr.client_id=m.client_id and pr.agency_id=m.agency_id
    where pr.id=p and m.agency_id=a and m.user_id=auth.uid() and m.status='active' and m.role='client_admin')
$$;
create function app.file_access(f public.op_files,writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select case when writing and f.uploader<>auth.uid() then false
    when app.op_finance(f.agency_id,f.project_id) and f.category<>'evidence' then true
    when f.category='evidence' then app.op_role(f.agency_id,f.project_id) is not null
      and (f.uploader=auth.uid() or app.op_role(f.agency_id,f.project_id) in ('super_admin','qa_exec','project_manager','account_manager'))
    when f.category='receipt' then f.uploader=auth.uid() and app.op_client_admin(f.agency_id,f.project_id)
    when f.category='invoice' and not writing then app.op_client(f.agency_id,f.project_id)
      and exists(select from public.op_invoices i where i.file_id=f.id and i.state='historical')
    else false end
$$;
create function app.object_access(k text,writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.op_files f where f.object_key=k and app.file_access(f,writing))
$$;
revoke all on function app.file_access(public.op_files,boolean),app.object_access(text,boolean),
  app.op_client_admin(uuid,uuid) from public,anon,service_role;
grant execute on function app.file_access(public.op_files,boolean),app.object_access(text,boolean),
  app.op_client_admin(uuid,uuid) to authenticated;
create policy op_file_read on public.op_files for select to authenticated using(app.file_access(op_files,false));
create policy op_download on storage.objects for select to authenticated
 using(bucket_id='sutram-operations' and app.object_access(name,false));
create policy op_upload on storage.objects for insert to authenticated
 with check(bucket_id='sutram-operations' and app.object_access(name,true));
-- Existing permissive policies cannot broaden this bucket. Other buckets are unaffected.
create policy op_read_guard on storage.objects as restrictive for select to authenticated
 using(bucket_id<>'sutram-operations' or app.object_access(name,false));
create policy op_write_guard on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'sutram-operations' or app.object_access(name,true));
create policy op_anon_guard on storage.objects as restrictive for all to anon
 using(bucket_id<>'sutram-operations') with check(bucket_id<>'sutram-operations');
create policy op_immutable on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'sutram-operations') with check(bucket_id<>'sutram-operations');
create policy op_no_delete on storage.objects as restrictive for delete to authenticated using(bucket_id<>'sutram-operations');

create function app.require_file(a uuid,p uuid,file uuid,category_name text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.op_files f join storage.objects o on o.name=f.object_key and o.bucket_id='sutram-operations'
    where f.id=file and f.agency_id=a and f.project_id=p and f.category=category_name and app.file_access(f,false)) then
    raise exception 'A matching private upload is required';
  end if;
end $$;
revoke all on function app.require_file(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
commit;
