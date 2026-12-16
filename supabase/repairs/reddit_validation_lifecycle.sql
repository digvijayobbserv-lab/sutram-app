-- Isolated 2-month Reddit validation lifecycle for Opositive (7313a46a-8a1c-424f-ab68-af4d18f0d05f).
-- Idempotent: uses fixed deterministic UUIDs with ON CONFLICT DO NOTHING.
-- Does not touch BookSpace or real employee logins.
begin;

do $$
declare
  v_agency uuid := '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  v_admin  uuid := '817d6163-7172-47df-9a10-ae8b9ebc86de';
  v_exec   uuid := '9db6c809-04ed-4785-bea2-045101a131b2';
  v_client uuid := '00000000-0000-4000-9000-000000000001';
  v_proj   uuid := '00000000-0000-4000-9000-000000000002';
  v_cfile  uuid := '00000000-0000-4000-9000-000000000003';
  v_contr  uuid := '00000000-0000-4000-9000-000000000004';
  v_wf     uuid := '00000000-0000-4000-9000-000000000005';
  v_s_set  uuid := '00000000-0000-4000-9000-000000000011';
  v_s_m1   uuid := '00000000-0000-4000-9000-000000000012';
  v_s_m2   uuid := '00000000-0000-4000-9000-000000000013';
  v_i_set  uuid := '00000000-0000-4000-9000-000000000021';
  v_i_m1   uuid := '00000000-0000-4000-9000-000000000022';
  v_i_m2   uuid := '00000000-0000-4000-9000-000000000023';
  v_f_set  uuid := '00000000-0000-4000-9000-000000000031';
  v_f_m1   uuid := '00000000-0000-4000-9000-000000000032';
  v_f_r1   uuid := '00000000-0000-4000-9000-000000000033';
  v_f_r2   uuid := '00000000-0000-4000-9000-000000000034';
  v_p_set  uuid := '00000000-0000-4000-9000-000000000041';
  v_p_m1   uuid := '00000000-0000-4000-9000-000000000042';
  v_tid    uuid;
  v_fid    uuid;
  v_eid    uuid;
  v_qid    uuid;
  i        int;
  v_title  text;
