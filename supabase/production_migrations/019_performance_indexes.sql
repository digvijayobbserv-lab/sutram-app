-- Backward-compatible composite B-tree indexes for fast workspace bundle queries & server filtering
BEGIN;

CREATE INDEX IF NOT EXISTS idx_clients_agency_status_name
  ON public.clients (agency_id, status, name);

CREATE INDEX IF NOT EXISTS idx_op_projects_agency_client_status
  ON public.op_projects (agency_id, client_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_op_contracts_agency_project
  ON public.op_contracts (agency_id, project_id, effective_on DESC);

CREATE INDEX IF NOT EXISTS idx_op_schedules_agency_project_bill
  ON public.op_schedules (agency_id, project_id, bill_on);

CREATE INDEX IF NOT EXISTS idx_op_invoices_agency_project_state_due
  ON public.op_invoices (agency_id, project_id, state, due_on);

CREATE INDEX IF NOT EXISTS idx_op_payments_agency_invoice_paid
  ON public.op_payments (agency_id, invoice_id, paid_on DESC);

CREATE INDEX IF NOT EXISTS idx_op_work_agency_kind_state_due
  ON public.op_work (agency_id, kind, state, due_on);

CREATE INDEX IF NOT EXISTS idx_op_work_agency_project_kind
  ON public.op_work (agency_id, project_id, kind);

CREATE INDEX IF NOT EXISTS idx_op_audit_agency_created_desc
  ON public.op_audit (agency_id, created_at DESC);

COMMIT;
