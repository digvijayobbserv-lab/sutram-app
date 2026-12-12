begin;
-- Private helpers run only inside the checked command. Never accept caller-supplied actors.
create function app.work_command(a uuid,p uuid,cmd text,d jsonb,r text) returns uuid
language plpgsql set search_path='' as $$
declare
  actor uuid:=auth.uid(); k text:=d->>'kind'; parent uuid:=(d->>'parent_id')::uuid;
  assigned uuid:=(d->>'assignee')::uuid; f uuid:=(d->>'file_id')::uuid;
  manager boolean:=r in ('super_admin','project_manager','account_manager');
  w public.op_work; result uuid; next_state text:='open';
begin
  if cmd='complete' then
    select * into strict w from public.op_work where agency_id=a and project_id=p and id=(d->>'id')::uuid for update;
    if w.kind not in ('dependency','backlog') or w.state<>'open' or
      (not manager and (w.kind='dependency' or w.assignee is distinct from actor)) then
      raise exception 'Completion not permitted';
    end if;
    update public.op_work set state='complete' where id=w.id;
    return w.id;
  end if;
  if assigned is not null and not exists(select from public.op_team t join public.agency_memberships m
    on t.agency_id=m.agency_id and t.user_id=m.user_id join public.account_profiles u on u.user_id=t.user_id
    where t.agency_id=a and t.project_id=p and t.user_id=assigned and t.active and m.status='active' and u.active)
    then raise exception 'Active project assignment required'; end if;
  if parent is not null then
    select * into strict w from public.op_work where agency_id=a and project_id=p and id=parent for update;
  end if;
  if f is not null then perform app.require_file(a,p,f,'evidence'); end if;
  if k='evidence' then
    if w.kind is distinct from 'task' or w.assignee is distinct from actor or w.state not in ('open','rework') or f is null
      then raise exception 'An assigned open task and evidence are required'; end if;
    assigned:=actor;
    update public.op_work set state='complete' where id=parent;
  elsif k='qa' then
    if r not in ('qa_exec','super_admin') or w.kind is distinct from 'evidence' or w.created_by=actor
      or coalesce(d->>'decision','') not in ('approved','rework') then raise exception 'Independent QA required'; end if;
    next_state:=d->>'decision'; assigned:=w.assignee;
    update public.op_work set state=next_state where id=w.parent_id and project_id=p and kind='task' and state='complete';
    if not found then raise exception 'No pending task'; end if;
  elsif not manager then raise exception 'Manager required';
  elsif k='report' and d->>'publish'='true' then
    if r<>'super_admin' then raise exception 'Administrator approval required'; end if;
    next_state:='published';
  elsif k in ('weekly_history','monthly_history') and
    (r<>'super_admin' or nullif(trim(d->'details'->>'source'),'') is null) then
    raise exception 'Administrator and verified history source required';
  end if;
  insert into public.op_work(agency_id,project_id,kind,title,period_start,due_on,assignee,parent_id,file_id,state,details,created_by)
    values(a,p,k,d->>'title',(d->>'period_start')::date,(d->>'due_on')::date,assigned,parent,f,next_state,
      coalesce(d->'details','{}'),actor) returning id into result;
  return result;
end $$;

create function app.ledger_command(a uuid,p uuid,cmd text,d jsonb) returns uuid
language plpgsql set search_path='' as $$
declare
  actor uuid:=auth.uid(); f uuid:=(d->>'file_id')::uuid; result uuid; gate uuid;
  date_start date; current_contract uuid; s public.op_schedules; inv public.op_invoices; pay public.op_payments;
  local_day date; unit char(3);
