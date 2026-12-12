-- Staging-only synthetic fixtures. Run inside a transaction with ON_ERROR_STOP.
-- No users, client records, reservations or grants survive the savepoint.
savepoint sutram_validation;
do $gate$
begin
  if (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname like 'op\_%' and relrowsecurity)<>11
    or exists(select from pg_class c where relnamespace='public'::regnamespace and relkind='r' and relname like 'op\_%' and
      (not relrowsecurity or has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
       or not has_table_privilege('authenticated',c.oid,'SELECT')))
    then raise exception 'B01 invalid operational grants or RLS'; end if;
  if exists(select from pg_proc where pronamespace in ('public'::regnamespace,'app'::regnamespace) and prosecdef
      and (not coalesce(proconfig @> array['search_path=""'],false) or has_function_privilege('anon',oid,'EXECUTE')))
    or not has_function_privilege('authenticated','public.op_command(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','app.billing_check(uuid)','EXECUTE')
    or has_function_privilege('authenticated','app.ledger_command(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','app.work_command(uuid,uuid,text,jsonb,text)','EXECUTE')
    or has_table_privilege('authenticated','app.agency_capacity','INSERT,UPDATE,DELETE,SELECT')
    then raise exception 'B02 function or private access'; end if;
  if not exists(select from storage.buckets where id='sutram-operations' and public=false and file_size_limit=26214400)
    or (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'op\_%')<>7
    or not (select relrowsecurity from pg_class where oid='storage.objects'::regclass)
    then raise exception 'B03 private storage'; end if;
end $gate$;
do $checks$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); x uuid:=gen_random_uuid(); y uuid:=gen_random_uuid();
  admin1 uuid:=gen_random_uuid(); admin2 uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid();
  employee uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid(); u uuid;
  p uuid; q uuid; f uuid; k text; denied boolean;
begin
  foreach u in array array[admin1,admin2,owner_id,employee,customer] loop
    insert into auth.users(id,instance_id,aud,role,email,email_confirmed_at)
      values(u,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',u::text||'@fixture.invalid',now());
    insert into public.account_profiles(user_id,name,email) values(u,'Synthetic',u::text||'@fixture.invalid');
  end loop;
  insert into public.agencies(id,name,legal_name,website,country,time_zone,currency,owner_user_id) values
    (a,a::text,'Test','https://'||a::text||'.invalid','IN','Asia/Kolkata','INR',admin1),
    (b,b::text,'Test','https://'||b::text||'.invalid','IN','Asia/Kolkata','INR',admin2);
  insert into public.agency_memberships(agency_id,user_id,role) values
    (a,admin1,'super_admin'),(b,admin2,'super_admin'),(a,employee,'seo_exec');
  insert into public.platform_owners(user_id) values(owner_id);
  insert into public.clients(id,agency_id,name) values(x,a,'Synthetic first');
  insert into public.client_memberships(agency_id,client_id,user_id,role) values(a,x,customer,'client_admin');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin1::text,true);
  if auth.uid() is distinct from admin1 then raise exception 'B04 identity'; end if;
  denied:=false;
  begin perform public.configure_capacity(a,true,2,null);
  exception when raise_exception then denied:=sqlerrm='Product Owner required'; end;
  if not denied then raise exception 'B05 owner access'; end if;
  denied:=false;
  begin insert into public.clients(agency_id,name) values(a,'Extra');
  exception when raise_exception then denied:=sqlerrm='Active client limit reached'; end;
  if not denied then raise exception 'B06 trial capacity'; end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.configure_capacity(a,true,2,null);
  perform set_config('request.jwt.claim.sub',admin1::text,true);
  insert into public.clients(agency_id,name) values(a,'Second') returning id into y;
  insert into public.clients(agency_id,name) values(a,'Third');
  denied:=false;
  begin insert into public.clients(agency_id,name) values(a,'Fourth');
  exception when raise_exception then denied:=sqlerrm='Active client limit reached'; end;
  if not denied then raise exception 'B07 pilot capacity'; end if;
  p:=public.op_command(a,null,'project',jsonb_build_object('client_id',x,'name','First','status','active'));
  q:=public.op_command(a,null,'project',jsonb_build_object('client_id',y,'name','Second','status','active'));
  denied:=false;
  begin perform public.op_command(a,null,'project',jsonb_build_object('client_id',y,'name','Third','status','active'));
  exception when raise_exception then denied:=sqlerrm='Active project limit reached'; end;
  if not denied then raise exception 'B08 independent project cap'; end if;
  perform public.op_command(a,p,'assign',jsonb_build_object('user_id',employee,'assignment','Test'));
  f:=public.op_command(a,p,'reserve','{"category":"contract"}');
  select object_key into strict k from public.op_files where id=f;
  if app.object_access(k,true) is not true or app.object_access(k,false) is not true then raise exception 'B09 authorized file'; end if;
  perform public.op_command(a,p,'work','{"kind":"report","title":"Test","period_start":"2026-01-01","publish":true}');
  perform public.op_command(a,p,'work','{"kind":"report","title":"Draft","period_start":"2026-01-01"}');
  perform set_config('request.jwt.claim.sub',admin2::text,true);
  if exists(select from public.op_projects where agency_id=a) or exists(select from public.op_work where agency_id=a)
    or exists(select from public.op_audit where agency_id=a) or app.object_access(k,false)
    then raise exception 'B10 agency read'; end if;
  denied:=false;
  begin perform public.op_command(a,p,'status','{"status":"hold"}');
  exception when raise_exception then denied:=sqlerrm='Access denied'; end;
  if not denied then raise exception 'B11 agency mutation'; end if;
  perform set_config('request.jwt.claim.sub',customer::text,true);
  if (select count(*) from public.op_projects where id in (p,q))<>1 or not exists(select from public.op_projects where id=p)
    or (select count(*) from public.op_work where project_id=p)<>1
    or exists(select from public.op_team where project_id=p) or app.object_access(k,false) or app.object_access(k,true)
    then raise exception 'B12 client isolation'; end if;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if not exists(select from public.op_projects where id=p) or exists(select from public.op_projects where id=q)
    or app.object_access(k,false) or exists(select from public.op_files where id=f)
    then raise exception 'B13 assigned employee'; end if;
  denied:=false;
  begin perform public.op_command(a,q,'work','{"kind":"task","title":"Denied"}');
  exception when raise_exception then denied:=sqlerrm='Access denied'; end;
  if not denied then raise exception 'B14 unassigned project mutation'; end if;
  perform set_config('request.jwt.claim.sub',admin1::text,true);
  perform public.op_command(a,p,'assign',jsonb_build_object('user_id',employee,'assignment','Test','active',false));
  perform set_config('request.jwt.claim.sub',employee::text,true);
  if exists(select from public.op_projects where id=p) then raise exception 'B15 revoked team'; end if;
  reset role;
  update public.account_profiles set active=false where user_id=admin1;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin1::text,true);
  if exists(select from public.op_projects where agency_id=a) or app.object_access(k,false) then raise exception 'B16 disabled read'; end if;
  denied:=false;
  begin perform public.op_command(a,p,'status','{"status":"hold"}');
  exception when raise_exception then denied:=sqlerrm='Access denied'; end;
  if not denied then raise exception 'B17 disabled mutation'; end if;
  reset role;
end $checks$;
rollback to savepoint sutram_validation;
release savepoint sutram_validation;
