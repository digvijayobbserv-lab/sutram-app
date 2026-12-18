import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveContractRetainerMinor,
  resolvePurchasedServices,
  computeCanonicalDelivery,
  computeCanonicalClientHealth,
  computeCanonicalFinance,
} from '../src/core/canonicalMetrics.ts';
import { computeNextTransition } from '../src/core/workflowEngine.ts';
import { summarize } from '../src/core/portfolioMetrics.ts';

test('canonical finance reconciles MRR from monthly_retainer_inr, schedules, and paid/overdue invoices', () => {
  const contracts = [
    { project_id: 'p3', terms: { retainer_minor: 12500000, service: 'Reddit Marketing' } },
    { project_id: 'p1', terms: { retainer_minor: 20000000, service: 'Reddit Marketing' } },
    { project_id: 'p5', terms: { retainer_minor: 25000000, service: 'SEO / GEO' } },
    { project_id: 'p4', terms: { retainer_minor: 15000000, service: 'SEO / GEO' } },
    { project_id: 'p2', terms: { retainer_minor: 27500000, service: 'Reddit + SEO/GEO' } },
  ];
  const schedules = [
    { project_id: 'p3', base_minor: 12500000 },
    { project_id: 'p1', base_minor: 20000000 },
    { project_id: 'p5', base_minor: 25000000 },
    { project_id: 'p4', base_minor: 15000000 },
    { project_id: 'p2', base_minor: 27500000 },
  ];
  const invoicesBeforeRaise = [
    { id: 'i3', project_id: 'p3', state: 'historical', base_minor: 12500000, gst_minor: 2250000, expected_tds_minor: 1250000, due_on: '2026-12-20' },
    { id: 'i1', project_id: 'p1', state: 'historical', base_minor: 20000000, gst_minor: 3600000, expected_tds_minor: 2000000, due_on: '2026-12-25' },
    { id: 'i5', project_id: 'p5', state: 'historical', base_minor: 25000000, gst_minor: 4500000, expected_tds_minor: 2500000, due_on: '2026-12-20' },
    { id: 'i4', project_id: 'p4', state: 'historical', base_minor: 15000000, gst_minor: 2700000, expected_tds_minor: 1500000, due_on: '2026-11-25' },
    { id: 'i2', project_id: 'p2', state: 'draft', base_minor: 27500000, gst_minor: 4950000, expected_tds_minor: 2750000, due_on: '2027-01-02' },
  ];
  const payments = [
    { invoice_id: 'i3', cash_minor: 13500000, tds_minor: 1250000 },
    { invoice_id: 'i1', cash_minor: 10800000, tds_minor: 1000000 },
    { invoice_id: 'i5', cash_minor: 27000000, tds_minor: 2500000 },
  ];

  const finBefore = computeCanonicalFinance({ contracts, schedules, invoices: invoicesBeforeRaise, payments, today: '2026-12-18' });
  assert.equal(finBefore.mrrMinor, 100000000); // ₹10,00,000
  assert.equal(finBefore.invoicedBaseMinor, 72500000); // ₹7,25,000
  assert.equal(finBefore.collectedBaseMinor, 47500000); // ₹4,75,000
  assert.equal(finBefore.outstandingBaseMinor, 25000000); // ₹2,50,000
  assert.equal(finBefore.overdueBaseMinor, 15000000); // ₹1,50,000
  assert.equal(finBefore.unbilledMinor, 27500000); // ₹2,75,000
  assert.equal(resolveContractRetainerMinor(contracts[0], []), 12500000);

  // After raising Vardaan FinTech's draft invoice:
  const invoicesAfterRaise = invoicesBeforeRaise.map((inv) => (inv.id === 'i2' ? { ...inv, state: 'historical' } : inv));
  const finAfter = computeCanonicalFinance({ contracts, schedules, invoices: invoicesAfterRaise, payments, today: '2026-12-18' });
  assert.equal(finAfter.invoicedBaseMinor, 100000000); // ₹10,00,000
  assert.equal(finAfter.outstandingBaseMinor, 52500000); // ₹5,25,000
  assert.equal(finAfter.unbilledMinor, 0); // ₹0
});