begin
  select (now() at time zone time_zone)::date,currency into strict local_day,unit from public.agencies where id=a;
  if cmd='contract' then
    perform app.require_file(a,p,f,'contract');
    date_start:=(d->>'effective_on')::date;
    select id into current_contract from public.op_contracts where project_id=p order by effective_on desc limit 1;
    if current_contract is distinct from (d->>'supersedes')::uuid or
      exists(select from public.op_contracts where project_id=p and effective_on>=date_start)
      then raise exception 'Append amendments after the latest version'; end if;
    insert into public.op_contracts(agency_id,project_id,file_id,effective_on,ends_on,supersedes,terms)
      values(a,p,f,date_start,(d->>'ends_on')::date,current_contract,d->'terms') returning id into result;
    with changed as (
      update public.op_invoices set state='review' where project_id=p and service_on>=date_start and state='draft'
      returning id
    ) insert into public.op_outbox(agency_id,project_id,invoice_id,event)
      select a,p,id,'finance.review' from changed on conflict do nothing;
  elsif cmd in ('schedule','historical_invoice') then
    date_start:=(d->>'service_on')::date;
    select id into current_contract from public.op_contracts where project_id=p and effective_on<=date_start
      order by effective_on desc limit 1;
    if current_contract is null or current_contract is distinct from (d->>'contract_id')::uuid
      or exists(select from public.op_contracts where id=current_contract and ends_on<date_start)
      then raise exception 'Invalid contract period'; end if;
    insert into public.op_schedules(agency_id,project_id,contract_id,service_on,bill_on,phase,installment,
      base_minor,gst_bps,tds_bps,credit_days,currency)
      values(a,p,current_contract,date_start,(d->>'bill_on')::date,d->>'phase',coalesce((d->>'installment')::integer,1),
        (d->>'base_minor')::bigint,(d->>'gst_bps')::integer,(d->>'tds_bps')::integer,(d->>'credit_days')::integer,unit)
      returning * into s;
    for gate in select value::uuid from jsonb_array_elements_text(d->'dependencies') loop
      if not exists(select from public.op_work where id=gate and project_id=p and agency_id=a and kind='dependency')
        then raise exception 'Invalid contractual dependency'; end if;
      insert into public.op_gates(agency_id,project_id,schedule_id,dependency_id) values(a,p,s.id,gate);
    end loop;
    if cmd='historical_invoice' then
      if not app.is_agency_super_admin(a) or s.bill_on>local_day or d->>'verified' is distinct from 'true'
        then raise exception 'Verified historical invoices only'; end if;
      perform app.require_file(a,p,f,'invoice');
      insert into public.op_invoices(agency_id,project_id,schedule_id,phase,service_on,installment,state,external_no,
        file_id,invoice_on,due_on,currency,base_minor,gst_minor,expected_tds_minor)
        values(a,p,s.id,s.phase,s.service_on,s.installment,'historical',upper(trim(d->>'external_no')),f,
          s.bill_on,s.bill_on+s.credit_days,unit,s.base_minor,(s.base_minor*s.gst_bps+5000)/10000,
          (s.base_minor*s.tds_bps+5000)/10000) returning id into result;
    else
      perform app.billing_check(p);
      result:=s.id;
    end if;
  elsif cmd='payment' then
    perform app.require_file(a,p,f,'receipt');
    select * into strict inv from public.op_invoices where project_id=p and id=(d->>'invoice_id')::uuid and state='historical';
    if (d->>'paid_on')::date>local_day then raise exception 'Invalid payment date'; end if;
    insert into public.op_payments(agency_id,project_id,invoice_id,reference,paid_on,cash_minor,tds_minor,file_id,submitted_by)
      values(a,p,inv.id,upper(trim(d->>'reference')),(d->>'paid_on')::date,(d->>'cash_minor')::bigint,
        (d->>'tds_minor')::bigint,f,actor) returning id into result;
  elsif cmd='verify_payment' then
    select * into strict pay from public.op_payments where project_id=p and id=(d->>'id')::uuid and verified_at is null for update;
    if pay.submitted_by=actor then raise exception 'Independent reconciliation required'; end if;
    select * into strict inv from public.op_invoices where id=pay.invoice_id and state='historical' for update;
    if (select coalesce(sum(cash_minor+tds_minor),0) from public.op_payments where invoice_id=inv.id and verified_at is not null)
      +pay.cash_minor+pay.tds_minor>inv.gross_minor then raise exception 'Payment exceeds outstanding balance'; end if;
    update public.op_payments set verified_at=now(),verified_by=actor where id=pay.id returning id into result;
  else raise exception 'Unsupported ledger operation';
  end if;
  return result;
end $$;
revoke all on function app.work_command(uuid,uuid,text,jsonb,text),app.ledger_command(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;

create function public.op_command(a uuid,p uuid,cmd text,d jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r text; result uuid; category_name text; member uuid;
begin
  if actor is null or jsonb_typeof(d) is distinct from 'object' or pg_column_size(d)>131072 then
    raise exception 'Invalid request';
  end if;
  if cmd='project' and app.is_agency_super_admin(a) then
    insert into public.op_projects(agency_id,client_id,name,status)
      values(a,(d->>'client_id')::uuid,d->>'name',coalesce(d->>'status','draft')) returning id into result;
    return result;
  end if;
  r:=app.op_role(a,p);
  if r is null and not coalesce(app.op_client_admin(a,p) and
    (cmd='payment' or (cmd='reserve' and d->>'category'='receipt')),false) then
    raise exception 'Access denied';
  end if;
  perform from public.op_projects where id=p and agency_id=a for update;
  if not found then raise exception 'Access denied'; end if;
  -- Recheck after the row lock in case an assignment changed while waiting.
  r:=app.op_role(a,p);
  if r is null and not app.op_client_admin(a,p) then raise exception 'Access denied'; end if;
  if cmd='status' and r='super_admin' then
    update public.op_projects set status=d->>'status' where id=p returning id into result;
  elsif cmd='assign' and r='super_admin' then
    member:=(d->>'user_id')::uuid;
    if not exists(select from public.agency_memberships m join public.account_profiles u on m.user_id=u.user_id
      where m.agency_id=a and m.user_id=member and m.status='active' and u.active)
      then raise exception 'Active agency membership required'; end if;
    insert into public.op_team(agency_id,project_id,user_id,assignment,active)
      values(a,p,member,d->>'assignment',coalesce((d->>'active')::boolean,true))
      on conflict(agency_id,project_id,user_id) do update set assignment=excluded.assignment,active=excluded.active
      returning id into result;
  elsif cmd='reserve' then
    category_name:=d->>'category';
    result:=gen_random_uuid();
    insert into public.op_files(id,agency_id,project_id,category,object_key,uploader)
      values(result,a,p,category_name,a::text||'/'||p::text||'/'||category_name||'/'||result::text,actor);
    if not exists(select from public.op_files f where f.id=result and app.file_access(f,true))
      then raise exception 'Upload not allowed'; end if;
  elsif cmd in ('work','complete') and r is not null then
    result:=app.work_command(a,p,cmd,d,r);
  elsif app.op_finance(a,p) or (cmd='payment' and app.op_client_admin(a,p)) then
    result:=app.ledger_command(a,p,cmd,d);
  else raise exception 'Access denied';
  end if;
  return result;
end $$;
revoke all on function public.op_command(uuid,uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.op_command(uuid,uuid,text,jsonb) to authenticated;
commit;
