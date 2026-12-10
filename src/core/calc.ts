// Pure business calculations. No storage, no DOM. Covered by tests/calc.test.ts.
import type {
  DB, Task, TaskStatus, MonthlyDeliverable, BacklogItem, ClosureRow, Invoice, Payment, InvoiceStatus,
  Dependency, Month, ISODate, ID, Project, User,
} from './types.ts';
import { clampNonNeg, monthOf, pct, round2, sum, daysBetween, monthEnd, addMonths } from './util.ts';

export const COUNTED: TaskStatus[] = ['QA Approved', 'Completed'];
export const CLOSED_TASK: TaskStatus[] = ['QA Approved', 'Completed', 'Cancelled'];
export const ACTIVE_TASK: TaskStatus[] = ['Not Assigned', 'Assigned', 'In Progress', 'Submitted for QA', 'On Hold', 'Blocked', 'Rework Required'];

export const isCounted = (t: Task) => COUNTED.includes(t.status);
export const isOpenTask = (t: Task) => !CLOSED_TASK.includes(t.status);

export function isTaskOverdue(t: Task, today: ISODate): boolean {
  return isOpenTask(t) && !!t.dueDate && t.dueDate < today;
}

// ---------- Backlog arithmetic (spec section 19) ----------
export function computeWorkload(planned: number, previousBacklog: number, qaApproved: number) {
  const p = clampNonNeg(planned);
  const b = clampNonNeg(previousBacklog);
  const total = p + b;
  const approved = Math.min(clampNonNeg(qaApproved), total);
  return { totalWorkload: total, qaApproved: approved, remaining: clampNonNeg(total - approved), completionPct: completionPct(approved, total) };
}

export function completionPct(approved: number, workload: number): number {
  if (!workload || workload <= 0) return approved > 0 ? 100 : 0;
  return Math.min(100, pct(approved, workload));
}

// ---------- Source-level aggregates ----------
export function tasksForSource(db: DB, kind: 'deliverable' | 'backlog', id: ID): Task[] {
  return db.tasks.filter((t) => t.source.kind === kind && t.source.id === id);
}

export function allocatedQty(tasks: Task[]): number {
  return sum(tasks.filter((t) => t.status !== 'Cancelled'), (t) => t.quantity);
}

export function deliverableStats(db: DB, d: MonthlyDeliverable) {
  const ts = tasksForSource(db, 'deliverable', d.id);
  const approved = sum(ts.filter(isCounted), (t) => t.quantity);
  const pendingQA = sum(ts.filter((t) => t.status === 'Submitted for QA'), (t) => t.quantity);
  const allocated = allocatedQty(ts);
  return {
    planned: d.plannedQty,
    allocated,
    unallocated: clampNonNeg(d.plannedQty - allocated),
    approved,
    pendingQA,
    inProgress: clampNonNeg(allocated - approved - pendingQA),
    remaining: clampNonNeg(d.plannedQty - approved),
    pct: completionPct(approved, d.plannedQty),
    tasks: ts,
  };
}

export function backlogAdjusted(item: BacklogItem): number {
  return sum(item.adjustments, (a) => a.qty);
}

/** Approved quantity on a backlog item. If `throughMonth` is given, only approvals up to and including that month count. */
export function backlogApproved(db: DB, item: BacklogItem, throughMonth?: Month): number {
  return sum(
    tasksForSource(db, 'backlog', item.id).filter((t) => isCounted(t) && (!throughMonth || monthOf(t.approvedAt) <= throughMonth)),
    (t) => t.quantity,
  );
}

/** Remaining backlog quantity, never negative. `throughMonth` gives the remaining at the END of that month. */
export function backlogRemaining(db: DB, item: BacklogItem, throughMonth?: Month): number {
  if (item.status === 'Cancelled' && !throughMonth) return 0;
  return clampNonNeg(item.originalQty - backlogAdjusted(item) - backlogApproved(db, item, throughMonth));
}

