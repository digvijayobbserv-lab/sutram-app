// Read-side selectors, always scoped to what the signed-in user may see (mirrors RLS policies).
import type { DB, User, Project, Task, ID, Month, Dependency, Invoice } from '../core/types.ts';
import { canSeeProject, can, isClient, isAgencyWide, ROLE_GROUP, ROLE_LABELS } from '../core/permissions.ts';
import { companyName, isOpenTask, invoiceAmounts, invoiceStatus, reconcile, backlogRemaining } from '../core/calc.ts';
import { today } from '../core/util.ts';

export function projectsFor(db: DB, me: User): Project[] {
  return db.projects.filter((p) => canSeeProject(me, p, db)).sort((a, b) => a.productName.localeCompare(b.productName));
}

export function projectIdsFor(db: DB, me: User): Set<ID> {
  return new Set(projectsFor(db, me).map((p) => p.id));
}

/** Tasks visible to the user. Executives see only their own work; leads see their projects. */
export function tasksFor(db: DB, me: User): Task[] {
  if (isClient(me) || !can(me, 'view', 'tasks')) return [];
  const ids = projectIdsFor(db, me);
  if (ROLE_GROUP[me.role] === 'executive') return db.tasks.filter((t) => t.assigneeId === me.id && (!me.agencyId || ids.has(t.projectId)));
  if (isAgencyWide(me)) return db.tasks.filter((t) => !me.agencyId || ids.has(t.projectId));
  return db.tasks.filter((t) => ids.has(t.projectId) || t.assigneeId === me.id || t.assignedById === me.id);
}

export function dependenciesFor(db: DB, me: User): Dependency[] {
  const ids = projectIdsFor(db, me);
  return db.dependencies.filter((d) => ids.has(d.projectId) && (!isClient(me) || d.clientVisible));
}

export function invoicesFor(db: DB, me: User): Invoice[] {
  if (isClient(me)) {
    if (me.role !== 'client_admin') return [];
    return db.invoices.filter((i) => i.companyId === me.companyId && i.status !== 'Draft' && i.status !== 'Cancelled');
  }
  if (!can(me, 'view', 'finance')) return [];
  const projectIds = projectIdsFor(db, me);
  return db.invoices.filter((invoice) => !me.agencyId || projectIds.has(invoice.projectId));
}

export function invoiceView(db: DB, inv: Invoice) {
  const a = invoiceAmounts(inv, db.payments);
  return { ...a, displayStatus: invoiceStatus(inv, db.payments, today()) };
}

export function projectName(db: DB, id: ID | null | undefined): string {
  return db.projects.find((p) => p.id === id)?.productName || '—';
}

export function openMonths(db: DB, projectIds: Set<ID>): Month[] {
  return Array.from(new Set(db.deployments.filter((d) => projectIds.has(d.projectId) && d.status === 'Deployed').map((d) => d.month))).sort();
}

export function totalBacklog(db: DB, projectIds: Set<ID>): number {
  return db.backlog.filter((b) => projectIds.has(b.projectId)).reduce((s, b) => s + backlogRemaining(db, b), 0);
}

/** Aggregate reconciliation across projects for a month. */
export function monthTotals(db: DB, projectIds: Set<ID>, month: Month) {
  const t = { planned: 0, previousBacklog: 0, totalWorkload: 0, qaApproved: 0, pendingQA: 0, remaining: 0 };
  for (const id of projectIds) {
    const r = reconcile(db, id, month).totals;
    t.planned += r.planned;
    t.previousBacklog += r.previousBacklog;
    t.totalWorkload += r.totalWorkload;
    t.qaApproved += r.qaApproved;
    t.pendingQA += r.pendingQA;
    t.remaining += r.remaining;
  }
  return t;
}

export interface SearchHit {
  kind: string;
  label: string;
  sub: string;
  href: string;
}

export function globalSearch(db: DB, me: User, q: string): SearchHit[] {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  const hits: SearchHit[] = [];
  const has = (...v: (string | null | undefined)[]) => v.some((x) => (x || '').toLowerCase().includes(s));
  if (isClient(me)) {
    for (const p of projectsFor(db, me)) if (has(p.productName)) hits.push({ kind: 'Project', label: p.productName, sub: 'Overview', href: '#/client' });
    for (const r of db.reports.filter((r) => r.status === 'Published' && projectIdsFor(db, me).has(r.projectId) && has(r.title))) hits.push({ kind: 'Report', label: r.title, sub: r.period, href: r.type === 'Weekly' ? '#/client/weekly-reports' : '#/client/monthly-reports' });
    for (const i of invoicesFor(db, me).filter((i) => has(i.number))) hits.push({ kind: 'Invoice', label: i.number, sub: i.billingMonth, href: '#/client/invoices' });
    return hits.slice(0, 12);
  }
  if (me.role === 'finance_exec') return invoicesFor(db, me).filter(i => has(i.number, projectName(db, i.projectId))).map(i => ({ kind: 'Invoice', label: i.number, sub: projectName(db, i.projectId), href: `#/finance/invoices?id=${i.id}` })).slice(0, 20);
  const projects = projectsFor(db, me);
  for (const p of projects) {
    if (has(p.productName, companyName(db, p), p.industry, p.website)) hits.push({ kind: 'Project', label: p.productName, sub: `${companyName(db, p)} · ${p.status}`, href: `#/projects/${p.id}` });
    for (const c of p.contacts) if (has(c.name, c.email)) hits.push({ kind: 'Client contact', label: c.name, sub: `${c.designation} · ${p.productName}`, href: `#/projects/${p.id}/info` });
  }
  for (const c of db.companies) if (has(c.name) && projects.some((p) => p.companyId === c.id)) hits.push({ kind: 'Company', label: c.name, sub: c.industry, href: `#/clients?company=${c.id}` });
  for (const u of db.users.filter((u) => !isClient(u) && (!me.agencyId || u.agencyId === me.agencyId))) if (has(u.name, u.email, u.employeeCode)) hits.push({ kind: 'Employee', label: u.name, sub: ROLE_LABELS[u.role], href: can(me, 'view', 'employees') ? `#/admin/employees?id=${u.id}` : '#/' });
  for (const t of tasksFor(db, me)) if (has(t.code, t.title, t.deliverableType)) hits.push({ kind: 'Task', label: `${t.code} · ${t.title}`, sub: `${projectName(db, t.projectId)} · ${t.status}`, href: `#/tasks/${t.id}` });
  for (const i of invoicesFor(db, me)) if (has(i.number)) hits.push({ kind: 'Invoice', label: i.number, sub: projectName(db, i.projectId), href: `#/finance/invoices?id=${i.id}` });
  const pids = new Set(projects.map((p) => p.id));
  for (const r of db.reports.filter((r) => pids.has(r.projectId))) if (has(r.title)) hits.push({ kind: 'Report', label: r.title, sub: `${r.type} · ${r.period}`, href: `#/reports/${r.type === 'Weekly' ? 'weekly' : 'monthly'}?id=${r.id}` });
  return hits.slice(0, 20);
}

export function activeTasksOf(db: DB, userId: ID) {
  return db.tasks.filter((t) => t.assigneeId === userId && isOpenTask(t));
}
