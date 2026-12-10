// Integration tests: the full agency workflow driven through the real domain services
// (the same functions the UI calls), on an in-memory store seeded with the demo data.
// Tests in this file run in order and share state, like one working session.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureStore, MemoryAdapter, getDB, transact, AppError } from '../src/data/store.ts';
import { buildDemoDB, DEMO_PASSWORD } from './fixtures/demoSeed.ts';
import * as S from '../src/data/services.ts';
import { projectsFor, tasksFor, dependenciesFor, invoicesFor, globalSearch } from '../src/data/queries.ts';
import { setNow } from '../src/core/util.ts';
import { reconcile, deliverableStats, backlogRemaining, invoiceAmounts, invoiceStatus } from '../src/core/calc.ts';
import type { ID, Task, User } from '../src/core/types.ts';

const base = buildDemoDB(new Date('2026-12-02T10:00:00'));
configureStore(new MemoryAdapter(), () => structuredClone(base));
setNow('2026-12-10T10:00:00');

/** Assert that `fn` throws an AppError whose message matches `re` (and optionally has `code`). */
function rejects(fn: () => unknown, re: RegExp, code?: string) {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof AppError, `expected AppError, got ${e}`);
    assert.match(e.message, re);
    if (code) assert.equal(e.code, code);
    return true;
  });
}
const db = () => getDB();
const user = (id: ID): User => db().users.find((u) => u.id === id)!;
const task = (id: ID): Task => db().tasks.find((t) => t.id === id)!;
const urlEv = (url: string) => ({ kind: 'url' as const, label: 'Live URL', url, fileName: '', fileSize: 0, mime: '' });

// Shared state across the ordered tests below
let pid: ID;
let newExecId: ID;
let clientId: ID;
let decId: ID;
let backlinksId: ID;
let blogId: ID;
let alloc: Task[] = [];

test('demo seed: required volumes, all clearly fictional, and internally consistent', () => {
  const d = db();
  assert.equal(d.companies.length, 5);
  assert.equal(d.projects.length, 8);
  assert.ok(d.users.filter((u) => u.department !== 'Client').length >= 15, '15+ employees');
  assert.ok(d.tasks.length >= 50, '50+ tasks');
  assert.ok(d.users.every((u) => u.email.endsWith('.demo')), 'every account uses a .demo email');
  assert.ok(d.projects.every((p) => p.demo), 'every project is flagged as demo data');
  assert.ok(d.projects.every((p) => /\.example\b/.test(p.website)), 'websites use reserved .example domains');
  for (const md of d.deliverables) {
    const s = deliverableStats(d, md);
    assert.ok(s.approved <= md.plannedQty, `${md.name} ${md.month}: approved ${s.approved} > planned ${md.plannedQty}`);
    assert.ok(s.allocated <= md.plannedQty, `${md.name} ${md.month}: over-allocated`);
  }
  for (const b of d.backlog) assert.ok(backlogRemaining(d, b) >= 0);
  const nums = d.invoices.map((i) => i.number.toLowerCase());
  assert.equal(new Set(nums).size, nums.length, 'invoice numbers are unique');
  const deps = d.deployments.map((x) => `${x.projectId}|${x.month}`);
  assert.equal(new Set(deps).size, deps.length, 'one deployment per project per month');
});

test('fixture credentials remain test-only and portal entry points stay distinct', () => {
  assert.equal(S.login('admin@sutram.demo', DEMO_PASSWORD, 'agency').role, 'super_admin');
  assert.equal(S.login('client@autonova.demo', DEMO_PASSWORD, 'client').role, 'client_admin');
  rejects(() => S.login('client@autonova.demo', DEMO_PASSWORD, 'agency'), /client account/);
  rejects(() => S.login('admin@sutram.demo', 'wrong-password', 'agency'), /Incorrect email or password/);
  rejects(() => S.login('admin@sutram.demo', DEMO_PASSWORD, 'product_owner'), /Product Owner/);
});

test('admin creates a user; non-admins cannot; emails are unique', () => {
  const input: S.UserInput = { name: 'Test Executive (Demo)', email: 'test.exec@sutram.demo', role: 'seo_exec', designation: 'SEO Executive', department: 'SEO', teamId: 't_seo', managerId: 'u_seotl', companyId: null, phone: '', demoPassword: 'demo1234' };
  rejects(() => S.createUser('u_am1', input), /permission/, 'forbidden');
  newExecId = S.createUser('u_admin', input).id;
  assert.equal(user(newExecId).active, true);
  rejects(() => S.createUser('u_admin', input), /already exists/);
});

