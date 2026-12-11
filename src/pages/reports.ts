// Weekly / monthly client reports, plus project and team performance views.
import { html, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, kpi, field, select, textarea, formError, alertBox, progress, person } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, confirmDialog, toast, viewState, ui, rerender, downloadFile, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { projectChip, monthOptions } from './common.ts';
import { projectsFor, projectName, tasksFor } from '../data/queries.ts';
import { can, isClient, ROLE_GROUP, ROLE_LABELS } from '../core/permissions.ts';
import { reconcile, projectHealth, qaStats, userWorkload, isTaskOverdue, depIsOverdue, backlogRemaining, isCounted, userName, companyName } from '../core/calc.ts';
import { fmtMonth, fmtDateTime, currentMonth, today, addMonths, monthOf, sum, pct, toCSV } from '../core/util.ts';
import { hbars, C } from '../ui/charts.ts';
import * as S from '../data/services.ts';
import { AppError } from '../data/store.ts';
import type { Report, ReportLink, ID } from '../core/types.ts';
import { operatingMonth } from './dashboard.ts';
import { draftReportFromWork } from '../core/reportDraft.ts';

const LINK_KINDS: ReportLink['kind'][] = ['PDF', 'PPT', 'Excel', 'Google Sheets', 'Google Slides', 'Dashboard', 'Other'];

function weekLabel(d = new Date()): string {
  return `${fmtMonth(currentMonth())} · Week ${Math.min(5, Math.ceil(d.getDate() / 7))}`;
}

function reportTable(ctx: Ctx, rows: Report[], id: string, showProject: boolean): Raw {
  const { db, me } = ctx;
  return dataTable({
    id, rows, rowKey: (r) => r.id, rowAct: 'rpt.view', exportName: 'reports', defaultSort: 'updated', defaultDir: -1,
    search: (r) => `${r.title} ${r.period} ${projectName(db, r.projectId)}`,
    filters: [
      ...(showProject ? [{ key: 'project', label: 'Project', options: projectsFor(db, me).map((p) => [p.id, p.productName] as [string, string]), get: (r: Report) => r.projectId }] : []),
      { key: 'status', label: 'Status', options: ['Draft', 'Published'], get: (r) => r.status },
      { key: 'type', label: 'Type', options: ['Weekly', 'Monthly'], get: (r) => r.type },
    ],
    cols: [
      { key: 'title', label: 'Report', render: (r) => html`<span class="strong">${r.title}</span><span class="muted small block">${r.type} · ${r.period}</span>`, sort: (r) => r.title, csv: (r) => r.title },
      ...(showProject ? [{ key: 'project', label: 'Project', render: (r: Report) => projectName(db, r.projectId), sort: (r: Report) => projectName(db, r.projectId) }] : []),
      { key: 'period', label: 'Period', render: (r) => (/^\d{4}-\d{2}$/.test(r.period) ? fmtMonth(r.period) : r.period), sort: (r) => r.period },
      { key: 'links', label: 'Files / links', align: 'center', render: (r) => (r.links.length ? html`<span class="pill">${icon('link', 12)} ${r.links.length}</span>` : '—'), sort: (r) => r.links.length },
      { key: 'status', label: 'Status', render: (r) => badge(r.status), sort: (r) => r.status },
      { key: 'updated', label: 'Last updated', render: (r) => html`${fmtDateTime(r.publishedAt || r.updatedAt)}<span class="muted small block">${userName(db, r.publishedBy || r.updatedBy)}</span>`, sort: (r) => r.publishedAt || r.updatedAt, csv: (r) => r.publishedAt || r.updatedAt },
    ],
    toolbarExtra: can(me, 'create', 'reports') ? html`<button class="btn btn-sm btn-primary" data-act="rpt.new" data-type="${id.includes('weekly') ? 'Weekly' : 'Monthly'}" data-project="${showProject ? '' : rows[0]?.projectId || ''}">${icon('plus', 14)} New report</button>` : undefined,
  });
}

