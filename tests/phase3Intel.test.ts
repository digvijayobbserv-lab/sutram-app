import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runClientCopilot,
  parseSowForOnboarding,
  extractMeetingActions,
  computeCollectionsAndForecast,
  generateCollectionNudge,
} from '../server/phase3Intel.ts';

test('runClientCopilot blocks commercial leakage when isCommercial is false', async () => {
  const res = await runClientCopilot({
    agencyId: 'a1',
    clientId: 'c1',
    userId: 'u1',
    question: 'What is our outstanding invoice amount?',
    isCommercial: false,
    env: {}, // deterministic fallback without external keys
    context: {
      clientName: 'Vistara Living',
      today: '2026-12-17',
      services: ['Reddit Marketing', 'SEO'],
      committedUnits: 20,
      verifiedUnits: 12,
      dueToDate: 14,
      verifiedToDate: 12,
      healthLabel: 'Needs Attention',
      healthScore: 86,
      pendingApprovals: [{ title: 'SEO Article 1', dueOn: '2026-12-20' }],
      pendingActions: [],
      recentReports: [],
      commercial: {
        currency: 'INR',
        totalInvoicedFormatted: '₹4,50,000',
        totalPaidFormatted: '₹0',
        totalOutstandingFormatted: '₹4,50,000',
        overdueCount: 1,
      },
    },
  });
  assert.ok(res.answer.toLowerCase().includes('restricted'));
  assert.ok(!res.answer.includes('4,50,000'));
});

test('runClientCopilot answers commercial & delivery questions when authorized', async () => {
  const res = await runClientCopilot({
    agencyId: 'a1',
    clientId: 'c1',
    userId: 'u1',
    question: 'Which invoices are outstanding?',
    isCommercial: true,
    env: {},
    context: {
      clientName: 'Vistara Living',
      today: '2026-12-17',
      services: ['Reddit Marketing'],
      committedUnits: 20,
      verifiedUnits: 12,
      dueToDate: 14,
      verifiedToDate: 12,
      healthLabel: 'On Track',
      healthScore: 90,
      pendingApprovals: [],
      pendingActions: [],
      recentReports: [],
      commercial: {
        currency: 'INR',
        totalInvoicedFormatted: '₹4,50,000',
        totalPaidFormatted: '₹2,00,000',
        totalOutstandingFormatted: '₹2,50,000',
        overdueCount: 1,
      },
    },
  });
  assert.ok(res.answer.includes('₹2,50,000'));
});

test('parseSowForOnboarding and extractMeetingActions validate input lengths', async () => {
  await assert.rejects(
    () => parseSowForOnboarding({ agencyId: 'a1', userId: 'u1', clientName: 'Test', sowText: 'short', env: {} }),
    /20 characters/,
  );
  await assert.rejects(
    () => extractMeetingActions({ agencyId: 'a1', clientId: 'c1', clientName: 'Test', userId: 'u1', transcriptText: 'hi', env: {} }),
    /15 characters/,
  );
});

test('computeCollectionsAndForecast computes ageing, discrepancies, and 60-day inflows deterministically', () => {
  const out = computeCollectionsAndForecast({
    today: '2026-12-17',
    invoices: [
      {
        id: 'inv1',
        project_id: 'p1',
        clientName: 'Avenza Motors',
        invoiceNo: 'INV-001',
        currency: 'INR',
        state: 'issued',
        grossMinor: 25000000,
        receivedMinor: 10000000,
        tdsMinor: 2500000,
        outstandingMinor: 12500000,
        dueOn: '2026-11-27', // 20 days overdue -> 1-30 Days bucket (weight 0.8) + partial discrepancy
      },
      {
        id: 'inv2',
        project_id: 'p2',
        clientName: 'Vistara Living',
        invoiceNo: 'INV-002',
        currency: 'INR',
        state: 'issued',
        grossMinor: 45000000,
        receivedMinor: 0,
        tdsMinor: 0,
        outstandingMinor: 45000000,
        dueOn: '2027-01-25', // 39 days in future -> days 31-60
      },
    ],
    schedules: [
      {
        id: 'sch1',
        project_id: 'p2',
        clientName: 'Vistara Living',
        label: 'Dec Retainer',
        currency: 'INR',
        amountMinor: 45000000,
        billOn: '2026-12-10', // unbilled past date -> discrepancy + days1to30
        billed: false,
      },
      {
        id: 'sch2',
        project_id: 'p1',
        clientName: 'Avenza Motors',
        label: 'Jan Retainer',
        currency: 'INR',
        amountMinor: 25000000,
        billOn: '2027-01-20', // 34 days out -> days31to60
        billed: false,
      },
    ],
  });

  assert.equal(out.ageingBuckets[0].count, 1); // Current / Not Due (inv2)
  assert.equal(out.ageingBuckets[1].count, 1); // 1-30 Days (inv1)
  assert.equal(out.overdueInvoices.length, 1);
  assert.equal(out.overdueInvoices[0].daysOverdue, 20);
  assert.equal(out.discrepancies.length, 2); // partial payment >15d + unbilled past schedule
  assert.equal(out.forecast.days1to30.confirmedScheduledMinor, 45000000);
  assert.equal(out.forecast.days1to30.projectedReceivablesMinor, 10000000); // 12500000 * 0.8
  assert.equal(out.forecast.days31to60.confirmedScheduledMinor, 25000000);
  assert.equal(out.forecast.days31to60.projectedReceivablesMinor, 45000000);
});

test('generateCollectionNudge adapts tone by overdue days with clean fallback', async () => {
  const nudge = await generateCollectionNudge({
    agencyId: 'a1',
    userId: 'u1',
    clientName: 'Purevia Skin',
    invoiceNo: 'INV-104',
    currency: 'INR',
    outstandingFormatted: '₹1,50,000',
    dueOn: '2026-10-15',
    daysOverdue: 63,
    env: {},
  });
  assert.equal(nudge.tone, 'firm-escalation');
  assert.ok(nudge.subject.includes('INV-104'));
  assert.ok(nudge.body.includes('₹1,50,000'));
});
