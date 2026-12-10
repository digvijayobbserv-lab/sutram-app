// Backlog: unfinished work carried forward, always keeping its original month.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, kpi, field, select, textarea, formError, alertBox, progress } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { who, projectChip } from './common.ts';
import { projectsFor, projectName } from '../data/queries.ts';
import { can, canManageProject } from '../core/permissions.ts';
import { backlogStats, backlogAdjusted, userName } from '../core/calc.ts';
import { fmtMonth, fmtDateTime, currentMonth, pct } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { BacklogItem, ID } from '../core/types.ts';
import { openAllocate } from './tasks.ts';

function ageMonths(b: BacklogItem): number {
  const [y1, m1] = b.originalMonth.split('-').map(Number);
  const [y2, m2] = currentMonth().split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

function backlogTable(ctx: Ctx, rows: BacklogItem[], id: string, showProject: boolean): Raw {
  const { db, me } = ctx;
  return dataTable({
    id, rows, rowKey: (r) => r.id, rowAct: 'bl.open', exportName: 'backlog', defaultSort: 'orig',
    search: (r) => `${r.code} ${r.deliverableName} ${projectName(db, r.projectId)} ${r.reason}`,
    filters: [
      ...(showProject ? [{ key: 'project', label: 'Project', options: projectsFor(db, me).map((p) => [p.id, p.productName] as [string, string]), get: (r: BacklogItem) => r.projectId }] : []),
      { key: 'status', label: 'Status', options: ['Open', 'In Progress', 'Cleared', 'Cancelled'], get: (r) => r.status },
      { key: 'orig', label: 'Original month', options: Array.from(new Set(rows.map((r) => r.originalMonth))).sort().reverse().map((m) => [m, fmtMonth(m)] as [string, string]), get: (r) => r.originalMonth },
      { key: 'team', label: 'Team', options: Array.from(new Set(rows.map((r) => r.team))), get: (r) => r.team },
      { key: 'age', label: 'Age', options: [['1', '1 month'], ['2', '2 months'], ['3+', '3+ months']], get: (r) => { const a = ageMonths(r); return a >= 3 ? '3+' : String(a); } },
    ],
    cols: [
      { key: 'code', label: 'ID', render: (r) => html`<span class="mono">${r.code}</span>`, sort: (r) => Number(r.code.replace(/\D/g, '')), csv: (r) => r.code },
      { key: 'name', label: 'Deliverable', render: (r) => html`<span class="strong">${r.deliverableName}</span><span class="muted small block">${r.team} · ${r.reason}</span>`, sort: (r) => r.deliverableName, csv: (r) => r.deliverableName },
      ...(showProject ? [{ key: 'project', label: 'Project', render: (r: BacklogItem) => projectName(db, r.projectId), sort: (r: BacklogItem) => projectName(db, r.projectId) }] : []),
      { key: 'orig', label: 'Original month', render: (r) => badge(fmtMonth(r.originalMonth), 'navy'), sort: (r) => r.originalMonth, csv: (r) => r.originalMonth },
      { key: 'carried', label: 'Carried to', render: (r) => fmtMonth(r.carriedToMonth), sort: (r) => r.carriedToMonth, csv: (r) => r.carriedToMonth, hideSm: true },
      { key: 'qty', label: 'Original qty', align: 'right', render: (r) => r.originalQty, sort: (r) => r.originalQty },
      { key: 'done', label: 'QA approved', align: 'right', render: (r) => backlogStats(db, r).approved, sort: (r) => backlogStats(db, r).approved },
      { key: 'adj', label: 'Adjusted', align: 'right', render: (r) => backlogAdjusted(r) || '—', sort: (r) => backlogAdjusted(r), hideSm: true },
      { key: 'rem', label: 'Remaining', align: 'right', render: (r) => html`<strong>${backlogStats(db, r).remaining}</strong>`, sort: (r) => backlogStats(db, r).remaining, csv: (r) => backlogStats(db, r).remaining },
      { key: 'lead', label: 'Team Leader', render: (r) => who(db, r.teamLeadId), sort: (r) => userName(db, r.teamLeadId), hideSm: true },
      { key: 'status', label: 'Status', render: (r) => html`${badge(r.status)}${ageMonths(r) >= 2 && (r.status === 'Open' || r.status === 'In Progress') ? html` ${badge(`${ageMonths(r)} mo old`, 'red')}` : ''}`, sort: (r) => r.status, csv: (r) => r.status },
    ],
  });
}

function backlogKpis(ctx: Ctx, rows: BacklogItem[]): Raw {
  const { db } = ctx;
  const open = rows.filter((b) => b.status === 'Open' || b.status === 'In Progress');
  const remaining = open.reduce((s, b) => s + backlogStats(db, b).remaining, 0);
  const original = open.reduce((s, b) => s + b.originalQty, 0);
  return html`<div class="kpi-grid kpi-4">
    ${kpi('Open backlog items', open.length, { icon: 'archive', tone: 'amber' })}
    ${kpi('Units remaining', remaining, { icon: 'layers', tone: 'red', sub: `of ${original} originally carried` })}
    ${kpi('Older than 1 month', open.filter((b) => ageMonths(b) >= 2).length, { icon: 'clock', tone: 'violet', sub: 'Needs attention' })}
    ${kpi('Cleared', rows.filter((b) => b.status === 'Cleared').length, { icon: 'check', tone: 'green', sub: `${pct(rows.filter((b) => b.status === 'Cleared').length, rows.length)}% of all items` })}
  </div>`;
}

export function backlogPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const ids = new Set(projectsFor(db, me).map((p) => p.id));
  let rows = db.backlog.filter((b) => ids.has(b.projectId));
  if (route.query.project) rows = rows.filter((b) => b.projectId === route.query.project);
  if (route.query.id && rows.some((b) => b.id === route.query.id) && !document.querySelector('.modal')) {
    const id = route.query.id;
    setTimeout(() => openBacklog(id), 0);
    history.replaceState(null, '', '#/backlog');
  }
  return html`<div class="page">${pageHeader('Backlog Management', 'Pending work carried forward at month-end. Each item keeps its original month; Current backlog = carried quantity − QA-approved − approved adjustments, never below zero.')}
    ${route.query.project ? alertBox('info', html`Showing ${projectName(db, route.query.project)} only. <a class="link" href="#/backlog">Show all projects</a>`) : ''}
    ${backlogKpis(ctx, rows)}${card('', backlogTable(ctx, rows, 'bl-all', !route.query.project), { pad: false })}</div>`;
}

