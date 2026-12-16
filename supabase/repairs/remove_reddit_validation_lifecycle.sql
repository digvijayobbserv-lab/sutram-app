-- Cleanly removes the isolated Synthetic Reddit Validation Client (00000000-0000-4000-9000-000000000001)
-- and all its synthetic project/task/invoice/payment records without touching BookSpace or Opositive.
begin;

do $$
declare
  v_agency uuid := '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  v_client uuid := '00000000-0000-4000-9000-000000000001';
  v_proj   uuid := '00000000-0000-4000-9000-000000000002';
begin
  delete from public.op_payments where agency_id = v_agency and project_id = v_proj;
  delete from public.op_invoices where agency_id = v_agency and project_id = v_proj;
  delete from public.op_schedules where agency_id = v_agency and project_id = v_proj;
  delete from app.acceptance where agency_id = v_agency and project_id = v_proj;
  delete from app.shared_proofs where agency_id = v_agency and project_id = v_proj;
  delete from app.workflow_occurrences where agency_id = v_agency and project_id = v_proj;
  delete from public.op_work where agency_id = v_agency and project_id = v_proj;
  delete from app.project_workflows where agency_id = v_agency and project_id = v_proj;
  delete from public.op_contracts where agency_id = v_agency and project_id = v_proj;
  delete from public.op_files where agency_id = v_agency and project_id = v_proj;
  delete from public.op_team where agency_id = v_agency and project_id = v_proj;
  delete from public.op_projects where agency_id = v_agency and id = v_proj;
  delete from public.clients where agency_id = v_agency and id = v_client;
end $$;
commit;