test('AM onboards a project through all steps; management approves it', () => {
  pid = S.createProjectDraft('u_am2', {
    productName: 'Orchard Foods (Test Demo)', companyName: 'Orchard Foods Test Co. (Demo)', founderName: '', website: 'https://www.orchard-foods.example',
    industry: 'Food & Beverage', businessModel: 'D2C', startDate: '2026-12-01', city: 'Pune', state: 'Maharashtra', country: 'India',
    description: 'Integration-test project', targetAudience: '', targetLocation: 'India', objectives: '',
  }).id;
  rejects(() => S.submitProjectForApproval('u_am2', pid), /Complete onboarding first/);
  S.saveOnboardingStep('u_am2', pid, { step: 2, data: { contacts: [{ id: '', name: 'Test Contact', designation: 'Marketing', email: 'contact@orchard.demo', phone: '', primary: true }] } });
  S.saveOnboardingStep('u_am2', pid, { step: 3, data: { accountManagerId: 'u_am2', projectManagerId: 'u_pm', seoTlId: 'u_seotl', contentTlId: 'u_contl', techTlId: null, outreachTlId: null, memberIds: ['u_seo1', 'u_seo2', 'u_con1'] } });
  S.saveOnboardingStep('u_am2', pid, { step: 4, data: { services: ['Traditional SEO', 'Content Marketing'] } });
  S.saveOnboardingStep('u_am2', pid, {
    step: 5, data: {
      deliverables: [
        { id: '', name: 'Backlinks', monthlyQty: 20, team: 'SEO', ownership: 'Agency', evidence: 'URL', completionCriteria: 'Live, indexed link', frequency: 'Monthly' },
        { id: '', name: 'Blog Content', monthlyQty: 4, team: 'Content', ownership: 'Agency', evidence: 'URL', completionCriteria: 'Published post', frequency: 'Monthly' },
      ],
    },
  });
  S.saveOnboardingStep('u_am2', pid, { step: 6, data: { competitors: [] } });
  S.saveOnboardingStep('u_am2', pid, { step: 7, data: { retainer: 100000, billingFrequency: 'Monthly', billingModel: 'Prepaid', agreementStart: '2026-12-01', agreementEnd: '2027-11-30', additionalBudget: 0, taxRate: 18, notes: '' } });
  S.saveOnboardingStep('u_am2', pid, { step: 8, data: {} });
  S.submitProjectForApproval('u_am2', pid);
  rejects(() => S.approveProject('u_am2', pid, true), /permission/, 'forbidden');
  S.approveProject('u_mgmt', pid, true, 'Approved in test');
  const p = db().projects.find((x) => x.id === pid)!;
  assert.equal(p.status, 'Active');
  const sow = db().sowVersions.filter((s) => s.projectId === pid);
  assert.equal(sow.length, 1);
  assert.equal(sow[0].status, 'Approved');
  assert.equal(sow[0].version, 1);
});

test('monthly deployment: only the project AM deploys; no duplicate month', () => {
  const dep = S.generateDeploymentDraft('u_am2', pid, '2026-12');
  rejects(() => S.generateDeploymentDraft('u_am2', pid, '2026-12'), /already exists/);
  rejects(() => S.deployMonth('u_am1', dep.id), /Account Manager/, 'forbidden');
  rejects(() => S.createTask('u_seotl', { projectId: pid, sourceKind: 'deliverable', sourceId: db().deliverables.find((d) => d.deploymentId === dep.id)!.id, title: 'x', description: '', assigneeId: 'u_seo1', startDate: '2026-12-01', dueDate: '2026-12-20', priority: 'Medium', quantity: 1, dependencyNA: true, dependencyIds: [] }), /Deploy the month/);
  S.deployMonth('u_am2', dep.id, 'Test deploy');
  const ds = db().deliverables.filter((d) => d.deploymentId === dep.id);
  assert.equal(ds.length, 2);
  backlinksId = ds.find((d) => d.name === 'Backlinks')!.id;
  blogId = ds.find((d) => d.name === 'Blog Content')!.id;
  assert.equal(ds.find((d) => d.id === backlinksId)!.teamLeadId, 'u_seotl', 'SEO deliverable routed to the SEO Team Leader');
  transact((draft) => {
    const employee = draft.users.find((row) => row.id === 'u_seo1')!;
    employee.employeeId = 'employee-seo-one';
    draft.employeeRoster = [{
      id: employee.employeeId, agencyId: employee.agencyId, name: employee.name, team: 'SEO',
      jobTitle: employee.designation, officialEmail: employee.email,
    }];
  });
});