begin
  -- Allow isolated validation client alongside BookSpace
  insert into app.agency_capacity(agency_id, pilot, project_cap, authorized_by, authorized_at)
  values (v_agency, true, 10, v_admin, now())
  on conflict (agency_id) do update set pilot = true, project_cap = greatest(coalesce(app.agency_capacity.project_cap, 3), 10), authorized_by = coalesce(app.agency_capacity.authorized_by, v_admin), authorized_at = coalesce(app.agency_capacity.authorized_at, now());

  insert into public.clients(id, agency_id, name, legal_name, website, industry, country, status)
  values (v_client, v_agency, 'Synthetic Reddit Validation Client', 'Synthetic Reddit Validation Client Pvt Ltd', 'https://reddit-validation.invalid', 'SaaS', 'India', 'Active')
  on conflict (id) do nothing;

  insert into public.op_projects(id, agency_id, client_id, name, status)
  values (v_proj, v_agency, v_client, 'Reddit Marketing · 2-Month Validation', 'active')
  on conflict (id) do nothing;

  insert into public.op_team(agency_id, project_id, user_id, assignment)
  values (v_agency, v_proj, v_admin, 'Account & COD Oversight')
  on conflict do nothing;

  insert into public.op_files(id, agency_id, project_id, category, object_key, uploader)
  values
    (v_cfile, v_agency, v_proj, 'contract', v_agency || '/' || v_proj || '/contract/' || v_cfile, v_admin),
    (v_f_set, v_agency, v_proj, 'invoice',  v_agency || '/' || v_proj || '/invoice/'  || v_f_set, v_admin),
    (v_f_m1,  v_agency, v_proj, 'invoice',  v_agency || '/' || v_proj || '/invoice/'  || v_f_m1,  v_admin),
    (v_f_r1,  v_agency, v_proj, 'receipt',  v_agency || '/' || v_proj || '/receipt/'  || v_f_r1,  v_admin),
    (v_f_r2,  v_agency, v_proj, 'receipt',  v_agency || '/' || v_proj || '/receipt/'  || v_f_r2,  v_admin)
  on conflict (id) do nothing;

  insert into public.op_contracts(id, agency_id, project_id, file_id, effective_on, ends_on, terms)
  values (v_contr, v_agency, v_proj, v_cfile, '2026-10-01', '2027-03-31',
    '{"monthly_retainer_minor":6500000,"setup_minor":3000000,"gst_bps":1800,"threads_per_month":5,"comments_per_month":25,"synthetic":true}'::jsonb)
  on conflict (id) do nothing;

  insert into app.service_versions
  values (v_agency, 'Reddit Marketing', 1, '[]'::jsonb, '[{"key":"reddit_delivery"}]'::jsonb, now())
  on conflict (agency_id, service, version) do nothing;

  insert into app.project_workflows
  values (v_agency, v_proj, v_wf, v_contr, 'Reddit Marketing', 1, '{"name":"Standard"}'::jsonb, '[{"key":"reddit_delivery"}]'::jsonb, now())
  on conflict do nothing;

  -- Month 1 (2026-10): Research, Strategy, COD Approval, Content & AI QA stages
  for i in 1..5 loop
    v_tid := ('00000000-0000-4000-9001-' || lpad(i::text, 12, '0'))::uuid;
    v_title := (array['Business & Audience Research','Competitor & Keyword Analysis','Reddit Strategy & Roadmap','COD Approval & Content Requirements','Month 1 Content Creation & AI QA'])[i];
    insert into public.op_work(id, agency_id, project_id, kind, title, period_start, due_on, assignee, state, details, created_by)
    values (v_tid, v_agency, v_proj, 'task', v_title, '2026-10-01', '2026-10-10', v_admin, 'approved', '{"skills":"Reddit Marketing","minutes":60,"synthetic":true}'::jsonb, v_admin)
    on conflict (id) do nothing;
  end loop;

  -- Month 1 Deliverables: 5/5 Threads + 25/25 Comments (all QA approved + Client accepted)
  for i in 1..30 loop
    v_tid := ('00000000-0000-4000-9002-' || lpad(i::text, 12, '0'))::uuid;
    v_fid := ('00000000-0000-4000-9012-' || lpad(i::text, 12, '0'))::uuid;
    v_eid := ('00000000-0000-4000-9022-' || lpad(i::text, 12, '0'))::uuid;
    v_qid := ('00000000-0000-4000-9032-' || lpad(i::text, 12, '0'))::uuid;
    v_title := case when i <= 5 then 'M1 Thread #' || i else 'M1 Comment #' || (i - 5) end;

    insert into public.op_files(id, agency_id, project_id, category, object_key, uploader)
    values (v_fid, v_agency, v_proj, 'evidence', v_agency || '/' || v_proj || '/evidence/' || v_fid, v_exec)
    on conflict (id) do nothing;

    insert into public.op_work(id, agency_id, project_id, kind, title, period_start, due_on, assignee, state, details, created_by)
    values (v_tid, v_agency, v_proj, 'task', v_title, '2026-10-01', '2026-10-20', v_admin, 'approved',
      jsonb_build_object('deliverable', case when i <= 5 then 'Reddit Threads' else 'Reddit Comments' end, 'qty', 1, 'frequency', 'monthly', 'skills', 'Reddit Marketing', 'minutes', 60, 'synthetic', true), v_admin)
    on conflict (id) do nothing;

    insert into app.workflow_occurrences
    values (v_agency, v_proj, v_wf, 'm1_' || i, v_contr, 'monthly', '2026-10-20', v_tid, 60)
    on conflict do nothing;

    insert into public.op_work(id, agency_id, project_id, kind, title, parent_id, file_id, state, details, created_by, created_at)
    values (v_eid, v_agency, v_proj, 'evidence', 'Synthetic proof: ' || v_title, v_tid, v_fid, 'open', '{"synthetic":true}'::jsonb, v_exec, '2026-10-22T10:00:00Z')
    on conflict (id) do nothing;

    insert into public.op_work(id, agency_id, project_id, kind, title, parent_id, state, details, created_by, created_at)
    values (v_qid, v_agency, v_proj, 'qa', 'AI + COD QA Approved', v_eid, 'approved', '{"decision":"approved","synthetic":true}'::jsonb, v_admin, '2026-10-24T10:00:00Z')
    on conflict (id) do nothing;

    insert into app.shared_proofs(agency_id, project_id, file_id, work_id, shared_by)
    values (v_agency, v_proj, v_fid, v_tid, v_admin)
    on conflict do nothing;

    insert into app.acceptance(agency_id, project_id, work_id, actor)
    values (v_agency, v_proj, v_tid, v_admin)
    on conflict do nothing;
  end loop;

  -- Month 1 Report & MOM
  insert into public.op_work(id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  values ('00000000-0000-4000-9003-000000000001'::uuid, v_agency, v_proj, 'report',
    'Month 1 Monthly Report & Meeting MOM (Synthetic)', '2026-10-01', '2026-10-31', 'published',
    '{"mom":"Reviewed 5/5 threads and 25/25 comments; approved Month 2 roadmap.","synthetic":true}'::jsonb, v_admin)
  on conflict (id) do nothing;

  -- Month 2 Deliverables (2026-11): 4/5 Threads + 22/25 Comments = 26/30 (86.67%)
  -- 1..4 = Threads delivered; 5 = Thread pending client approval
  -- 6..27 = Comments delivered; 28 = Comment pending revision (rework); 29 = Comment pending QA; 30 = Comment pending execution
  for i in 1..30 loop
    v_tid := ('00000000-0000-4000-9004-' || lpad(i::text, 12, '0'))::uuid;
    v_fid := ('00000000-0000-4000-9014-' || lpad(i::text, 12, '0'))::uuid;
    v_eid := ('00000000-0000-4000-9024-' || lpad(i::text, 12, '0'))::uuid;
    v_qid := ('00000000-0000-4000-9034-' || lpad(i::text, 12, '0'))::uuid;
    v_title := case
      when i <= 4 then 'M2 Thread #' || i
      when i = 5 then 'M2 Thread #5 (Pending Client Approval)'
      when i <= 27 then 'M2 Comment #' || (i - 5)
      when i = 28 then 'M2 Comment #23 (Pending Revision)'
      when i = 29 then 'M2 Comment #24 (Pending QA)'
      else 'M2 Comment #25 (Pending Execution)'
    end;

    insert into public.op_work(id, agency_id, project_id, kind, title, period_start, due_on, assignee, state, details, created_by)
    values (v_tid, v_agency, v_proj, 'task', v_title, '2026-11-01', '2026-11-25', v_admin,
      case when i <= 27 then 'approved' when i = 28 then 'rework' when i = 29 then 'complete' else 'open' end,
      jsonb_build_object('deliverable', case when i <= 5 then 'Reddit Threads' else 'Reddit Comments' end, 'qty', 1, 'frequency', 'monthly', 'skills', 'Reddit Marketing', 'minutes', 60, 'synthetic', true), v_admin)
    on conflict (id) do nothing;

    insert into app.workflow_occurrences
    values (v_agency, v_proj, v_wf, 'm2_' || i, v_contr, 'monthly', '2026-11-25', v_tid, 60)
    on conflict do nothing;

    if i <= 29 then
      insert into public.op_files(id, agency_id, project_id, category, object_key, uploader)
      values (v_fid, v_agency, v_proj, 'evidence', v_agency || '/' || v_proj || '/evidence/' || v_fid, v_exec)
      on conflict (id) do nothing;

      insert into public.op_work(id, agency_id, project_id, kind, title, parent_id, file_id, state, details, created_by, created_at)
      values (v_eid, v_agency, v_proj, 'evidence', 'Synthetic proof: ' || v_title, v_tid, v_fid, 'open', '{"synthetic":true}'::jsonb, v_exec, '2026-11-22T10:00:00Z')
      on conflict (id) do nothing;
    end if;

    if i <= 27 then
      insert into public.op_work(id, agency_id, project_id, kind, title, parent_id, state, details, created_by, created_at)
      values (v_qid, v_agency, v_proj, 'qa', 'AI + COD QA Approved', v_eid, 'approved', '{"decision":"approved","synthetic":true}'::jsonb, v_admin, '2026-11-24T10:00:00Z')
      on conflict (id) do nothing;

      insert into app.shared_proofs(agency_id, project_id, file_id, work_id, shared_by)
      values (v_agency, v_proj, v_fid, v_tid, v_admin)
      on conflict do nothing;

      if i <> 5 then
        insert into app.acceptance(agency_id, project_id, work_id, actor)
        values (v_agency, v_proj, v_tid, v_admin)
        on conflict do nothing;
      end if;
    elsif i = 28 then
      insert into public.op_work(id, agency_id, project_id, kind, title, parent_id, state, details, created_by, created_at)
      values (v_qid, v_agency, v_proj, 'qa', 'Needs revision', v_eid, 'rework', '{"reason":"Tone adjustment required","synthetic":true}'::jsonb, v_admin, '2026-11-24T10:00:00Z')
      on conflict (id) do nothing;
    end if;
  end loop;

  -- Finance Schedules & Invoices
  insert into public.op_schedules(id, agency_id, project_id, contract_id, service_on, bill_on, phase, base_minor, gst_bps, tds_bps, credit_days, currency)
  values
    (v_s_set, v_agency, v_proj, v_contr, '2026-10-01', '2026-10-01', 'setup', 3000000, 1800, 0, 15, 'INR'),
    (v_s_m1,  v_agency, v_proj, v_contr, '2026-10-01', '2026-10-01', 'pre',   6500000, 1800, 0, 15, 'INR'),
    (v_s_m2,  v_agency, v_proj, v_contr, '2026-11-01', '2026-11-01', 'pre',   6500000, 1800, 0, 15, 'INR')
  on conflict (id) do nothing;

  insert into public.op_invoices(id, agency_id, project_id, schedule_id, phase, service_on, installment, invoice_on, due_on, currency, base_minor, gst_minor, expected_tds_minor, state, external_no, file_id)
  values
    (v_i_set, v_agency, v_proj, v_s_set, 'setup', '2026-10-01', 1, '2026-10-01', '2026-10-16', 'INR', 3000000, 540000,  0, 'historical', 'SYN-SETUP-001', v_f_set),
    (v_i_m1,  v_agency, v_proj, v_s_m1,  'pre',   '2026-10-01', 1, '2026-10-01', '2026-10-16', 'INR', 6500000, 1170000, 0, 'historical', 'SYN-M1-001',    v_f_m1),
    (v_i_m2,  v_agency, v_proj, v_s_m2,  'pre',   '2026-11-01', 1, '2026-11-01', '2026-11-16', 'INR', 6500000, 1170000, 0, 'draft',      null,            null)
  on conflict (id) do nothing;

  insert into public.op_payments(id, agency_id, project_id, invoice_id, reference, paid_on, cash_minor, tds_minor, file_id, submitted_by, verified_by, verified_at)
  values
    (v_p_set, v_agency, v_proj, v_i_set, 'SYN-UTR-SETUP', '2026-10-05', 3540000, 0, v_f_r1, v_exec, v_admin, '2026-10-06T10:00:00Z'),
    (v_p_m1,  v_agency, v_proj, v_i_m1,  'SYN-UTR-M1',    '2026-10-18', 4000000, 0, v_f_r2, v_exec, v_admin, '2026-10-19T10:00:00Z')
  on conflict (id) do nothing;
end $$;
commit;
