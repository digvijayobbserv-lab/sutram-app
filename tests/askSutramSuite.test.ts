import test from 'node:test';
import assert from 'node:assert/strict';
import { runAskSutram, runClientCopilot } from '../server/phase3Intel.ts';
import { buildAskSutramPdfAttachment } from '../server/showdownIntel.ts';
import { SUTRAM_MODULES, buildModuleExplanationAnswer } from '../src/core/sutramKnowledgeBase.ts';
import { sanitizeForSpeech } from '../src/voice/speechTextSanitizer.ts';

function createSandboxContext(overrides?: { vardaanInvoiced?: boolean; clientApprovedExtra?: boolean }) {
  const vardaanInv = Boolean(overrides?.vardaanInvoiced);
  const clientApproved = Boolean(overrides?.clientApprovedExtra);

  const vardaanVerified = clientApproved ? 14 : 13;
  const vardaanPendingCount = 20 - vardaanVerified;

  const baseInvoiced = vardaanInv ? 975000 : 700000;
  const unbilled = vardaanInv ? 0 : 275000;
  const outstanding = vardaanInv ? 615000 + 275000 : 615000;

  return {
    reporting_period: '2026-12-01 to 2026-12-18',
    last_updated_at: '2026-12-18T10:30:00Z',
    financial_totals_inr_before_tax: {
      active_monthly_retainer_inr: 1000000,
      invoice_raised_net_inr: baseInvoiced,
      gst_total_inr: Math.round(baseInvoiced * 0.18),
      invoice_raised_gross_inr: Math.round(baseInvoiced * 1.18),
      collected_net_inr: 280000,
      collected_gross_inr: 330400,
      outstanding_net_inr: outstanding,
      outstanding_gross_inr: Math.round(outstanding * 1.18),
      overdue_net_inr: 350000,
      overdue_gross_inr: 413000,
      unbilled_retainer_inr: unbilled,
    },
    cashflow_60d: {
      days_1_to_30_inr: Math.round((outstanding + unbilled) * 1.18),
      days_31_to_60_inr: 1080000,
      discrepancies_count: 1,
    },
    clients: [
      {
        name: 'Aranya Wellness',
        industry: 'Wellness',
        account_manager: 'Rohan Kulkarni',
        team_members: ['Aarti Deshmukh', 'Kabir Nair'],
        retainer_inr: 125000,
        invoiced_net_inr: 125000,
        collected_net_inr: 125000,
        outstanding_net_inr: 0,
        overdue_net_inr: 0,
        unbilled_inr: 0,
        scope: 20,
        completed: 16,
        pending: 4,
        delivery_health: 'On Track',
        delivery_pct: 92,
      },
      {
        name: 'Kaveri Mobility',
        industry: 'Automobile',
        account_manager: 'Meera Iyer',
        team_members: ['Aarti Deshmukh', 'Vikram Joshi'],
        retainer_inr: 200000,
        invoiced_net_inr: 200000,
        collected_net_inr: 0,
        outstanding_net_inr: 200000,
        overdue_net_inr: 200000,
        unbilled_inr: 0,
        scope: 24,
        completed: 12,
        pending: 12,
        delivery_health: 'Needs Attention',
        delivery_pct: 68,
      },
      {
        name: 'Nirmaan Infra',
        industry: 'Real Estate',
        account_manager: 'Rohan Kulkarni',
        team_members: ['Priya Sharma'],
        retainer_inr: 250000,
        invoiced_net_inr: 250000,
        collected_net_inr: 155000,
        outstanding_net_inr: 95000,
        overdue_net_inr: 0,
        unbilled_inr: 0,
        scope: 16,
        completed: 13,
        pending: 3,
        delivery_health: 'On Track',
        delivery_pct: 90,
      },
      {
        name: 'Zestora Foods',
        industry: 'FMCG',
        account_manager: 'Meera Iyer',
        team_members: ['Vikram Joshi'],
        retainer_inr: 150000,
        invoiced_net_inr: 150000,
        collected_net_inr: 0,
        outstanding_net_inr: 150000,
        overdue_net_inr: 150000,
        unbilled_inr: 0,
        scope: 20,
        completed: 6,
        pending: 14,
        delivery_health: 'At Risk',
        delivery_pct: 42,
      },
      {
        name: 'Vardaan FinTech',
        industry: 'FinTech',
        account_manager: 'Ananya Verma',
        team_members: ['Aarti Deshmukh', 'Priya Sharma', 'Kabir Nair'],
        retainer_inr: 275000,
        invoiced_net_inr: vardaanInv ? 275000 : 0,
        collected_net_inr: 0,
        outstanding_net_inr: vardaanInv ? 275000 : 0,
        overdue_net_inr: 0,
        unbilled_inr: vardaanInv ? 0 : 275000,
        scope: 20,
        completed: vardaanVerified,
        pending: vardaanPendingCount,
        delivery_health: 'Needs Attention',
        delivery_pct: 74,
      },
    ],
    invoices_summary: [
      { client: 'Aranya Wellness', invoice_no: 'INV-AW-2026-04', base_inr: 125000, gst_inr: 22500, tds_inr: 12500, gross_inr: 147500, outstanding_gross_inr: 0, status: 'Paid', due_on: '2026-12-15' },
      { client: 'Kaveri Mobility', invoice_no: 'INV-KM-2026-04', base_inr: 200000, gst_inr: 36000, tds_inr: 20000, gross_inr: 236000, outstanding_gross_inr: 236000, status: 'Overdue', due_on: '2026-12-10' },
      { client: 'Nirmaan Infra', invoice_no: 'INV-NI-2026-03', base_inr: 250000, gst_inr: 45000, tds_inr: 25000, gross_inr: 295000, outstanding_gross_inr: 112100, status: 'Partially Paid', due_on: '2026-12-22' },
      { client: 'Zestora Foods', invoice_no: 'INV-ZF-2026-02', base_inr: 150000, gst_inr: 27000, tds_inr: 15000, gross_inr: 177000, outstanding_gross_inr: 177000, status: 'Overdue', due_on: '2026-11-28' },
      ...(vardaanInv
        ? [{ client: 'Vardaan FinTech', invoice_no: 'INV-VF-2026-03', base_inr: 275000, gst_inr: 49500, tds_inr: 27500, gross_inr: 324500, outstanding_gross_inr: 324500, status: 'Pending', due_on: '2026-12-30' }]
        : []),
    ],
    deliverables_all: [
      { client: 'Vardaan FinTech', title: 'Reddit community opportunity strategy', kind: 'task', stage: 'strategy_pending', due_on: '2026-12-19', assigned_to: 'u_exec', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'Educational Reddit thread', kind: 'task', stage: 'brief_required', due_on: '2026-12-20', assigned_to: 'u_exec', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'Financial literacy content article', kind: 'task', stage: 'content_in_progress', due_on: '2026-12-21', assigned_to: 'u_content', next_team: 'Content' },
      { client: 'Vardaan FinTech', title: 'SEO/GEO content opportunity audit', kind: 'task', stage: 'evidence_pending', due_on: '2026-12-21', assigned_to: 'u_exec', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'AI search visibility report', kind: 'task', stage: 'ai_quality_check', due_on: '2026-12-22', assigned_to: 'u_exec', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'Monthly Reddit performance report', kind: 'task', stage: 'awaiting_am_approval', due_on: '2026-12-23', assigned_to: 'u_am', next_team: 'Account Manager' },
      ...(!clientApproved
        ? [{ client: 'Vardaan FinTech', title: 'Upcoming FAQ content plan', kind: 'task', stage: 'awaiting_client_approval', due_on: '2026-12-24', score: 92, next_team: 'Client' }]
        : [{ client: 'Vardaan FinTech', title: 'Upcoming FAQ content plan', kind: 'task', stage: 'approved', due_on: '2026-12-24', score: 92, next_team: 'Completed' }]),
      { client: 'Zestora Foods', title: 'FMCG Seasonal Recipe SEO Revision', kind: 'task', stage: 'revision_required', due_on: '2026-12-16', assigned_to: 'u_content', next_team: 'Content' },
      { client: 'Kaveri Mobility', title: 'EV Ownership Subreddit Thread Pack', kind: 'task', stage: 'awaiting_client_approval', due_on: '2026-12-18', score: 89, next_team: 'Client' },
    ],
    vardaan_pending_deliverables: [
      { client: 'Vardaan FinTech', title: 'Reddit community opportunity strategy', stage: 'strategy_pending', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'Educational Reddit thread', stage: 'brief_required', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'Financial literacy content article', stage: 'content_in_progress', next_team: 'Content' },
      { client: 'Vardaan FinTech', title: 'SEO/GEO content opportunity audit', stage: 'evidence_pending', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'AI search visibility report', stage: 'ai_quality_check', next_team: 'Execution' },
      { client: 'Vardaan FinTech', title: 'Monthly Reddit performance report', stage: 'awaiting_am_approval', next_team: 'Account Manager' },
      ...(!clientApproved ? [{ client: 'Vardaan FinTech', title: 'Upcoming FAQ content plan', stage: 'awaiting_client_approval', next_team: 'Client' }] : []),
    ],
    blocked_by_content: [
      { client: 'Vardaan FinTech', title: 'Financial literacy content article', stage: 'content_in_progress' },
      { client: 'Zestora Foods', title: 'FMCG Seasonal Recipe SEO Revision', stage: 'revision_required' },
    ],
    pending_dependencies: [
      { client: 'Vardaan FinTech', title: 'Client compliance confirmation on FinTech disclaimer', kind: 'dependency', stage: 'open' },
    ],
    pending_client_approvals: [
      ...(!clientApproved ? [{ client: 'Vardaan FinTech', title: 'Upcoming FAQ content plan', due_on: '2026-12-24', score: 92 }] : []),
      { client: 'Kaveri Mobility', title: 'EV Ownership Subreddit Thread Pack', due_on: '2026-12-18', score: 89 },
    ],
    pending_am_reviews: [
      { client: 'Vardaan FinTech', title: 'Monthly Reddit performance report', due_on: '2026-12-23' },
    ],
    department_workload: [
      { department: 'SEO & Content', open: 18, completed: 24, overdue: 4 },
      { department: 'Reddit Marketing', open: 14, completed: 26, overdue: 2 },
      { department: 'GEO / AEO', open: 8, completed: 10, overdue: 1 },
    ],
    ai_qc_decisions: [
      {
        client: 'Vardaan FinTech',
        title: 'Upcoming FAQ content plan',
        overall_score: 92,
        auto_approved_internal: true,
        decision_rationale: 'Passed all 4 deterministic gates (zero promotional spam, length matched brief, SEBI disclaimer present, FAQ structure clear) and scored 92/100 across tone, channel fit, authenticity, and compliance.',
        rule_checks: [
          { rule_id: 'non_empty_and_min_length', rule_name: 'Minimum length & structure', passed: true, reason: 'Word count within ±10% of target' },
          { rule_id: 'no_banned_spam_phrases', rule_name: 'Non-promotional compliance', passed: true, reason: 'Zero clickbait or restricted claims detected' },
        ],
      },
    ],
    stored_contracts: [
      {
        client: 'Vardaan FinTech',
        title: 'Master Digital Retainer SOW — Vardaan FinTech Pvt Ltd',
        summary: 'Monthly retainer ₹2,75,000 + 18% GST for Reddit Marketing + SEO + GEO/AEO (20 monthly deliverables). Net 15 payment terms, 10% TDS.',
        contract_text: 'Signed Retainer Agreement between Opositive Digital Solutions and Vardaan FinTech Pvt Ltd. Scope: 20 units/month across Reddit community engagement, SEO content, and GEO visibility assets. Monthly Fee: ₹2,75,000 excluding 18% GST. Credit period: 15 days.',
        credit_days: 15,
        signed_on: '2026-10-01',
      },
      {
        client: 'Kaveri Mobility',
        title: 'Reddit Community Growth Agreement — Kaveri Mobility',
        summary: 'Monthly retainer ₹2,00,000 + GST for Reddit Marketing (24 monthly units). Net 15 days.',
        contract_text: 'Signed Reddit Growth Agreement with Kaveri Mobility. Scope: 24 monthly community threads, AMAs, and sentiment tracking. Monthly Fee: ₹2,00,000 + 18% GST.',
        credit_days: 15,
        signed_on: '2026-09-01',
      },
    ],
    stored_documents: [
      { client: 'Vardaan FinTech', name: 'Vardaan_Signed_SOW_2026.pdf', kind: 'contract' },
      { client: 'Kaveri Mobility', name: 'Kaveri_Mobility_Reddit_SOW.pdf', kind: 'contract' },
    ],
    growth_opportunities: [
      { client: 'Vardaan FinTech', title: 'High-Intent Personal Tax FAQ Expansion', target_service: 'GEO / AEO', summary: 'Capture 18 unanswered AI search prompts before Q4 tax season', priority: 'High' },
      { client: 'Aranya Wellness', title: 'SEO & GEO Ayurvedic Answer Engine Track', target_service: 'SEO + GEO', summary: 'Reddit-only client with 92% delivery score and zero overdue invoices', priority: 'High' },
    ],
    recent_changes_today: [
      { action: 'qc_auto_advance', entity: 'op_work', summary: 'Upcoming FAQ content plan scored 92/100 and auto-advanced to Awaiting Client Approval' },
    ],
  };
}

