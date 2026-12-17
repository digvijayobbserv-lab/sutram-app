-- Sutram Showdown Clean Seed (Idempotent)
-- Primary Agency: 7313a46a-8a1c-424f-ab68-af4d18f0d05f
-- 7 Realistic Employees + 5 Clients (2, 3, 4 Month Tenures + Tiered Reddit Scopes)

BEGIN;

DO $$
DECLARE
  v_agency uuid := '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  v_actor uuid;
BEGIN
  SELECT user_id INTO v_actor
  FROM public.agency_memberships
  WHERE agency_id = v_agency
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.agencies WHERE id = v_agency) OR v_actor IS NULL THEN
    RETURN;
  END IF;

  -- 1. Clean operational clutter in FK-safe order (preserving auth, memberships, settings)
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

  -- 2. Seed 7 Realistic Agency Team Members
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

  -- 3. Seed 5 Clients (2, 3, and 4-Month Tenures)
  INSERT INTO public.clients (id, agency_id, name, legal_name, website, industry, country, status)
  VALUES
    ('30000000-0000-4000-8000-000000000001', v_agency, 'Kaveri Mobility', 'Kaveri Mobility Pvt Ltd', 'https://kaverimobility.in', 'EV & Mobility', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000002', v_agency, 'Vardaan FinTech', 'Vardaan FinTech Solutions Pvt Ltd', 'https://vardaanfintech.in', 'FinTech', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000003', v_agency, 'Aranya Wellness', 'Aranya Botanicals & Wellness Pvt Ltd', 'https://aranyawellness.in', 'D2C Wellness', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000004', v_agency, 'Zestora Foods', 'Zestora Consumer Foods Pvt Ltd', 'https://zestorafoods.in', 'FMCG & D2C Foods', 'India', 'Active'),
    ('30000000-0000-4000-8000-000000000005', v_agency, 'Nirmaan Infra', 'Nirmaan Infrastructure & Materials Ltd', 'https://nirmaaninfra.in', 'Infrastructure & B2B', 'India', 'Active');

  -- 4. Seed Service Projects
  INSERT INTO public.op_projects (id, agency_id, client_id, name, status, slot)
  VALUES
    ('40000000-0000-4000-8000-000000000001', v_agency, '30000000-0000-4000-8000-000000000001', 'Reddit Marketing (Tier 1)', 'active', 1),
    ('40000000-0000-4000-8000-000000000002', v_agency, '30000000-0000-4000-8000-000000000002', 'Reddit Marketing (Tier 2)', 'active', 1),
    ('40000000-0000-4000-8000-000000000003', v_agency, '30000000-0000-4000-8000-000000000003', 'Reddit Marketing (Tier 3)', 'active', 1),
    ('40000000-0000-4000-8000-000000000004', v_agency, '30000000-0000-4000-8000-000000000004', 'SEO Retainer', 'active', 1),
    ('40000000-0000-4000-8000-000000000005', v_agency, '30000000-0000-4000-8000-000000000005', 'SEO + Content Strategy', 'active', 1);

  -- 5. Seed Contract Document Records + Stored Onboarding Contracts (op_contracts)
  INSERT INTO public.op_files (id, agency_id, project_id, category, object_key, uploader)
  VALUES
    ('50000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', 'contract', 'contracts/kaveri-mobility-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', 'contract', 'contracts/vardaan-fintech-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', 'contract', 'contracts/aranya-wellness-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', 'contract', 'contracts/zestora-foods-sow.pdf', v_actor),
    ('50000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', 'contract', 'contracts/nirmaan-infra-sow.pdf', v_actor);

  INSERT INTO public.op_contracts (id, agency_id, project_id, file_id, effective_on, ends_on, terms)
  VALUES
    ('60000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '2026-09-01', '2027-08-31',
      '{"title":"Kaveri Mobility - Reddit Tier 1 SOW","tenure_months":4,"monthly_retainer_inr":120000,"scope":"2 Reddit Threads + 10 Reddit Comments per month","summary":"4-month tenure (Sep-Dec 2026). Organic EV community engagement across r/CarsIndia and r/IndianEVs. Excludes SEO."}'::jsonb),
    ('60000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '2026-10-01', '2027-09-30',
      '{"title":"Vardaan FinTech - Reddit Tier 2 SOW","tenure_months":3,"monthly_retainer_inr":180000,"scope":"5 Reddit Threads + 25 Reddit Comments per month","summary":"3-month tenure (Oct-Dec 2026). Personal finance education across r/IndiaInvestments and r/CreditCardsIndia. Excludes Blog/Content Strategy."}'::jsonb),
    ('60000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000003', '2026-11-01', '2027-10-31',
      '{"title":"Aranya Wellness - Reddit Tier 3 SOW","tenure_months":2,"monthly_retainer_inr":260000,"scope":"10 Reddit Threads + 50 Reddit Comments per month","summary":"2-month tenure (Nov-Dec 2026). High-volume Ayurvedic & skincare community threads across r/IndianSkincareAddicts."}'::jsonb),
    ('60000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000004', '2026-10-01', '2027-09-30',
      '{"title":"Zestora Foods - SEO Retainer SOW","tenure_months":3,"monthly_retainer_inr":175000,"scope":"6 SEO Articles + 10 On-Page Optimizations per month","summary":"3-month tenure (Oct-Dec 2026). Technical & organic search growth for D2C snacks. Excludes Reddit & Community Marketing."}'::jsonb),
    ('60000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000005', '2026-11-01', '2027-10-31',
      '{"title":"Nirmaan Infra - SEO + Content SOW","tenure_months":2,"monthly_retainer_inr":240000,"scope":"4 SEO Articles + 8 Technical SEO Fixes per month","summary":"2-month tenure (Nov-Dec 2026). B2B construction procurement SEO. Excludes Reddit & Full Blog Strategy."}'::jsonb);

  -- 6. Seed Schedules & Invoices (Pending & Overdue for Finance + AskSutram PDF)
  INSERT INTO public.op_schedules (id, agency_id, project_id, contract_id, service_on, bill_on, phase, installment, base_minor, gst_bps, tds_bps, credit_days, currency)
  VALUES
    ('70000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '2026-12-01', '2026-12-05', 'Dec 2026 Retainer', 4, 12000000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000002', '2026-12-01', '2026-12-05', 'Dec 2026 Retainer', 3, 18000000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000003', '2026-12-01', '2026-12-05', 'Dec 2026 Retainer', 2, 26000000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000004', '2026-11-01', '2026-11-05', 'Nov 2026 Retainer', 2, 17500000, 1800, 1000, 15, 'INR'),
    ('70000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000005', '2026-12-01', '2026-12-05', 'Dec 2026 Retainer', 2, 24000000, 1800, 1000, 15, 'INR');

  INSERT INTO public.op_invoices (id, agency_id, project_id, schedule_id, phase, service_on, installment, state, external_no, file_id, invoice_on, due_on, currency, base_minor, gst_minor, expected_tds_minor)
  VALUES
    ('80000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'Dec 2026 Retainer', '2026-12-01', 4, 'issued', 'INV-KM-2026-04', '50000000-0000-4000-8000-000000000001', '2026-12-05', '2026-12-20', 'INR', 12000000, 2160000, 1200000),
    ('80000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000002', 'Dec 2026 Retainer', '2026-12-01', 3, 'issued', 'INV-VF-2026-03', '50000000-0000-4000-8000-000000000002', '2026-12-05', '2026-12-20', 'INR', 18000000, 3240000, 1800000),
    ('80000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000004', 'Nov 2026 Retainer', '2026-11-01', 2, 'issued', 'INV-ZF-2026-02', '50000000-0000-4000-8000-000000000004', '2026-11-05', '2026-11-20', 'INR', 17500000, 3150000, 1750000),
    ('80000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000005', '70000000-0000-4000-8000-000000000005', 'Dec 2026 Retainer', '2026-12-01', 2, 'issued', 'INV-NI-2026-02', '50000000-0000-4000-8000-000000000005', '2026-12-05', '2026-12-10', 'INR', 24000000, 4320000, 2400000);

  -- 7. Seed Deliverables Across 5 Clients (AI Quality Scores, 1-Click Approval, Live/404 URLs, Delayed Tasks)
  INSERT INTO public.op_work (id, agency_id, project_id, kind, title, period_start, due_on, state, details, created_by)
  VALUES
    -- Kaveri Mobility (1 Awaiting Client Approval with AI Approved 94/100 + 1 Live URL + 1 Broken 404 URL)
    ('90000000-0000-4000-8000-000000000001', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Reddit Thread: Real-world EV charging infrastructure across Pune-Mumbai highway', '2026-12-01', '2026-12-20', 'complete',
      '{"service":"Reddit Marketing (Tier 1)","deliverable_type":"Reddit Thread","workflow_stage":"Awaiting Client Approval","current_version":1,"qc_score":94,"ai_approved_internal":true,"qc_auto_advanced":true,"submitted_content":"Sharing practical highway fast-charger stops between Pune and Mumbai based on recent commuter logs. Includes charging speeds, queue times, and backup stations.","ai_quality":{"overall_score":94,"client_quality_summary":"Verified against Kaveri Mobility brand guidelines and organic EV community compliance checks.","decision_rationale":"Passed all 4 deterministic rules; high subreddit authenticity (95/100) with zero promotional spam."}}'::jsonb, v_actor),
    ('90000000-0000-4000-8000-000000000002', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Reddit Comment Batch: Urban EV range comparison (Verified Live URL)', '2026-12-01', '2026-12-12', 'approved',
      '{"service":"Reddit Marketing (Tier 1)","deliverable_type":"Reddit Comment","workflow_stage":"Released to Client","qc_score":92,"evidence":{"publication_url":"https://example.com"}}'::jsonb, v_actor),
    ('90000000-0000-4000-8000-000000000003', v_agency, '40000000-0000-4000-8000-000000000001', 'task', 'Reddit Comment Batch: Two-wheeler battery warranty thread (Broken URL Check)', '2026-12-01', '2026-12-18', 'complete',
      '{"service":"Reddit Marketing (Tier 1)","deliverable_type":"Reddit Comment","workflow_stage":"Awaiting Execution QC","evidence":{"publication_url":"https://example.com/missing-thread-404"}}'::jsonb, v_actor),

    -- Vardaan FinTech (1 Draft ready for live AI Content Quality Agent + 1 AI Approved)
    ('90000000-0000-4000-8000-000000000004', v_agency, '40000000-0000-4000-8000-000000000002', 'task', 'Reddit Thread: How salaried professionals evaluate zero-fee UPI credit cards', '2026-12-01', '2026-12-22', 'open',
      '{"service":"Reddit Marketing (Tier 2)","deliverable_type":"Reddit Thread","workflow_stage":"Awaiting Execution QC","current_version":1,"submitted_content":"When comparing zero-fee RuPay UPI credit cards, check merchant acceptance, reward cap per billing cycle, and statement auto-debit reliability rather than headline cashback percentages."}'::jsonb, v_actor),
    ('90000000-0000-4000-8000-000000000005', v_agency, '40000000-0000-4000-8000-000000000002', 'task', 'Reddit Thread: Tax-saving ELSS vs NPS comparison for FY 2026-27', '2026-12-01', '2026-12-14', 'approved',
      '{"service":"Reddit Marketing (Tier 2)","deliverable_type":"Reddit Thread","workflow_stage":"Released to Client","qc_score":91,"ai_approved_internal":true}'::jsonb, v_actor),

    -- Aranya Wellness (Tier 3 Reddit)
    ('90000000-0000-4000-8000-000000000006', v_agency, '40000000-0000-4000-8000-000000000003', 'task', 'Reddit Thread: Ingredient checklist for sensitive skin barrier repair', '2026-12-01', '2026-12-19', 'approved',
      '{"service":"Reddit Marketing (Tier 3)","deliverable_type":"Reddit Thread","workflow_stage":"Released to Client","qc_score":95,"ai_approved_internal":true}'::jsonb, v_actor),

    -- Zestora Foods (Delayed tasks for Churn Radar)
    ('90000000-0000-4000-8000-000000000007', v_agency, '40000000-0000-4000-8000-000000000004', 'task', 'SEO Article: High-protein healthy Indian evening snacks guide', '2026-12-01', '2026-12-05', 'rework',
      '{"service":"SEO Retainer","deliverable_type":"SEO Article","workflow_stage":"Revision Required","qc_score":68}'::jsonb, v_actor),
    ('90000000-0000-4000-8000-000000000008', v_agency, '40000000-0000-4000-8000-000000000004', 'task', 'On-Page Optimization: Millet snacks collection page metadata', '2026-12-01', '2026-12-08', 'open',
      '{"service":"SEO Retainer","deliverable_type":"On-page Optimization","workflow_stage":"In Progress"}'::jsonb, v_actor),

    -- Nirmaan Infra (SEO + Content)
    ('90000000-0000-4000-8000-000000000009', v_agency, '40000000-0000-4000-8000-000000000005', 'task', 'Technical SEO Fix: B2B TMT steel grade specification schema markup', '2026-12-01', '2026-12-16', 'approved',
      '{"service":"SEO + Content Strategy","deliverable_type":"Technical SEO Fix","workflow_stage":"Released to Client","qc_score":93}'::jsonb, v_actor);
END $$;

COMMIT;
