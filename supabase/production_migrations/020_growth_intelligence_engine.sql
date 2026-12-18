-- Sutram Migration 020: Growth Intelligence & White-Space Engine Indexes
-- Backward-compatible JSONB indexes on existing op_work & op_audit tables for sub-50ms
-- lookup of cached white-space scans, service catalogues, opportunity pipelines, and 5-page PDFs.

BEGIN;

CREATE INDEX IF NOT EXISTS op_work_growth_report_kind_idx
  ON public.op_work (agency_id, ((details->>'report_kind')), created_at DESC)
  WHERE kind = 'report';

CREATE INDEX IF NOT EXISTS op_work_growth_pipeline_kind_idx
  ON public.op_work (agency_id, ((details->>'growth_pipeline_kind')), created_at DESC)
  WHERE kind = 'sow';

CREATE INDEX IF NOT EXISTS op_work_growth_catalog_kind_idx
  ON public.op_work (agency_id, ((details->>'catalog_kind')))
  WHERE kind = 'sow';

COMMIT;
