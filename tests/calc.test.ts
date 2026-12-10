// Unit tests for the pure business calculations (spec sections 19, 21, 23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWorkload, completionPct, invoiceAmounts, invoiceStatus, depDelayDays, depIsOverdue, depAgeDays,
  evidenceSatisfied, avgResolutionDays,
} from '../src/core/calc.ts';
import { addMonths, monthEnd, monthDay, daysBetween } from '../src/core/util.ts';
import { can, MATRIX, ROLE_GROUP } from '../src/core/permissions.ts';
import type { Invoice, Payment, Dependency, Task, User, RoleKey } from '../src/core/types.ts';

test('workload: 20 planned + 5 backlog − 18 approved leaves 7', () => {
  const w = computeWorkload(20, 5, 18);
  assert.equal(w.totalWorkload, 25);
  assert.equal(w.qaApproved, 18);
  assert.equal(w.remaining, 7);
  assert.equal(w.completionPct, 72);
});

test('workload: the 7 carried forward plus next month\'s 20 gives 27', () => {
  const next = computeWorkload(20, computeWorkload(20, 5, 18).remaining, 0);
  assert.equal(next.totalWorkload, 27);
  assert.equal(next.remaining, 27);
  assert.equal(next.completionPct, 0);
});

test('workload is never negative and approvals are capped at the workload', () => {
  const w = computeWorkload(10, 0, 14);
  assert.equal(w.qaApproved, 10);
  assert.equal(w.remaining, 0);
  assert.equal(w.completionPct, 100);
  const neg = computeWorkload(-5, -2, -1);
  assert.equal(neg.totalWorkload, 0);
  assert.equal(neg.remaining, 0);
  assert.equal(neg.qaApproved, 0);
});

test('completion % handles zero workload without dividing by zero', () => {
  assert.equal(completionPct(0, 0), 0);
  assert.equal(completionPct(3, 0), 100);
  assert.equal(completionPct(1, 3), 33.3);
  assert.equal(completionPct(5, 4), 100);
});

const inv = (over: Partial<Invoice> = {}): Invoice => ({
  id: 'inv1', number: 'GRW-202612-001', projectId: 'p', companyId: 'c', billingMonth: '2026-12', billingModel: 'Prepaid',
  invoiceDate: '2026-11-25', dueDate: '2026-12-10', retainer: 100000, additional: 15000, discount: 5000, taxRate: 18,
  status: 'Sent', notes: '', createdAt: '', updatedAt: '', createdBy: null, updatedBy: null, ...over,
});
const pay = (amount: number, invoiceId = 'inv1'): Payment => ({
  id: 'pay' + amount, invoiceId, amount, date: '2026-12-01', reference: 'R' + amount, method: 'Bank Transfer', createdAt: '', updatedAt: '', createdBy: null, updatedBy: null,
});

test('invoice: subtotal, tax, total and outstanding = total − payments', () => {
  const a = invoiceAmounts(inv(), [pay(50000), pay(999, 'other')]);
  assert.equal(a.subtotal, 110000);
  assert.equal(a.tax, 19800);
  assert.equal(a.total, 129800);
  assert.equal(a.paid, 50000);
  assert.equal(a.outstanding, 79800);
});

test('invoice: outstanding never negative; cancelled invoices owe nothing', () => {
  assert.equal(invoiceAmounts(inv(), [pay(200000)]).outstanding, 0);
  assert.equal(invoiceAmounts(inv({ status: 'Cancelled' }), []).outstanding, 0);
});

test('invoice status: pending, partially paid, paid, overdue', () => {
  assert.equal(invoiceStatus(inv(), [], '2026-12-01'), 'Pending');
  assert.equal(invoiceStatus(inv(), [pay(1000)], '2026-12-01'), 'Partially Paid');
  assert.equal(invoiceStatus(inv(), [pay(129800)], '2026-12-30'), 'Paid');
  assert.equal(invoiceStatus(inv(), [pay(1000)], '2026-12-11'), 'Overdue');
  assert.equal(invoiceStatus(inv({ status: 'Draft' }), [], '2027-01-01'), 'Draft');
});