export function backlogStats(db: DB, item: BacklogItem) {
  const ts = tasksForSource(db, 'backlog', item.id);
  const approved = backlogApproved(db, item);
  const remaining = backlogRemaining(db, item);
  const allocated = allocatedQty(ts);
  const openCapacity = clampNonNeg(item.originalQty - backlogAdjusted(item) - allocated);
  return { approved, remaining, allocated, unallocated: openCapacity, pendingQA: sum(ts.filter((t) => t.status === 'Submitted for QA'), (t) => t.quantity), tasks: ts };
}

// ---------- Month-end reconciliation (spec section 20) ----------
export const ADHOC_PREFIX = 'Ad hoc: ';

export function reconcile(db: DB, projectId: ID, month: Month): { rows: ClosureRow[]; totals: ClosureRow } {
  const closure = db.closures.find((c) => c.projectId === projectId && c.month === month && c.status === 'Closed');
  if (closure) return { rows: closure.rows, totals: closure.totals };

  const rows = new Map<string, ClosureRow>();
  const row = (name: string, kind: 'SOW' | 'AdHoc') => {
    const key = `${kind}|${name}`;
    if (!rows.has(key)) rows.set(key, { deliverable: name, kind, planned: 0, previousBacklog: 0, totalWorkload: 0, qaApproved: 0, pendingQA: 0, remaining: 0, completionPct: 0 });
    return rows.get(key)!;
  };

  const dep = db.deployments.find((d) => d.projectId === projectId && d.month === month);
  if (dep) {
    for (const d of db.deliverables.filter((x) => x.deploymentId === dep.id)) {
      const s = deliverableStats(db, d);
      const r = row(d.kind === 'AdHoc' ? ADHOC_PREFIX + d.name : d.name, d.kind);
      r.planned += d.plannedQty;
      r.qaApproved += Math.min(s.approved, d.plannedQty);
      r.pendingQA += s.pendingQA;
    }
  }

  const prevMonth = addMonths(month, -1);
  for (const b of db.backlog.filter((x) => x.projectId === projectId && x.originalMonth < month)) {
    // Remaining at the start of `month` = remaining at end of previous month.
    const startRemaining = b.status === 'Cancelled' && monthOf(b.updatedAt) <= prevMonth ? 0 : backlogRemaining(db, b, prevMonth);
    if (startRemaining <= 0) continue;
    const kind = b.deliverableName.startsWith(ADHOC_PREFIX) ? 'AdHoc' : 'SOW';
    const r = row(b.deliverableName, kind);
    r.previousBacklog += startRemaining;
    const ts = tasksForSource(db, 'backlog', b.id);
    const approvedThisMonth = sum(ts.filter((t) => isCounted(t) && monthOf(t.approvedAt) === month), (t) => t.quantity);
    r.qaApproved += Math.min(approvedThisMonth, startRemaining);
    r.pendingQA += sum(ts.filter((t) => t.status === 'Submitted for QA'), (t) => t.quantity);
  }

  const out: ClosureRow[] = [];
  for (const r of rows.values()) {
    const w = computeWorkload(r.planned, r.previousBacklog, r.qaApproved);
    out.push({ ...r, totalWorkload: w.totalWorkload, qaApproved: w.qaApproved, remaining: w.remaining, completionPct: w.completionPct });
  }
  out.sort((a, b) => (a.kind === b.kind ? a.deliverable.localeCompare(b.deliverable) : a.kind === 'SOW' ? -1 : 1));
  return { rows: out, totals: totalsRow(out) };
}

export function totalsRow(rows: ClosureRow[]): ClosureRow {
  const t: ClosureRow = { deliverable: 'Total', kind: 'SOW', planned: 0, previousBacklog: 0, totalWorkload: 0, qaApproved: 0, pendingQA: 0, remaining: 0, completionPct: 0 };
  for (const r of rows) {
    t.planned += r.planned;
    t.previousBacklog += r.previousBacklog;
    t.totalWorkload += r.totalWorkload;
    t.qaApproved += r.qaApproved;
    t.pendingQA += r.pendingQA;
    t.remaining += r.remaining;
  }
  t.completionPct = completionPct(t.qaApproved, t.totalWorkload);
  return t;
}

