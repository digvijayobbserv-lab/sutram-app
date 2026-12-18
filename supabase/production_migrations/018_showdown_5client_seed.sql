-- Sutram Operational Lifecycle Seed (Idempotent · Sample Classification Only)
-- Primary Agency: 7313a46a-8a1c-424f-ab68-af4d18f0d05f
-- 5 Active Sample Clients (₹10,00,000 Total Monthly Retainer, 100 Deliverables: 60 Completed / 40 Pending)

BEGIN;

DO $$
DECLARE
  v_agency uuid := '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  v_actor uuid;
  i integer;
BEGIN
  SELECT user_id INTO v_actor
  FROM public.agency_memberships
  WHERE agency_id = v_agency
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.agencies WHERE id = v_agency) OR v_actor IS NULL THEN
    RETURN;
  END IF;

  -- 1. Safely remove only prior sample operational records in FK-safe order (preserving auth, memberships, real records)
  DELETE FROM public.op_work WHERE agency_id = v_agency;
  DELETE FROM public.op_payments WHERE agency_id = v_agency;
  DELETE FROM public.op_invoices WHERE agency_id = v_agency;
  DELETE FROM public.op_schedules WHERE agency_id = v_agency;
  DELETE FROM public.op_contracts WHERE agency_id = v_agency;
  DELETE FROM public.op_files WHERE agency_id = v_agency;
  DELETE FROM public.op_projects WHERE agency_id = v_agency;
  DELETE FROM public.clients WHERE agency_id = v_agency;
  IF to_regclass('public.employees') IS NOT NULL THEN
    DELETE FROM public.employees WHERE agency_id = v_agency;
  END IF;

  -- 2. Seed 7 Agency Team Members
  IF to_regclass('public.employees') IS NOT NULL THEN
    INSERT INTO public.employees (id, agency_id, employee_code, full_name, department, designation, role, work_email, active)
    VALUES
      ('20000000-0000-4000-8000-000000000001', v_agency, 'OP-101', 'Rohan Deshmukh', 'Client Servicing', 'Account Manager', 'account_manager', 'rohan.deshmukh@opositive.io', true),
      ('20000000-0000-4000-8000-000000000002', v_agency, 'OP-102', 'Meera Nair', 'Client Servicing', 'Account Manager', 'account_manager', 'meera.nair@opositive.io', true),
      ('20000000-0000-4000-8000-000000000003', v_agency, 'OP-103', 'Vikramaditya Joshi', 'Operations', 'Operations Lead', 'ops_head', 'vikram.joshi@opositive.io', true),
      ('20000000-0000-4000-8000-000000000004', v_agency, 'OP-104', 'Ananya Kulkarni', 'Reddit & Content', 'Reddit & Content Specialist', 'reddit_exec', 'ananya.kulkarni@opositive.io', true),
      ('20000000-0000-4000-8000-000000000005', v_agency, 'OP-105', 'Siddharth Verma', 'SEO & GEO', 'SEO & GEO Strategist', 'seo_tl', 'siddharth.verma@opositive.io', true),
      ('20000000-0000-4000-8000-000000000006', v_agency, 'OP-106', 'Kavita Sharma', 'Quality Assurance', 'QA & Compliance Lead', 'qa_exec', 'kavita.sharma@opositive.io', true),
      ('20000000-0000-4000-8000-000000000007', v_agency, 'OP-107', 'Arjun Malhotra', 'Finance', 'Finance & Billing Lead', 'finance_lead', 'arjun.malhotra@opositive.io', true);
  END IF;

  -- 3. Seed Exact 5 Active Sample Clients (Total Retainer = ₹10,00,000 before taxes)
  INSERT INTO public.clients (id, agency_id, name, legal_name, website, industry, country, status)
  VALUES
    ('30000000-0000-4000-8000-000000000003', v_agency, 'Aranya Wellness', 'Aranya Botanicals & Wellness Pvt Ltd', 'https://aranyawellness.in', 'Wellness', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000001', v_agency, 'Kaveri Mobility', 'Kaveri Mobility Pvt Ltd', 'https://kaverimobility.in', 'Automobile', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000005', v_agency, 'Nirmaan Infra', 'Nirmaan Infrastructure & Materials Ltd', 'https://nirmaaninfra.in', 'Real Estate', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000004', v_agency, 'Zestora Foods', 'Zestora Consumer Foods Pvt Ltd', 'https://zestorafoods.in', 'FMCG', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000002', v_agency, 'Vardaan FinTech', 'Vardaan FinTech Solutions Pvt Ltd', 'https://vardaanfintech.in', 'FinTech', 'India', 'Active');

  -- 4. Seed Service Projects (Vardaan FinTech runs Reddit + SEO/GEO simultaneously)
  INSERT INTO public.op_projects (id, agency_id, client_id, name, status, slot)
  VALUES
    ('40000000-0000-4000-8000-000000000003', v_agency, '30000000-0000-4000-8000-000000000003', 'Reddit Marketing', 'active', 1),
    ('40000000-0000-4000-8000-000000000001', v_agency, '30000000-0000-4000-8000-000000000001', 'Reddit Marketing', 'active', 1),
    ('40000000-0000-4000-8000-000000000005', v_agency, '30000000-0000-4000-8000-000000000005', 'SEO / GEO Retainer', 'active', 1),
    ('40000000-0000-4000-8000-000000000004', v_agency, '30000000-0000-4000-8000-000000000004', 'SEO / GEO Retainer', 'active', 1),
    ('40000000-0000-4000-8000-000000000002', v_agency, '30000000-0000-4000-8000-000000000002', 'Reddit + SEO / GEO Integrated', 'active', 1),
    ('40000000-0000-4000-8000-000000000006', v_agency, '30000000-0000-4000-8000-000000000002', 'SEO / GEO Growth Stream', 'active', 2);

  -- 5. Seed Agreements, SOW Documents & Stored Meeting / Growth Metadata
  INSERT INTO public.op_files (id, agency_id, project_id, category, object_key, uploader)
  VALUES
    ('50000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', 'contract', 'contracts/aranya-wellness-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', 'contract', 'contracts/kaveri-mobility-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', 'contract', 'contracts/nirmaan-infra-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', 'contract', 'contracts/zestora-foods-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', 'contract', 'contracts/vardaan-fintech-sow.pdf', v_actor);

  INSERT INTO public.op_contracts (id, agency_id, project_id, file_id, effective_on, ends_on, terms)
  VALUES
    ('60000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000003', '2026-09-01', '2027-08-31',
      '{"classification":"sample","service":"Reddit Marketing","retainer_minor":12500000,"monthly_retainer_inr":125000,"monthly_scope":20,"payment_terms":"Net 15 Days","contact":"Aarav Mehta","title":"Aranya Wellness - Reddit Marketing Agreement","scope":"20 Reddit deliverables/month across r/IndianSkincareAddicts & r/WellnessIndia","summary":"Retainer ₹1,25,000/mo ex-GST. Organic Ayurvedic community education & AMA moderation. Excludes SEO/GEO."}'::jsonb),
    ('60000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '2026-09-01', '2027-08-31',
      '{"classification":"sample","service":"Reddit Marketing","retainer_minor":20000000,"monthly_retainer_inr":200000,"monthly_scope":24,"payment_terms":"Net 15 Days","contact":"Priya Kulkarni","title":"Kaveri Mobility - Reddit Automobile Agreement","scope":"24 Reddit deliverables/month across r/CarsIndia & r/IndianEVs","summary":"Retainer ₹2,00,000/mo ex-GST. Automobile community intelligence, ownership Q&A threads, and live engagement. Excludes SEO."}'::jsonb),
    ('60000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000005', '2026-10-01', '2027-09-30',
      '{"classification":"sample","service":"SEO / GEO","retainer_minor":25000000,"monthly_retainer_inr":250000,"monthly_scope":16,"payment_terms":"Net 15 Days","contact":"Rajeshwari Iyer","title":"Nirmaan Infra - SEO & GEO Retainer","scope":"16 SEO/GEO deliverables/month (Landing pages, technical schema, AI answer assets)","summary":"Retainer ₹2,50,000/mo ex-GST. Commercial real estate & EPC buyer-intent SEO + GEO citation optimization."}'::jsonb),
    ('60000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000004', '2026-10-01', '2027-09-30',
      '{"classification":"sample","service":"SEO / GEO","retainer_minor":15000000,"monthly_retainer_inr":150000,"monthly_scope":20,"payment_terms":"Net 15 Days","contact":"Karan Malhotra","title":"Zestora Foods - FMCG SEO & GEO Retainer","scope":"20 SEO/GEO deliverables/month","summary":"Retainer ₹1,50,000/mo ex-GST. D2C healthy snacking search & AI-overview visibility. Excludes Reddit Marketing."}'::jsonb),
    ('60000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '2026-09-15', '2027-09-14',
      '{"classification":"sample","service":"Reddit + SEO/GEO","retainer_minor":27500000,"monthly_retainer_inr":275000,"monthly_scope":20,"payment_terms":"Net 15 Days","contact":"Vikram Sen (VP Growth)","title":"Vardaan FinTech - Integrated Reddit, SEO & GEO Agreement","scope":"20 integrated deliverables/month across Reddit Marketing, Financial Literacy SEO, and AI Search GEO","summary":"Retainer ₹2,75,000/mo ex-GST. Full-funnel organic FinTech visibility across r/IndiaInvestments, financial literacy search, and LLM answers.","growth_opportunities":[{"title":"Personal Finance AI Answer Hub Expansion","service":"GEO / AEO Optimization","priority":"High","evidence":"Limited visibility across high-intent tax-saving & credit-score AI queries; 14 unanswered r/IndiaInvestments threads identified.","expected_benefit":"Capture 3x share-of-citation across ChatGPT/Perplexity FinTech queries.","next_action":"Convert to Q1 2027 pilot scope"},{"title":"Structured FAQ Schema & Calculator Content","service":"SEO Content Expansion","priority":"Medium","evidence":"Missing FAQ content coverage on 8 core UPI credit card & SIP landing pages.","expected_benefit":"Improve organic CTR and rich-snippet qualification.","next_action":"Schedule AM scope review"}]}'::jsonb);

  -- 6. Seed Schedules, Invoices (Raised ₹7,25,000 + Draft ₹2,75,000) & Payments (Collected ₹4,75,000 Net)
  INSERT INTO public.op_schedules (id, agency_id, project_id, contract_id, service_on, bill_on, phase, installment, base_minor, gst_bps, tds_bps, credit_days, currency)
  VALUES
    ('70000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000003', '2026-12-01', '2026-12-05', 'pre', 4, 12500000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '2026-12-01', '2026-12-05', 'pre', 4, 20000000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000005', '2026-12-01', '2026-12-05', 'pre', 3, 25000000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000004', '2026-11-01', '2026-11-10', 'pre', 2, 15000000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000002', '2026-12-01', '2026-12-18', 'pre', 4, 27500000, 1800, 1000, 15, 'INR');

  INSERT INTO public.op_invoices (id, agency_id, project_id, schedule_id, phase, service_on, installment, state, external_no, file_id, invoice_on, due_on, currency, base_minor, gst_minor, expected_tds_minor)
  VALUES
    -- Paid: Aranya Wellness (₹1,25,000 net + ₹22,500 GST = ₹1,47,500)
    ('80000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', '70000000-0000-4000-8000-000000000003', 'pre', '2026-12-01', 4, 'historical', 'INV-AW-2026-12', '50000000-0000-4000-8000-000000000003', '2026-12-05', '2026-12-20', 'INR', 12500000, 2250000, 1250000),
    -- Partial (₹1,00,000 collected, ₹1,00,000 net outstanding): Kaveri Mobility
    ('80000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'pre', '2026-12-01', 4, 'historical', 'INV-KM-2026-12', '50000000-0000-4000-8000-000000000001', '2026-12-05', '2026-12-25', 'INR', 20000000, 3600000, 2000000),
    -- Paid: Nirmaan Infra (₹2,50,000 net + ₹45,000 GST = ₹2,95,000)
    ('80000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '70000000-0000-4000-8000-000000000005', 'pre', '2026-12-01', 3, 'historical', 'INV-NI-2026-12', '50000000-0000-4000-8000-000000000005', '2026-12-05', '2026-12-20', 'INR', 25000000, 4500000, 2500000),
    -- Overdue: Zestora Foods (₹1,50,000 net + ₹27,000 GST = ₹1,77,000; due Nov 25)
    ('80000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000004', 'pre', '2026-11-01', 2, 'historical', 'INV-ZF-2026-11', '50000000-0000-4000-8000-000000000004', '2026-11-10', '2026-11-25', 'INR', 15000000, 2700000, 1500000),
    -- Draft / Ready to Raise: Vardaan FinTech (₹2,75,000 net unbilled retainer)
    ('80000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000002', 'pre', '2026-12-01', 4, 'draft', NULL, NULL, '2026-12-18', '2027-01-02', 'INR', 27500000, 4950000, 2750000);

  INSERT INTO public.op_payments (id, agency_id, project_id, invoice_id, reference, paid_on, cash_minor, tds_minor, file_id, submitted_by, verified_by, verified_at)
  VALUES
    ('85000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', '80000000-0000-4000-8000-000000000003', 'UTR-AW-88492011', '2026-12-10', 13500000, 1250000, '50000000-0000-4000-8000-000000000003', v_actor, v_actor, '2026-12-10T10:30:00Z'),
    ('85000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', 'UTR-KM-55102914', '2026-12-12', 10800000, 1000000, '50000000-0000-4000-8000-000000000001', v_actor, v_actor, '2026-12-12T14:15:00Z'),
    ('85000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '80000000-0000-4000-8000-000000000005', 'UTR-NI-77319022', '2026-12-11', 27000000, 2500000, '50000000-0000-4000-8000-000000000005', v_actor, v_actor, '2026-12-11T16:45:00Z');

  -- 7. Seed Monthly Scope Plans (100 total committed units) + Published Historical Report for Vardaan FinTech
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    ('91000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', 'monthly_plan', 'Dec 2026 Plan: 20 Reddit Deliverables (Aranya Wellness)', '2026-12-01', '2026-12-31', 'approved', '{"committed_units":20,"service":"Reddit Marketing"}'::jsonb, v_actor),
    ('91000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', 'monthly_plan', 'Dec 2026 Plan: 24 Reddit Deliverables (Kaveri Mobility)', '2026-12-01', '2026-12-31', 'approved', '{"committed_units":24,"service":"Reddit Marketing"}'::jsonb, v_actor),
    ('91000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', 'monthly_plan', 'Dec 2026 Plan: 16 SEO/GEO Deliverables (Nirmaan Infra)', '2026-12-01', '2026-12-31', 'approved', '{"committed_units":16,"service":"SEO / GEO"}'::jsonb, v_actor),
    ('91000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', 'monthly_plan', 'Dec 2026 Plan: 20 SEO/GEO Deliverables (Zestora Foods)', '2026-12-01', '2026-12-31', 'approved', '{"committed_units":20,"service":"SEO / GEO"}'::jsonb, v_actor),
    ('91000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', 'monthly_plan', 'Dec 2026 Plan: 20 Integrated Reddit + SEO/GEO Deliverables (Vardaan FinTech)', '2026-12-01', '2026-12-31', 'approved', '{"committed_units":20,"service":"Reddit + SEO/GEO"}'::jsonb, v_actor),
    ('93000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', 'report', 'Vardaan FinTech — November 2026 Brand Performance & Visibility Report', '2026-11-01', '2026-12-05', 'published', '{"summary":"Verified 18/18 organic community threads and FinTech search assets in Nov 2026."}'::jsonb, v_actor);

  -- 8. Seed Client Dependencies (Vardaan Brand Guidelines awaiting client upload + Kaveri/Zestora dependencies)
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    ('92000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', 'dependency', 'Brand Guidelines & SEBI/RBI Disclaimer Pack awaiting client submission', '2026-12-01', '2026-12-20', 'open', '{"owner":"Client / Rohan Deshmukh","dependency_type":"Brand Guidelines","blocking":"Financial literacy content compliance check"}'::jsonb, v_actor),
    ('92000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', 'dependency', 'ARAI Range & Pune-Mumbai Fast-Charger Specification Sheet', '2026-12-01', '2026-12-19', 'open', '{"owner":"Client / Meera Nair","dependency_type":"Client Asset","blocking":"EV comparison discussion thread"}'::jsonb, v_actor),
    ('92000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', 'dependency', 'FSSAI Protein Claim Substantiation Document', '2026-12-01', '2026-12-15', 'open', '{"owner":"Client Brand Team","dependency_type":"Regulatory Copy","blocking":"Healthy snacks article revision"}'::jsonb, v_actor);

  -- 9. Seed 60 Completed Deliverables (16 Aranya + 12 Kaveri + 13 Nirmaan + 6 Zestora + 13 Vardaan = 60)
  FOR i IN 1..16 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('a1000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000003', 'task',
      'Aranya Reddit Engagement #' || i || ': Ayurvedic skin barrier & seasonal care discussion',
      '2026-12-01', ('2026-12-' || lpad(LEAST(17, i + 1)::text, 2, '0'))::date, 'approved',
      '{"service":"Reddit Marketing","deliverable_type":"Reddit Thread / Comment","stage":"released_to_client","qc_score":94,"ai_approved_internal":true,"department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni","evidence":{"publication_url":"https://example.com"}}'::jsonb,
      v_actor
    );
  END LOOP;

  FOR i IN 1..12 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('a2000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000001', 'task',
      'Kaveri Mobility Reddit Discussion #' || i || ': Real-world EV highway range & charging',
      '2026-12-01', ('2026-12-' || lpad(LEAST(15, i + 2)::text, 2, '0'))::date, 'approved',
      '{"service":"Reddit Marketing","deliverable_type":"Reddit Comment","stage":"released_to_client","qc_score":91,"ai_approved_internal":true,"department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni","evidence":{"publication_url":"https://example.com"}}'::jsonb,
      v_actor
    );
  END LOOP;

  FOR i IN 1..13 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('a3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000005', 'task',
      'Nirmaan Infra SEO/GEO Deliverable #' || i || ': Commercial corridor search & schema update',
      '2026-12-01', ('2026-12-' || lpad(LEAST(17, i + 2)::text, 2, '0'))::date, 'approved',
      '{"service":"SEO / GEO","deliverable_type":"SEO / GEO Optimization","stage":"released_to_client","qc_score":93,"ai_approved_internal":true,"department":"SEO & GEO","assigned_owner_name":"Siddharth Verma","evidence":{"publication_url":"https://example.com"}}'::jsonb,
      v_actor
    );
  END LOOP;

  FOR i IN 1..6 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('a4000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000004', 'task',
      'Zestora Foods SEO Asset #' || i || ': Millet snacks category metadata optimization',
      '2026-12-01', ('2026-12-' || lpad((i + 3)::text, 2, '0'))::date, 'approved',
      '{"service":"SEO / GEO","deliverable_type":"On-page SEO","stage":"released_to_client","qc_score":89,"ai_approved_internal":true,"department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb,
      v_actor
    );
  END LOOP;

  FOR i IN 1..13 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('a5000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, CASE WHEN i <= 7 THEN '40000000-0000-4000-8000-000000000002'::uuid ELSE '40000000-0000-4000-8000-000000000006'::uuid END, 'task',
      'Vardaan FinTech Verified Deliverable #' || i || ': Organic retail finance Q&A & schema rollout',
      '2026-12-01', ('2026-12-' || lpad(LEAST(16, i + 2)::text, 2, '0'))::date, 'approved',
      '{"service":"Reddit + SEO/GEO","deliverable_type":"Verified Deliverable","stage":"released_to_client","qc_score":93,"ai_approved_internal":true,"department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni","evidence":{"publication_url":"https://example.com"}}'::jsonb,
      v_actor
    );
  END LOOP;

  -- 10. Seed 40 Pending Deliverables across All Workflow Stages:
  -- 10A. Vardaan FinTech's 7 Interconnected Pending Deliverables
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    -- 1) Reddit community opportunity strategy (Strategy preparation -> Execution + Awaiting Operations Allocation)
    ('b5000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000002', 'task',
      'Reddit community opportunity strategy', '2026-12-01', '2026-12-20', 'open',
      '{"service":"Reddit Marketing","deliverable_type":"Strategy Preparation","stage":"assigned","workflow_stage":"Strategy preparation","task_mode":"strategy_prep","next_team":"Execution","awaiting_allocation":true,"content_required":false,"client_approval_required":true,"department":"Execution"}'::jsonb, v_actor),
    -- 2) Educational Reddit thread (Content brief required -> Execution; auto-activates #3 on submit_brief)
    ('b5000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', 'task',
      'Educational Reddit thread', '2026-12-01', '2026-12-21', 'open',
      '{"service":"Reddit Marketing","deliverable_type":"Content Brief & Thread","stage":"assigned","workflow_stage":"Content brief required","task_mode":"content_brief","next_team":"Execution","linked_content_task_id":"b5000000-0000-4000-8000-000000000003","content_required":true,"client_approval_required":true,"department":"Execution","assigned_owner_name":"Ananya Kulkarni","brief":{"topic":"Evaluating Zero-Fee UPI Credit Cards & Hidden Charges","word_count":"300-400 words","target_audience":"Salaried young professionals"}}'::jsonb, v_actor),
    -- 3) Financial literacy content article (800-1,000 words -> Content submission pending)
    ('b5000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000006', 'task',
      'Financial literacy content article (800–1,000 words)', '2026-12-01', '2026-12-22', 'open',
      '{"service":"SEO / GEO","deliverable_type":"SEO Article","stage":"in_progress","workflow_stage":"Content submission pending","next_team":"Content","content_required":true,"client_approval_required":true,"word_count":900,"department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni","brief":{"topic":"How Salaried Earners Can Build Emergency Liquidity & Smart UPI Credit Habits","target_audience":"First-time credit card & SIP investors in India","tone":"Educational, SEBI/RBI neutral, jargon-free","word_count":"800-1,000 words","primary_keyword":"financial literacy India UPI credit","acceptance_criteria":"Clear H2/H3 structure, numerical savings example, zero promotional claims"}}'::jsonb, v_actor),
    -- 4) SEO/GEO content opportunity audit (Evidence submission pending -> Execution; due Dec 17)
    ('b5000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000006', 'task',
      'SEO/GEO content opportunity audit', '2026-12-01', '2026-12-17', 'open',
      '{"service":"SEO / GEO","deliverable_type":"Technical SEO & GEO Audit","stage":"execution_in_progress","workflow_stage":"Evidence submission pending","next_team":"Execution","content_required":false,"client_approval_required":false,"department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb, v_actor),
    -- 5) AI search visibility report (Quality review pending with incomplete draft to demo Revision Request -> Resubmit)
    ('b5000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000006', 'task',
      'AI search visibility report', '2026-12-01', '2026-12-18', 'complete',
      '{"service":"SEO / GEO","deliverable_type":"AI Visibility Report","stage":"awaiting_final_qc","workflow_stage":"Quality review pending","next_team":"Execution","current_version":1,"qc_score":62,"department":"SEO & GEO","assigned_owner_name":"Kavita Sharma","evidence":{"submission_title":"AI Search Visibility Draft v1 (Incomplete)","work_description":"Preliminary prompt list tested across 4 queries. Citation share spreadsheet and Perplexity screenshot missing.","execution_notes":"Needs entity comparison table before approval."},"ai_qc":{"service":"GEO / AEO","passed":["Target query list drafted"],"failed":["Missing verified citation matrix spreadsheet","Missing screenshot or live evidence link","Incomplete brand entity benchmark"],"recommendations":["Attach Perplexity/ChatGPT citation table and entity breakdown before approving."],"mode":"ai","checked_at":"2026-12-17T11:00:00Z"}}'::jsonb, v_actor),
    -- 6) Monthly Reddit performance report (Cross-validation pending -> Account Manager with 7 structured sections)
    ('b5000000-0000-4000-8000-000000000006', v_agency, '40000000-0000-4000-8000-000000000002', 'task',
      'Monthly Reddit performance report', '2026-12-01', '2026-12-19', 'complete',
      '{"service":"Reddit Marketing","deliverable_type":"Monthly Performance Report","stage":"awaiting_am_approval","workflow_stage":"Cross-validation pending","next_team":"Account Manager","current_version":1,"qc_score":93,"qc_auto_advanced":true,"ai_approved_internal":true,"client_approval_required":true,"department":"Client Servicing","assigned_owner_name":"Rohan Deshmukh","submitted_content":"Monthly Reddit Performance Report compiled with verified thread impressions, upvote engagement, and organic citation lift across r/IndiaInvestments.","human_qc":{"status":"approved","reviewer":"Kavita Sharma","reviewed_at":"2026-12-17T14:00:00Z","notes":"Internal QC passed (93/100): all figures match verified December execution evidence."},"report_payload":{"objectives":"Build transparent educational presence across personal finance communities.","work_completed":"7 Reddit discussions published & verified; 6 SEO/GEO assets verified.","metrics":"48,200 organic impressions · 3.4% engagement rate · 0 moderation removals.","observations":"Comparator threads on zero-fee UPI cards earned highest save-to-view ratio.","dependencies":"Brand Guidelines & SEBI disclaimer sign-off awaited from client.","upcoming_actions":"Launch Financial Literacy series & FAQ Schema rollout.","growth_opportunities":"High-intent AI Answer Hub & Structured Calculator Content expansion."}}'::jsonb, v_actor),
    -- 7) Upcoming FAQ content plan (Approval pending -> Client in Client Workspace)
    ('b5000000-0000-4000-8000-000000000007', v_agency, '40000000-0000-4000-8000-000000000006', 'task',
      'Upcoming FAQ content plan', '2026-12-01', '2026-12-23', 'complete',
      '{"service":"SEO / GEO","deliverable_type":"FAQ Content Plan","stage":"awaiting_client_approval","workflow_stage":"Approval pending","next_team":"Client","current_version":1,"qc_score":94,"ai_approved_internal":true,"qc_auto_advanced":true,"client_approval_required":true,"department":"SEO & GEO","assigned_owner_name":"Vikram Sen (Client)","submitted_content":"12 structured consumer FAQs covering UPI credit limits, RuPay EMI eligibility, KYC turnaround, and zero-markup forex cards—ready for AI Overviews & schema deployment.","ai_quality":{"overall_score":94,"client_quality_summary":"Verified against Vardaan FinTech tone and RBI/SEBI compliance standards.","decision_rationale":"Passed all deterministic checks with 94/100 entity clarity."}}'::jsonb, v_actor);

  -- 10B. Aranya Wellness 4 Pending Deliverables (Due Dec 20-27)
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    ('b1000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000003', 'task', 'Aranya Reddit Monthly Performance Summary (AM Review)', '2026-12-01', '2026-12-20', 'complete', '{"service":"Reddit Marketing","stage":"awaiting_am_approval","qc_score":95,"qc_auto_advanced":true,"department":"Client Servicing","assigned_owner_name":"Meera Nair","submitted_content":"December skincare community insights & verified discussion links ready for AM release."}'::jsonb, v_actor),
    ('b1000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000003', 'task', 'Aranya Winter Barrier-Repair Thread (Client Approval)', '2026-12-01', '2026-12-22', 'complete', '{"service":"Reddit Marketing","stage":"awaiting_client_approval","qc_score":96,"ai_approved_internal":true,"department":"Reddit & Content","submitted_content":"Dermatologist-reviewed winter ceramide routine comparison without product hype."}'::jsonb, v_actor),
    ('b1000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', 'task', 'Aranya AMA Moderation Schedule', '2026-12-01', '2026-12-25', 'open', '{"service":"Reddit Marketing","stage":"execution_in_progress","department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni"}'::jsonb, v_actor),
    ('b1000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000003', 'task', 'Aranya Jan 2027 Community Roadmap', '2026-12-01', '2026-12-28', 'open', '{"service":"Reddit Marketing","stage":"planned","department":"Operations","assigned_owner_name":"Vikramaditya Joshi"}'::jsonb, v_actor);

  -- 10C. Kaveri Mobility 12 Pending Deliverables (6 due <= Dec 18 -> 12/18 = 67% Needs Attention; 6 due Dec 20-29)
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    ('b2000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Automobile discussion thread (250–350 words): EV highway fast-charging reality', '2026-12-01', '2026-12-16', 'open', '{"service":"Reddit Marketing","deliverable_type":"Reddit Thread","stage":"in_progress","content_required":true,"word_count":300,"department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni","brief":{"topic":"Real-world EV highway charging vs claimed range in Western India","target_audience":"Indian EV buyers & highway commuters","tone":"Peer-level, helpful, zero hype","word_count":"250-350 words","primary_keyword":"EV highway charging Pune Mumbai"}}'::jsonb, v_actor),
    ('b2000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Kaveri Two-Wheeler Battery Warranty Comment Batch (QA Check)', '2026-12-01', '2026-12-15', 'complete', '{"service":"Reddit Marketing","stage":"awaiting_final_qc","department":"Quality Assurance","assigned_owner_name":"Kavita Sharma","evidence":{"publication_url":"https://example.com/missing-thread-404","work_description":"Submitted URL check pending review."}}'::jsonb, v_actor),
    ('b2000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Kaveri Charging Network Thread (Revision Requested)', '2026-12-01', '2026-12-14', 'rework', '{"service":"Reddit Marketing","stage":"revision_required","qc_score":66,"revision_reason":"Remove promotional CTA and cite neutral ARAI range metrics.","department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni"}'::jsonb, v_actor),
    ('b2000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Kaveri Monsoon Battery Maintenance Comment Series', '2026-12-01', '2026-12-17', 'open', '{"service":"Reddit Marketing","stage":"execution_in_progress","department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni"}'::jsonb, v_actor),
    ('b2000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Kaveri Tier-2 City Service Feedback Monitoring', '2026-12-01', '2026-12-18', 'complete', '{"service":"Reddit Marketing","stage":"awaiting_exec_qc","department":"Quality Assurance","assigned_owner_name":"Kavita Sharma"}'::jsonb, v_actor),
    ('b2000000-0000-4000-8000-000000000006', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Kaveri r/CarsIndia Spec Sheet Post (Blocked by ARAI Sheet)', '2026-12-01', '2026-12-18', 'open', '{"service":"Reddit Marketing","stage":"blocked","dependency_note":"Waiting for ARAI range sheet from client","department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni"}'::jsonb, v_actor);

  FOR i IN 7..12 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('b2000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000001', 'task',
      'Kaveri Late-Dec Community Sprint #' || i, '2026-12-01', ('2026-12-' || (18 + i)::text)::date, 'open',
      '{"service":"Reddit Marketing","stage":"planned","department":"Reddit & Content","assigned_owner_name":"Ananya Kulkarni"}'::jsonb, v_actor
    );
  END LOOP;

  -- 10D. Nirmaan Infra 3 Pending Deliverables (Due Dec 21-26 -> 13/13 = 100% On Schedule)
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    ('b3000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000005', 'task', 'SEO/GEO landing page content (1,000–1,200 words): Commercial Grade TMT & RMC Guide', '2026-12-01', '2026-12-21', 'open', '{"service":"SEO / GEO","deliverable_type":"Landing Page Content","stage":"in_progress","content_required":true,"word_count":1100,"department":"SEO & GEO","assigned_owner_name":"Ananya Kulkarni","brief":{"topic":"IS 1786 Fe-550D TMT & Ready-Mix Concrete Selection for High-Rise Commercial Projects","target_audience":"EPC procurement leads & real estate developers","tone":"Authoritative B2B technical specification","word_count":"1,000-1,200 words","primary_keyword":"Fe-550D TMT bar commercial real estate"}}'::jsonb, v_actor),
    ('b3000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000005', 'task', 'Nirmaan Infra LocalBusiness & Product Schema Rollout', '2026-12-01', '2026-12-23', 'complete', '{"service":"SEO / GEO","stage":"awaiting_am_approval","qc_score":92,"qc_auto_advanced":true,"department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb, v_actor),
    ('b3000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000005', 'task', 'Nirmaan Infra Monthly SEO/GEO Executive Report', '2026-12-01', '2026-12-26', 'open', '{"service":"SEO / GEO","stage":"planned","department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb, v_actor);

  -- 10E. Zestora Foods 14 Pending Deliverables (10 overdue <= Dec 16 -> 6/16 = 38% At Risk!)
  FOR i IN 1..10 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('b4000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000004', 'task',
      'Zestora Foods Pending SEO/GEO Task #' || i || ': High-protein snacks & D2C category pages',
      '2026-12-01', ('2026-12-' || lpad((i + 5)::text, 2, '0'))::date,
      CASE WHEN i <= 3 THEN 'rework' WHEN i <= 5 THEN 'complete' ELSE 'open' END,
      CASE WHEN i <= 3 THEN '{"service":"SEO / GEO","stage":"revision_required","qc_score":65,"revision_reason":"Pending FSSAI claim substantiation & keyword balance.","department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb
           WHEN i <= 5 THEN '{"service":"SEO / GEO","stage":"awaiting_exec_qc","department":"Quality Assurance","assigned_owner_name":"Kavita Sharma"}'::jsonb
           ELSE '{"service":"SEO / GEO","stage":"blocked","dependency_note":"Blocked on FSSAI copy sign-off & overdue invoice review","department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb END,
      v_actor
    );
  END LOOP;

  FOR i IN 11..14 LOOP
    INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
    VALUES (
      ('b4000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      v_agency, '40000000-0000-4000-8000-000000000004', 'task',
      'Zestora Late-Dec SEO/GEO Item #' || i, '2026-12-01', ('2026-12-' || (12 + i)::text)::date, 'open',
      '{"service":"SEO / GEO","stage":"execution_in_progress","department":"SEO & GEO","assigned_owner_name":"Siddharth Verma"}'::jsonb, v_actor
    );
  END LOOP;
END $$;

COMMIT;