export function reportsPage(ctx: Ctx, type: 'Weekly' | 'Monthly'): Raw {
  const { db, me, route } = ctx;
  const ids = new Set(projectsFor(db, me).map((p) => p.id));
  const rows = db.reports.filter((r) => ids.has(r.projectId) && r.type === type);
  if (route.query.id && rows.some((r) => r.id === route.query.id) && !document.querySelector('.modal')) {
    const id = route.query.id;
    setTimeout(() => openReport(id), 0);
    history.replaceState(null, '', `#/reports/${type.toLowerCase()}`);
  }
  const published = rows.filter((r) => r.status === 'Published');
  return html`<div class="page">${pageHeader(`${type} Reports`, type === 'Weekly' ? 'Short weekly client updates: completed work, pending items, achievements and next priorities.' : 'Monthly performance reports with achievements, SEO / AI-search notes and links to the full report files.')}
    <div class="kpi-grid kpi-4">${kpi('Published', published.length, { icon: 'check', tone: 'green' })}${kpi('Drafts', rows.length - published.length, { icon: 'edit', tone: 'amber' })}${kpi('Projects covered', new Set(published.map((r) => r.projectId)).size, { icon: 'folder', tone: 'navy', sub: `of ${ids.size}` })}${kpi('Published this month', published.filter((r) => monthOf(r.publishedAt) === currentMonth()).length, { icon: 'calendar', tone: 'blue' })}</div>
    ${alertBox('info', 'Metrics entered into reports are manual sample data. Live Search Console / GA4 integrations are on the roadmap.')}
    ${card('', reportTable(ctx, rows, `rpt-${type.toLowerCase()}ly`, true), { pad: false })}</div>`;
}

export function reportsSection(ctx: Ctx, opts: { projectId: ID }): Raw {
  const rows = ctx.db.reports.filter((r) => r.projectId === opts.projectId);
  return card('', reportTable(ctx, rows, 'rpt-p-' + opts.projectId, false), { pad: false });
}

// ---------------- View ----------------
/** Read-only report body; shared with the client portal (which only ever receives published reports). */
export function reportBody(r: Report): Raw {
  const sec = (t: string, v: string) => (v ? html`<h4 class="sub-title">${t}</h4><p class="pre">${v}</p>` : '');
  return html`${r.metrics.length ? html`<div class="stat-row">${r.metrics.map((m) => html`<div class="stat"><div class="stat-label">${m.label}</div><div class="stat-value">${m.value} <span class="small ${m.change.startsWith('-') ? 'text-red' : 'text-green'}">${m.change}</span></div></div>`)}</div>` : ''}
    ${sec('Completed work', r.completed)}${sec('Pending work', r.pending)}${sec('Key achievements', r.achievements)}${sec('Important updates', r.updates)}${sec('Next priorities', r.nextPriorities)}${sec('SEO / AI search notes', r.seoNotes)}
    ${r.links.length ? html`<h4 class="sub-title">Report files & links</h4><div class="list bordered">${r.links.map((l) => html`<a class="list-row" href="${l.url}" target="_blank" rel="noopener noreferrer">${icon('external', 14)}<span class="list-main">${l.label || l.url}<span class="muted small block">${l.url}</span></span>${badge(l.kind, 'gray')}</a>`)}</div>` : ''}`;
}

export function openReport(id: ID) {
  openModal(() => reportModal(id), 'lg');
}

function reportModal(id: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const r = db.reports.find((x) => x.id === id);
  if (!r) return modalShell('Report', alertBox('info', 'Report not found.'));
  const p = db.projects.find((x) => x.id === r.projectId);
  const canEdit = r.status === 'Draft' && can(me, 'edit', 'reports');
  const canPublish = r.status === 'Draft' && can(me, 'publish', 'reports');
  return modalShell(r.title, html`<div class="badges">${projectChip(p)} ${badge(r.type, 'navy')} ${badge(r.status)} <span class="muted small">${r.period}</span></div>
    ${r.status === 'Published' ? html`<p class="muted small">Published ${fmtDateTime(r.publishedAt)} by ${userName(db, r.publishedBy)} · visible in the client portal · locked for editing</p>` : html`<p class="muted small">Draft — not visible to the client until published.</p>`}
    ${reportBody(r)}`, html`<button class="btn" data-act="modal.close">Close</button><button class="btn" data-act="rpt.download" data-id="${r.id}">${icon('download', 14)} Download summary</button>
      ${canEdit ? html`<button class="btn" data-act="rpt.edit" data-id="${r.id}">${icon('edit', 14)} Edit</button>` : ''}${canPublish ? html`<button class="btn btn-primary" data-act="rpt.publish" data-id="${r.id}">${icon('send', 14)} Publish to client</button>` : ''}`);
}

// ---------------- Editor ----------------
function openEditor(opts: { id?: ID; type?: Report['type']; projectId?: ID }) {
  const db = getDb();
  const r = opts.id ? db.reports.find((x) => x.id === opts.id) : undefined;
  ui.view['rpt-links'] = structuredClone(r?.links || []);
  openModal(() => editor(r, opts), 'lg');
}

