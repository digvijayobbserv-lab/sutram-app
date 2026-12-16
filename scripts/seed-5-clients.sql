-- Sutram Idempotent 5-Client Seed Script (Opositive Agency: 7313a46a-8a1c-424f-ab68-af4d18f0d05f)
-- Run in Supabase Dashboard -> SQL Editor. Safe to re-run (ON CONFLICT DO NOTHING).

BEGIN;

-- 0. Ensure Opositive agency subscription allows >= 5 active clients (Growth plan: up to 20 clients)
UPDATE public.platform_subscriptions
SET plan = 'Growth', status = 'active', updated_at = NOW()
WHERE agency_id = '7313a46a-8a1c-424f-ab68-af4d18f0d05f';

-- 1. Five Initial Sample Clients
INSERT INTO public.clients (id, agency_id, name, legal_name, website, industry, country, status)
VALUES
  ('10000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', 'Avenza Motors', 'Avenza Motors Pvt Ltd', 'https://avenzamotors.example.invalid', 'Automotive', 'India', 'Active'),
  ('10000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', 'Purevia Skin', 'Purevia Skin Care Pvt Ltd', 'https://pureviaskin.example.invalid', 'Beauty & Personal Care', 'India', 'Active'),
  ('10000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', 'Eduvora', 'Eduvora Learning Pvt Ltd', 'https://eduvora.example.invalid', 'Education', 'India', 'Active'),
  ('10000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', 'Nexora Technologies', 'Nexora Technologies Pvt Ltd', 'https://nexoratech.example.invalid', 'Technology', 'India', 'Active'),
  ('10000000-0000-4000-8000-000000000005', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', 'UrbanNest Living', 'UrbanNest Living Pvt Ltd', 'https://urbannest.example.invalid', 'Home & Lifestyle', 'India', 'Active')
ON CONFLICT (id) DO NOTHING;

-- 2. Projects (One active engagement per client)
INSERT INTO public.op_projects (id, agency_id, client_id, name, status, slot)
VALUES
  ('20000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '10000000-0000-4000-8000-000000000001', 'Avenza Motors — Reddit Marketing', 'active', 1),
  ('20000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '10000000-0000-4000-8000-000000000002', 'Purevia Skin — Reddit Marketing', 'active', 2),
  ('20000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '10000000-0000-4000-8000-000000000003', 'Eduvora — Reddit Marketing', 'active', 3),
  ('20000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '10000000-0000-4000-8000-000000000004', 'Nexora Technologies — SEO + GEO', 'active', 4),
  ('20000000-0000-4000-8000-000000000005', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '10000000-0000-4000-8000-000000000005', 'UrbanNest Living — SEO + GEO', 'active', 5)
ON CONFLICT (id) DO NOTHING;

-- 2b. Supporting Files (contracts, invoices, receipts)
INSERT INTO public.op_files (id, agency_id, project_id, category, object_key, uploader)
VALUES
  ('25000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', 'contract', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000001/contract/avenza-sow-sample.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('25000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', 'contract', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000002/contract/purevia-sow-sample.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('25000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', 'contract', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000003/contract/eduvora-sow-sample.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('25000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', 'contract', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000004/contract/nexora-sow-sample.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('25000000-0000-4000-8000-000000000005', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000005', 'contract', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000005/contract/urbannest-sow-sample.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('26000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', 'invoice', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000001/invoice/avenza-inv-101.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('26000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', 'invoice', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000002/invoice/purevia-inv-102.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('26000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', 'invoice', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000003/invoice/eduvora-inv-103.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('26000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', 'invoice', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000004/invoice/nexora-inv-104.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('27000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', 'receipt', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000001/receipt/avenza-pay-101.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('27000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', 'receipt', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000002/receipt/purevia-pay-102.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('27000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', 'receipt', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000003/receipt/eduvora-pay-103.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de'),
  ('27000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', 'receipt', '7313a46a-8a1c-424f-ab68-af4d18f0d05f/20000000-0000-4000-8000-000000000004/receipt/nexora-pay-104.pdf', '817d6163-7172-47df-9a10-ae8b9ebc86de')
ON CONFLICT (id) DO NOTHING;

-- 3. Contracts (Record classification: Sample)
INSERT INTO public.op_contracts (id, agency_id, project_id, file_id, effective_on, ends_on, terms)
VALUES
  ('30000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-000000000001', CURRENT_DATE - 180, CURRENT_DATE + 185, '{"classification":"Sample","origin":"Seeded","service":"Reddit Marketing","retainer_minor":25000000,"scope":{"threads":20,"comments":60,"monitoring":20,"reports":1}}'::jsonb),
  ('30000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-000000000002', CURRENT_DATE - 180, CURRENT_DATE + 185, '{"classification":"Sample","origin":"Seeded","service":"Reddit Marketing","retainer_minor":15000000,"scope":{"threads":12,"comments":40,"monitoring":15,"reports":1}}'::jsonb),
  ('30000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', '25000000-0000-4000-8000-000000000003', CURRENT_DATE - 180, CURRENT_DATE + 185, '{"classification":"Sample","origin":"Seeded","service":"Reddit Marketing","retainer_minor":20000000,"scope":{"threads":16,"comments":50,"monitoring":20,"reports":1}}'::jsonb),
  ('30000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', '25000000-0000-4000-8000-000000000004', CURRENT_DATE - 180, CURRENT_DATE + 185, '{"classification":"Sample","origin":"Seeded","service":"SEO + GEO","retainer_minor":30000000,"scope":{"seo_articles":8,"on_page":15,"tech_seo":10,"geo_assets":6,"ai_queries":30,"reports":1}}'::jsonb),
  ('30000000-0000-4000-8000-000000000005', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000005', '25000000-0000-4000-8000-000000000005', CURRENT_DATE - 180, CURRENT_DATE + 185, '{"classification":"Sample","origin":"Seeded","service":"SEO + GEO","retainer_minor":25000000,"scope":{"seo_articles":6,"on_page":12,"tech_seo":8,"geo_assets":4,"ai_queries":20,"reports":1}}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 4. Billing Schedules (Total Expected Monthly Billing: ₹11,50,000)
INSERT INTO public.op_schedules (id, agency_id, project_id, contract_id, service_on, bill_on, phase, installment, base_minor, gst_bps, tds_bps, credit_days, currency)
VALUES
  ('40000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 10, 'pre', 1, 25000000, 1800, 0, 15, 'INR'),
  ('40000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 10, 'pre', 1, 15000000, 1800, 0, 15, 'INR'),
  ('40000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 10, 'pre', 1, 20000000, 1800, 0, 15, 'INR'),
  ('40000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000004', date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 10, 'pre', 1, 30000000, 1800, 0, 15, 'INR'),
  ('40000000-0000-4000-8000-000000000005', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000005', date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE - 10, 'pre', 1, 25000000, 1800, 0, 15, 'INR')
ON CONFLICT (id) DO NOTHING;

-- 5. Invoices (Total Invoiced pre-tax: ₹9,00,000; UrbanNest ₹2,50,000 pending; gross_minor is generated)
INSERT INTO public.op_invoices (id, agency_id, project_id, schedule_id, phase, service_on, installment, state, external_no, file_id, invoice_on, due_on, currency, base_minor, gst_minor, expected_tds_minor)
VALUES
  ('50000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'pre', date_trunc('month', CURRENT_DATE)::date, 1, 'historical', 'SMP-2026-101', '26000000-0000-4000-8000-000000000001', CURRENT_DATE - 9, CURRENT_DATE + 6, 'INR', 25000000, 4500000, 0),
  ('50000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'pre', date_trunc('month', CURRENT_DATE)::date, 1, 'historical', 'SMP-2026-102', '26000000-0000-4000-8000-000000000002', CURRENT_DATE - 9, CURRENT_DATE - 2, 'INR', 15000000, 2700000, 0),
  ('50000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'pre', date_trunc('month', CURRENT_DATE)::date, 1, 'historical', 'SMP-2026-103', '26000000-0000-4000-8000-000000000003', CURRENT_DATE - 9, CURRENT_DATE + 6, 'INR', 20000000, 3600000, 0),
  ('50000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'pre', date_trunc('month', CURRENT_DATE)::date, 1, 'historical', 'SMP-2026-104', '26000000-0000-4000-8000-000000000004', CURRENT_DATE - 9, CURRENT_DATE + 6, 'INR', 30000000, 5400000, 0)
ON CONFLICT (id) DO NOTHING;

-- 6. Payments (Total Collected pre-tax baseline: ₹7,00,000; Outstanding: ₹2,00,000)
INSERT INTO public.op_payments (id, agency_id, project_id, invoice_id, reference, paid_on, cash_minor, tds_minor, file_id, submitted_by, verified_by, verified_at)
VALUES
  ('60000000-0000-4000-8000-000000000001', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'UTR-SMP-101', CURRENT_DATE - 5, 25000000, 0, '27000000-0000-4000-8000-000000000001', '817d6163-7172-47df-9a10-ae8b9ebc86de', '817d6163-7172-47df-9a10-ae8b9ebc86de', NOW()),
  ('60000000-0000-4000-8000-000000000002', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', 'UTR-SMP-102', CURRENT_DATE - 3, 5000000, 0, '27000000-0000-4000-8000-000000000002', '817d6163-7172-47df-9a10-ae8b9ebc86de', '817d6163-7172-47df-9a10-ae8b9ebc86de', NOW()),
  ('60000000-0000-4000-8000-000000000003', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000003', 'UTR-SMP-103', CURRENT_DATE - 4, 20000000, 0, '27000000-0000-4000-8000-000000000003', '817d6163-7172-47df-9a10-ae8b9ebc86de', '817d6163-7172-47df-9a10-ae8b9ebc86de', NOW()),
  ('60000000-0000-4000-8000-000000000004', '7313a46a-8a1c-424f-ab68-af4d18f0d05f', '20000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000004', 'UTR-SMP-104', CURRENT_DATE - 2, 20000000, 0, '27000000-0000-4000-8000-000000000004', '817d6163-7172-47df-9a10-ae8b9ebc86de', '817d6163-7172-47df-9a10-ae8b9ebc86de', NOW())
ON CONFLICT (id) DO NOTHING;

-- 7. 150 Tasks (100 approved, 32 open/in-progress, 18 open/not-started; 12 overdue within open tasks)
INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
SELECT
  ('70000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  ('20000000-0000-4000-8000-00000000000' || (((i - 1) % 5) + 1))::uuid,
  'task',
  'Deliverable #' || i,
  date_trunc('month', CURRENT_DATE)::date,
  CASE WHEN i > 100 AND i <= 112 THEN CURRENT_DATE - 3 WHEN i <= 100 THEN CURRENT_DATE - 2 ELSE CURRENT_DATE + 5 END,
  CASE WHEN i <= 100 THEN 'approved' ELSE 'open' END,
  jsonb_build_object('classification', 'Sample', 'origin', 'Seeded', 'stage', CASE WHEN i <= 100 THEN 'approved' WHEN i <= 132 THEN 'in_progress' ELSE 'planned' END, 'department', CASE WHEN ((i - 1) % 5) >= 3 THEN 'SEO & GEO' ELSE 'Reddit Marketing' END),
  '817d6163-7172-47df-9a10-ae8b9ebc86de'
FROM generate_series(1, 150) AS i
ON CONFLICT (id) DO NOTHING;

-- 8. 60 Content Requirements (36 approved, 12 open/in_production, 8 complete/qa, 4 open/awaiting_allocation)
INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
SELECT
  ('80000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
  ('20000000-0000-4000-8000-00000000000' || (((i - 1) % 5) + 1))::uuid,
  'task',
  'Content Brief #' || i,
  date_trunc('month', CURRENT_DATE)::date,
  CASE WHEN i <= 36 THEN CURRENT_DATE - 1 ELSE CURRENT_DATE + 4 END,
  CASE WHEN i <= 36 THEN 'approved' WHEN i <= 48 THEN 'open' WHEN i <= 56 THEN 'complete' ELSE 'open' END,
  jsonb_build_object('kind', 'content', 'classification', 'Sample', 'origin', 'Seeded', 'stage', CASE WHEN i <= 36 THEN 'approved' WHEN i <= 48 THEN 'in_production' WHEN i <= 56 THEN 'under_review' ELSE 'awaiting_allocation' END, 'word_count', 800),
  '817d6163-7172-47df-9a10-ae8b9ebc86de'
FROM generate_series(1, 60) AS i
ON CONFLICT (id) DO NOTHING;

COMMIT;
