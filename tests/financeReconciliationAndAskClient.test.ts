import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCanonicalFinance } from '../src/core/canonicalMetrics.ts';
import { buildFounderReportSnapshot } from '../src/core/founderReportEngine.ts';
import { getAskSutramSuggestedPrompts } from '../src/core/askSutramPrompts.ts';

test('Canonical Finance & Founder Report reconcile Dec 2026 metrics to identical rupee and exclude draft/prior-month raised', () => {
  const clients = [
    { id: 'c1', name: 'Aranya Wellness', status: 'Active' },
    { id: 'c2', name: 'Kaveri Mobility', status: 'Active' },
    { id: 'c3', name: 'Nirmaan Infra', status: 'Active' },
    { id: 'c4', name: 'Zestora Foods', status: 'Active' },
    { id: 'c5', name: 'Vardaan FinTech', status: 'Active' },
  ];
  const projects = [
    { id: 'p1', client_id: 'c1', name: 'Reddit Marketing', status: 'active' },
    { id: 'p2', client_id: 'c2', name: 'Reddit Marketing', status: 'active' },
    { id: 'p3', client_id: 'c3', name: 'SEO / GEO', status: 'active' },
    { id: 'p4', client_id: 'c4', name: 'SEO / GEO', status: 'active' },
    { id: 'p5', client_id: 'c5', name: 'Reddit + SEO/GEO', status: 'active' },
  ];
  const contracts = [
    { id: 'ct1', project_id: 'p1', effective_on: '2026-09-01', terms: { monthly_retainer_inr: 125000, service: 'Reddit Marketing' } },
    { id: 'ct2', project_id: 'p2', effective_on: '2026-10-01', terms: { monthly_retainer_inr: 200000, service: 'Reddit Marketing' } },
    { id: 'ct3', project_id: 'p3', effective_on: '2026-11-01', terms: { monthly_retainer_inr: 250000, service: 'SEO / GEO' } },
    { id: 'ct4', project_id: 'p4', effective_on: '2026-10-01', terms: { monthly_retainer_inr: 150000, service: 'SEO / GEO' } },
    { id: 'ct5', project_id: 'p5', effective_on: '2026-11-01', terms: { monthly_retainer_inr: 275000, service: 'Reddit + SEO/GEO' } },
  ];
  const schedules = [
    { id: 's1', project_id: 'p1', service_on: '2026-12-01', base_minor: 12500000 },
    { id: 's2', project_id: 'p2', service_on: '2026-12-01', base_minor: 20000000 },
    { id: 's3', project_id: 'p3', service_on: '2026-12-01', base_minor: 25000000 },
    { id: 's4', project_id: 'p4', service_on: '2026-11-01', base_minor: 15000000 },
    { id: 's5', project_id: 'p5', service_on: '2026-12-01', base_minor: 27500000 },
  ];
  const invoices = [
    { id: 'i1', project_id: 'p1', state: 'historical', invoice_on: '2026-12-05', service_on: '2026-12-01', due_on: '2026-12-20', base_minor: 12500000, gst_minor: 2250000, gross_minor: 14750000 },
    { id: 'i2', project_id: 'p2', state: 'historical', invoice_on: '2026-12-05', service_on: '2026-12-01', due_on: '2026-12-20', base_minor: 20000000, gst_minor: 3600000, gross_minor: 23600000 },
    { id: 'i3', project_id: 'p3', state: 'historical', invoice_on: '2026-12-05', service_on: '2026-12-01', due_on: '2026-12-20', base_minor: 25000000, gst_minor: 4500000, gross_minor: 29500000 },
    // Zestora Foods Nov 2026 invoice (overdue, NOT raised in Dec 2026!)
    { id: 'i4', project_id: 'p4', state: 'historical', invoice_on: '2026-11-05', service_on: '2026-11-01', due_on: '2026-11-20', base_minor: 15000000, gst_minor: 2700000, gross_minor: 17700000 },
    // Vardaan FinTech DRAFT invoice (₹3,24,500 gross) MUST NOT count as invoiced/outstanding
    { id: 'i5', project_id: 'p5', state: 'draft', invoice_on: '2026-12-05', service_on: '2026-12-01', due_on: '2026-12-20', base_minor: 27500000, gst_minor: 4950000, gross_minor: 32450000 },
  ];
  const payments = [
    { invoice_id: 'i1', paid_on: '2026-12-10', cash_minor: 13500000, tds_minor: 1250000 }, // 1,25,000 base -> 1,47,500 gross
    { invoice_id: 'i2', paid_on: '2026-12-12', cash_minor: 10800000, tds_minor: 1000000 }, // 1,00,000 base (50% of 2,36,000 gross = 1,18,000)
    { invoice_id: 'i3', paid_on: '2026-12-14', cash_minor: 27000000, tds_minor: 2500000 }, // 2,50,000 base -> 2,95,000 gross
  ];

  // 1. Canonical Finance (Admin Overview / Finance / Ask Sutram)
  const canon = computeCanonicalFinance({
    contracts,
    schedules,
    invoices,
    payments,
    periodFrom: '2026-12-01',
    periodTo: '2026-12-18',
    today: '2026-12-18',
  });

  // 2. Founder Report Engine
  const founder = buildFounderReportSnapshot({
    agencyId: 'ag-1',
    agencyName: 'Opositive',
    generatedBy: 'Digvijay',
    range: { preset: 'this_month', label: 'This Month', from: '2026-12-01', to: '2026-12-18', timeZone: 'Asia/Kolkata' },
    clients,
    projects,
    contracts,
    schedules,
    invoices,
    payments,
    tasks: [],
  });

  assert.equal(canon.mrrMinor, 100000000); // ₹10,00,000
  assert.equal(canon.invoicedBaseMinor, 57500000); // ₹5,75,000 (Nov Zestora + Vardaan Draft excluded)
  assert.equal(canon.collectedBaseMinor, 47500000); // ₹4,75,000 Before Tax
  assert.equal(canon.collectedTotalMinor, 56050000); // ₹5,60,500 Cash+TDS Gross
  assert.equal(canon.outstandingBaseMinor, 25000000); // ₹2,50,000 (Kaveri ₹1L + Zestora ₹1.5L)
  assert.equal(canon.overdueBaseMinor, 15000000); // ₹1,50,000 (Zestora Nov overdue)
  assert.equal(canon.unbilledMinor, 27500000); // ₹2,75,000 (Vardaan Draft remains unbilled)

  // Assert Founder Report matches Canonical Finance to the exact paisa
  assert.equal(founder.financials.currentMrr, canon.mrrMinor);
  assert.equal(founder.financials.invoiced, canon.invoicedBaseMinor);
  assert.equal(founder.financials.collected, canon.collectedBaseMinor);
  assert.equal(founder.financials.outstanding, canon.outstandingBaseMinor);
  assert.equal(founder.financials.overdue, canon.overdueBaseMinor);
  assert.equal(founder.financials.unbilled, canon.unbilledMinor);
});