function editor(r: Report | undefined, opts: { type?: Report['type']; projectId?: ID }): Raw {
  const db = getDb();
  const me = currentUser()!;
  const type = r?.type || opts.type || 'Monthly';
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  const links = viewState<ReportLink[]>('rpt-links', []);
  const pid = r?.projectId || opts.projectId || '';
  const m = r?.metrics || [];
  const autoSummary = pid && type === 'Monthly' ? reconcile(db, pid, operatingMonth(db, pid)).totals : null;
  const defaultPeriod = r?.period || (type === 'Monthly' ? (pid ? operatingMonth(db, pid) : addMonths(currentMonth(), -1)) : weekLabel());
  // A new report for a known project starts from recorded, QA-verified delivery.
  const auto = !r && pid ? draftReportFromWork(db, pid, type, defaultPeriod) : null;
  const val = (k: 'completed' | 'pending' | 'achievements' | 'updates' | 'nextPriorities') => r ? r[k] : auto?.[k] || '';
  return modalShell(r ? `Edit ${type.toLowerCase()} report` : `New ${type.toLowerCase()} report`, html`<form id="rpt-form" data-submit="rpt.save" data-id="${r?.id || ''}" data-type="${type}" novalidate>
    <div class="form-grid">
      ${r ? html`<input type="hidden" name="projectId" value="${r.projectId}"><div class="field"><label>Project</label><div>${projectChip(db.projects.find((p) => p.id === r.projectId))}</div></div>` : select({ label: 'Project', name: 'projectId', value: pid, options: projects.map((p) => [p.id, p.productName]), empty: 'Select project…', required: true })}
      ${type === 'Monthly' ? select({ label: 'Reporting month', name: 'period', value: defaultPeriod, options: monthOptions(6, 0).some((o) => (Array.isArray(o) ? o[0] : o) === defaultPeriod) ? monthOptions(6, 0) : [[defaultPeriod, fmtMonth(defaultPeriod)], ...monthOptions(6, 0)], required: true }) : field({ label: 'Reporting week', name: 'period', value: defaultPeriod, required: true })}
    </div>
    ${field({ label: 'Title', name: 'title', value: r?.title || (type === 'Monthly' ? 'Monthly Performance Report' : `Weekly Update – ${weekLabel()}`), required: true })}
    ${autoSummary ? alertBox('info', `Delivery so far this cycle: ${autoSummary.qaApproved}/${autoSummary.totalWorkload} units QA-approved (${autoSummary.completionPct}%), ${autoSummary.remaining} remaining.`) : ''}
    ${!r ? html`<div class="rpt-autodraft">${auto ? alertBox(auto.approvedCount ? 'success' : 'info', auto.approvedCount ? `Drafted from ${auto.approvedCount} QA-approved task(s), their evidence links, open work and client dependencies. Review before saving.` : 'No QA-approved work in this period yet. Pending work and client dependencies were filled in from the task list.') : ''}
      <button type="button" class="btn btn-sm" data-act="rpt.autodraft">${icon('refresh', 14)} Draft from delivered work</button></div>` : ''}
    <div class="form-grid">
      ${textarea({ label: 'Completed work', name: 'completed', value: val('completed'), rows: 3 })}
      ${textarea({ label: 'Pending work', name: 'pending', value: val('pending'), rows: 3 })}
      ${textarea({ label: 'Key achievements', name: 'achievements', value: val('achievements'), rows: 2 })}
      ${textarea({ label: 'Important updates', name: 'updates', value: val('updates'), rows: 2 })}
      ${textarea({ label: 'Next priorities', name: 'nextPriorities', value: val('nextPriorities'), rows: 2 })}
      ${textarea({ label: 'SEO / AI search notes', name: 'seoNotes', value: r?.seoNotes, rows: 2 })}
    </div>
    <h4 class="sub-title">Headline metrics <span class="muted small">(manual entry — label sample data as such)</span></h4>
    <div class="metric-rows">${[0, 1, 2].map((i) => html`<div class="form-inline"><input name="m.${i}.label" placeholder="Metric (e.g. Organic sessions)" value="${m[i]?.label || ''}" aria-label="Metric ${i + 1} label"><input name="m.${i}.value" placeholder="Value" value="${m[i]?.value || ''}" aria-label="Metric ${i + 1} value"><input name="m.${i}.change" placeholder="Change (e.g. +8%)" value="${m[i]?.change || ''}" aria-label="Metric ${i + 1} change"></div>`)}</div>
    <h4 class="sub-title">Report files & links</h4>
    <div data-field="links">${links.map((l, i) => html`<div class="form-inline"><input name="l.${i}.label" placeholder="Label" value="${l.label}" aria-label="Link label"><input name="l.${i}.url" placeholder="https://" value="${l.url}" aria-label="Link URL" class="grow"><select name="l.${i}.kind" aria-label="Link type">${LINK_KINDS.map((k) => html`<option ${k === l.kind ? 'selected' : ''}>${k}</option>`)}</select><button type="button" class="icon-btn" data-act="rpt.rmLink" data-index="${i}" aria-label="Remove link">${icon('trash', 15)}</button></div>`)}</div>
    <button type="button" class="btn btn-sm" data-act="rpt.addLink">${icon('plus', 14)} Add link (PDF, PPT, Excel, Sheets, Slides, dashboard)</button>
    ${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="rpt-form">Save draft</button>`);
}

