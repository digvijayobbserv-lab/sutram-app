// Month-end closure: reconciliation, carry-forward preview, approval, snapshot and reopen.
import { html, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, kpi, alertBox, empty, progress, formError } from '../ui/components.ts';
import { actions, setQuery, formValues, attempt, confirmDialog, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { projectChip, who } from './common.ts';
import { projectsFor } from '../data/queries.ts';
import { can, canManageProject } from '../core/permissions.ts';
import { reconcile, carryForwardPlan, depDelayDays, userName, ADHOC_PREFIX } from '../core/calc.ts';
import { fmtMonth, fmtDateTime, today, currentMonth } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { ClosureRow, Project, Month, DB } from '../core/types.ts';

export function reconTable(rows: ClosureRow[], totals: ClosureRow): Raw {
  return html`<div class="table-scroll"><table class="table table-compact recon">
    <thead><tr><th>Deliverable</th><th class="ta-right">Planned</th><th class="ta-right">Previous backlog</th><th class="ta-right">Total workload</th><th class="ta-right">QA approved</th><th class="ta-right">Pending QA</th><th class="ta-right">Remaining</th><th style="width:160px">Completion</th></tr></thead>
    <tbody>${rows.length ? rows.map((r) => html`<tr><td class="strong">${r.deliverable.replace(ADHOC_PREFIX, '')} ${r.kind === 'AdHoc' ? badge('Ad hoc', 'violet') : ''}</td><td class="ta-right">${r.planned}</td><td class="ta-right">${r.previousBacklog || '—'}</td><td class="ta-right">${r.totalWorkload}</td><td class="ta-right">${r.qaApproved}</td><td class="ta-right">${r.pendingQA || '—'}</td><td class="${cx('ta-right', r.remaining > 0 && 'text-red strong')}">${r.remaining}</td><td>${progress(r.completionPct)}</td></tr>`) : html`<tr><td colspan="8" class="td-empty">No deliverables in this month.</td></tr>`}</tbody>
    <tfoot><tr class="row-total"><td>Total</td><td class="ta-right">${totals.planned}</td><td class="ta-right">${totals.previousBacklog}</td><td class="ta-right">${totals.totalWorkload}</td><td class="ta-right">${totals.qaApproved}</td><td class="ta-right">${totals.pendingQA}</td><td class="ta-right">${totals.remaining}</td><td>${progress(totals.completionPct)}</td></tr></tfoot>
  </table></div>`;
}

function monthsFor(db: DB, p: Project): { month: Month; status: string }[] {
  return db.deployments.filter((d) => d.projectId === p.id && d.status !== 'Draft').map((d) => ({ month: d.month, status: d.status === 'Closed' ? 'Closed' : 'Open' })).sort((a, b) => b.month.localeCompare(a.month));
}

export function closurePage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  const pid = route.query.project;
  const p = projects.find((x) => x.id === pid);
  if (p) return closureDetail(ctx, p, route.query.month || (db.deployments.filter((d) => d.projectId === p.id && d.status === 'Deployed').map((d) => d.month).sort()[0] || currentMonth()));
  const rows = projects.map((x) => {
    const open = db.deployments.filter((d) => d.projectId === x.id && d.status === 'Deployed').map((d) => d.month).sort();
    const lastClosed = db.closures.filter((c) => c.projectId === x.id && c.status === 'Closed').sort((a, b) => b.month.localeCompare(a.month))[0];
    const m = open[0];
    const tot = m ? reconcile(db, x.id, m).totals : null;
    return { p: x, open, lastClosed, m, tot };
  });
  const overdue = rows.filter((r) => r.m && r.m < currentMonth()).length;
  return html`<div class="page">${pageHeader('Month-End Closure', 'Reconcile each project month, review pending QA and dependencies, then approve the closure. Remaining work is carried forward automatically as backlog — never duplicated.')}
    <div class="kpi-grid kpi-4">
      ${kpi('Months awaiting closure', rows.reduce((s, r) => s + r.open.length, 0), { icon: 'lock', tone: 'amber' })}
      ${kpi('Past due for closure', overdue, { icon: 'warning', tone: overdue ? 'red' : 'green', sub: 'Open months before ' + fmtMonth(currentMonth()) })}
      ${kpi('Closed this year', db.closures.filter((c) => c.status === 'Closed' && c.month.startsWith(currentMonth().slice(0, 4)) && projects.some((x) => x.id === c.projectId)).length, { icon: 'check', tone: 'green' })}
      ${kpi('Reopened (audited)', db.closures.filter((c) => c.reopenLog.length && projects.some((x) => x.id === c.projectId)).length, { icon: 'refresh', tone: 'violet' })}
    </div>
    ${card('Projects', html`<div class="table-scroll"><table class="table"><thead><tr><th>Project</th><th>Account Manager</th><th>Next month to close</th><th class="ta-right">Workload</th><th class="ta-right">QA approved</th><th class="ta-right">Pending QA</th><th class="ta-right">Will carry forward</th><th>Last closed</th><th></th></tr></thead><tbody>
      ${rows.map((r) => html`<tr class="row-link" data-act="nav.go" data-href="#/closure?project=${r.p.id}" tabindex="0"><td>${projectChip(r.p)}</td><td>${who(db, r.p.team.accountManagerId)}</td>
        <td>${r.m ? html`${fmtMonth(r.m)} ${r.m < currentMonth() ? badge('Due', 'red') : badge('In progress', 'blue')}` : html`<span class="muted">Nothing open</span>`}</td>
        <td class="ta-right">${r.tot?.totalWorkload ?? '—'}</td><td class="ta-right">${r.tot?.qaApproved ?? '—'}</td><td class="ta-right">${r.tot?.pendingQA ?? '—'}</td><td class="ta-right">${r.tot?.remaining ?? '—'}</td>
        <td>${r.lastClosed ? html`${fmtMonth(r.lastClosed.month)} <span class="muted small">by ${userName(db, r.lastClosed.approvedBy)}</span>` : '—'}</td><td><span class="btn btn-sm">Open</span></td></tr>`)}
    </tbody></table></div>`, { pad: false })}</div>`;
}