const allocInput = (assigneeId: ID, quantity: number, sourceId = backlinksId) => ({
  projectId: pid, sourceKind: 'deliverable' as const, sourceId, title: `Backlinks (${quantity})`, description: '', assigneeId,
  startDate: '2026-12-01', dueDate: '2026-12-20', priority: 'Medium' as const, quantity, dependencyNA: true, dependencyIds: [],
});

test('Team Leader allocates 20 backlinks as 4 × 5; over-allocation is atomic and blocked', () => {
  const before = db().tasks.length;
  rejects(() => S.createTasksBulk('u_seotl', [allocInput('u_seo1', 5), allocInput('u_seo2', 5), allocInput(newExecId, 5), allocInput('u_seo1', 6)]), /Duplicate allocation/);
  assert.equal(db().tasks.length, before, 'a failed batch commits nothing');
  alloc = S.createTasksBulk('u_seotl', [allocInput('u_seo1', 5), allocInput('u_seo2', 5), allocInput('u_seo1', 5), allocInput(newExecId, 5)]);
  assert.equal(alloc.length, 4);
  assert.equal(alloc[0].assigneeEmployeeId, 'employee-seo-one');
  assert.equal(deliverableStats(db(), db().deliverables.find((d) => d.id === backlinksId)!).unallocated, 0);
  rejects(() => S.createTask('u_seotl', allocInput('u_seo2', 1)), /Duplicate allocation/);
  rejects(() => S.createTask('u_seo1', allocInput('u_seo1', 1, blogId)), /cannot create tasks/, 'forbidden');
  rejects(() => S.createTask('u_contl', { ...allocInput('u_con1', 1, blogId), assigneeId: null }), /needs an owner/);
});

test('evidence is mandatory before QA; URL deliverables need a live URL; URLs cannot be reused', () => {
  const t = alloc[0];
  rejects(() => S.submitForQA('u_seo1', t.id), /evidence/);
  S.addEvidence('u_seo1', t.id, { kind: 'file', label: 'Sheet', url: '', fileName: 'links.xlsx', fileSize: 2048, mime: '' });
  rejects(() => S.submitForQA('u_seo1', t.id), /live URL/);
  rejects(() => S.addEvidence('u_seo1', t.id, { kind: 'file', label: 'bad', url: '', fileName: 'run.exe', fileSize: 10, mime: '' }), /not an allowed file type/);
  S.addEvidence('u_seo1', t.id, urlEv('https://publisher-test.example/orchard-1'));
  rejects(() => S.addEvidence('u_seo2', alloc[1].id, urlEv('https://publisher-test.example/orchard-1')), /counted twice/);
  rejects(() => S.submitForQA('u_seo2', t.id), /Only the assignee/);
  S.submitForQA('u_seo1', t.id);
  assert.equal(task(t.id).status, 'Submitted for QA');
});

test('QA: executives cannot review; reject needs a reason; rework then approve', () => {
  const t = alloc[0];
  rejects(() => S.reviewTask('u_seo2', t.id, 'Approved', '', true), /permission/, 'forbidden');
  rejects(() => S.reviewTask('u_qa', t.id, 'Rejected', '  ', false), /reason/);
  S.reviewTask('u_qa', t.id, 'Rework Required', 'Link is no-follow', false);
  assert.equal(task(t.id).status, 'Rework Required');
  assert.equal(task(t.id).reworkCount, 1);
  S.submitForQA('u_seo1', t.id, 'Fixed to do-follow');
  rejects(() => S.reviewTask('u_qa', t.id, 'Approved', '', false), /completion criteria/);
  S.reviewTask('u_qa', t.id, 'Approved', 'OK', true);
  assert.equal(task(t.id).status, 'QA Approved');
  assert.equal(db().qaReviews.filter((r) => r.taskId === t.id).length, 2);
  // Approve two more allocations → 15 of 20 backlinks done.
  for (const [i, who] of [[1, 'u_seo2'], [2, 'u_seo1']] as const) {
    S.addEvidence(who, alloc[i].id, urlEv(`https://publisher-test.example/orchard-${i + 1}`));
    S.submitForQA(who, alloc[i].id);
    S.reviewTask('u_qa2', alloc[i].id, 'Approved', '', true);
  }
  assert.equal(deliverableStats(db(), db().deliverables.find((d) => d.id === backlinksId)!).approved, 15);
});