test('E2E lifecycle: Ops allocate -> Exec strategy/brief -> Content -> QC -> AM -> Client -> Evidence -> Release', () => {
  const step1 = computeNextTransition({
    currentStage: 'assigned',
    currentState: 'open',
    action: 'allocate_task',
    details: { awaiting_allocation: true, service: 'Reddit Marketing', content_required: true, client_approval_required: true },
    payload: { department: 'Execution', assigned_owner_name: 'Ananya Kulkarni', due_on: '2026-12-21' },
    actorId: 'u-ops',
    actorName: 'Vikramaditya Joshi',
    effectiveRole: 'ops_head',
  });
  assert.equal(step1.nextDetails.awaiting_allocation, false);
  assert.equal(step1.nextState, 'open');

  const step2 = computeNextTransition({
    currentStage: step1.nextStage,
    currentState: step1.nextState,
    action: 'submit_brief',
    details: step1.nextDetails,
    payload: { topic: 'Zero-Fee UPI Cards', objective: 'Transparent fee comparison', word_count: '350' },
    actorId: 'u-exec',
    actorName: 'Ananya Kulkarni',
    effectiveRole: 'reddit_exec',
  });
  // Submitting brief activates content creation and does NOT mark final deliverable completed
  assert.equal(step2.nextStage, 'in_progress');
  assert.equal(step2.nextState, 'open');

  const step3 = computeNextTransition({
    currentStage: step2.nextStage,
    currentState: step2.nextState,
    action: 'submit_content',
    details: step2.nextDetails,
    payload: { title: 'Zero-Fee UPI Cards Breakdown', body: 'When evaluating RuPay UPI credit cards for everyday merchant payments, compare actual reward caps, annual waiver thresholds, and billing auto-debit support across major banks in India.' },
    actorId: 'u-content',
    actorName: 'Ananya Kulkarni',
    effectiveRole: 'content_tl',
  });
  assert.equal(step3.nextStage, 'awaiting_exec_qc');
  assert.equal(step3.nextState, 'complete');

  const step4 = computeNextTransition({
    currentStage: step3.nextStage,
    currentState: step3.nextState,
    action: 'exec_qc_approve',
    details: step3.nextDetails,
    payload: { comment: 'Clean community tone verified' },
    actorId: 'u-qa',
    actorName: 'Kavita Sharma',
    effectiveRole: 'qa_exec',
  });
  assert.equal(step4.nextStage, 'awaiting_am_approval');

  const step5 = computeNextTransition({
    currentStage: step4.nextStage,
    currentState: step4.nextState,
    action: 'am_approve',
    details: step4.nextDetails,
    payload: { comment: 'Approved for client review' },
    actorId: 'u-am',
    actorName: 'Rohan Deshmukh',
    effectiveRole: 'account_manager',
  });
  assert.equal(step5.nextStage, 'awaiting_client_approval');

  const step6 = computeNextTransition({
    currentStage: step5.nextStage,
    currentState: step5.nextState,
    action: 'client_approve',
    details: step5.nextDetails,
    payload: { comment: 'Approved by Vikram Sen' },
    actorId: 'u-client',
    actorName: 'Vikram Sen',
    effectiveRole: 'client',
  });
  // Client approval prepares execution; does NOT prematurely mark final evidence complete
  assert.equal(step6.nextStage, 'ready_for_execution');
  assert.equal(step6.nextState, 'open');

  const step7 = computeNextTransition({
    currentStage: step6.nextStage,
    currentState: step6.nextState,
    action: 'submit_evidence',
    details: step6.nextDetails,
    payload: { work_description: 'Published thread in r/IndiaInvestments', publication_url: 'https://example.com' },
    actorId: 'u-exec',
    actorName: 'Ananya Kulkarni',
    effectiveRole: 'reddit_exec',
  });
  assert.equal(step7.nextStage, 'awaiting_final_qc');

  const step8 = computeNextTransition({
    currentStage: step7.nextStage,
    currentState: step7.nextState,
    action: 'verify_evidence',
    details: step7.nextDetails,
    payload: { comment: 'Live URL verified' },
    actorId: 'u-qa',
    actorName: 'Kavita Sharma',
    effectiveRole: 'qa_exec',
  });
  assert.equal(step8.nextStage, 'awaiting_final_am_release');

  const step9 = computeNextTransition({
    currentStage: step8.nextStage,
    currentState: step8.nextState,
    action: 'am_release',
    details: step8.nextDetails,
    payload: { comment: 'Released to client portal' },
    actorId: 'u-am',
    actorName: 'Rohan Deshmukh',
    effectiveRole: 'account_manager',
  });
  assert.equal(step9.nextStage, 'released_to_client');
  assert.equal(step9.nextState, 'approved');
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
