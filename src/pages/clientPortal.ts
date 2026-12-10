// Client portal. Clients only ever receive client-safe data: no internal comments, QA notes,
// internal dependencies, employee performance or commercial details of other clients.
import { html, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, kpi, alertBox, empty, progress, dataTable, formError } from '../ui/components.ts';
import { actions, openModal, modalShell, formValues, attempt, toast, setQuery, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { projectLogo } from './common.ts';
import { projectsFor, dependenciesFor, invoicesFor, invoiceView } from '../data/queries.ts';
import { reconcile, depDisplayStatus, depDelayDays, isCounted, ADHOC_PREFIX, companyName } from '../core/calc.ts';
import { fmtMonth, fmtDate, fmtDateTime, fmtMoney, today, currentMonth, sum, timeAgo } from '../core/util.ts';
import { donut, C } from '../ui/charts.ts';
import * as S from '../data/services.ts';
import type { Project, DB, User, ID, Month } from '../core/types.ts';
import { reportBody } from './reports.ts';
import { invoiceDocument } from './finance.ts';
import { openStoredFile } from '../app/files.ts';
import { notificationsPage } from './admin.ts';

function scope(ctx: Ctx): { projects: Project[]; p: Project | undefined } {
  const projects = projectsFor(ctx.db, ctx.me);
  const p = projects.find((x) => x.id === ctx.route.query.project) || projects[0];
  return { projects, p };
}

function projectSwitch(ctx: Ctx, projects: Project[], p: Project | undefined): Raw {
  if (projects.length < 2 || !p) return html``;
  return html`<label class="inline-select">Product<select data-change="cp.project">${projects.map((x) => html`<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${x.productName}</option>`)}</select></label>`;
}

function deployedMonths(db: DB, p: Project): Month[] {
  return db.deployments.filter((d) => d.projectId === p.id && d.status !== 'Draft').map((d) => d.month).sort().reverse();
}

function noProject(): Raw {
  return html`<div class="page">${empty('No active projects', 'Your agency has not shared an active project with this account yet.')}</div>`;
}

// ---------------- Overview ----------------
export function clientOverview(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const months = deployedMonths(db, p);
  const month = months.find((m) => db.deployments.some((d) => d.projectId === p.id && d.month === m && d.status === 'Deployed')) || months[0] || currentMonth();
  const { totals } = reconcile(db, p.id, month);
  const deps = dependenciesFor(db, me).filter((d) => d.projectId === p.id && d.status !== 'Resolved');
  const clientDeps = deps.filter((d) => d.responsibleParty === 'Client');
  const approvals = db.approvals.filter((a) => a.projectId === p.id && a.status === 'Pending');
  const reports = db.reports.filter((r) => r.projectId === p.id && r.status === 'Published').sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  const recent = db.tasks.filter((t) => t.projectId === p.id && isCounted(t)).sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || '')).slice(0, 6);
  const am = db.users.find((u) => u.id === p.team.accountManagerId);
  return html`<div class="page">${pageHeader(`Welcome, ${me.name.split(' ')[0]}`, html`${companyName(db, p)} · client portal`, projectSwitch(ctx, projects, p))}
    <div class="client-hero card"><div class="card-body client-hero-body">${projectLogo(p, 48)}<div><h2 class="client-hero-title">${p.productName}</h2><div class="muted small">${p.website} · ${p.services.join(' · ')}</div></div>
      <div class="client-am">${am ? html`<span class="muted small">Your Account Manager</span><strong>${am.name}</strong><span class="small">${am.email}</span>` : ''}</div></div></div>
    <div class="kpi-grid kpi-4">
      ${kpi(`${fmtMonth(month)} progress`, `${totals.completionPct}%`, { icon: 'target', tone: 'green', sub: `${totals.qaApproved} of ${totals.totalWorkload} deliverables completed`, href: '#/client/deliverables' })}
      ${kpi('Waiting on you', clientDeps.length, { icon: 'link', tone: clientDeps.length ? 'amber' : 'green', sub: 'Items the team needs from your side', href: '#/client/dependencies' })}
      ${kpi('Approvals pending', approvals.length, { icon: 'thumbsUp', tone: approvals.length ? 'violet' : 'green', href: '#/client/approvals' })}
      ${kpi('Latest report', reports[0] ? fmtDate(reports[0].publishedAt) : '—', { icon: 'fileText', tone: 'navy', sub: reports[0]?.title || 'No reports published yet', href: reports[0] ? `#/client/${reports[0].type === 'Weekly' ? 'weekly' : 'monthly'}-reports` : undefined })}
    </div>
    <div class="grid-2">
      ${card(`Deliverables · ${fmtMonth(month)}`, html`<div class="donut-row">${donut({ segments: [{ label: 'Completed', value: totals.qaApproved, color: C.green }, { label: 'In review', value: totals.pendingQA, color: C.violet }, { label: 'Remaining', value: Math.max(0, totals.remaining - totals.pendingQA), color: '#D9DEE7' }], center: `${totals.completionPct}%`, sub: 'complete', ariaLabel: 'Deliverable completion' })}
        <div class="stack-sm small"><div><span class="legend-swatch" style="background:${C.green}"></span> Completed & quality-checked: <strong>${totals.qaApproved}</strong></div><div><span class="legend-swatch" style="background:${C.violet}"></span> In quality review: <strong>${totals.pendingQA}</strong></div><div><span class="legend-swatch" style="background:#D9DEE7"></span> Still to deliver: <strong>${Math.max(0, totals.remaining - totals.pendingQA)}</strong></div>${totals.previousBacklog ? html`<div class="muted">Includes ${totals.previousBacklog} item(s) carried over from earlier months.</div>` : ''}</div></div>`, { actions: html`<a class="btn btn-sm" href="#/client/deliverables">View all</a>` })}
      ${card('Recently completed', recent.length ? html`<div class="list">${recent.map((t) => html`<div class="list-row">${icon('check', 15, 'text-green')}<span class="list-main small">${t.title.replace(/ – .*$/, '')}<span class="muted block">${t.deliverableType} · ${fmtDate(t.approvedAt)}</span></span><span class="small">×${t.quantity}</span></div>`)}</div>` : html`<p class="muted">Nothing completed yet this cycle.</p>`, { pad: false, actions: html`<a class="btn btn-sm" href="#/client/completed">All completed work</a>` })}
    </div>
    ${clientDeps.length ? card('Waiting on you', html`<div class="list">${clientDeps.map((d) => html`<a class="list-row" href="#/client/dependencies"><span class="mono small">${d.code}</span><span class="list-main small">${d.description}<span class="muted block">Expected ${fmtDate(d.expectedDate)}</span></span>${badge(depDisplayStatus(d, today()))}</a>`)}</div>`, { pad: false }) : ''}
  </div>`;
}

// ---------------- Deliverables ----------------
export function clientDeliverables(ctx: Ctx): Raw {
  const { db } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const months = deployedMonths(db, p);
  const month = ctx.route.query.month && months.includes(ctx.route.query.month) ? ctx.route.query.month : months.find((m) => db.deployments.some((d) => d.projectId === p.id && d.month === m && d.status === 'Deployed')) || months[0];
  if (!month) return html`<div class="page">${pageHeader('Monthly Deliverables')}${empty('No deliverables yet', 'Your first month will appear here once the team deploys it.')}</div>`;
  const { rows, totals } = reconcile(db, p.id, month);
  const closed = db.deployments.find((d) => d.projectId === p.id && d.month === month)?.status === 'Closed';
  return html`<div class="page">${pageHeader('Monthly Deliverables', html`${p.productName} · ${fmtMonth(month, true)} ${closed ? badge('Month closed', 'navy') : badge('In progress', 'blue')}`, html`${projectSwitch(ctx, projects, p)}<label class="inline-select">Month<select data-change="cp.month">${months.map((m) => html`<option value="${m}" ${m === month ? 'selected' : ''}>${fmtMonth(m)}</option>`)}</select></label>`)}
    ${alertBox('info', 'Only work that has passed our quality check is counted as completed. Anything not finished in a month is carried into the next month and shown as "from earlier months".')}
    ${card('', html`<div class="table-scroll"><table class="table"><thead><tr><th>Deliverable</th><th class="ta-right">This month</th><th class="ta-right">From earlier months</th><th class="ta-right">Total</th><th class="ta-right">Completed</th><th class="ta-right">In review</th><th class="ta-right">Remaining</th><th style="width:150px">Progress</th></tr></thead><tbody>
      ${rows.map((r) => html`<tr><td class="strong">${r.deliverable.replace(ADHOC_PREFIX, '')} ${r.kind === 'AdHoc' ? badge('Additional', 'violet') : ''}</td><td class="ta-right">${r.planned}</td><td class="ta-right">${r.previousBacklog || '—'}</td><td class="ta-right">${r.totalWorkload}</td><td class="ta-right">${r.qaApproved}</td><td class="ta-right">${r.pendingQA || '—'}</td><td class="ta-right">${r.remaining}</td><td>${progress(r.completionPct)}</td></tr>`)}
    </tbody><tfoot><tr class="row-total"><td>Total</td><td class="ta-right">${totals.planned}</td><td class="ta-right">${totals.previousBacklog}</td><td class="ta-right">${totals.totalWorkload}</td><td class="ta-right">${totals.qaApproved}</td><td class="ta-right">${totals.pendingQA}</td><td class="ta-right">${totals.remaining}</td><td>${progress(totals.completionPct)}</td></tr></tfoot></table></div>`, { pad: false })}</div>`;
}

// ---------------- Completed work ----------------
export function clientCompleted(ctx: Ctx): Raw {
  const { db } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const rows = db.tasks.filter((t) => t.projectId === p.id && isCounted(t));
  return html`<div class="page">${pageHeader('Completed Work', `${p.productName} · quality-checked deliverables with live links where available`, projectSwitch(ctx, projects, p))}
    ${card('', dataTable({
      id: 'cp-done-' + p.id, rows, rowKey: (r) => r.id, exportName: 'completed-work', defaultSort: 'at', defaultDir: -1,
      search: (r) => `${r.title} ${r.deliverableType}`,
      filters: [
        { key: 'type', label: 'Deliverable', options: Array.from(new Set(rows.map((r) => r.deliverableType))).sort(), get: (r) => r.deliverableType },
        { key: 'month', label: 'Month', options: Array.from(new Set(rows.map((r) => (r.approvedAt || '').slice(0, 7)))).sort().reverse().map((m) => [m, fmtMonth(m)] as [string, string]), get: (r) => (r.approvedAt || '').slice(0, 7) },
      ],
      cols: [
        { key: 'title', label: 'Work item', render: (r) => html`<span class="strong">${r.title.replace(/ – [^–]*$/, '')}</span>`, sort: (r) => r.title, csv: (r) => r.title },
        { key: 'type', label: 'Deliverable', render: (r) => r.deliverableType, sort: (r) => r.deliverableType },
        { key: 'qty', label: 'Qty', align: 'right', render: (r) => r.quantity, sort: (r) => r.quantity },
        { key: 'links', label: 'Live links', render: (r) => { const urls = r.evidence.filter((e) => e.kind !== 'file' && e.url); return urls.length ? html`${urls.slice(0, 3).map((e) => html`<a class="link small block" href="${e.url}" target="_blank" rel="noopener noreferrer">${icon('external', 12)} ${e.label || e.url}</a>`)}` : html`<span class="muted small">Shared in report</span>`; }, csv: (r) => r.evidence.filter((e) => e.kind !== 'file').map((e) => e.url).join(' ') },
        { key: 'at', label: 'Completed', render: (r) => fmtDate(r.approvedAt), sort: (r) => r.approvedAt || '', csv: (r) => r.approvedAt || '' },
      ],
    }), { pad: false })}</div>`;
}

// ---------------- Dependencies ----------------
export function clientDependencies(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const t = today();
  const rows = dependenciesFor(db, me).filter((d) => d.projectId === p.id).sort((a, b) => (a.status === 'Resolved' ? 1 : 0) - (b.status === 'Resolved' ? 1 : 0) || a.expectedDate.localeCompare(b.expectedDate));
  const canRespond = me.role === 'client_admin';
  return html`<div class="page">${pageHeader('Dependencies', 'Inputs and approvals the team is waiting on. Resolving these quickly keeps your deliverables on schedule.', projectSwitch(ctx, projects, p))}
    ${rows.length ? html`<div class="stack">${rows.map((d) => card(html`<span class="mono small">${d.code}</span> ${d.description}`, html`
      <div class="badges">${badge(depDisplayStatus(d, t))} ${badge(d.responsibleParty === 'Client' ? 'Needed from you' : d.responsibleParty === 'Agency' ? 'Agency action' : 'Third party', d.responsibleParty === 'Client' ? 'amber' : 'navy')} <span class="muted small">Raised ${fmtDate(d.raisedAt)} · expected ${fmtDate(d.expectedDate)}${depDelayDays(d, t) ? ` · ${depDelayDays(d, t)} days overdue` : ''}${d.resolvedAt ? ` · resolved ${fmtDate(d.resolvedAt)}` : ''}</span></div>
      ${d.comments.filter((c) => !c.internal).length ? html`<div class="timeline compact" style="margin-top:10px">${d.comments.filter((c) => !c.internal).map((c) => html`<div class="tl-item"><div class="tl-dot"></div><div><div class="small">${c.text}</div><div class="muted small">${nameFor(db, c.userId)} · ${timeAgo(c.at)}</div></div></div>`)}</div>` : ''}
      ${canRespond && d.status !== 'Resolved' ? html`<form class="comment-form" data-submit="cp.depRespond" data-id="${d.id}" novalidate><div class="field grow" data-field="note"><textarea name="note" rows="2" placeholder="Reply to the team, e.g. 'Access shared with the team on email'" aria-label="Update for the team"></textarea></div><button class="btn btn-sm btn-primary" type="submit">Send update</button>${formError()}</form>` : ''}`))}</div>` : html`${card('', empty('Nothing pending', 'The team is not waiting on anything from you right now.', '', 'check'))}`}</div>`;
}

function nameFor(db: DB, id: ID): string {
  const u = db.users.find((x) => x.id === id);
  if (!u) return '—';
  return u.companyId ? u.name : `${u.name} (agency)`;
}

// ---------------- Approvals ----------------
export function clientApprovals(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const rows = db.approvals.filter((a) => a.projectId === p.id).sort((a, b) => (a.status === 'Pending' ? -1 : 1) - (b.status === 'Pending' ? -1 : 1) || b.createdAt.localeCompare(a.createdAt));
  const canRespond = me.role === 'client_admin';
  return html`<div class="page">${pageHeader('Approvals', 'Content, recommendations and technical changes that need your sign-off.', projectSwitch(ctx, projects, p))}
    ${!canRespond ? alertBox('info', 'You have view-only access. Your Client Admin can approve or request changes.') : ''}
    ${rows.length ? html`<div class="stack">${rows.map((a) => card(a.title, html`<div class="badges">${badge(a.status)} ${badge(a.type, 'gray')} <span class="muted small">Requested ${fmtDate(a.createdAt)} by ${nameFor(db, a.requestedBy)}</span></div>
      <p class="small" style="margin:8px 0">${a.description}</p>${a.link ? html`<a class="link small" href="${a.link}" target="_blank" rel="noopener noreferrer">${icon('external', 12)} Open item for review</a>` : ''}
      ${a.status !== 'Pending' ? html`<p class="small muted">${a.status} by ${nameFor(db, a.respondedBy || '')} on ${fmtDateTime(a.respondedAt)}${a.clientComment ? ` — "${a.clientComment}"` : ''}</p>` : canRespond ? html`<form data-submit="cp.approve" data-id="${a.id}" class="approval-form" novalidate>
        <div class="field" data-field="comment"><textarea name="comment" rows="2" placeholder="Comments (required if you request changes)" aria-label="Comments"></textarea></div><input type="hidden" name="decision" value="">${formError()}
        <div class="form-actions"><button class="btn" type="button" data-act="cp.decide" data-value="Changes Requested">Request changes</button><button class="btn btn-primary" type="button" data-act="cp.decide" data-value="Approved">${icon('check', 14)} Approve</button></div></form>` : ''}`))}</div>` : card('', empty('No approval requests', 'When the team needs your sign-off, it will appear here.'))}</div>`;
}

// ---------------- Reports ----------------
export function clientReports(ctx: Ctx, type: 'Weekly' | 'Monthly'): Raw {
  const { db } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const rows = db.reports.filter((r) => r.projectId === p.id && r.type === type && r.status === 'Published').sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  return html`<div class="page">${pageHeader(`${type} Reports`, p.productName, projectSwitch(ctx, projects, p))}
    ${rows.length ? html`<div class="list-cards">${rows.map((r) => html`<button class="report-card card" data-act="cp.report" data-id="${r.id}"><div class="card-body"><div class="report-card-top">${icon('fileText', 18)}<span class="muted small">${fmtDate(r.publishedAt)}</span></div><div class="strong">${r.title}</div><div class="muted small">${/^\d{4}-\d{2}$/.test(r.period) ? fmtMonth(r.period, true) : r.period}</div>${r.links.length ? html`<div class="small">${icon('paperclip', 12)} ${r.links.length} file(s) / link(s)</div>` : ''}</div></button>`)}</div>` : card('', empty('No reports yet', `${type} reports appear here once published by your Account Manager.`))}</div>`;
}

// ---------------- Documents ----------------
export function clientDocuments(ctx: Ctx): Raw {
  const { db } = ctx;
  const { projects, p } = scope(ctx);
  if (!p) return noProject();
  const docs = db.documents.filter((d) => d.projectId === p.id && d.clientVisible && d.approved);
  return html`<div class="page">${pageHeader('Documents', 'Approved documents shared with you.', projectSwitch(ctx, projects, p))}
    ${card('', docs.length ? html`<div class="list">${docs.map((d) => html`<div class="list-row">${icon(d.fileName ? 'paperclip' : 'external', 15)}<span class="list-main">${d.fileName ? html`<button class="link-btn" data-act="cp.doc" data-id="${d.id}">${d.name}</button>` : html`<a class="link" href="${d.url}" target="_blank" rel="noopener noreferrer">${d.name}</a>`}<span class="muted small block">${d.category} · ${fmtDate(d.createdAt)}</span></span></div>`)}</div>` : empty('No documents shared yet'), { pad: false })}</div>`;
}

// ---------------- Invoices (Client Admin only) ----------------
export function clientInvoices(ctx: Ctx): Raw {
  const { db, me } = ctx;
  if (me.role !== 'client_admin') return html`<div class="page">${alertBox('info', 'Invoices are available to Client Admin users only.')}</div>`;
  const list = invoicesFor(db, me).sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  const views = list.map((i) => ({ i, v: invoiceView(db, i) }));
  return html`<div class="page">${pageHeader('Invoices', 'Invoices issued to your company. Outstanding = invoice total − payments received.')}
    <div class="kpi-grid kpi-3">${kpi('Outstanding', fmtMoney(sum(views, (x) => x.v.outstanding)), { icon: 'wallet', tone: 'amber' })}${kpi('Overdue', views.filter((x) => x.v.displayStatus === 'Overdue').length, { icon: 'warning', tone: 'red' })}${kpi('Paid invoices', views.filter((x) => x.v.displayStatus === 'Paid').length, { icon: 'check', tone: 'green' })}</div>
    ${card('', views.length ? html`<div class="table-scroll"><table class="table"><thead><tr><th>Invoice #</th><th>Product</th><th>Billing month</th><th>Due</th><th class="ta-right">Total</th><th class="ta-right">Outstanding</th><th>Status</th></tr></thead><tbody>
      ${views.map((x) => html`<tr class="${cx('row-link', x.v.displayStatus === 'Overdue' && 'row-overdue')}" data-act="cp.invoice" data-id="${x.i.id}" tabindex="0"><td class="mono">${x.i.number}</td><td>${db.projects.find((p) => p.id === x.i.projectId)?.productName}</td><td>${fmtMonth(x.i.billingMonth)}</td><td>${fmtDate(x.i.dueDate)}</td><td class="ta-right">${fmtMoney(x.v.total)}</td><td class="ta-right strong">${fmtMoney(x.v.outstanding)}</td><td>${badge(x.v.displayStatus)}</td></tr>`)}
    </tbody></table></div>` : empty('No invoices yet'), { pad: false })}</div>`;
}

// ---------------- Account settings ----------------
export function clientSettings(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const co = db.companies.find((c) => c.id === me.companyId);
  return html`<div class="page">${pageHeader('Account Settings')}
    <div class="grid-2">${card('Your profile', html`<dl class="dl dl-tight"><div class="dl-row"><dt>Name</dt><dd>${me.name}</dd></div><div class="dl-row"><dt>Email</dt><dd>${me.email}</dd></div><div class="dl-row"><dt>Company</dt><dd>${co?.name}</dd></div><div class="dl-row"><dt>Access</dt><dd>${me.role === 'client_admin' ? 'Client Admin (can approve and view invoices)' : 'Client Viewer (read-only)'}</dd></div></dl>
      ${alertBox('info', 'Password changes are unavailable in this local rehearsal. Production authentication has not been implemented.')}`)}
    ${card('Notifications', notifPrefs(db, me))}</div></div>`;
}

function notifPrefs(db: DB, me: User): Raw {
  const prefs = db.settings.notificationPrefs[me.id] || {};
  const types: [string, string][] = [['dependency', 'Items waiting on me'], ['approval', 'Approval requests'], ['report', 'New reports'], ['invoice', 'Invoices']];
  return html`<div class="stack-sm">${types.map(([k, l]) => html`<label class="check"><input type="checkbox" data-change="notif.pref" data-type="${k}" ${prefs[k] === false ? '' : 'checked'}><span>${l}</span></label>`)}</div>`;
}

export function clientNotifications(ctx: Ctx): Raw {
  return notificationsPage(ctx);
}

actions({
  'cp.project': (el) => setQuery({ project: (el as HTMLSelectElement).value, month: null }),
  'cp.month': (el) => setQuery({ month: (el as HTMLSelectElement).value }),
  'cp.depRespond': (el) => {
    const f = el as HTMLFormElement;
    attempt(() => S.clientRespondDependency(currentUser()!.id, f.dataset.id!, formValues(f).note || ''), f, 'Update sent to the team.');
  },
  'cp.decide': (el) => {
    const f = el.closest('form') as HTMLFormElement;
    (f.querySelector('[name=decision]') as HTMLInputElement).value = el.dataset.value!;
    f.requestSubmit();
  },
  'cp.approve': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    if (!v.decision) return;
    attempt(() => S.respondClientApproval(currentUser()!.id, f.dataset.id!, v.decision as 'Approved', v.comment || ''), f, v.decision === 'Approved' ? 'Approved — thank you.' : 'Change request sent to the team.');
  },
  'cp.report': (el) => {
    const db = getDb();
    const me = currentUser()!;
    const ids = new Set(projectsFor(db, me).map((p) => p.id));
    const r = db.reports.find((x) => x.id === el.dataset.id && x.status === 'Published' && ids.has(x.projectId));
    if (!r) return;
    openModal(() => modalShell(r.title, reportBody(r), html`<button class="btn" data-act="modal.close">Close</button>`, `Published ${fmtDate(r.publishedAt)}`), 'lg');
  },
  'cp.invoice': (el) => {
    const db = getDb();
    const inv = invoicesFor(db, currentUser()!).find((x) => x.id === el.dataset.id);
    if (!inv) return;
    openModal(() => modalShell(`Invoice ${inv.number}`, invoiceDocument(getDb(), inv, true), html`<button class="btn" data-act="modal.close">Close</button>`), 'lg');
  },
  'cp.doc': (el) => {
    const db = getDb();
    const ids = new Set(projectsFor(db, currentUser()!).map((p) => p.id));
    const d = db.documents.find((x) => x.id === el.dataset.id && x.clientVisible && x.approved && ids.has(x.projectId));
    if (d) void openStoredFile(d.id, d.fileName, toast);
  },
});