/** What closing a month will carry forward. */
export function carryForwardPlan(db: DB, projectId: ID, month: Month) {
  const dep = db.deployments.find((d) => d.projectId === projectId && d.month === month);
  const newItems: { deliverable: MonthlyDeliverable; remaining: number }[] = [];
  if (dep) {
    for (const d of db.deliverables.filter((x) => x.deploymentId === dep.id)) {
      const remaining = deliverableStats(db, d).remaining;
      if (remaining > 0) newItems.push({ deliverable: d, remaining });
    }
  }
  const carried: { item: BacklogItem; remaining: number }[] = [];
  for (const b of db.backlog.filter((x) => x.projectId === projectId && x.originalMonth < month && x.status !== 'Cancelled' && x.status !== 'Cleared')) {
    const remaining = backlogRemaining(db, b, month);
    carried.push({ item: b, remaining });
  }
  return { newItems, carried };
}

// ---------- Monthly progress for a project ----------
export function projectMonthProgress(db: DB, projectId: ID, month: Month) {
  const { totals } = reconcile(db, projectId, month);
  return totals;
}

// ---------- Dependencies ----------
export function depIsOverdue(d: Dependency, today: ISODate): boolean {
  return d.status !== 'Resolved' && !!d.expectedDate && d.expectedDate < today;
}
export function depDelayDays(d: Dependency, today: ISODate): number {
  if (!d.expectedDate) return 0;
  const end = d.status === 'Resolved' && d.resolvedAt ? d.resolvedAt : today;
  return clampNonNeg(daysBetween(d.expectedDate, end));
}
export function depAgeDays(d: Dependency, today: ISODate): number {
  const end = d.status === 'Resolved' && d.resolvedAt ? d.resolvedAt : today;
  return clampNonNeg(daysBetween(d.raisedAt, end));
}
export function depDisplayStatus(d: Dependency, today: ISODate): string {
  if (d.status === 'Escalated' || d.status === 'Resolved') return d.status;
  return depIsOverdue(d, today) ? 'Overdue' : d.status;
}
export function isClientSideDep(d: Dependency): boolean {
  return d.responsibleParty === 'Client' || d.type === 'Client';
}
export function avgResolutionDays(deps: Dependency[]): number {
  const resolved = deps.filter((d) => d.status === 'Resolved' && d.resolvedAt);
  if (!resolved.length) return 0;
  return round2(sum(resolved, (d) => clampNonNeg(daysBetween(d.raisedAt, d.resolvedAt!))) / resolved.length);
}

// ---------- Invoices (spec section 23) ----------
export function invoiceAmounts(inv: Invoice, payments: Payment[]) {
  const subtotal = clampNonNeg(round2(inv.retainer + inv.additional - inv.discount));
  const tax = round2((subtotal * inv.taxRate) / 100);
  const total = round2(subtotal + tax);
  const paid = round2(sum(payments.filter((p) => p.invoiceId === inv.id), (p) => p.amount));
  const outstanding = inv.status === 'Cancelled' ? 0 : clampNonNeg(round2(total - paid));
  return { subtotal, tax, total, paid, outstanding };
}

export function invoiceStatus(inv: Invoice, payments: Payment[], today: ISODate): InvoiceStatus {
  if (inv.status === 'Cancelled' || inv.status === 'Draft') return inv.status;
  const a = invoiceAmounts(inv, payments);
  if (a.total > 0 && a.paid >= a.total) return 'Paid';
  if (inv.dueDate && inv.dueDate < today) return 'Overdue';
  if (a.paid > 0) return 'Partially Paid';
  if (inv.status === 'Sent') return 'Pending';
  return inv.status;
}

// ---------- Health ----------
export type Health = 'On Track' | 'At Risk' | 'Critical' | 'Not Active';

