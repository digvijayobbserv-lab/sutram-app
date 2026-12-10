// Dependencies: internal and client-side blockers, with delay and ageing.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, kpi, field, select, textarea, checkbox, formError, alertBox } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { DEP_TYPES, PRIORITIES, projectChip, usersByRoles } from './common.ts';
import { dependenciesFor, projectsFor, projectName, tasksFor } from '../data/queries.ts';
import { can } from '../core/permissions.ts';
import { depDelayDays, depAgeDays, depDisplayStatus, depIsOverdue, avgResolutionDays, userName, isOpenTask } from '../core/calc.ts';
import { today, fmtDate, fmtDateTime, addDays } from '../core/util.ts';
import * as S from '../data/services.ts';
import { AppError } from '../data/store.ts';
import type { Dependency, ID } from '../core/types.ts';

function depTable(ctx: Ctx, rows: Dependency[], id: string, showProject: boolean): Raw {
  const { db, me } = ctx;
  const t = today();
  const canEdit = can(me, 'edit', 'dependencies');
  return dataTable({
    id, rows, rowKey: (r) => r.id, rowAct: 'dep.open', exportName: 'dependencies', defaultSort: 'expected',
    search: (r) => `${r.code} ${r.description} ${r.assigneeName} ${projectName(db, r.projectId)}`,
    rowClass: (r) => (depIsOverdue(r, t) ? 'row-overdue' : ''),
    filters: [
      ...(showProject ? [{ key: 'project', label: 'Project', options: projectsFor(db, me).map((p) => [p.id, p.productName] as [string, string]), get: (r: Dependency) => r.projectId }] : []),
      { key: 'status', label: 'Status', options: ['Open', 'In Progress', 'Escalated', 'Resolved', 'Overdue'], get: (r) => [r.status, depDisplayStatus(r, t)] },
      { key: 'party', label: 'Responsible', options: ['Agency', 'Client', 'Third-Party'], get: (r) => r.responsibleParty },
      { key: 'type', label: 'Type', options: DEP_TYPES, get: (r) => r.type },
      { key: 'impact', label: 'Impact', options: ['Low', 'Medium', 'High', 'Critical'], get: (r) => r.impact },
    ],
    cols: [
      { key: 'code', label: 'ID', render: (r) => html`<span class="mono">${r.code}</span>`, sort: (r) => Number(r.code.replace(/\D/g, '')), csv: (r) => r.code },
      { key: 'desc', label: 'Dependency', render: (r) => html`<span class="strong">${r.description}</span><span class="muted small block">${r.type}${r.taskIds.length ? ` · blocks ${r.taskIds.length} task(s)` : ''}${r.clientVisible ? ' · visible to client' : ''}</span>`, sort: (r) => r.description, csv: (r) => r.description },
      ...(showProject ? [{ key: 'project', label: 'Project', render: (r: Dependency) => projectName(db, r.projectId), sort: (r: Dependency) => projectName(db, r.projectId) }] : []),
      { key: 'party', label: 'Responsible', render: (r) => html`${badge(r.responsibleParty)}<span class="small block">${r.assigneeName || userName(db, r.assigneeId)}</span>`, sort: (r) => r.responsibleParty, csv: (r) => `${r.responsibleParty} – ${r.assigneeName}` },
      { key: 'impact', label: 'Impact', render: (r) => badge(r.impact), sort: (r) => ['Low', 'Medium', 'High', 'Critical'].indexOf(r.impact) },
      { key: 'raised', label: 'Raised', render: (r) => fmtDate(r.raisedAt), sort: (r) => r.raisedAt, hideSm: true },
      { key: 'expected', label: 'Expected', render: (r) => fmtDate(r.expectedDate), sort: (r) => r.expectedDate },
      { key: 'age', label: 'Age', align: 'right', render: (r) => `${depAgeDays(r, t)} d`, sort: (r) => depAgeDays(r, t) },
      { key: 'delay', label: 'Delay', align: 'right', render: (r) => { const d = depDelayDays(r, t); return d ? html`<span class="text-red strong">${d} d</span>` : '—'; }, sort: (r) => depDelayDays(r, t) },
      { key: 'status', label: 'Status', render: (r) => badge(depDisplayStatus(r, t)), sort: (r) => r.status, csv: (r) => depDisplayStatus(r, t) },
    ],
    toolbarExtra: canEdit || can(me, 'create', 'dependencies') ? html`<button class="btn btn-sm btn-primary" data-act="dep.new" data-project="${rows[0] && !showProject ? rows[0].projectId : ''}">${icon('plus', 14)} Raise dependency</button>` : undefined,
  });
}