function readLinks(form: HTMLFormElement): ReportLink[] {
  const v = formValues(form);
  const out: ReportLink[] = [];
  for (let i = 0; `l.${i}.url` in v; i++) out.push({ label: v[`l.${i}.label`], url: v[`l.${i}.url`].trim(), kind: v[`l.${i}.kind`] as ReportLink['kind'] });
  return out;
}

// ---------------- Performance ----------------
export function projectPerformancePage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const t = today();
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  const rows = projects.map((p) => {
    const m = operatingMonth(db, p.id);
    const tot = reconcile(db, p.id, m).totals;
    const h = projectHealth(db, p, t);
    const q = qaStats({ ...db, qaReviews: db.qaReviews.filter((r) => r.projectId === p.id) });
    const backlog = sum(db.backlog.filter((b) => b.projectId === p.id), (b) => backlogRemaining(db, b));
    const last3 = [1, 2, 3].map((k) => reconcile(db, p.id, addMonths(m, -k)).totals.completionPct);
    return { p, m, tot, h, q, backlog, last3 };
  });
  return html`<div class="page">${pageHeader('Project Performance', 'Delivery against scope for each active project, based only on QA-approved work.')}
    ${card('Completion — current operating month', hbars(rows.map((r) => ({ label: r.p.productName, sub: fmtMonth(r.m), value: r.tot.completionPct, max: 100, suffix: '%', color: r.h.health === 'Critical' ? C.red : r.h.health === 'At Risk' ? C.amber : C.green }))))}
    ${card('', dataTable({
      id: 'perf-proj', rows, rowKey: (r) => r.p.id, rowHref: (r) => `#/projects/${r.p.id}`, exportName: 'project-performance', defaultSort: 'pct',
      cols: [
        { key: 'p', label: 'Project', render: (r) => projectChip(r.p), sort: (r) => r.p.productName, csv: (r) => r.p.productName },
        { key: 'company', label: 'Client', render: (r) => companyName(db, r.p), sort: (r) => companyName(db, r.p), hideSm: true },
        { key: 'm', label: 'Month', render: (r) => fmtMonth(r.m), sort: (r) => r.m },
        { key: 'w', label: 'Workload', align: 'right', render: (r) => r.tot.totalWorkload, sort: (r) => r.tot.totalWorkload },
        { key: 'a', label: 'QA approved', align: 'right', render: (r) => r.tot.qaApproved, sort: (r) => r.tot.qaApproved },
        { key: 'pct', label: 'Completion', render: (r) => progress(r.tot.completionPct), sort: (r) => r.tot.completionPct, csv: (r) => r.tot.completionPct },
        { key: 'hist', label: 'Prev. 3 months', render: (r) => r.last3.map((x) => `${x}%`).join(' · '), sort: (r) => r.last3[0], hideSm: true },
        { key: 'bl', label: 'Backlog', align: 'right', render: (r) => r.backlog, sort: (r) => r.backlog },
        { key: 'od', label: 'Overdue tasks', align: 'right', render: (r) => r.h.overdueTasks, sort: (r) => r.h.overdueTasks },
        { key: 'dep', label: 'Overdue deps', align: 'right', render: (r) => r.h.overdueDeps, sort: (r) => r.h.overdueDeps },
        { key: 'qa', label: 'QA first-pass', align: 'right', render: (r) => (r.q.total ? `${r.q.approvalRate}%` : '—'), sort: (r) => r.q.approvalRate },
        { key: 'h', label: 'Health', render: (r) => badge(r.h.health, undefined, r.h.reasons.join('; ')), sort: (r) => r.h.health },
      ],
    }), { pad: false })}</div>`;
}

export function teamPerformancePage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const t = today();
  const visible = new Set(tasksFor(db, me).map((x) => x.assigneeId));
  const people = db.users.filter((u) => u.active && !isClient(u) && ['executive', 'lead'].includes(ROLE_GROUP[u.role]) && (visible.has(u.id) || u.id === me.id));
  const since = addMonths(currentMonth(), -2);
  const rows = people.map((u) => {
    const w = userWorkload(db, u.id, t);
    const mine = db.tasks.filter((x) => x.assigneeId === u.id);
    const approvedRecent = mine.filter((x) => isCounted(x) && monthOf(x.approvedAt) >= since);
    const reviewed = db.qaReviews.filter((r) => mine.some((x) => x.id === r.taskId));
    const firstPass = mine.filter((x) => isCounted(x) && x.reworkCount === 0).length;
    const blockedByDeps = mine.filter((x) => x.status === 'Blocked' || x.dependencyIds.some((d) => depIsOverdue(db.dependencies.find((z) => z.id === d)!, t))).length;
    return { u, w, units: sum(approvedRecent, (x) => x.quantity), firstPass: pct(firstPass, mine.filter(isCounted).length), reviews: reviewed.length, blockedByDeps, overdueOwn: mine.filter((x) => isTaskOverdue(x, t) && !x.dependencyIds.length).length };
  });
  return html`<div class="page">${pageHeader('Team Performance', 'Workload and delivery context per person. This is not a score: read overdue work alongside dependencies and blockers outside the person\'s control.')}
    ${alertBox('info', 'Only agency managers see this page. Employee performance data is never shown in the client portal.')}
    <div class="grid-2">${card('Active workload (units)', hbars(rows.sort((a, b) => b.w.activeQty - a.w.activeQty).slice(0, 12).map((r) => ({ label: r.u.name, sub: ROLE_LABELS[r.u.role], value: r.w.activeQty, color: r.w.overdue ? C.amber : C.navy }))))}
      ${card('QA-approved units, last 3 months', hbars([...rows].sort((a, b) => b.units - a.units).slice(0, 12).map((r) => ({ label: r.u.name, value: r.units, color: C.green }))))}</div>
    ${card('', dataTable({
      id: 'perf-team', rows, rowKey: (r) => r.u.id, exportName: 'team-performance', defaultSort: 'name',
      search: (r) => `${r.u.name} ${ROLE_LABELS[r.u.role]}`,
      filters: [{ key: 'role', label: 'Role', options: Array.from(new Set(rows.map((r) => r.u.role))).map((x) => [x, ROLE_LABELS[x]] as [string, string]), get: (r) => r.u.role }],
      cols: [
        { key: 'name', label: 'Employee', render: (r) => person(r.u, ROLE_LABELS[r.u.role]), sort: (r) => r.u.name, csv: (r) => r.u.name },
        { key: 'active', label: 'Active tasks', align: 'right', render: (r) => r.w.activeTasks, sort: (r) => r.w.activeTasks },
        { key: 'units', label: 'Active units', align: 'right', render: (r) => r.w.activeQty, sort: (r) => r.w.activeQty },
        { key: 'done', label: 'Approved units (3 mo)', align: 'right', render: (r) => r.units, sort: (r) => r.units },
        { key: 'fp', label: 'First-pass QA', align: 'right', render: (r) => `${r.firstPass}%`, sort: (r) => r.firstPass },
        { key: 'rework', label: 'In rework', align: 'right', render: (r) => r.w.rework, sort: (r) => r.w.rework },
        { key: 'od', label: 'Overdue (no blocker)', align: 'right', render: (r) => html`<span class="${cx(r.overdueOwn && 'text-red strong')}">${r.overdueOwn}</span>`, sort: (r) => r.overdueOwn },
        { key: 'blk', label: 'Blocked by dependencies', align: 'right', render: (r) => r.blockedByDeps, sort: (r) => r.blockedByDeps },
      ],
    }), { pad: false })}</div>`;
}

actions({
  'rpt.view': (el) => openReport(el.dataset.id!),
  'rpt.new': (el) => openEditor({ type: el.dataset.type as Report['type'], projectId: el.dataset.project || undefined }),
  'rpt.edit': (el) => openEditor({ id: el.dataset.id }),
  'rpt.autodraft': (el) => {
    const f = el.closest('form') as HTMLFormElement;
    const v = formValues(f);
    if (!v.projectId) { toast('Select the project first.', 'warning'); return; }
    const d = draftReportFromWork(getDb(), v.projectId, f.dataset.type as Report['type'], v.period || '');
    for (const k of ['completed', 'pending', 'achievements', 'updates', 'nextPriorities'] as const) (f.querySelector(`[name=${k}]`) as HTMLTextAreaElement).value = d[k];
    toast(d.approvedCount ? `Drafted from ${d.approvedCount} QA-approved task(s).` : 'No QA-approved work in this period yet; pending work filled in.', d.approvedCount ? 'success' : 'info');
  },
  'rpt.addLink': (el) => {
    const f = el.closest('form') as HTMLFormElement;
    ui.view['rpt-links'] = [...readLinks(f), { label: '', url: '', kind: 'PDF' }];
    preserveAndRerender(f);
  },
  'rpt.rmLink': (el) => {
    const f = el.closest('form') as HTMLFormElement;
    ui.view['rpt-links'] = readLinks(f).filter((_, i) => i !== Number(el.dataset.index));
    preserveAndRerender(f);
  },
  'rpt.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const metrics = [0, 1, 2].map((i) => ({ label: v[`m.${i}.label`]?.trim() || '', value: v[`m.${i}.value`]?.trim() || '', change: v[`m.${i}.change`]?.trim() || '' })).filter((m) => m.label);
    attempt(() => {
      if (!v.projectId) throw new AppError('Select the project for this report.', 'validation', 'projectId');
      const r = S.saveReport(currentUser()!.id, { id: f.dataset.id || undefined, projectId: v.projectId, type: f.dataset.type as Report['type'], title: v.title, period: v.period, completed: v.completed, pending: v.pending, achievements: v.achievements, updates: v.updates, nextPriorities: v.nextPriorities, seoNotes: v.seoNotes, metrics, links: readLinks(f) });
      ui.view['rpt-links'] = [];
      closeModal();
      toast('Report saved as draft.', 'success');
      setTimeout(() => openReport(r.id), 0);
    }, f);
  },
  'rpt.publish': (el) => {
    const r = getDb().reports.find((x) => x.id === el.dataset.id)!;
    confirmDialog({ title: 'Publish report to the client?', body: `"${r.title}" will appear in ${projectName(getDb(), r.projectId)}'s client portal and the client contacts will be notified. Published reports are locked.`, confirmLabel: 'Publish', tone: 'primary', onConfirm: () => { S.publishReport(currentUser()!.id, r.id); toast('Report published to the client portal.', 'success'); } });
  },
  'rpt.download': (el) => {
    const db = getDb();
    const r = db.reports.find((x) => x.id === el.dataset.id)!;
    const rows = [
      { Section: 'Project', Content: projectName(db, r.projectId) }, { Section: 'Report', Content: r.title }, { Section: 'Period', Content: r.period }, { Section: 'Status', Content: r.status },
      { Section: 'Completed work', Content: r.completed }, { Section: 'Pending work', Content: r.pending }, { Section: 'Key achievements', Content: r.achievements }, { Section: 'Important updates', Content: r.updates },
      { Section: 'Next priorities', Content: r.nextPriorities }, { Section: 'SEO / AI search notes', Content: r.seoNotes },
      ...r.metrics.map((m) => ({ Section: `Metric: ${m.label}`, Content: `${m.value} (${m.change})` })), ...r.links.map((l) => ({ Section: `Link (${l.kind}): ${l.label}`, Content: l.url })),
    ];
    downloadFile(`${r.title.replace(/[^\w]+/g, '-').toLowerCase()}.csv`, toCSV(rows, ['Section', 'Content']));
  },
});

function preserveAndRerender(f: HTMLFormElement) {
  // Re-rendering the modal rebuilds the form, so copy the typed values back in afterwards.
  const v = formValues(f);
  rerender();
  setTimeout(() => {
    const nf = document.getElementById('rpt-form') as HTMLFormElement | null;
    if (!nf) return;
    for (const [k, val] of Object.entries(v)) {
      if (k === '_all' || k.startsWith('l.')) continue;
      const input = nf.querySelector(`[name="${CSS.escape(k)}"]`) as HTMLInputElement | null;
      if (input && input.type !== 'hidden') input.value = val as string;
    }
  }, 0);
}