export function projectHealth(db: DB, p: Project, today: ISODate): { health: Health; reasons: string[]; overdueTasks: number; overdueDeps: number; progress: number } {
  if (p.status !== 'Active') return { health: 'Not Active', reasons: [p.status], overdueTasks: 0, overdueDeps: 0, progress: 0 };
  const overdueTasks = db.tasks.filter((t) => t.projectId === p.id && isTaskOverdue(t, today)).length;
  const overdueDeps = db.dependencies.filter((d) => d.projectId === p.id && depIsOverdue(d, today)).length;
  const month = today.slice(0, 7);
  const prog = reconcile(db, p.id, month).totals;
  const dayFrac = Number(today.slice(8)) / Number(monthEnd(month).slice(8));
  const expected = dayFrac * 100;
  const progress = prog.completionPct;
  const reasons: string[] = [];
  if (overdueTasks) reasons.push(`${overdueTasks} overdue task${overdueTasks > 1 ? 's' : ''}`);
  if (overdueDeps) reasons.push(`${overdueDeps} overdue dependenc${overdueDeps > 1 ? 'ies' : 'y'}`);
  const unclosedPast = db.deployments.filter((d) => d.projectId === p.id && d.month < month && d.status !== 'Closed').length;
  if (unclosedPast) reasons.push(`${unclosedPast} month${unclosedPast > 1 ? 's' : ''} awaiting closure`);
  const noDeploy = !db.deployments.some((d) => d.projectId === p.id && d.month === month && d.status !== 'Draft');
  if (noDeploy) reasons.push('Current month not deployed');
  const lag = prog.totalWorkload > 0 ? expected - progress : 0;
  if (lag > 25) reasons.push(`Progress ${progress}% vs ${Math.round(expected)}% of month elapsed`);
  let health: Health = 'On Track';
  if (overdueTasks >= 4 || overdueDeps >= 2 || lag > 40) health = 'Critical';
  else if (reasons.length) health = 'At Risk';
  return { health, reasons, overdueTasks, overdueDeps, progress };
}

// ---------- Workload ----------
export function userWorkload(db: DB, userId: ID, today: ISODate) {
  const mine = db.tasks.filter((t) => t.assigneeId === userId);
  const active = mine.filter(isOpenTask);
  return {
    activeTasks: active.length,
    activeQty: sum(active, (t) => t.quantity),
    completed: mine.filter(isCounted).length,
    overdue: active.filter((t) => isTaskOverdue(t, today)).length,
    pendingQA: mine.filter((t) => t.status === 'Submitted for QA').length,
    rework: mine.filter((t) => t.status === 'Rework Required').length,
    total: mine.length,
  };
}

export function qaStats(db: DB, reviewerId?: ID) {
  const reviews = db.qaReviews.filter((r) => !reviewerId || r.reviewerId === reviewerId);
  const approved = reviews.filter((r) => r.decision === 'Approved').length;
  const rejected = reviews.filter((r) => r.decision === 'Rejected').length;
  const rework = reviews.filter((r) => r.decision === 'Rework Required').length;
  const hours = reviews.map((r) => (new Date(r.reviewedAt).getTime() - new Date(r.submittedAt).getTime()) / 3600000).filter((h) => h >= 0);
  return {
    total: reviews.length,
    approved,
    rejected,
    rework,
    approvalRate: pct(approved, reviews.length),
    avgReviewHours: hours.length ? round2(sum(hours, (h) => h) / hours.length) : 0,
  };
}

export function userName(db: DB, id: ID | null | undefined): string {
  if (!id) return '—';
  return db.users.find((u) => u.id === id)?.name || 'Unknown user';
}

export function companyName(db: DB, p: Project): string {
  return db.companies.find((c) => c.id === p.companyId)?.name || '—';
}

export function evidenceSatisfied(t: Task): { ok: boolean; message: string } {
  const ev = t.evidence;
  if (!ev.length) return { ok: false, message: 'Upload or link supporting evidence before submitting for QA.' };
  const hasUrl = ev.some((e) => e.kind === 'url' || e.kind === 'link');
  const hasFile = ev.some((e) => e.kind === 'file');
  switch (t.evidenceRequirement) {
    case 'URL':
      return hasUrl ? { ok: true, message: '' } : { ok: false, message: 'This deliverable requires a live URL as evidence (e.g. backlink or published post URL).' };
    case 'Document':
    case 'Report File':
      return hasFile || hasUrl ? { ok: true, message: '' } : { ok: false, message: 'This deliverable requires a document.' };
    case 'Before/After':
      return ev.length >= 2 ? { ok: true, message: '' } : { ok: false, message: 'Before-and-after evidence needs at least two items (before and after).' };
    default:
      return { ok: true, message: '' };
  }
}

export function activeUsersByRole(db: DB, roles: string[]): User[] {
  return db.users.filter((u) => u.active && roles.includes(u.role));
}
