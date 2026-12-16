-- Sutram Migration 016: Workflow Transition RPC + Portfolio Restructuring + Vistara Living Seed
-- Idempotent: safe to re-run in Supabase SQL Editor.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Workflow Transition RPC (single source of truth for op_work updates)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.workflow_transition(
  a uuid,
  p uuid,
  work_id uuid,
  next_state text,
  next_details jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  w public.op_work;
  is_member boolean := false;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.agency_memberships m
    JOIN public.account_profiles u ON u.user_id = m.user_id
    WHERE m.agency_id = a AND m.user_id = actor AND m.status = 'active' AND u.active
  ) OR EXISTS (
    SELECT 1 FROM public.platform_owners o WHERE o.user_id = actor
  ) INTO is_member;

  IF NOT is_member THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  IF next_state NOT IN ('open', 'complete', 'approved', 'rework', 'published') THEN
    RAISE EXCEPTION 'Invalid workflow state';
  END IF;

  UPDATE public.op_work
  SET state = next_state,
      details = COALESCE(next_details, '{}'::jsonb)
  WHERE id = work_id AND agency_id = a AND project_id = p
  RETURNING * INTO w;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Work item not found';
  END IF;

  RETURN to_jsonb(w);
END;
$$;

REVOKE ALL ON FUNCTION public.workflow_transition(uuid, uuid, uuid, text, jsonb) FROM public, anon, service_role;
GRANT EXECUTE ON FUNCTION public.workflow_transition(uuid, uuid, uuid, text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Archive Eduvora & UrbanNest Living + Seed Vistara Living (when Opositive exists)
-- ---------------------------------------------------------------------------
DO $seed$
BEGIN
IF EXISTS (SELECT 1 FROM public.agencies WHERE id = '7313a46a-8a1c-424f-ab68-af4d18f0d05f' AND status = 'Active') THEN

UPDATE public.op_projects
SET status = 'archived', slot = NULL
WHERE agency_id = '7313a46a-8a1c-424f-ab68-af4d18f0d05f'
  AND client_id IN ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000005')
  AND status IN ('active', 'draft');

UPDATE public.clients
SET status = 'Inactive'
WHERE agency_id = '7313a46a-8a1c-424f-ab68-af4d18f0d05f'
  AND id IN ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000005');

-- Close open sample tasks on archived projects so they do not pollute active queues
UPDATE public.op_work
SET state = 'approved',
    details = COALESCE(details, '{}'::jsonb) || '{"archived_reason":"Portfolio restructured — sample obligation closed"}'::jsonb
WHERE agency_id = '7313a46a-8a1c-424f-ab68-af4d18f0d05f'
  AND project_id IN ('20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005')
  AND state <> 'approved';

-- Revoke sample portal access for archived clients if client_memberships exists
IF to_regclass('public.client_memberships') IS NOT NULL THEN
  UPDATE public.client_memberships
  SET status = 'suspended'
  WHERE agency_id = '7313a46a-8a1c-424f-ab68-af4d18f0d05f'
    AND client_id IN ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000005');
END IF;

-- ---------------------------------------------------------------------------
-- 3. Create Vistara Living (Reddit + SEO + GEO/AEO, ₹4,50,000/mo)
--    Total Active Sample MRR = 2,50,000 + 1,50,000 + 3,00,000 + 4,50,000 = ₹11,50,000
-- ---------------------------------------------------------------------------
INSERT INTO public.clients (id, agency_id, name, legal_name, website, industry, country, status)
VALUES (
  '10000000-0000-4000-8000-000000000006',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  'Vistara Living',
  'Vistara Living Pvt Ltd',
  'https://vistaraliving.example.invalid',
  'Home, Furniture & Lifestyle',
  'India',
  'Active'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  legal_name = EXCLUDED.legal_name,
  industry = EXCLUDED.industry,
  country = EXCLUDED.country,
  status = 'Active';

INSERT INTO public.op_projects (id, agency_id, client_id, name, status, slot)
VALUES (
  '20000000-0000-4000-8000-000000000006',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '10000000-0000-4000-8000-000000000006',
  'Vistara Living — Reddit + SEO + GEO/AEO',
  'active',
  6
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  status = 'active',
  slot = 6;

INSERT INTO public.op_files (id, agency_id, project_id, category, object_key, uploader)
VALUES (
  '25000000-0000-4000-8000-000000000006',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  'contract',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000006/contract/vistara-sow-sample.pdf',
  '817d6163-7172-47df-9a10-ae8b9ebc86de'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.op_contracts (id, agency_id, project_id, file_id, effective_on, ends_on, terms)
VALUES (
  '30000000-0000-4000-8000-000000000006',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  '25000000-0000-4000-8000-000000000006',
  CURRENT_DATE - 30,
  CURRENT_DATE + 335,
  '{
    "classification": "Sample",
    "origin": "Seeded",
    "business_model": "D2C / E-commerce",
    "target_market": "India",
    "service": "Reddit + SEO + GEO/AEO",
    "services": ["Reddit Marketing", "SEO", "GEO/AEO"],
    "retainer_minor": 45000000,
    "service_allocation": {
      "Reddit Marketing": 15000000,
      "SEO": 17500000,
      "GEO/AEO": 12500000
    },
    "health": "Needs Attention",
    "scope": {
      "threads": 20,
      "comments": 60,
      "monitoring": 20,
      "reddit_reports": 1,
      "seo_articles": 8,
      "on_page": 15,
      "tech_seo": 10,
      "seo_reports": 1,
      "geo_assets": 6,
      "ai_queries": 30,
      "geo_reports": 1
    }
  }'::jsonb
)
ON CONFLICT (id) DO UPDATE SET terms = EXCLUDED.terms;

-- Billing Schedule & Sample Draft Invoice (₹4,50,000 + 18% GST)
INSERT INTO public.op_schedules (id, agency_id, project_id, contract_id, service_on, bill_on, phase, installment, base_minor, gst_bps, tds_bps, credit_days, currency)
VALUES (
  '40000000-0000-4000-8000-000000000006',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  '30000000-0000-4000-8000-000000000006',
  date_trunc('month', CURRENT_DATE)::date,
  CURRENT_DATE - 2,
  'pre',
  1,
  45000000,
  1800,
  0,
  15,
  'INR'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.op_invoices (id, agency_id, project_id, schedule_id, phase, service_on, installment, state, external_no, file_id, invoice_on, due_on, currency, base_minor, gst_minor, expected_tds_minor)
VALUES (
  '50000000-0000-4000-8000-000000000006',
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  '40000000-0000-4000-8000-000000000006',
  'pre',
  date_trunc('month', CURRENT_DATE)::date,
  1,
  'draft',
  NULL,
  NULL,
  CURRENT_DATE,
  CURRENT_DATE + 15,
  'INR',
  45000000,
  8100000,
  0
)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Vistara Living Completed Deliverables (91 historical sample items)
--    Reddit: 12 Threads, 35 Comments, 10 Monitoring
--    SEO: 4 Articles, 9 On-page, 4 Tech SEO
--    GEO/AEO: 2 AI Answer Assets, 15 AI Query Monitoring
-- ---------------------------------------------------------------------------
WITH completed_specs AS (
  SELECT 'Reddit Marketing' AS svc, 'Reddit Threads' AS dtype, 'Reddit Marketing' AS dept, 'Reddit Thread (Historical Sample) #' || i AS title, i AS idx
  FROM generate_series(1, 12) i
  UNION ALL
  SELECT 'Reddit Marketing', 'Reddit Comments', 'Reddit Marketing', 'Reddit Comment (Historical Sample) #' || i, 100 + i
  FROM generate_series(1, 35) i
  UNION ALL
  SELECT 'Reddit Marketing', 'Monitoring & Analysis', 'Reddit Marketing', 'Reddit Monitoring Snapshot (Historical Sample) #' || i, 200 + i
  FROM generate_series(1, 10) i
  UNION ALL
  SELECT 'SEO', 'SEO Articles', 'SEO', 'SEO Article (Historical Sample) #' || i, 300 + i
  FROM generate_series(1, 4) i
  UNION ALL
  SELECT 'SEO', 'On-page Optimization', 'SEO', 'On-page Optimization (Historical Sample) #' || i, 400 + i
  FROM generate_series(1, 9) i
  UNION ALL
  SELECT 'SEO', 'Technical SEO Fixes', 'SEO', 'Technical SEO Fix (Historical Sample) #' || i, 500 + i
  FROM generate_series(1, 4) i
  UNION ALL
  SELECT 'GEO/AEO', 'AI Answer Assets', 'GEO & AEO', 'AI Answer Asset (Historical Sample) #' || i, 600 + i
  FROM generate_series(1, 2) i
  UNION ALL
  SELECT 'GEO/AEO', 'AI Query Monitoring', 'GEO & AEO', 'AI Query Monitoring (Historical Sample) #' || i, 700 + i
  FROM generate_series(1, 15) i
)
INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
SELECT
  ('91000000-0000-4000-8000-' || lpad(idx::text, 12, '0'))::uuid,
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  'task',
  title,
  date_trunc('month', CURRENT_DATE)::date,
  GREATEST(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 2),
  'approved',
  jsonb_build_object(
    'classification', 'Sample',
    'origin', 'Seeded',
    'client_name', 'Vistara Living',
    'service', svc,
    'department', dept,
    'deliverable_type', dtype,
    'stage', 'released_to_client',
    'content_required', dtype IN ('Reddit Threads', 'Reddit Comments', 'SEO Articles', 'AI Answer Assets'),
    'client_approval_required', true,
    'evidence', jsonb_build_object(
      'sample_label', 'Historical Sample Evidence',
      'verified', true,
      'notes', 'Completed & released in prior sprint (historical sample baseline).'
    ),
    'client_release', jsonb_build_object(
      'released_by', 'Account Manager (Sample)',
      'released_at', (CURRENT_DATE - 2)::text
    )
  ),
  '817d6163-7172-47df-9a10-ae8b9ebc86de'
FROM completed_specs
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 5. Vistara Living 41 Pending Content-Dependent Deliverables
--    Distribution: 30 assigned, 6 in_progress, 2 awaiting_exec_qc,
--                  1 awaiting_am_approval, 1 awaiting_client_approval, 1 ready_for_execution
-- ---------------------------------------------------------------------------
WITH pending_content_specs AS (
  -- 8 Pending Reddit Threads (items 1..8)
  SELECT 1 AS seq, 'Reddit Marketing' AS svc, 'Reddit Threads' AS dtype, 'Reddit Thread: How to choose furniture for a small apartment' AS title,
    'Reddit Marketing' AS dept, 'assigned' AS stage, 'open' AS st,
    'r/IndianHomeDecor · Small-apartment layout & multi-functional furniture guide' AS ctx, 350 AS wc,
    CURRENT_DATE + 4 AS due
  UNION ALL SELECT 2, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: Common mistakes when buying a sofa online', 'Reddit Marketing', 'assigned', 'open', 'r/IndianHomes · Frame wood, foam density, and fabric durability checklist', 350, CURRENT_DATE + 6
  UNION ALL SELECT 3, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: Budget-friendly living room makeover ideas', 'Reddit Marketing', 'assigned', 'open', 'r/malelivingspace / Indian decor · High-impact low-cost styling tips', 320, CURRENT_DATE + 7
  UNION ALL SELECT 4, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: Modular furniture versus traditional furniture', 'Reddit Marketing', 'in_progress', 'open', 'r/InteriorDesign · Pros/cons for urban Indian renters & homeowners', 400, CURRENT_DATE
  UNION ALL SELECT 5, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: Space-saving furniture for urban homes', 'Reddit Marketing', 'in_progress', 'open', 'r/bangalore / r/mumbai · Compact dining & storage-bed ideas', 350, GREATEST(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 1)
  UNION ALL SELECT 6, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: How to evaluate furniture quality before buying', 'Reddit Marketing', 'awaiting_exec_qc', 'complete', 'r/BuyItForLife · Joinery, kiln-dried timber, and warranty checks', 380, CURRENT_DATE + 2
  UNION ALL SELECT 7, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: Home office furniture essentials', 'Reddit Marketing', 'awaiting_am_approval', 'complete', 'r/developersIndia · Ergonomic desk depth & lumbar support guide', 350, CURRENT_DATE + 3
  UNION ALL SELECT 8, 'Reddit Marketing', 'Reddit Threads', 'Reddit Thread: Furniture maintenance and durability tips', 'Reddit Marketing', 'awaiting_client_approval', 'open', 'r/HomeImprovement · Monsoon care for solid wood & upholstery', 320, CURRENT_DATE + 5

  -- 4 Pending SEO Articles (items 9..12)
  UNION ALL SELECT 9, 'SEO', 'SEO Articles', 'SEO Article: How to Choose the Right Sofa for Your Living Room', 'SEO', 'assigned', 'open', 'Primary KW: how to choose a sofa · 1,600 words · Buying Guide', 1600, CURRENT_DATE + 5
  UNION ALL SELECT 10, 'SEO', 'SEO Articles', 'SEO Article: Space-Saving Furniture Ideas for Small Indian Apartments', 'SEO', 'in_progress', 'open', 'Primary KW: space saving furniture india · 1,500 words', 1500, CURRENT_DATE + 1
  UNION ALL SELECT 11, 'SEO', 'SEO Articles', 'SEO Article: A Complete Guide to Buying a Dining Table', 'SEO', 'awaiting_exec_qc', 'complete', 'Primary KW: dining table buying guide · 1,500 words', 1500, GREATEST(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 2)
  UNION ALL SELECT 12, 'SEO', 'SEO Articles', 'SEO Article: Best Furniture Materials for Long-Term Durability', 'SEO', 'ready_for_execution', 'open', 'Primary KW: best wood for furniture india · 1,800 words', 1800, CURRENT_DATE + 4

  -- 4 Pending GEO/AEO AI Answer Assets (items 13..16)
  UNION ALL SELECT 13, 'GEO/AEO', 'AI Answer Assets', 'GEO Answer Asset: What furniture is best for small apartments in India?', 'GEO & AEO', 'assigned', 'open', 'Target Query: best furniture for small apartments india · Structured Q&A + FAQ', 900, CURRENT_DATE + 6
  UNION ALL SELECT 14, 'GEO/AEO', 'AI Answer Assets', 'GEO Answer Asset: Which sofa materials are most durable?', 'GEO & AEO', 'assigned', 'open', 'Target Query: most durable sofa materials · Entity & comparison matrix', 900, CURRENT_DATE + 8
  UNION ALL SELECT 15, 'GEO/AEO', 'AI Answer Assets', 'GEO Answer Asset: How should consumers compare online furniture brands?', 'GEO & AEO', 'in_progress', 'open', 'Target Query: compare online furniture brands india · Evaluation rubric', 950, CURRENT_DATE + 2
  UNION ALL SELECT 16, 'GEO/AEO', 'AI Answer Assets', 'GEO Answer Asset: What should buyers consider before purchasing modular furniture?', 'GEO & AEO', 'assigned', 'open', 'Target Query: modular furniture buying checklist · Citations & specs', 900, CURRENT_DATE + 9

  -- 25 Pending Reddit Comments (items 17..41: 23 assigned, 2 in_progress)
  UNION ALL
  SELECT
    16 + c AS seq,
    'Reddit Marketing' AS svc,
    'Reddit Comments' AS dtype,
    'Reddit Comment Brief #' || c || ': ' || (ARRAY[
      'Living room seating layout feedback',
      'Sheesham vs engineered wood discussion',
      'Compact 4-seater dining recommendations',
      'Sofa fabric care for pet owners',
      'Work-from-home desk depth advice',
      'Storage bed hydraulic durability',
      'Balcony & weather-resistant seating',
      'TV console cable management tips',
      'Coffee table proportion guide',
      'Mattress & bed frame compatibility',
      'Modular wardrobe vs carpenter-built',
      'Neutral upholstery color pairing',
      'Monsoon humidity wood protection',
      'Apartment entryway bench & shoe rack',
      'Ergonomic study chair considerations',
      'Solid wood polish & finish types',
      'Delivery & assembly checklist',
      'L-shaped sofa corner sizing',
      'Minimalist bookshelf styling',
      'Dining chair cushion longevity',
      'Kids-safe rounded furniture edges',
      'Budget living room rug & sofa balance',
      'Guest room sofa-cum-bed tradeoffs',
      'Upholstery stain removal basics',
      'Checking furniture return policies'
    ])[c] AS title,
    'Reddit Marketing' AS dept,
    CASE WHEN c <= 2 THEN 'in_progress' ELSE 'assigned' END AS stage,
    'open' AS st,
    'r/IndianHomeDecor / r/InteriorDesign · Helpful peer-level reply (120–180 words)' AS ctx,
    150 AS wc,
    CASE WHEN c <= 3 THEN GREATEST(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 1) WHEN c <= 10 THEN CURRENT_DATE + 3 ELSE CURRENT_DATE + 8 END AS due
  FROM generate_series(1, 25) c
)
INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
SELECT
  ('92000000-0000-4000-8000-' || lpad(seq::text, 12, '0'))::uuid,
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  'task',
  title,
  date_trunc('month', CURRENT_DATE)::date,
  due,
  st,
  jsonb_build_object(
    'classification', 'Sample',
    'origin', 'Seeded',
    'client_name', 'Vistara Living',
    'service', svc,
    'department', dept,
    'deliverable_type', dtype,
    'stage', stage,
    'priority', CASE WHEN due <= CURRENT_DATE THEN 'High' WHEN due <= CURRENT_DATE + 4 THEN 'Medium' ELSE 'Normal' END,
    'content_required', true,
    'client_approval_required', true,
    'word_count', wc,
    'brief', jsonb_build_object(
      'topic', title,
      'conversation_context', ctx,
      'target_audience', 'Urban Indian homeowners & D2C furniture buyers (25–42)',
      'tone', CASE WHEN svc = 'Reddit Marketing' THEN 'Authentic, helpful, non-promotional peer tone' WHEN svc = 'SEO' THEN 'Authoritative, structured editorial guide' ELSE 'Concise, entity-rich factual answer' END,
      'word_count', wc,
      'disclosure_required', svc = 'Reddit Marketing',
      'acceptance_criteria', 'Meets brief scope, zero fabricated testimonials, zero unsupported claims.'
    )
  ) || CASE
    WHEN stage IN ('awaiting_exec_qc', 'awaiting_am_approval', 'awaiting_client_approval', 'ready_for_execution') THEN
      jsonb_build_object(
        'current_version', 1,
        'submitted_title', title || ' (v1 Sample Draft)',
        'submitted_content', 'Sample intermediate submission for manual QC / AM / Client / Execution workflow testing. Replace or refine as needed.',
        'submitted_by', 'Content Writer (Sample)',
        'submitted_at', CURRENT_DATE::text,
        'ai_qc', jsonb_build_object(
          'service', svc,
          'mode', 'manual',
          'passed', jsonb_build_array('Aligned with approved brief', 'No unsupported brand claims'),
          'failed', jsonb_build_array(),
          'recommendations', jsonb_build_array('Ready for human reviewer validation.')
        )
      )
    ELSE '{}'::jsonb
  END
  || CASE
    WHEN stage IN ('awaiting_am_approval', 'awaiting_client_approval', 'ready_for_execution') THEN
      jsonb_build_object('human_qc', jsonb_build_object('status', 'approved', 'reviewer', 'Execution Lead (Sample)', 'notes', 'QC passed — routed to Account Manager.'))
    ELSE '{}'::jsonb
  END
  || CASE
    WHEN stage IN ('awaiting_client_approval', 'ready_for_execution') THEN
      jsonb_build_object('am_approval', jsonb_build_object('status', 'approved', 'approver', 'Account Manager (Sample)', 'notes', 'Aligned with Vistara Living strategy.'))
    ELSE '{}'::jsonb
  END
  || CASE
    WHEN stage = 'ready_for_execution' THEN
      jsonb_build_object('client_approval', jsonb_build_object('status', 'approved', 'approver', 'Vistara Living (Sample)', 'notes', 'Approved for publication & evidence submission.'))
    ELSE '{}'::jsonb
  END,
  '817d6163-7172-47df-9a10-ae8b9ebc86de'
FROM pending_content_specs
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. Vistara Living 40 Execution-Only Pending Deliverables
--    10 Reddit Monitoring, 6 On-page Optimization, 6 Technical SEO Fixes,
--    15 AI Query Monitoring, 3 Monthly Performance Reports
-- ---------------------------------------------------------------------------
WITH exec_only_specs AS (
  SELECT i AS seq, 'Reddit Marketing' AS svc, 'Monitoring & Analysis' AS dtype, 'Reddit Marketing' AS dept,
    'Reddit Community Monitoring & Sentiment Batch #' || i AS title,
    CASE WHEN i <= 2 THEN GREATEST(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 2) ELSE CURRENT_DATE + 5 END AS due
  FROM generate_series(1, 10) i
  UNION ALL
  SELECT 10 + i, 'SEO', 'On-page Optimization', 'SEO',
    'On-page Optimization: Collection & Product Page #' || i,
    CASE WHEN i <= 2 THEN CURRENT_DATE ELSE CURRENT_DATE + 6 END
  FROM generate_series(1, 6) i
  UNION ALL
  SELECT 16 + i, 'SEO', 'Technical SEO Fixes', 'SEO',
    'Technical SEO Fix: Core Web Vitals & Schema #' || i,
    CASE WHEN i <= 2 THEN GREATEST(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 1) ELSE CURRENT_DATE + 7 END
  FROM generate_series(1, 6) i
  UNION ALL
  SELECT 22 + i, 'GEO/AEO', 'AI Query Monitoring', 'GEO & AEO',
    'AI Query Citation & Visibility Check #' || i,
    CURRENT_DATE + 6
  FROM generate_series(1, 15) i
  UNION ALL
  SELECT 38, 'Reddit Marketing', 'Monthly Performance Report', 'Reddit Marketing',
    'Reddit Monthly Performance Report — Vistara Living', CURRENT_DATE + 10
  UNION ALL
  SELECT 39, 'SEO', 'Monthly Performance Report', 'SEO',
    'SEO Monthly Performance Report — Vistara Living', CURRENT_DATE + 10
  UNION ALL
  SELECT 40, 'GEO/AEO', 'Monthly Performance Report', 'GEO & AEO',
    'GEO/AEO Monthly Performance Report — Vistara Living', CURRENT_DATE + 10
)
INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
SELECT
  ('93000000-0000-4000-8000-' || lpad(seq::text, 12, '0'))::uuid,
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  '20000000-0000-4000-8000-000000000006',
  'task',
  title,
  date_trunc('month', CURRENT_DATE)::date,
  due,
  'open',
  jsonb_build_object(
    'classification', 'Sample',
    'origin', 'Seeded',
    'client_name', 'Vistara Living',
    'service', svc,
    'department', dept,
    'deliverable_type', dtype,
    'stage', CASE WHEN seq % 5 = 0 THEN 'execution_in_progress' ELSE 'assigned' END,
    'priority', CASE WHEN due <= CURRENT_DATE THEN 'High' ELSE 'Normal' END,
    'content_required', false,
    'client_approval_required', dtype = 'Monthly Performance Report',
    'acceptance_criteria', 'Submit direct execution evidence (before/after, metrics, or validation notes) for Lead QC & AM release.'
  ),
  '817d6163-7172-47df-9a10-ae8b9ebc86de'
FROM exec_only_specs
ON CONFLICT (id) DO NOTHING;

END IF;
END $seed$;

COMMIT;
