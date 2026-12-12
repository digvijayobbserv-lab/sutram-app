begin;
create table public.op_contracts (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  file_id uuid not null, effective_on date not null, ends_on date, supersedes uuid,
  terms jsonb not null check(jsonb_typeof(terms)='object'), created_at timestamptz not null default now(),
  check(ends_on is null or ends_on>=effective_on),
  unique(agency_id,project_id,id), unique(project_id,effective_on), unique(supersedes),
  foreign key(agency_id,project_id,file_id) references public.op_files(agency_id,project_id,id),
  foreign key(agency_id,project_id,supersedes) references public.op_contracts(agency_id,project_id,id)
);
create unique index op_contract_root on public.op_contracts(project_id) where supersedes is null;

-- One explicit contractual instalment per row. Money is stored in minor units.
create table public.op_schedules (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  contract_id uuid not null, service_on date not null, bill_on date not null,
  phase text not null check(phase in ('pre','post','setup','milestone','combined')),
  installment integer not null default 1 check(installment>0),
  base_minor bigint not null check(base_minor between 1 and 1000000000000),
  gst_bps integer not null check(gst_bps between 0 and 10000),
  tds_bps integer not null check(tds_bps between 0 and 10000),
  credit_days integer not null check(credit_days between 0 and 3650),
  currency char(3) not null, created_at timestamptz not null default now(),
  unique(agency_id,project_id,id), unique(contract_id,service_on,phase,installment),
  foreign key(agency_id,project_id,contract_id) references public.op_contracts(agency_id,project_id,id)
);
create index op_schedule_due on public.op_schedules(bill_on,project_id);
create table public.op_gates (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  schedule_id uuid not null, dependency_id uuid not null, created_at timestamptz not null default now(),
  unique(schedule_id,dependency_id),
  foreign key(agency_id,project_id,schedule_id) references public.op_schedules(agency_id,project_id,id),
  foreign key(agency_id,project_id,dependency_id) references public.op_work(agency_id,project_id,id)
);
create index op_gate_event on public.op_gates(dependency_id);
create table public.op_invoices (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  schedule_id uuid not null unique, phase text not null, service_on date not null, installment integer not null,
  state text not null check(state in ('draft','review','historical')),
  external_no text check(length(trim(external_no)) between 1 and 100), file_id uuid,
  invoice_on date not null, due_on date not null, currency char(3) not null,
  base_minor bigint not null, gst_minor bigint not null, expected_tds_minor bigint not null,
  gross_minor bigint generated always as (base_minor+gst_minor) stored,
  created_at timestamptz not null default now(),
  check((state='historical')=(external_no is not null and file_id is not null)),
  unique(agency_id,project_id,id), unique(agency_id,external_no),
  unique(project_id,service_on,phase,installment),
  foreign key(agency_id,project_id,schedule_id) references public.op_schedules(agency_id,project_id,id),
  foreign key(agency_id,project_id,file_id) references public.op_files(agency_id,project_id,id)
);
create table public.op_payments (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  invoice_id uuid not null, reference text not null check(length(trim(reference)) between 1 and 120),
  paid_on date not null, cash_minor bigint not null check(cash_minor>=0), tds_minor bigint not null check(tds_minor>=0),
  check(cash_minor+tds_minor>0), file_id uuid not null,
  submitted_by uuid not null, verified_by uuid, verified_at timestamptz,
  created_at timestamptz not null default now(), unique(agency_id,reference),
  foreign key(agency_id,project_id,invoice_id) references public.op_invoices(agency_id,project_id,id),
  foreign key(agency_id,project_id,file_id) references public.op_files(agency_id,project_id,id)
);
create index op_reconciliation on public.op_payments(invoice_id,verified_at);
create table public.op_outbox (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null, project_id uuid not null,
  invoice_id uuid not null, event text not null check(event in ('finance.draft','finance.review')),
  created_at timestamptz not null default now(), unique(invoice_id,event),
  foreign key(agency_id,project_id,invoice_id) references public.op_invoices(agency_id,project_id,id)
);
do $$
declare t text;
begin
  foreach t in array array['op_contracts','op_schedules','op_gates','op_invoices','op_payments','op_outbox'] loop
    perform app.secure_ops(('public.'||t)::regclass);
    execute format('create policy financial_read on public.%I for select to authenticated using(app.op_finance(agency_id,project_id))',t);
  end loop;
