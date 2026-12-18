import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveContractRetainerMinor,
  resolvePurchasedServices,
  computeCanonicalDelivery,
  computeCanonicalClientHealth,
  computeCanonicalFinance,
} from '../src/core/canonicalMetrics.ts';
import { summarize } from '../src/core/portfolioMetrics.ts';

test('canonical finance reconciles MRR from monthly_retainer_inr, schedules, and paid/overdue invoices', () => {
  const contracts = [
    { project_id: 'p1', terms: { monthly_retainer_inr: 120000, service: 'Reddit Marketing (Tier 1)' } },
    { project_id: 'p2', terms: { monthly_retainer_inr: 180000, service: 'Reddit Marketing (Tier 2)' } },
    { project_id: 'p3', terms: { retainer_minor: 26000000, service: 'Reddit Marketing (Tier 3) + GEO/AEO' } },
    { project_id: 'p4', terms: { monthly_retainer_inr: 175000, service: 'SEO Retainer' } },
    { project_id: 'p5', terms: { monthly_retainer_inr: 240000, service: 'SEO + Content Strategy' } },
  ];
  const schedules = [
    { project_id: 'p1', base_minor: 12000000 },
    { project_id: 'p2', base_minor: 18000000 },
    { project_id: 'p3', base_minor: 26000000 },
    { project_id: 'p4', base_minor: 17500000 },
    { project_id: 'p5', base_minor: 24000000 },
  ];
  const invoices = [
    { id: 'i1', project_id: 'p1', state: 'historical', base_minor: 12000000, gst_minor: 2160000, expected_tds_minor: 1200000, due_on: '2026-12-20' },
    { id: 'i3', project_id: 'p3', state: 'historical', base_minor: 26000000, gst_minor: 4680000, expected_tds_minor: 2600000, due_on: '2026-12-17' },
    { id: 'i4', project_id: 'p4', state: 'historical', base_minor: 17500000, gst_minor: 3150000, expected_tds_minor: 1750000, due_on: '2026-11-20' },
  ];
  const payments = [
    { invoice_id: 'i3', cash_minor: 28080000, tds_minor: 2600000 },
  ];

  const fin = computeCanonicalFinance({ contracts, schedules, invoices, payments, today: '2026-12-18' });
  assert.equal(fin.mrrMinor, 97500000); // ₹9,75,000 in paise
  assert.equal(fin.expectedBillingMinor, 97500000);
  assert.equal(fin.collectedCashMinor, 28080000);
  assert.equal(fin.collectedTdsMinor, 2600000);
  assert.equal(fin.overdueMinor, 20650000); // i4 gross = 17500000 + 3150000
  assert.equal(resolveContractRetainerMinor(contracts[0], []), 12000000);
});

test('canonical delivery & summarize reconcile Admin, Operations, Execution, and purchased services', () => {
  const work = [
    { id: 't1', kind: 'task', state: 'approved', due_on: '2026-12-12' },
    { id: 't2', kind: 'task', state: 'complete', due_on: '2026-12-20', details: { workflow_stage: 'Awaiting Client Approval' } },
    { id: 't3', kind: 'task', state: 'rework', due_on: '2026-12-05' },
    { id: 'd1', kind: 'dependency', state: 'open', due_on: '2026-12-19' },
    { id: 'd2', kind: 'dependency', state: 'approved', due_on: '2026-12-12' },
  ];
  const deliv = computeCanonicalDelivery(work, [], '2026-12-18');
  assert.equal(deliv.verified, 1);
  assert.equal(deliv.expectedToDate, 2); // t1 + t3 due <= 2026-12-18
  assert.equal(deliv.overdue, 1); // t3
  assert.equal(deliv.openDependencies, 1); // d1 only (d2 is approved/resolved)
  assert.equal(deliv.clientApprovals, 1); // t2

  const projects = [
    { id: 'p1', name: 'Reddit Marketing (Tier 1)', status: 'active', view: { work, delivery: [], purchased: [] } },
  ];
  const sum = summarize(projects, '2026-12-01', '2026-12-31', '2026-12-18');
  assert.deepEqual(sum.services, ['Reddit Marketing (Tier 1)']);
  assert.equal(sum.period.verified, 1);
  assert.equal(sum.period.contracted, 2);
  assert.equal(sum.pendingApprovalsCount, 1);
  assert.deepEqual(resolvePurchasedServices(projects, [], []), ['Reddit Marketing (Tier 1)']);
});

test('canonical client health returns Insufficient Data when no scope or retainer exists', () => {
  const emptyDeliv = computeCanonicalDelivery([], [], '2026-12-18');
  assert.equal(emptyDeliv.deliveryHealth.label, 'Not Yet Due');
  assert.equal(emptyDeliv.deliveryHealth.pct, null);

  const health = computeCanonicalClientHealth({
    delivery: emptyDeliv,
    retainerMinor: 0,
    overdueMinor: 0,
    invoicedGrossMinor: 0,
  });
  assert.equal(health.score, null);
  assert.equal(health.label, 'Insufficient Data');
});