export function backlogSection(ctx: Ctx, opts: { projectId: ID }): Raw {
  const rows = ctx.db.backlog.filter((b) => b.projectId === opts.projectId);
  return html`${backlogKpis(ctx, rows)}${card('', backlogTable(ctx, rows, 'bl-' + opts.projectId, false), { pad: false })}`;
}

export function openBacklog(id: ID) {
  openModal(() => backlogDetail(id), 'lg');
}

function backlogDetail(id: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const b = db.backlog.find((x) => x.id === id);
  if (!b) return modalShell('Backlog item', alertBox('info', 'This backlog item no longer exists (the month may have been reopened).'), html`<button class="btn" data-act="modal.close">Close</button>`);
  const p = db.projects.find((x) => x.id === b.projectId)!;
  const s = backlogStats(db, b);
  const open = b.status === 'Open' || b.status === 'In Progress';
  const canAdjust = open && (can(me, 'approve', 'backlog') || canManageProject(me, p));
  const canAlloc = open && s.unallocated > 0 && can(me, 'create', 'tasks') && p.status === 'Active';
  return modalShell(`${b.code} · ${b.deliverableName}`, html`
    <div class="badges">${projectChip(p)} ${badge(b.status)} ${badge('Original month: ' + fmtMonth(b.originalMonth), 'navy')}</div>
    <div class="stat-row" style="margin:14px 0">
      <div class="stat"><div class="stat-label">Carried qty</div><div class="stat-value">${b.originalQty}</div></div>
      <div class="stat"><div class="stat-label">QA approved</div><div class="stat-value">${s.approved}</div></div>
      <div class="stat"><div class="stat-label">Adjusted</div><div class="stat-value">${backlogAdjusted(b)}</div></div>
      <div class="stat"><div class="stat-label">Remaining</div><div class="stat-value">${s.remaining}</div></div>
      <div class="stat"><div class="stat-label">Unallocated</div><div class="stat-value">${s.unallocated}</div></div>
    </div>
    ${progress(pct(s.approved, b.originalQty - backlogAdjusted(b)), { size: 'md' })}
    <p class="small" style="margin-top:10px"><strong>Reason:</strong> ${b.reason}${b.dependencyId ? html` · <a class="link" href="#/dependencies?id=${b.dependencyId}" data-act="modal.close">view dependency</a>` : ''}</p>
    <h4 class="sub-title">Carry-forward history</h4>
    <div class="timeline compact">${b.carryHistory.map((h) => html`<div class="tl-item"><div class="tl-dot tl-amber"></div><div class="small">Carried into <strong>${fmtMonth(h.month)}</strong> with ${h.remaining} remaining</div></div>`)}
      ${b.adjustments.map((a) => html`<div class="tl-item"><div class="tl-dot tl-gray"></div><div class="small">${a.kind}: −${a.qty} — ${a.reason} <span class="muted">(${userName(db, a.by)}, ${fmtDateTime(a.at)})</span></div></div>`)}</div>
    <h4 class="sub-title">Tasks (${s.tasks.length})</h4>
    ${s.tasks.length ? html`<div class="list bordered">${s.tasks.map((t) => html`<a class="list-row" href="#/tasks/${t.id}" data-act="modal.close"><span class="mono small">${t.code}</span><span class="list-main small">${t.title}<span class="muted block">${userName(db, t.assigneeId)} · qty ${t.quantity}</span></span>${badge(t.status)}</a>`)}</div>` : html`<p class="muted small">Not allocated yet.</p>`}
    ${canAdjust ? html`<details class="adjust"><summary>${icon('edit', 14)} Approve a backlog adjustment / cancellation</summary>
      <form id="bl-adj" data-submit="bl.adjust" data-id="${b.id}" novalidate>
        ${alertBox('warning', 'Adjustments permanently reduce the backlog. They need a documented reason and are recorded in the audit log.')}
        <div class="form-grid">${field({ label: 'Quantity to remove', name: 'qty', type: 'number', min: 1, step: '1', value: 1, required: true })}${select({ label: 'Type', name: 'kind', value: 'Scope Adjustment', options: ['Scope Adjustment', 'Cancellation'] })}</div>
        ${textarea({ label: 'Approval reason', name: 'reason', rows: 2, required: true, placeholder: 'e.g. Client agreed to drop 2 guest posts after scope change' })}
        <button class="btn btn-danger-outline" type="submit">Approve adjustment</button>${formError()}</form></details>` : ''}`,
    html`<button class="btn" data-act="modal.close">Close</button>${canAlloc ? html`<button class="btn btn-primary" data-act="bl.alloc" data-id="${b.id}">${icon('users', 14)} Allocate ${s.unallocated}</button>` : ''}`);
}

actions({
  'bl.open': (el) => openBacklog(el.dataset.id!),
  'bl.alloc': (el) => openAllocate('backlog', el.dataset.id!),
  'bl.adjust': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.adjustBacklog(currentUser()!.id, f.dataset.id!, Number(v.qty), v.reason || '', v.kind as 'Cancellation'); closeModal(); }, f, 'Backlog adjustment recorded.');
  },
});