end $$;
create policy historical_client on public.op_invoices for select to authenticated using (
  state='historical' and app.op_client(agency_id,project_id));
create policy receipt_client on public.op_payments for select to authenticated using (
  (verified_at is not null or submitted_by=auth.uid()) and app.op_client(agency_id,project_id));
create view public.op_balances with (security_invoker=true) as
select i.id,i.agency_id,i.project_id,i.external_no,i.currency,i.due_on,i.gross_minor,
  coalesce(sum(p.cash_minor),0) as received_minor,coalesce(sum(p.tds_minor),0) as withheld_minor,
  i.gross_minor-coalesce(sum(p.cash_minor+p.tds_minor),0) as outstanding_minor
from public.op_invoices i left join public.op_payments p on p.invoice_id=i.id and p.verified_at is not null
where i.state='historical' group by i.id;
revoke all on public.op_balances from public,anon,authenticated,service_role;
grant select on public.op_balances to authenticated;

-- Only the database worker evaluates due dates. No network calls or issuance.
create function app.billing_check(target uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer:=0; candidate uuid;
begin
  if target is null then
    -- Avoid waiting on an agency with an in-flight change. The next sweep retries skipped projects.
    for candidate in
      select p.id from public.op_projects p where p.status='active' and exists(
        select from public.op_schedules s where s.project_id=p.id
          and not exists(select from public.op_invoices i where i.schedule_id=s.id))
        order by p.id for update skip locked
    loop
      begin
        n:=n+app.billing_check(candidate);
      exception when invalid_parameter_value then
        raise warning 'Skipped billing check for project % (invalid configuration)', candidate;
      end;
    end loop;
    return n;
  end if;
  perform 1 from public.op_projects where id=target for update;
  with eligible as (
    select s.*, (now() at time zone a.time_zone)::date as today
    from public.op_schedules s join public.op_projects p on p.id=s.project_id
    join public.agencies a on a.id=s.agency_id join public.op_contracts c on c.id=s.contract_id
    where s.project_id=target and a.status='Active' and p.status='active'
      and s.bill_on <= (now() at time zone a.time_zone)::date
      and c.effective_on<=s.service_on and (c.ends_on is null or c.ends_on>=s.service_on)
      and not exists(select from public.op_contracts x where x.project_id=s.project_id
        and x.effective_on>c.effective_on and x.effective_on<=s.service_on)
      and not exists(select from public.op_gates g join public.op_work w on w.id=g.dependency_id
        where g.schedule_id=s.id and w.state<>'complete')
      and not exists(select from public.op_invoices i where i.schedule_id=s.id)
  ), drafted as (
    insert into public.op_invoices(agency_id,project_id,schedule_id,phase,service_on,installment,state,
      invoice_on,due_on,currency,base_minor,gst_minor,expected_tds_minor)
    select agency_id,project_id,id,phase,service_on,installment,'draft',today,today+credit_days,currency,
      base_minor,(base_minor*gst_bps+5000)/10000,(base_minor*tds_bps+5000)/10000
    from eligible on conflict do nothing returning *
  )
  insert into public.op_outbox(agency_id,project_id,invoice_id,event)
    select agency_id,project_id,id,'finance.draft' from drafted on conflict do nothing;
  get diagnostics n=row_count;
  return n;
end $$;
create function app.billing_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='op_projects' then perform app.billing_check(new.id);
  else perform app.billing_check(new.project_id); end if;
  return new;
end $$;
create trigger op_dependency_ready after update of state on public.op_work for each row
  when(new.kind='dependency' and new.state='complete' and old.state is distinct from new.state)
  execute function app.billing_event();
create trigger op_project_ready after update of status on public.op_projects for each row
  when(new.status='active' and old.status is distinct from new.status) execute function app.billing_event();
revoke all on function app.billing_check(uuid),app.billing_event() from public,anon,authenticated,service_role;
commit;