test('QA self-approval is blocked unless the documented exception is enabled and recorded', () => {
  const t = S.createTask('u_contl', { ...allocInput('u_qa', 1, blogId), title: 'Blog post written by QA reviewer' });
  S.addEvidence('u_qa', t.id, urlEv('https://www.orchard-foods.example/blog/test-post'));
  S.submitForQA('u_qa', t.id);
  rejects(() => S.reviewTask('u_qa', t.id, 'Approved', '', true), /cannot review your own work/);
  rejects(() => S.updateSettings('u_admin', { allowSelfApproval: true, selfApprovalPolicy: '' }), /Document the self-approval/);
  rejects(() => S.updateSettings('u_am1', { allowSelfApproval: true }), /permission/, 'forbidden');
  S.updateSettings('u_admin', { allowSelfApproval: true, selfApprovalPolicy: 'Only when the second reviewer is on leave for 2+ days.' });
  rejects(() => S.reviewTask('u_qa', t.id, 'Approved', '', true, 'short'), /documented exception/);
  S.reviewTask('u_qa', t.id, 'Approved', '', true, 'Second reviewer on leave this week');
  assert.match(db().qaReviews.find((r) => r.taskId === t.id)!.selfApprovalException, /on leave/);
  S.updateSettings('u_admin', { allowSelfApproval: false });
});

test('client isolation: a client sees only its own active projects and shared items', () => {
  const p = db().projects.find((x) => x.id === pid)!;
  clientId = S.createUser('u_admin', { name: 'Orchard Client (Demo)', email: 'client@orchard.demo', role: 'client_admin', designation: 'CMO', department: 'Client', teamId: null, managerId: null, companyId: p.companyId, phone: '', demoPassword: 'demo1234' }).id;
  const mine = projectsFor(db(), user(clientId));
  assert.deepEqual(mine.map((x) => x.id), [pid]);
  assert.ok(!projectsFor(db(), user('u_cl_auto')).some((x) => x.id === pid), 'other clients cannot see it');
  assert.equal(tasksFor(db(), user(clientId)).length, 0, 'clients never see internal tasks');
  assert.equal(globalSearch(db(), user('u_cl_auto'), 'Orchard').length, 0, 'search is scoped too');
  const shared = S.createDependency('u_am2', { projectId: pid, taskIds: [alloc[3].id], type: 'Client', description: 'Approve outreach list', responsibleParty: 'Client', assigneeId: null, assigneeName: 'Client marketing', expectedDate: '2026-12-08', impact: 'Medium', priority: 'High', clientVisible: true });
  S.createDependency('u_am2', { projectId: pid, taskIds: [], type: 'Internal', description: 'Internal capacity check', responsibleParty: 'Agency', assigneeId: 'u_seotl', assigneeName: '', expectedDate: '2026-12-20', impact: 'Low', priority: 'Low', clientVisible: false });
  assert.deepEqual(dependenciesFor(db(), user(clientId)).map((d) => d.id), [shared.id], 'only client-visible dependencies');
  rejects(() => S.clientRespondDependency('u_cl_auto', shared.id, 'Done'), /not found/);
  S.clientRespondDependency(clientId, shared.id, 'List approved');
  rejects(() => S.createTask(clientId, allocInput('u_seo1', 1, blogId)), /cannot create tasks/, 'forbidden');
  S.updateDependency('u_am2', shared.id, { status: 'Resolved', note: 'Confirmed' });
  assert.equal(db().dependencies.find((d) => d.id === shared.id)!.status, 'Resolved');
});