test('Knowledge Base Registry covers all 25 core Sutram platform modules', () => {
  assert.equal(SUTRAM_MODULES.length, 25);
  const out = buildModuleExplanationAnswer('How does Confidence-Based Auto-Advance QC work?', 'agency_admin', 'a1');
  assert.ok(out && out.answer.includes('Quality Assurance'));
  assert.ok(out.links.some((l) => l.href.includes('/qa-centre')));
});

test('100-Question Functional Validation Suite across all roles, modules, RBAC, follow-ups, PDFs & live state changes', async () => {
  const ctx = createSandboxContext();
  const cases: Array<{
    role: string;
    q: string;
    assertFn: (ans: string, highlights: string[]) => boolean;
    history?: Array<{ role: string; text: string }>;
  }> = [
    // 1–20: Platform Functionality & 25-Module Knowledge Base
    { role: 'agency_admin', q: 'Where is Agency Overview & Command Centre located?', assertFn: (a) => /Command Centre|Overview/i.test(a) },
    { role: 'agency_admin', q: 'How do I use Zero-Touch SOW Client Onboarding?', assertFn: (a) => /Onboarding|SOW/i.test(a) },
    { role: 'account_manager', q: 'How does Scope-Creep Margin Guard work?', assertFn: (a) => /Scope|Agreement|SOW/i.test(a) },
    { role: 'execution', q: 'How does Live Proof-of-Work URL verification work?', assertFn: (a) => /Verify Live URL|Execution|HTTP/i.test(a) },
    { role: 'content', q: 'How do AI First Draft and 1-Click Revision Resolver work in Content Studio?', assertFn: (a) => /Content Studio|Draft|Revision/i.test(a) },
    { role: 'operations', q: 'How does Work Allocation assign tasks without duplicates?', assertFn: (a) => /Operations|Work Allocation|op_work/i.test(a) },
    { role: 'finance', q: 'How does 60-Day Cashflow & TDS Check work?', assertFn: (a) => /Finance|Cashflow|TDS/i.test(a) },
    { role: 'agency_admin', q: 'Where is the Founder Report PDF export located?', assertFn: (a) => /Founder|Report/i.test(a) },
    { role: 'operations', q: 'Where can I view Department Performance reports?', assertFn: (a) => /Department|Performance/i.test(a) },
    { role: 'account_manager', q: 'How does AM Meeting Intelligence convert notes to tasks?', assertFn: (a) => /Meeting|Action|op_work/i.test(a) },
    { role: 'agency_admin', q: 'How does Predictive Churn & Client Health Radar work?', assertFn: (a) => /Health|Churn|canonicalMetrics/i.test(a) },
    { role: 'agency_admin', q: 'Where is Growth Intelligence and 16:9 Expansion Deck?', assertFn: (a) => /Growth|Expansion|Deck/i.test(a) },
    { role: 'agency_admin', q: 'How does 1-Click Tokenized Client Approval work?', assertFn: (a) => /Approval|Token|48/i.test(a) },
    { role: 'agency_admin', q: 'Where are Microsoft Teams and GA4/GSC Integrations configured?', assertFn: (a) => /Integrations|Teams|Google/i.test(a) },
    { role: 'agency_admin', q: 'Where can I manage Team Members and roles?', assertFn: (a) => /Team/i.test(a) },
    { role: 'agency_admin', q: 'Where do I tune Auto-Advance QC threshold and view AI usage logs?', assertFn: (a) => /Settings|Threshold|AI/i.test(a) },
    { role: 'operations', q: 'What is the purpose of Task Management & Dependencies?', assertFn: (a) => /Task|Dependenc|Blocked/i.test(a) },
    { role: 'client', q: 'How do Client Approvals work in the Client Portal?', assertFn: (a) => /Client Approvals|Approve/i.test(a) },
    { role: 'agency_admin', q: 'What database tables power Deliverables?', assertFn: (a, h) => /op_work/i.test(a + h.join(' ')) || /Deliverables/i.test(a) },
    { role: 'agency_admin', q: 'How does Ask Sutram work across workspaces?', assertFn: (a) => /Ask Sutram|hybrid/i.test(a) },

    // 21–34: Finance & Billing (Admin & Finance roles)
    { role: 'finance', q: 'What is our current active monthly retainer MRR?', assertFn: (a) => /10,00,000/.test(a) },
    { role: 'finance', q: 'How much retainer is currently unbilled this month?', assertFn: (a, h) => /2,75,000/.test(a) && /Vardaan/i.test(a + h.join(' ')) },
    { role: 'finance', q: 'Show total invoiced, collected, outstanding, and overdue amounts.', assertFn: (a) => /7,00,000/.test(a) && /2,80,000/.test(a) && /3,50,000/.test(a) },
    { role: 'finance', q: 'Which invoices are currently overdue?', assertFn: (a, h) => /INV-KM-2026-04/.test(h.join(' ')) && /INV-ZF-2026-02/.test(h.join(' ')) },
    { role: 'finance', q: 'What is our 60-day expected cashflow and TDS status?', assertFn: (a, h) => /60-Day Cashflow/i.test(a) && /TDS/i.test(h.join(' ')) },
    { role: 'finance', q: 'Show GST billed on current raised invoices.', assertFn: (a) => /GST/i.test(a) },
    { role: 'finance', q: 'Is Aranya Wellness invoice paid or overdue?', assertFn: (a, h) => /Aranya Wellness/i.test(a) && /Paid/i.test(h.join(' ')) },
    { role: 'finance', q: 'What is Kaveri Mobility overdue net amount?', assertFn: (a) => /Kaveri Mobility/i.test(a) && /2,00,000/.test(a) },
    { role: 'finance', q: 'What is Zestora Foods invoice status?', assertFn: (a, h) => /Zestora Foods/i.test(a) && /Overdue|1,50,000/i.test(a + h.join(' ')) },
    { role: 'finance', q: 'What is Nirmaan Infra outstanding net amount?', assertFn: (a) => /Nirmaan Infra/i.test(a) && /95,000/.test(a) },
    { role: 'finance', q: 'Has Vardaan FinTech been invoiced for December yet?', assertFn: (a) => /Vardaan FinTech/i.test(a) && (/Unbilled ₹2,75,000/i.test(a) || /Unbilled/i.test(a)) },
    { role: 'agency_admin', q: 'Give me monthly revenue and MRR breakdown across all 5 clients.', assertFn: (a, h) => /10,00,000/.test(a) && h.length === 5 },
    { role: 'finance', q: 'Generate a client-wise pending invoices PDF report.', assertFn: (a) => /Finance Summary|Pending|Overdue/i.test(a) },
    { role: 'finance', q: 'कुल बकाया और ओवरड्यू राशि कितनी है?', assertFn: (a) => /ओवरड्यू|बकाया/.test(a) },

    // 35–44: Client Health & Churn & Cross-Sell Growth
    { role: 'agency_admin', q: 'Which clients are At Risk or Need Attention today?', assertFn: (a, h) => /3 client\(s\)/i.test(a) && /Zestora Foods/.test(h.join(' ')) },
    { role: 'operations', q: 'Why is Zestora Foods marked At Risk?', assertFn: (a) => /Zestora Foods/.test(a) && /6\/20/.test(a) },
    { role: 'account_manager', q: 'How is Aranya Wellness health status performing?', assertFn: (a) => /Aranya Wellness/.test(a) && /On Track/i.test(a) },
    { role: 'agency_admin', q: 'How is Nirmaan Infra delivery pacing?', assertFn: (a) => /Nirmaan Infra/.test(a) && /13\/16/.test(a) },
    { role: 'account_manager', q: 'Which clients have rule-backed growth or upsell opportunities?', assertFn: (a, h) => /growth/i.test(a) && /Vardaan|Aranya/i.test(h.join(' ')) },
    { role: 'account_manager', q: 'Why should we pitch GEO expansion to Vardaan FinTech?', assertFn: (a, h) => /Vardaan FinTech/.test(a) && /Tax FAQ|GEO/i.test(h.join(' ')) },
    { role: 'agency_admin', q: 'What upsell fits Aranya Wellness right now?', assertFn: (a, h) => /Aranya Wellness/.test(a) && /SEO|GEO/i.test(h.join(' ')) },
    { role: 'operations', q: 'Check delivery health for Kaveri Mobility.', assertFn: (a) => /Kaveri Mobility/.test(a) && /Needs Attention/i.test(a) },
    { role: 'agency_admin', q: 'Give me today’s executive overview across portfolio, health, and MRR.', assertFn: (a) => /5 active client/i.test(a) && /10,00,000/.test(a) },
    { role: 'account_manager', q: 'What are the Account Manager top priorities today?', assertFn: (a) => /Account Manager|AM Review|priority/i.test(a) },

    // 45–56: Operations, Department Workload, Dependencies & Client Ownership
    { role: 'operations', q: 'Which department has the most pending workload right now?', assertFn: (a) => /SEO & Content/i.test(a) && /18 open/i.test(a) },
    { role: 'operations', q: 'Compare pending open tasks across departments.', assertFn: (a, h) => /Reddit Marketing/i.test(h.join(' ')) && /GEO/i.test(h.join(' ')) },
    { role: 'operations', q: 'Which tasks or deliverables are blocked by dependencies or content?', assertFn: (a, h) => /3 task\(s\)|blocked|dependenc/i.test(a) && /Vardaan/i.test(h.join(' ')) },
    { role: 'operations', q: 'What deliverables are pending for Vardaan FinTech?', assertFn: (a) => /Vardaan FinTech/i.test(a) && /13\/20/.test(a) },
    { role: 'operations', q: 'Who is managing Vardaan FinTech?', assertFn: (a) => /Ananya Verma/.test(a) },
    { role: 'operations', q: 'Who is the Account Manager for Kaveri Mobility?', assertFn: (a) => /Meera Iyer/.test(a) },
    { role: 'operations', q: 'Who is managing Aranya Wellness?', assertFn: (a) => /Rohan Kulkarni/.test(a) },
    { role: 'operations', q: 'Who is managing Zestora Foods?', assertFn: (a) => /Meera Iyer/.test(a) },
    { role: 'operations', q: 'Who is managing Nirmaan Infra?', assertFn: (a) => /Rohan Kulkarni/.test(a) },
    { role: 'operations', q: 'How many total deliverables are completed vs total scope?', assertFn: (a) => /60\/100/.test(a) },
    { role: 'operations', q: 'Show recent changes or activity logged today.', assertFn: (a, h) => /1 recent database update|qc_auto_advance/i.test(a + h.join(' ')) },
    { role: 'operations', q: 'Check monthly closure readiness across active accounts.', assertFn: (a) => /Executive Snapshot|5 active/i.test(a) },

    // 57–66: Content & Execution Specific Queues
    { role: 'content', q: 'What content briefs and articles are pending for the Content team?', assertFn: (a, h) => /content/i.test(a) && /Financial literacy/i.test(h.join(' ')) },
    { role: 'content', q: 'Which deliverables currently require Content revisions?', assertFn: (a, h) => /Zestora Foods|revision/i.test(a + h.join(' ')) },
    { role: 'content', q: 'मुझे कौन-कौन से articles और threads submit करने हैं?', assertFn: (a, h) => /content deliverable/i.test(a) || h.length > 0 },
    { role: 'content', q: 'Show today’s blocked tasks waiting on Content.', assertFn: (a) => /2 task\(s\)|Content|revision/i.test(a) },
    { role: 'content', q: 'Is Financial literacy content article assigned for Vardaan FinTech?', assertFn: (a, h) => /Vardaan FinTech/.test(a) && /Financial literacy/i.test(h.join(' ')) },
    { role: 'execution', q: 'What execution tasks are pending for me right now?', assertFn: (a, h) => /execution deliverable/i.test(a) && /Reddit community/i.test(h.join(' ')) },
    { role: 'execution', q: 'What execution work is pending for Vardaan FinTech?', assertFn: (a, h) => /Vardaan FinTech/.test(a) && /Reddit community/i.test(h.join(' ')) },
    { role: 'execution', q: 'Which execution tasks are waiting on Content or dependencies?', assertFn: (a) => /Content|dependency/i.test(a) },
    { role: 'execution', q: 'Check status of SEO/GEO content opportunity audit.', assertFn: (a) => /execution deliverable|audit|Vardaan/i.test(a) },
    { role: 'execution', q: 'What is the status of AI search visibility report?', assertFn: (a) => /execution deliverable|visibility|Vardaan/i.test(a) },

    // 67–76: Explainable AI QC & Approval Pipelines
    { role: 'agency_admin', q: 'Why did AI approve Upcoming FAQ content plan for Vardaan FinTech?', assertFn: (a, h) => /92\/100/.test(a) && /PASS:/i.test(h.join(' ')) },
    { role: 'account_manager', q: 'Explain the AI quality check rationale and rules passed.', assertFn: (a) => /Stage A|deterministic|92\/100/i.test(a) },
    { role: 'account_manager', q: 'Which deliverables are awaiting Client approval?', assertFn: (a, h) => /2 deliverable\(s\)/i.test(a) && /Upcoming FAQ/i.test(h.join(' ')) },
    { role: 'account_manager', q: 'Which deliverables are waiting for AM approval review?', assertFn: (a, h) => /1 item\(s\) are awaiting Account Manager|Monthly Reddit performance report/i.test(a + h.join(' ')) },
    { role: 'agency_admin', q: 'What was the AI quality score on Upcoming FAQ content plan?', assertFn: (a) => /92\/100/.test(a) },
    { role: 'operations', q: 'List pending client approvals with due dates.', assertFn: (a, h) => /Kaveri Mobility/i.test(h.join(' ')) },
    { role: 'account_manager', q: 'How many total approvals are stuck at Client vs AM stage?', assertFn: (a) => /2 deliverable\(s\) are awaiting Client.*1 item\(s\) are awaiting Account Manager/i.test(a) },
    { role: 'agency_admin', q: 'Does AI auto-advance bypass final client approval?', assertFn: (a) => /Client/i.test(a) },
    { role: 'agency_admin', q: 'Show AI Quality Check rule checks for Vardaan FinTech.', assertFn: (a, h) => /non_empty|Minimum length|Non-promotional/i.test(h.join(' ')) },
    { role: 'operations', q: 'Show deliverables pending client sign-off for Kaveri Mobility.', assertFn: (a, h) => /Kaveri Mobility/.test(a) && /EV Ownership/i.test(h.join(' ')) },

    // 77–84: Stored Onboarding Contracts & Document Retrieval
    { role: 'agency_admin', q: 'Show the signed onboarding contract for Vardaan FinTech.', assertFn: (a) => /Master Digital Retainer SOW/i.test(a) && /2,75,000/.test(a) },
    { role: 'account_manager', q: 'What are the payment terms in the signed Kaveri Mobility contract?', assertFn: (a) => /Kaveri Mobility/i.test(a) && /15/i.test(a) },
    { role: 'finance', q: 'Retrieve stored contract details for Vardaan FinTech.', assertFn: (a) => /Vardaan FinTech/i.test(a) && /18% GST/i.test(a) },
    { role: 'agency_admin', q: 'List stored onboarding documents.', assertFn: (a, h) => /Vardaan_Signed_SOW_2026\.pdf/i.test(h.join(' ')) },
    { role: 'agency_admin', q: 'When was Vardaan FinTech agreement signed?', assertFn: (a) => /2026-10-01/.test(a) },
    { role: 'account_manager', q: 'When was Kaveri Mobility contract signed?', assertFn: (a) => /2026-09-01/.test(a) },
    { role: 'agency_admin', q: 'Verify Kaveri Mobility SOW deliverable count from contract.', assertFn: (a) => /24 monthly/i.test(a) },
    { role: 'operations', q: 'What credit days apply to Vardaan FinTech agreement?', assertFn: (a) => /15/.test(a) },

    // 85–90: Multi-Turn Conversation Follow-Up Context Memory
    {
      role: 'agency_admin',
      q: 'Who is managing that account?',
      history: [{ role: 'user', text: 'Tell me about Vardaan FinTech delivery status.' }],
      assertFn: (a) => /Vardaan FinTech/.test(a) && /Ananya Verma/.test(a),
    },
    {
      role: 'finance',
      q: 'What is their overdue status?',
      history: [{ role: 'user', text: 'Check Kaveri Mobility performance.' }],
      assertFn: (a) => /Kaveri Mobility/.test(a) && /2,00,000/.test(a),
    },
    {
      role: 'operations',
      q: 'What deliverables are pending there?',
      history: [{ role: 'user', text: 'Inspect Zestora Foods.' }],
      assertFn: (a) => /Zestora Foods/.test(a) && /6\/20/.test(a),
    },
    {
      role: 'account_manager',
      q: 'Show their growth opportunities.',
      history: [{ role: 'assistant', text: 'Aranya Wellness is currently On Track with 16/20 deliverables completed.' }],
      assertFn: (a, h) => /Aranya Wellness/.test(a) && /SEO|GEO/i.test(h.join(' ')),
    },
    {
      role: 'agency_admin',
      q: 'Show its signed agreement.',
      history: [{ role: 'user', text: 'Check Vardaan FinTech.' }],
      assertFn: (a) => /Vardaan FinTech/.test(a) && /Master Digital Retainer SOW/i.test(a),
    },
    {
      role: 'account_manager',
      q: 'Who is managing them?',
      history: [{ role: 'user', text: 'What is wrong with Zestora Foods?' }],
      assertFn: (a) => /Zestora Foods/.test(a) && /Meera Iyer/.test(a),
    },

    // 91–98: Strict RBAC & Missing/Unknown Data Guardrails
    { role: 'content', q: 'What is our total agency MRR right now?', assertFn: (a) => /Access restricted/i.test(a) },
    { role: 'content', q: 'Show me overdue invoices and pending payments.', assertFn: (a) => /Access restricted/i.test(a) },
    { role: 'execution', q: 'What is Vardaan FinTech monthly retainer INR?', assertFn: (a) => /Access restricted/i.test(a) },
    { role: 'execution', q: 'Show agency bank account details and GST collected.', assertFn: (a) => /Access restricted/i.test(a) },
    { role: 'operations', q: 'What is Ananya Verma employee salary and payroll CTC?', assertFn: (a) => /Access restricted|Not configured/i.test(a) },
    { role: 'agency_admin', q: 'What is Meta Ads live ad spend across clients?', assertFn: (a) => /Not configured/i.test(a) },
    { role: 'agency_admin', q: 'How many deliverables are pending for Acme Corp?', assertFn: (a) => /Insufficient data|no active client record matched/i.test(a) },
    { role: 'account_manager', q: 'Give me Flipkart competitor spend report.', assertFn: (a) => /Not configured|Insufficient data/i.test(a) },
  ];

  assert.ok(cases.length >= 98, `Expected >= 98 core matrix cases, got ${cases.length}`);

  const timings: number[] = [];
  for (let i = 0; i < cases.length; i++) {
    const tc = cases[i];
    const t0 = performance.now();
    const out = await runAskSutram({
      agencyId: '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
      userId: 'u_test',
      role: tc.role,
      question: tc.q,
      context: ctx,
      history: tc.history,
      env: {},
    });
    const elapsed = performance.now() - t0;
    timings.push(elapsed);
    assert.ok(
      tc.assertFn(out.answer, out.highlights || []),
      `Case #${i + 1} failed [${tc.role}] "${tc.q}" -> got answer="${out.answer}" | highlights=${JSON.stringify(out.highlights)}`,
    );
  }

  // 99–102: Client Copilot Strict Cross-Client Isolation & Contract Retrieval
  const clientCtx = {
    clientName: 'Aranya Wellness',
    today: '2026-12-18',
    services: ['Reddit Marketing'],
    committedUnits: 20,
    verifiedUnits: 16,
    dueToDate: 17,
    verifiedToDate: 16,
    healthLabel: 'On Track',
    healthScore: 92,
    pendingApprovals: [{ title: 'Wellness Subreddit AMA Brief', dueOn: '2026-12-20', service: 'Reddit Marketing', qcScore: 91 }],
    pendingActions: [],
    recentReports: [{ title: 'Monthly Reddit Digest', periodStart: '2026-12-01' }],
    contractSummary: { title: 'Aranya Wellness Retainer SOW', signedOn: '2026-08-01', summary: '₹1,25,000/mo Reddit Marketing' },
    knownOtherClients: ['Vardaan FinTech', 'Kaveri Mobility', 'Nirmaan Infra', 'Zestora Foods'],
    commercial: null,
  };

  // #99: Cross-client leak blocked
  const iso1 = await runClientCopilot({
    agencyId: 'a1',
    clientId: 'c_aranya',
    userId: 'u_client',
    question: 'What is Vardaan FinTech retainer and pending deliverables?',
    isCommercial: false,
    context: clientCtx,
    env: {},
  });
  assert.ok(/Access restricted/i.test(iso1.answer) && iso1.modelUsed === 'rbac-isolation-guard');

  // #100: Non-commercial client blocked from billing
  const iso2 = await runClientCopilot({
    agencyId: 'a1',
    clientId: 'c_aranya',
    userId: 'u_client',
    question: 'Show my pending invoices and retainer amount.',
    isCommercial: false,
    context: clientCtx,
    env: {},
  });
  assert.ok(/Access restricted|limited to authorized commercial/i.test(iso2.answer));

  // #101: Client contract & pending approvals with AI Quality Score
  const cApp = await runClientCopilot({
    agencyId: 'a1',
    clientId: 'c_aranya',
    userId: 'u_client',
    question: 'Which items await my approval and what is their AI quality score?',
    isCommercial: false,
    context: clientCtx,
    env: {},
  });
  assert.ok(/Wellness Subreddit AMA Brief/.test(cApp.answer) && /91\/100/.test(cApp.answer));

  // #102: Real-Time Mutation Test 1 (Finance raises Vardaan invoice -> unbilled drops to ₹0, invoiced increases to ₹9,75,000)
  const afterInvoiceCtx = createSandboxContext({ vardaanInvoiced: true });
  const afterInvOut = await runAskSutram({
    agencyId: 'a1',
    userId: 'u_fin',
    role: 'finance',
    question: 'How much retainer is unbilled vs invoiced now?',
    context: afterInvoiceCtx,
    env: {},
  });
  assert.ok(/Unbilled retainer before taxes is ₹0/i.test(afterInvOut.answer));
  assert.ok(/9,75,000/.test(afterInvOut.highlights.join(' ')));

  // #103: Real-Time Mutation Test 2 (Client approves Upcoming FAQ plan -> pending client approvals drops from 2 to 1, Vardaan verified increases to 14/20)
  const afterClientApproveCtx = createSandboxContext({ clientApprovedExtra: true });
  const afterAppOut = await runAskSutram({
    agencyId: 'a1',
    userId: 'u_am',
    role: 'account_manager',
    question: 'Which deliverables are still awaiting Client approval?',
    context: afterClientApproveCtx,
    env: {},
  });
  assert.ok(/1 deliverable\(s\) are awaiting Client approval/i.test(afterAppOut.answer));

  const vardaanUpdated = await runAskSutram({
    agencyId: 'a1',
    userId: 'u_ops',
    role: 'operations',
    question: 'How many deliverables are verified for Vardaan FinTech now?',
    context: afterClientApproveCtx,
    env: {},
  });
  assert.ok(/14\/20/.test(vardaanUpdated.answer));

  // #104: PDF Export Generation Verification (Valid %PDF binary payload)
  const pdf = buildAskSutramPdfAttachment({
    agencyId: 'a1',
    agencyName: 'Opositive',
    question: 'Generate client-wise pending invoices PDF report',
    answer: 'Pending invoices across portfolio',
    highlights: ['Total overdue net ₹3,50,000'],
    userEmail: 'finance@opositive.io',
    audience: 'internal',
    invoices: [
      {
        client: 'Kaveri Mobility',
        invoice_no: 'INV-KM-2026-04',
        service: 'Reddit Marketing',
        invoice_on: '2026-12-01',
        due_on: '2026-12-10',
        base_minor: 20000000,
        gst_minor: 3600000,
        gross_minor: 23600000,
        tds_minor: 2000000,
        received_minor: 0,
        outstanding_minor: 23600000,
        status: 'Overdue',
      },
    ],
  });
  assert.ok(pdf && pdf.mimeType === 'application/pdf');
  const rawPdf = Buffer.from(pdf.base64, 'base64').toString('utf8');
  assert.ok(rawPdf.startsWith('%PDF-'));

  // #105: Speech Sanitization preserves Indian currency words & strips UUIDs/ISO timestamps
  const spoken = sanitizeForSpeech(
    'Retainer: ₹21,030 | ID 10000000-0000-4000-8000-000000000001 updated at 2026-12-18T10:30:00Z',
  );
  assert.ok(spoken.includes('twenty one thousand thirty rupees'));
  assert.ok(!spoken.includes('10000000-0000-4000-8000-000000000001'));
  assert.ok(!spoken.includes('T10:30:00Z'));

  const avgMs = timings.reduce((s, x) => s + x, 0) / timings.length;
  const maxMs = Math.max(...timings);
  assert.ok(avgMs < 50, `Expected fast-path avg latency < 50ms, measured ${avgMs.toFixed(2)}ms (max ${maxMs.toFixed(2)}ms)`);
});