function depKpis(rows: Dependency[]): Raw {
  const t = today();
  const open = rows.filter((d) => d.status !== 'Resolved');
  const ageing = (lo: number, hi: number) => open.filter((d) => { const a = depAgeDays(d, t); return a >= lo && a <= hi; }).length;
  return html`<div class="kpi-grid kpi-6">
    ${kpi('Open', open.length, { icon: 'link', tone: 'amber', sub: `${open.filter((d) => d.status === 'Escalated').length} escalated` })}
    ${kpi('Internal (agency)', open.filter((d) => d.responsibleParty === 'Agency').length, { icon: 'building', tone: 'navy' })}
    ${kpi('Client-side', open.filter((d) => d.responsibleParty === 'Client').length, { icon: 'user', tone: 'amber' })}
    ${kpi('Overdue', open.filter((d) => depIsOverdue(d, t)).length, { icon: 'warning', tone: 'red', sub: `${open.reduce((s, d) => s + depDelayDays(d, t), 0)} delay-days in total` })}
    ${kpi('Avg. resolution', `${avgResolutionDays(rows)} d`, { icon: 'clock', tone: 'blue', sub: `${rows.filter((d) => d.status === 'Resolved').length} resolved` })}
    ${kpi('Ageing (open)', `${ageing(0, 7)} / ${ageing(8, 30)} / ${ageing(31, 9999)}`, { icon: 'calendar', tone: 'violet', sub: '0–7 / 8–30 / 30+ days' })}
  </div>`;
}

export function dependenciesPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const rows = dependenciesFor(db, me);
  if (route.query.id && rows.some((d) => d.id === route.query.id) && !document.querySelector('.modal')) {
    const id = route.query.id;
    setTimeout(() => openDependency(id), 0);
    history.replaceState(null, '', '#/dependencies');
  }
  return html`<div class="page">${pageHeader('Dependencies', 'Everything blocking delivery — who owns it, how long it has been open and how many days of delay it has caused.')}
    ${depKpis(rows)}${card('', depTable(ctx, rows, 'deps-all', true), { pad: false })}</div>`;
}

export function dependenciesSection(ctx: Ctx, opts: { projectId: ID }): Raw {
  const rows = dependenciesFor(ctx.db, ctx.me).filter((d) => d.projectId === opts.projectId);
  const canCreate = can(ctx.me, 'create', 'dependencies');
  return html`${depKpis(rows)}${card('', rows.length ? depTable(ctx, rows, 'deps-' + opts.projectId, false) : html`<div class="empty"><div class="empty-title">No dependencies</div><p class="muted">Nothing is blocking this project.</p>${canCreate ? html`<button class="btn btn-primary" data-act="dep.new" data-project="${opts.projectId}">Raise dependency</button>` : ''}</div>`, { pad: false })}`;
}

// ---------------- Create / view ----------------
export function openDependencyForm(opts: { projectId?: ID; taskId?: ID }) {
  openModal(() => depForm(opts), 'lg');
}