test('month-end closure reconciles, carries forward without duplicates, keeps the original month', () => {
  rejects(() => S.closeMonth('u_seotl', pid, '2026-12', 'x'), /Account Manager or Management/, 'forbidden');
  rejects(() => S.closeMonth('u_am2', pid, '2026-12', ''), /closure comments/);
  const c = S.closeMonth('u_am2', pid, '2026-12', 'Test closure');
  assert.equal(c.totals.planned, 24);
  assert.equal(c.totals.qaApproved, 16);
  assert.equal(c.totals.remaining, 8);
  const bl = db().backlog.filter((b) => b.projectId === pid);
  assert.equal(bl.length, 2);
  assert.ok(bl.every((b) => b.originalMonth === '2026-12' && b.carriedToMonth === '2027-01'));
  assert.equal(bl.find((b) => b.deliverableName === 'Backlinks')!.originalQty, 5);
  assert.equal(bl.find((b) => b.deliverableName === 'Blog Content')!.originalQty, 3);
  assert.equal(task(alloc[3].id).source.kind, 'backlog', 'open work follows its backlog item');
  rejects(() => S.closeMonth('u_am2', pid, '2026-12', 'again'), /already closed/);
  rejects(() => S.createTask('u_contl', allocInput('u_con1', 1, blogId)), /closed/);
  rejects(() => S.generateDeploymentDraft('u_am2', pid, '2026-12'), /already exists/);
});

test('reopen needs Management and a reason; re-closing does not duplicate backlog', () => {
  rejects(() => S.reopenMonth('u_am2', pid, '2026-12', 'Need to fix the numbers'), /Only a Super Admin/, 'forbidden');
  rejects(() => S.reopenMonth('u_mgmt', pid, '2026-12', 'fix'), /justified/);
  S.reopenMonth('u_mgmt', pid, '2026-12', 'Client disputed the backlink count');
  assert.equal(db().backlog.filter((b) => b.projectId === pid).length, 0);
  assert.equal(task(alloc[3].id).source.kind, 'deliverable');
  assert.equal(db().deployments.find((d) => d.projectId === pid && d.month === '2026-12')!.status, 'Deployed');
  S.closeMonth('u_am2', pid, '2026-12', 'Re-closed after review');
  const bl = db().backlog.filter((b) => b.projectId === pid);
  assert.equal(bl.length, 2, 'still exactly two backlog items');
  assert.equal(db().closures.filter((c) => c.projectId === pid && c.month === '2026-12').length, 1, 'one closure record with a reopen log');
  assert.equal(db().closures.find((c) => c.projectId === pid)!.reopenLog.length, 1);
});

test('next month: workload = planned + previous backlog; clearing backlog keeps its original month', () => {
  setNow('2027-01-05T10:00:00');
  const jan = S.generateDeploymentDraft('u_am2', pid, '2027-01');
  S.deployMonth('u_am2', jan.id);
  let row = reconcile(db(), pid, '2027-01').rows.find((r) => r.deliverable === 'Backlinks')!;
  assert.equal(row.planned, 20);
  assert.equal(row.previousBacklog, 5);
  assert.equal(row.totalWorkload, 25);
  const t = alloc[3];
  S.addEvidence(newExecId, t.id, urlEv('https://publisher-test.example/orchard-4'));
  S.submitForQA(newExecId, t.id);
  S.reviewTask('u_qa', t.id, 'Approved', '', true);
  const b = db().backlog.find((x) => x.projectId === pid && x.deliverableName === 'Backlinks')!;
  assert.equal(b.status, 'Cleared');
  assert.equal(b.originalMonth, '2026-12');
  row = reconcile(db(), pid, '2027-01').rows.find((r) => r.deliverable === 'Backlinks')!;
  assert.equal(row.qaApproved, 5);
  assert.equal(row.remaining, 20);
  rejects(() => S.reopenMonth('u_mgmt', pid, '2026-12', 'Trying to reopen after carry-forward work'), /cannot be reopened safely/);
});

test('backlog adjustments need a reason and can never make the backlog negative', () => {
  const b = db().backlog.find((x) => x.projectId === pid && x.deliverableName === 'Blog Content')!;
  rejects(() => S.adjustBacklog('u_seo1', b.id, 1, 'Client dropped', 'Cancellation'), /approval/, 'forbidden');
  rejects(() => S.adjustBacklog('u_am2', b.id, 1, '', 'Cancellation'), /reason/);
  rejects(() => S.adjustBacklog('u_am2', b.id, 4, 'Client dropped blog', 'Cancellation'), /at most 3/);
  S.adjustBacklog('u_am2', b.id, 3, 'Client dropped blog posts', 'Cancellation');
  const after = db().backlog.find((x) => x.id === b.id)!;
  assert.equal(after.status, 'Cancelled');
  assert.equal(backlogRemaining(db(), after), 0);
});

