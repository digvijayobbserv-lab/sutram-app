import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../src/core/portfolioMetrics.ts';

test('portfolio metrics count only active authorized project data for the selected period', () => {
  const project = {
    status: 'active', view: {
      work: [
        { kind: 'task', state: 'open', due: '2026-03-05', effort: 30 },
        { kind: 'task', state: 'open', due: '2026-03-20', effort: 60 },
        { kind: 'task', state: 'approved', due: '2026-03-03', effort: 45 },
        { kind: 'task', state: 'cancelled', due: '2026-03-04', effort: 20 },
        { kind: 'task', state: 'open', effort: 10 },
        { kind: 'backlog', state: 'open', due: '2026-03-02', effort: 15 }
      ],
      delivery: [{ title: 'Synthetic delivery', task: 't1', due: '2026-03-05', verified: '2026-03-06', accepted: false, quantity: 2 }],
      pipeline: [{ state: 'qualified', target_service: 'Content' }, { state: 'won', target_service: 'SEO' }],
      purchased: ['SEO', 'Content'],
      finance: true, currency: 'INR', fee: 50000, expected: 75000,
      invoices: [{ state: 'historical', currency: 'INR', invoice_on: '2026-03-04', gross_minor: 10000, collected: 3000, balance: 7000 }]
    }
  };
  const inactive = { status: 'inactive', view: { work: [{ kind: 'task', state: 'open', due: '2026-03-05' }] } };
  const result = summarize([project, inactive], '2026-03-01', '2026-03-10', '2026-03-10');
  assert.equal(result.active.length, 1);
  assert.equal(result.tasks.length, 2);
  assert.equal(result.late.length, 1);
  assert.deepEqual(result.period, { from: '2026-03-01', to: '2026-03-10', contracted: 2, verified: 2, completed: 2 });
  assert.equal(result.approvals.length, 1);
  assert.equal(result.pipeline.length, 1);
  assert.deepEqual(result.services, ['SEO', 'Content']);
  assert.deepEqual(result.totals.map(([label, value]) => [label, value]), [
    ['Monthly Retainer', 'INR 500.00'],
    ['Scheduled revenue', 'INR 750.00'],
    ['Invoiced', 'INR 100.00'],
    ['Collected on these invoices', 'INR 30.00'],
    ['Outstanding · all invoices', 'INR 70.00']
  ]);
});