const dep = (over: Partial<Dependency> = {}): Dependency => ({
  id: 'd', code: 'DEP-101', projectId: 'p', taskIds: [], type: 'Client', description: 'CMS access', responsibleParty: 'Client',
  assigneeId: null, assigneeName: 'Client IT', raisedAt: '2026-11-01', expectedDate: '2026-11-10', resolvedAt: null, impact: 'High',
  priority: 'High', status: 'Open', clientVisible: true, comments: [], documents: [], createdAt: '', updatedAt: '', createdBy: null, updatedBy: null, ...over,
});

test('dependency delay = days past expected date (frozen once resolved)', () => {
  assert.equal(depDelayDays(dep(), '2026-11-15'), 5);
  assert.equal(depDelayDays(dep(), '2026-11-05'), 0);
  assert.equal(depIsOverdue(dep(), '2026-11-11'), true);
  const resolved = dep({ status: 'Resolved', resolvedAt: '2026-11-12' });
  assert.equal(depDelayDays(resolved, '2026-12-31'), 2);
  assert.equal(depIsOverdue(resolved, '2026-12-31'), false);
  assert.equal(depAgeDays(resolved, '2026-12-31'), 11);
  assert.equal(avgResolutionDays([resolved, dep({ status: 'Resolved', resolvedAt: '2026-11-04' })]), 7);
});

const task = (req: Task['evidenceRequirement'], evidence: Task['evidence']): Task => ({ evidenceRequirement: req, evidence } as Task);
const ev = (kind: 'url' | 'file') => ({ id: kind, kind, label: kind, url: kind === 'url' ? 'https://example.com/x' : '', fileName: kind === 'file' ? 'x.pdf' : '', fileSize: 1, mime: '', addedBy: 'u', addedAt: '' });

test('evidence rules: required before QA, URL deliverables need a URL, before/after needs two items', () => {
  assert.equal(evidenceSatisfied(task('Any', [])).ok, false);
  assert.equal(evidenceSatisfied(task('URL', [ev('file')])).ok, false);
  assert.equal(evidenceSatisfied(task('URL', [ev('url')])).ok, true);
  assert.equal(evidenceSatisfied(task('Document', [ev('file')])).ok, true);
  assert.equal(evidenceSatisfied(task('Before/After', [ev('file')])).ok, false);
  assert.equal(evidenceSatisfied(task('Before/After', [ev('file'), ev('file')])).ok, true);
});

test('date helpers roll over months and years correctly', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(monthEnd('2028-02'), '2028-02-29');
  assert.equal(monthDay('2026-11', 31), '2026-11-30');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
});

test('permission matrix: every role is defined and clients cannot touch internal modules', () => {
  const roles = Object.keys(ROLE_GROUP) as RoleKey[];
  assert.equal(roles.length, Object.keys(MATRIX).length);
  for (const r of roles) assert.ok(MATRIX[r], `matrix for ${r}`);
  const u = (role: RoleKey): User => ({ id: role, role, active: true, agencyId: role === 'platform_owner' ? null : 'test-agency' } as User);
  assert.equal(can(u('client_admin'), 'view', 'tasks'), false);
  assert.equal(can(u('client_viewer'), 'view', 'finance'), false);
  assert.equal(can(u('seo_exec'), 'approve', 'qa'), false);
  assert.equal(can(u('qa_exec'), 'approve', 'qa'), true);
  assert.equal(can(u('finance_exec'), 'create', 'finance'), true);
  assert.equal(can(u('account_manager'), 'create', 'finance'), false);
  assert.equal(can({ ...u('super_admin'), active: false }, 'view', 'projects'), false, 'deactivated users have no access');
});