test('billing: invoice totals, unique numbers, partial payments, outstanding = total − payments', () => {
  const input = { projectId: pid, billingMonth: '2027-01', invoiceDate: '2027-01-05', dueDate: '2027-01-20', retainer: 100000, additional: 0, discount: 0, taxRate: 18, notes: '' };
  rejects(() => S.saveInvoice('u_am2', input), /permission/, 'forbidden');
  const inv = S.saveInvoice('u_fin', input);
  decId = inv.id;
  rejects(() => S.saveInvoice('u_fin', input), /already has an invoice/);
  rejects(() => S.saveInvoice('u_fin', { ...input, billingMonth: '2027-02', number: inv.number.toUpperCase() }), /already exists/);
  rejects(() => S.saveInvoice('u_fin', { ...input, billingMonth: '2027-02', discount: 200000 }), /Discount cannot exceed/);
  rejects(() => S.recordPayment('u_fin', { invoiceId: inv.id, amount: 10, date: '2027-01-06', reference: 'TEST-UTR-0', method: 'UPI' }), /issued invoices/);
  S.setInvoiceStatus('u_fin', inv.id, 'Generated');
  S.setInvoiceStatus('u_fin', inv.id, 'Sent');
  const pays = () => db().payments;
  const cur = () => db().invoices.find((i) => i.id === decId)!;
  assert.equal(invoiceAmounts(cur(), pays()).total, 118000);
  S.recordPayment('u_fin', { invoiceId: inv.id, amount: 50000, date: '2027-01-06', reference: 'TEST-UTR-1', method: 'Bank Transfer' });
  assert.equal(invoiceAmounts(cur(), pays()).outstanding, 68000);
  assert.equal(invoiceStatus(cur(), pays(), '2027-01-06'), 'Partially Paid');
  rejects(() => S.recordPayment('u_fin', { invoiceId: inv.id, amount: 70000, date: '2027-01-07', reference: 'TEST-UTR-2', method: 'UPI' }), /exceeds the outstanding/);
  rejects(() => S.recordPayment('u_fin', { invoiceId: inv.id, amount: 100, date: '2027-01-07', reference: 'test-utr-1', method: 'UPI' }), /already been recorded/);
  rejects(() => S.setInvoiceStatus('u_fin', inv.id, 'Cancelled', 'Mistake'), /cannot be cancelled/);
  S.recordPayment('u_fin', { invoiceId: inv.id, amount: 68000, date: '2027-01-08', reference: 'TEST-UTR-2', method: 'UPI' });
  assert.equal(invoiceAmounts(cur(), pays()).outstanding, 0);
  assert.equal(invoiceStatus(cur(), pays(), '2027-02-01'), 'Paid');
});

test('invoice visibility: client admin sees own company only; client viewer sees none', () => {
  assert.deepEqual(invoicesFor(db(), user(clientId)).map((i) => i.id), [decId]);
  assert.ok(!invoicesFor(db(), user('u_cl_auto')).some((i) => i.id === decId));
  assert.equal(invoicesFor(db(), user('u_cl_auto2')).length, 0);
  assert.equal(invoicesFor(db(), user('u_seo1')).length, 0, 'executives have no finance access');
});

test('notifications are de-duplicated and respect user preferences', () => {
  const count = () => db().notifications.filter((n) => n.userId === 'u_seo1' && n.dedupeKey.startsWith('test:')).length;
  const n = { type: 'task', title: 'Test', body: 'Test', link: '#/', dedupeKey: 'test:1' };
  transact((d) => S.notify(d, ['u_seo1', 'u_seo1'], n));
  transact((d) => S.notify(d, ['u_seo1'], n));
  assert.equal(count(), 1);
  S.setNotificationPref('u_seo1', 'task', false);
  transact((d) => S.notify(d, ['u_seo1'], { ...n, dedupeKey: 'test:2' }));
  assert.equal(count(), 1, 'muted notification types are not delivered');
});

test('deactivated users lose access immediately', () => {
  S.setUserActive('u_admin', newExecId, false);
  rejects(() => S.addTaskComment(newExecId, alloc[3].id, 'hello'), /no longer valid/, 'auth');
  rejects(() => S.login('test.exec@sutram.demo', 'demo1234', 'agency'), /deactivated/);
  setNow(null);
});