test('Invoice lifecycle excludes drafts/cancelled/void, applies credit notes, and role prompts enforce client isolation', () => {
  const fin = computeCanonicalFinance({
    invoices: [
      { id: 'd1', project_id: 'p1', state: 'draft', invoice_on: '2026-12-05', due_on: '2026-12-20', base_minor: 27500000, gst_minor: 4950000, gross_minor: 32450000 },
      { id: 'v1', project_id: 'p1', state: 'void', invoice_on: '2026-12-05', due_on: '2026-12-20', base_minor: 10000000, gst_minor: 1800000, gross_minor: 11800000 },
      { id: 'a1', project_id: 'p1', state: 'historical', invoice_on: '2026-12-05', due_on: '2026-12-20', base_minor: 10000000, gst_minor: 1800000, gross_minor: 11800000, credit_note_minor: 1800000 },
    ],
    payments: [
      { invoice_id: 'a1', paid_on: '2026-12-10', cash_minor: 9000000, tds_minor: 1000000 }, // +18L credit note = 118L settled
    ],
    periodFrom: '2026-12-01',
    periodTo: '2026-12-18',
    today: '2026-12-18',
  });
  assert.equal(fin.invoicedBaseMinor, 10000000);
  assert.equal(fin.outstandingMinor, 0);

  const clientPrompts = getAskSutramSuggestedPrompts('client', { isCommercial: false, clientName: 'Kaveri Mobility' });
  assert.ok(clientPrompts.some((p) => p.includes('deliverables')));
  assert.ok(!clientPrompts.some((p) => p.includes('invoices')));

  const clientAdminPrompts = getAskSutramSuggestedPrompts('client', { isCommercial: true, clientName: 'Kaveri Mobility' });
  assert.ok(clientAdminPrompts.some((p) => p.includes('outstanding invoices')));
  assert.ok(!clientAdminPrompts.some((p) => /MRR|agency overview/i.test(p)));
});