function closureDetail(ctx: Ctx, p: Project, month: Month): Raw {
  const { db, me } = ctx;
  const months = monthsFor(db, p);
  const dep = db.deployments.find((d) => d.projectId === p.id && d.month === month);
  const closure = db.closures.find((c) => c.projectId === p.id && c.month === month);
  const isClosed = dep?.status === 'Closed';
  const { rows, totals } = reconcile(db, p.id, month);
  const canClose = (canManageProject(me, p) || can(me, 'approve', 'closure')) && dep?.status === 'Deployed';
  const canReopen = isClosed && me.role === 'super_admin';
  const earlierOpen = db.deployments.find((d) => d.projectId === p.id && d.month < month && d.status === 'Deployed');
  const pendingQA = db.tasks.filter((t) => t.projectId === p.id && t.status === 'Submitted for QA');
  const openDeps = db.dependencies.filter((d) => d.projectId === p.id && d.status !== 'Resolved');
  const plan = !isClosed && dep ? carryForwardPlan(db, p.id, month) : null;
  const header = pageHeader(`Closure · ${p.productName}`, html`${fmtMonth(month, true)} · ${isClosed ? badge('Closed', 'navy') : dep ? badge(dep.status === 'Deployed' ? 'Open' : dep.status) : badge('Not deployed', 'gray')}`, html`
    <label class="inline-select">Month<select data-change="cls.month">${months.map((m) => html`<option value="${m.month}" ${m.month === month ? 'selected' : ''}>${fmtMonth(m.month)} · ${m.status}</option>`)}</select></label>`, [['Month-End Closure', '#/closure'], [p.productName]]);
  if (!dep) return html`<div class="page">${header}${empty('This month was never deployed', 'Only deployed months can be reconciled and closed.')}</div>`;
  return html`<div class="page">${header}
    ${isClosed && closure ? alertBox('success', html`Closed ${fmtDateTime(closure.approvedAt)} by <strong>${userName(db, closure.approvedBy)}</strong>. This view is the locked snapshot taken at closure. ${closure.backlogCreated ? `${closure.backlogCreated} unit(s) were carried forward to ${fmtMonth(addM(month))}.` : 'Nothing was carried forward.'}`) : ''}
    ${!isClosed && month > currentMonth() ? alertBox('info', 'This month has not started yet; it can be closed once it ends.') : ''}
    ${!isClosed && earlierOpen ? alertBox('warning', html`${fmtMonth(earlierOpen.month)} is still open. Months must be closed in order. <a class="link" href="#/closure?project=${p.id}&month=${earlierOpen.month}">Go to ${fmtMonth(earlierOpen.month)}</a>`) : ''}
    ${closure?.reopenLog.length ? alertBox('warning', html`Reopened ${closure.reopenLog.length} time(s): ${closure.reopenLog.map((r) => html`<span class="block small">${fmtDateTime(r.at)} · ${userName(db, r.by)} — ${r.reason}</span>`)}`) : ''}
    <div class="kpi-grid kpi-5">
      ${kpi('Planned', totals.planned, { icon: 'layers', tone: 'navy' })}
      ${kpi('Previous backlog', totals.previousBacklog, { icon: 'archive', tone: 'amber' })}
      ${kpi('Total workload', totals.totalWorkload, { icon: 'target', tone: 'blue' })}
      ${kpi('QA approved', totals.qaApproved, { icon: 'check', tone: 'green', sub: `${totals.completionPct}% complete` })}
      ${kpi(isClosed ? 'Carried forward' : 'Will carry forward', totals.remaining, { icon: 'arrowRight', tone: totals.remaining ? 'red' : 'green' })}
    </div>
    ${card('Reconciliation', reconTable(rows, totals), { pad: false, sub: 'Total workload = planned + previous backlog. Remaining = total workload − QA approved. Only QA-approved work counts.' })}
    ${isClosed ? '' : html`<div class="grid-2">
      ${card(`Pending QA (${pendingQA.length})`, pendingQA.length ? html`${alertBox('warning', 'These items are not counted as completed. If they are not reviewed before closing, they carry forward as backlog.')}<div class="list">${pendingQA.map((t) => html`<a class="list-row" href="#/tasks/${t.id}"><span class="mono small">${t.code}</span><span class="list-main small">${t.title}</span><span class="small">qty ${t.quantity}</span></a>`)}</div>` : html`<p class="muted small">Nothing waiting for QA.</p>`)}
      ${card(`Open dependencies (${openDeps.length})`, openDeps.length ? html`<div class="list">${openDeps.map((d) => html`<a class="list-row" href="#/dependencies?id=${d.id}"><span class="mono small">${d.code}</span><span class="list-main small">${d.description}<span class="muted block">${d.responsibleParty}</span></span>${depDelayDays(d, today()) ? badge(`${depDelayDays(d, today())} d late`, 'red') : badge(d.status)}</a>`)}</div>` : html`<p class="muted small">No open dependencies.</p>`)}
    </div>
    ${plan ? card('Carry-forward preview', plan.newItems.length || plan.carried.some((c) => c.remaining > 0) ? html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Item</th><th>Original month</th><th class="ta-right">Carries forward</th><th>Effect</th></tr></thead><tbody>
      ${plan.newItems.map((n) => html`<tr><td>${n.deliverable.kind === 'AdHoc' ? 'Ad hoc: ' : ''}${n.deliverable.name}</td><td>${badge(fmtMonth(month), 'navy')}</td><td class="ta-right">${n.remaining}</td><td class="small muted">New backlog item; open tasks move with it</td></tr>`)}
      ${plan.carried.map((c) => html`<tr><td>${c.item.code} · ${c.item.deliverableName}</td><td>${badge(fmtMonth(c.item.originalMonth), 'navy')}</td><td class="ta-right">${c.remaining}</td><td class="small muted">${c.remaining > 0 ? 'Existing item rolls forward (no duplicate)' : 'Cleared'}</td></tr>`)}
    </tbody></table></div>` : html`<p class="muted small">Everything is QA-approved. Nothing will carry forward.</p>`, { pad: false }) : ''}`}
    ${card('Closure comments', isClosed ? html`<p>${closure?.comments || '—'}</p>` : canClose ? html`<form id="cls-form" data-submit="cls.close" data-project="${p.id}" data-month="${month}" novalidate>
        <div class="field" data-field="comments"><label for="cls-c">Discrepancies, delays and notes<span class="req">*</span></label><textarea id="cls-c" name="comments" rows="3" placeholder="e.g. 2 backlinks delayed by client approval (DEP-104). Carried to next month."></textarea></div>${formError()}
        <div class="form-actions"><button class="btn btn-primary" type="submit" ${earlierOpen || month > currentMonth() ? 'disabled' : ''}>${icon('lock', 14)} Approve closure for ${fmtMonth(month)}</button></div></form>` : html`<p class="muted">Closure is approved by the project's Account Manager or Management.</p>`, {
      actions: canReopen ? html`<button class="btn btn-sm btn-danger-outline" data-act="cls.reopen" data-project="${p.id}" data-month="${month}">${icon('refresh', 14)} Reopen month</button>` : '',
    })}
  </div>`;
}

function addM(m: Month): Month {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

actions({
  'cls.month': (el) => setQuery({ month: (el as HTMLSelectElement).value }),
  'cls.close': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const db = getDb();
    const p = db.projects.find((x) => x.id === f.dataset.project)!;
    const month = f.dataset.month!;
    if (!(v.comments || '').trim()) {
      attempt(() => S.closeMonth(currentUser()!.id, p.id, month, ''), f);
      return;
    }
    const tot = reconcile(db, p.id, month).totals;
    confirmDialog({
      title: `Close ${fmtMonth(month)} for ${p.productName}?`,
      body: `${tot.qaApproved} of ${tot.totalWorkload} units are QA-approved (${tot.completionPct}%). ${tot.remaining} unit(s) will be carried forward to ${fmtMonth(addM(month))} as backlog, keeping ${fmtMonth(month)} as their original month. The reconciliation will be locked as a snapshot.`,
      confirmLabel: 'Approve closure', tone: 'primary',
      onConfirm: () => { S.closeMonth(currentUser()!.id, p.id, month, v.comments); toast(`${fmtMonth(month)} closed for ${p.productName}.`, 'success'); },
    });
  },
  'cls.reopen': (el) => confirmDialog({
    title: `Reopen ${fmtMonth(el.dataset.month!)}?`,
    body: 'Reopening unlocks the month and removes the backlog created at closure (only if no work was approved against it yet). The reason is recorded permanently in the audit log.',
    confirmLabel: 'Reopen month', tone: 'danger', reason: 'Reason for reopening (min. 10 characters)',
    onConfirm: (r) => { S.reopenMonth(currentUser()!.id, el.dataset.project!, el.dataset.month!, r); toast('Month reopened.', 'info'); },
  }),
});