function depForm(opts: { projectId?: ID; taskId?: ID }): Raw {
  const db = getDb();
  const me = currentUser()!;
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  const pid = opts.projectId || '';
  const tasks = tasksFor(db, me).filter((t) => (!pid || t.projectId === pid) && isOpenTask(t));
  const owners = usersByRoles(db, ['account_manager', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl', 'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec']);
  return modalShell('Raise dependency', html`<form id="dep-form" data-submit="dep.create" novalidate>
    <div class="form-grid">
      ${select({ label: 'Project', name: 'projectId', value: pid, options: projects.map((p) => [p.id, p.productName]), empty: 'Select project…', required: true })}
      ${select({ label: 'Dependency type', name: 'type', value: 'Client', options: DEP_TYPES, required: true })}
    </div>
    ${textarea({ label: 'What is needed?', name: 'description', required: true, rows: 2, placeholder: 'e.g. CMS access for the blog section' })}
    <div class="form-grid">
      ${select({ label: 'Responsible party', name: 'responsibleParty', value: 'Client', options: ['Agency', 'Client', 'Third-Party'], required: true })}
      ${select({ label: 'Agency owner (if internal)', name: 'assigneeId', value: '', options: owners.map((u) => [u.id, u.name]), empty: '— none —' })}
      ${field({ label: 'Responsible person (client / vendor name)', name: 'assigneeName', placeholder: 'e.g. Client marketing manager' })}
      ${field({ label: 'Expected resolution date', name: 'expectedDate', type: 'date', value: addDays(today(), 5), required: true })}
      ${select({ label: 'Impact', name: 'impact', value: 'Medium', options: ['Low', 'Medium', 'High', 'Critical'] })}
      ${select({ label: 'Priority', name: 'priority', value: 'Medium', options: PRIORITIES })}
    </div>
    <div class="field" data-field="taskIds"><label for="dep-tasks">Blocked tasks</label><select id="dep-tasks" name="taskIds" multiple size="${Math.min(6, Math.max(2, tasks.length))}">${tasks.map((t) => html`<option value="${t.id}" ${t.id === opts.taskId ? 'selected' : ''}>${projectName(db, t.projectId)} · ${t.code} · ${t.title}</option>`)}</select><div class="hint">Linked tasks must belong to the selected project. Ctrl/Cmd-click to choose several.</div></div>
    ${checkbox('clientVisible', 'Visible to the client in their portal', true)}
    <div class="hint">Internal agency dependencies are normally hidden from the client.</div>
    ${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="dep-form">Raise dependency</button>`);
}

export function openDependency(id: ID) {
  openModal(() => depDetail(id), 'lg');
}

function depDetail(id: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const d = db.dependencies.find((x) => x.id === id);
  if (!d) return modalShell('Dependency', alertBox('info', 'Not found.'));
  const t = today();
  const canEdit = can(me, 'edit', 'dependencies');
  const p = db.projects.find((x) => x.id === d.projectId);
  const tasks = db.tasks.filter((x) => d.taskIds.includes(x.id));
  return modalShell(`${d.code} · ${d.type}`, html`
    <div class="badges">${badge(depDisplayStatus(d, t))} ${badge(d.responsibleParty)} ${badge(d.impact)} ${d.clientVisible ? badge('Client-visible', 'amber') : badge('Internal only', 'navy')}</div>
    <p class="strong" style="margin:10px 0">${d.description}</p>
    <dl class="dl dl-tight dl-2">
      <div class="dl-row"><dt>Project</dt><dd>${projectChip(p)}</dd></div>
      <div class="dl-row"><dt>Responsible</dt><dd>${d.assigneeName || userName(db, d.assigneeId)}</dd></div>
      <div class="dl-row"><dt>Raised</dt><dd>${fmtDate(d.raisedAt)} by ${userName(db, d.createdBy)}</dd></div>
      <div class="dl-row"><dt>Expected</dt><dd>${fmtDate(d.expectedDate)}</dd></div>
      <div class="dl-row"><dt>Age</dt><dd>${depAgeDays(d, t)} days</dd></div>
      <div class="dl-row"><dt>Delay caused</dt><dd class="${depDelayDays(d, t) ? 'text-red strong' : ''}">${depDelayDays(d, t)} days</dd></div>
      ${d.resolvedAt ? html`<div class="dl-row"><dt>Resolved</dt><dd>${fmtDate(d.resolvedAt)}</dd></div>` : ''}
    </dl>
    ${tasks.length ? html`<h4 class="sub-title">Blocked tasks</h4><div class="list bordered">${tasks.map((x) => html`<a class="list-row" href="#/tasks/${x.id}" data-act="modal.close"><span class="mono small">${x.code}</span><span class="list-main small">${x.title}</span>${badge(x.status)}</a>`)}</div>` : ''}
    <h4 class="sub-title">Updates</h4>
    ${d.comments.length ? html`<div class="timeline compact">${d.comments.map((c) => html`<div class="tl-item"><div class="tl-dot"></div><div><div class="small">${c.text}</div><div class="muted small">${userName(db, c.userId)} · ${fmtDateTime(c.at)} ${c.internal ? '' : badge('Shared', 'amber')}</div></div></div>`)}</div>` : html`<p class="muted small">No updates yet.</p>`}
    ${canEdit ? html`<form id="dep-upd" data-submit="dep.update" data-id="${d.id}" novalidate class="dep-update">
      <div class="form-grid">
        ${select({ label: 'Status', name: 'status', value: d.status, options: ['Open', 'In Progress', 'Escalated', 'Resolved'] })}
        ${field({ label: 'Expected date', name: 'expectedDate', type: 'date', value: d.expectedDate })}
        ${select({ label: 'Impact', name: 'impact', value: d.impact, options: ['Low', 'Medium', 'High', 'Critical'] })}
      </div>
      ${textarea({ label: 'Update note', name: 'note', rows: 2, placeholder: d.clientVisible ? 'Visible to the client' : 'Internal note' })}
      ${checkbox('clientVisible', 'Visible to the client', d.clientVisible)}
      ${formError()}</form>` : ''}`,
    canEdit ? html`<button class="btn" data-act="modal.close">Close</button>${d.status !== 'Resolved' ? html`<button class="btn" data-act="dep.quick" data-id="${d.id}" data-status="Escalated">${icon('warning', 14)} Escalate</button><button class="btn btn-success" data-act="dep.quick" data-id="${d.id}" data-status="Resolved">${icon('check', 14)} Mark resolved</button>` : ''}<button class="btn btn-primary" type="submit" form="dep-upd">Save update</button>` : html`<button class="btn" data-act="modal.close">Close</button>`);
}

actions({
  'dep.new': (el) => openDependencyForm({ projectId: el.dataset.project || undefined }),
  'dep.open': (el) => openDependency(el.dataset.id!),
  'dep.create': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => {
      if (!v.projectId) throw new AppError('Select the project this dependency belongs to.', 'validation', 'projectId');
      const d = S.createDependency(currentUser()!.id, {
        projectId: v.projectId, taskIds: v._all.taskIds || [], type: v.type as Dependency['type'], description: v.description, responsibleParty: v.responsibleParty as Dependency['responsibleParty'],
        assigneeId: v.assigneeId || null, assigneeName: v.assigneeName, expectedDate: v.expectedDate, impact: v.impact as Dependency['impact'], priority: v.priority as Dependency['priority'], clientVisible: !!v.clientVisible,
      });
      closeModal();
      toast(`${d.code} raised.`, 'success');
    }, f);
  },
  'dep.update': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.updateDependency(currentUser()!.id, f.dataset.id!, { status: v.status as Dependency['status'], expectedDate: v.expectedDate, impact: v.impact as Dependency['impact'], clientVisible: !!v.clientVisible, note: v.note }); }, f, 'Dependency updated.');
  },
  'dep.quick': (el) => {
    const note = (document.querySelector('#dep-upd [name=note]') as HTMLTextAreaElement | null)?.value || '';
    attempt(() => { S.updateDependency(currentUser()!.id, el.dataset.id!, { status: el.dataset.status as Dependency['status'], note }); }, el, el.dataset.status === 'Resolved' ? 'Dependency resolved — blocked tasks have been released.' : 'Dependency escalated to management.');
  },
});
