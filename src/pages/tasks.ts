// Tasks: list (table / kanban / calendar), My Tasks, task detail, allocation, evidence.
import { html, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, applyTable, tableToolbar, tableState, empty, segmented, field, select, textarea, checkbox, formError, alertBox, person } from '../ui/components.ts';
import type { TableOpts } from '../ui/components.ts';
import { AppError } from '../data/store.ts';
import { ui as uiState, actions, viewState, setView, rerender, openModal, closeModal, modalShell, formValues, attempt, confirmDialog, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { taskStatus, who, projectChip, TASK_STATUSES, PRIORITIES, TEAMS, assigneeOptions, notFound, userById } from './common.ts';
import { tasksFor, projectsFor, projectName } from '../data/queries.ts';
import { can, isClient, ROLE_GROUP } from '../core/permissions.ts';
import { isTaskOverdue, isOpenTask, deliverableStats, backlogStats, evidenceSatisfied, userName, depDisplayStatus } from '../core/calc.ts';
import { recommendAssignees } from '../core/allocation.ts';
import { today, fmtDate, fmtDateTime, fmtMonth, addDays, currentMonth, addMonths, uid, timeAgo, monthEnd, pad } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { Task, TaskStatus, ID, Evidence } from '../core/types.ts';
import { putFile, openStoredFile, fmtSize } from '../app/files.ts';
import { openDependencyForm } from './dependencies.ts';

type View = 'table' | 'kanban' | 'calendar';

function baseOpts(ctx: Ctx, rows: Task[], id: string, showProject: boolean): TableOpts<Task> {
  const { db } = ctx;
  const projects = projectsFor(db, ctx.me);
  const assignees = Array.from(new Set(rows.map((t) => t.assigneeId).filter(Boolean))) as ID[];
  const t = today();
  return {
    id, rows, rowKey: (r) => r.id, rowHref: (r) => `#/tasks/${r.id}`, exportName: 'tasks', defaultSort: 'due',
    search: (r) => `${r.code} ${r.title} ${r.deliverableType} ${projectName(db, r.projectId)} ${userName(db, r.assigneeId)}`, searchPlaceholder: 'Search by task ID, title, deliverable…',
    rowClass: (r) => (isTaskOverdue(r, t) ? 'row-overdue' : ''),
    filters: [
      ...(showProject ? [{ key: 'project', label: 'Project', options: projects.map((p) => [p.id, p.productName] as [string, string]), get: (r: Task) => r.projectId }] : []),
      { key: 'status', label: 'Status', options: TASK_STATUSES, get: (r) => r.status },
      { key: 'team', label: 'Team', options: TEAMS, get: (r) => r.team },
      { key: 'assignee', label: 'Assignee', options: assignees.map((a) => [a, userName(db, a)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1])), get: (r) => r.assigneeId || '' },
      { key: 'priority', label: 'Priority', options: PRIORITIES, get: (r) => r.priority },
      { key: 'due', label: 'Due', options: [['overdue', 'Overdue'], ['today', 'Due today'], ['week', 'Next 7 days'], ['open', 'All open']], get: (r) => [isTaskOverdue(r, t) ? 'overdue' : '', isOpenTask(r) && r.dueDate === t ? 'today' : '', isOpenTask(r) && r.dueDate >= t && r.dueDate <= addDays(t, 7) ? 'week' : '', isOpenTask(r) ? 'open' : ''].filter(Boolean) },
      { key: 'month', label: 'Month', options: Array.from(new Set(rows.map((r) => r.month))).sort().reverse().map((m) => [m, fmtMonth(m)] as [string, string]), get: (r) => r.month },
    ],
    cols: [
      { key: 'code', label: 'Task ID', render: (r) => html`<span class="mono">${r.code}</span>`, sort: (r) => Number(r.code.replace(/\D/g, '')), csv: (r) => r.code },
      { key: 'title', label: 'Task', render: (r) => html`<span class="strong">${r.title}</span><span class="muted small block">${r.deliverableType} · qty ${r.quantity}${r.source.kind === 'backlog' ? ' · backlog' : ''}</span>`, sort: (r) => r.title },
      ...(showProject ? [{ key: 'project', label: 'Project', render: (r: Task) => projectName(db, r.projectId), sort: (r: Task) => projectName(db, r.projectId), hideSm: true }] : []),
      { key: 'team', label: 'Team', render: (r) => r.team, sort: (r) => r.team, hideSm: true },
      { key: 'assignee', label: 'Assignee', render: (r) => who(db, r.assigneeId), sort: (r) => userName(db, r.assigneeId) },
      { key: 'priority', label: 'Priority', render: (r) => badge(r.priority), sort: (r) => PRIORITIES.indexOf(r.priority) },
      { key: 'due', label: 'Due', render: (r) => html`<span class="${isTaskOverdue(r, t) ? 'text-red strong' : ''}">${fmtDate(r.dueDate)}</span>`, sort: (r) => r.dueDate, csv: (r) => r.dueDate },
      { key: 'ev', label: 'Evidence', align: 'center', render: (r) => (r.evidence.length ? html`<span class="pill" title="${r.evidence.length} item(s)">${icon('paperclip', 12)} ${r.evidence.length}</span>` : html`<span class="muted">—</span>`), sort: (r) => r.evidence.length },
      { key: 'dep', label: 'Dep.', align: 'center', render: (r) => (r.dependencyIds.length ? html`<span class="pill pill-amber">${r.dependencyIds.length}</span>` : r.dependencyNA ? html`<span class="muted small">N/A</span>` : '—'), sort: (r) => r.dependencyIds.length, hideSm: true },
      { key: 'status', label: 'Status', render: (r) => taskStatus(r), sort: (r) => r.status, csv: (r) => r.status },
    ],
  };
}

export function tasksSection(ctx: Ctx, opts: { projectId?: ID; mine?: boolean; id: string }): Raw {
  const { db, me, route } = ctx;
  let rows = tasksFor(db, me);
  if (opts.projectId) rows = rows.filter((t) => t.projectId === opts.projectId);
  if (opts.mine) rows = db.tasks.filter((t) => t.assigneeId === me.id);
  const view = viewState<View>('tasks-view-' + opts.id, 'table');
  const groupBy = viewState<string>('tasks-group-' + opts.id, '');
  const o = baseOpts(ctx, rows, opts.id, !opts.projectId);
  // Pre-filters from dashboard links (?status=…&due=…)
  const qKey = `${route.query.status || ''}|${route.query.due || ''}`;
  if (qKey !== '|' && uiState.view['tasks-q-' + opts.id] !== qKey) {
    uiState.view['tasks-q-' + opts.id] = qKey;
    const ts = tableState(o.id, { sort: 'due' });
    ts.filters = { ...ts.filters, status: route.query.status || '', due: route.query.due || '' };
  }
  const canCreate = can(me, 'create', 'tasks');
  const extra = html`<span data-view-id="${opts.id}" class="inline">${segmented('View', 'tasks.view', [['table', 'Table', 'table'], ['kanban', 'Kanban', 'kanban'], ['calendar', 'Calendar', 'calendar']], view)}</span>
    ${view === 'table' ? html`<label class="inline-select small">Group<select data-change="tasks.group" data-id="${opts.id}"><option value="">None</option>${['team', 'project', 'assignee'].map((g) => html`<option value="${g}" ${g === groupBy ? 'selected' : ''}>${g === 'team' ? 'Team-wise' : g === 'project' ? 'Project-wise' : 'Employee-wise'}</option>`)}</select></label>` : ''}
    ${canCreate && !opts.mine ? html`<button class="btn btn-sm btn-primary" data-act="task.new" data-project="${opts.projectId || ''}">${icon('plus', 14)} New task</button>` : ''}`;
  o.toolbarExtra = extra;
  if (view === 'table' && !groupBy) return card('', dataTable(o), { pad: false });
  const filtered = applyTable(o);
  const toolbar = tableToolbar(o);
  let body: Raw;
  if (view === 'kanban') body = kanban(ctx, filtered);
  else if (view === 'calendar') body = calendar(ctx, filtered, opts.id);
  else {
    const keyOf = (t: Task) => (groupBy === 'team' ? t.team : groupBy === 'project' ? projectName(db, t.projectId) : userName(db, t.assigneeId));
    const groups = Array.from(new Set(filtered.map(keyOf))).sort();
    body = html`${groups.map((g) => {
      const inG = filtered.filter((t) => keyOf(t) === g);
      return html`<h3 class="group-title">${g} <span class="muted">(${inG.length} tasks · ${inG.filter(isOpenTask).length} open)</span></h3>${dataTable({ ...o, id: `${opts.id}-g-${g}`, rows: inG, search: undefined, filters: undefined, toolbarExtra: undefined, exportName: undefined })}`;
    })}${groups.length ? '' : empty('No tasks match')}`;
  }
  return card('', html`<div class="table-block">${toolbar}${body}</div>`, { pad: false });
}


function kanban(ctx: Ctx, rows: Task[]): Raw {
  const cols: [string, TaskStatus[]][] = [['Assigned', ['Not Assigned', 'Assigned']], ['In Progress', ['In Progress']], ['Blocked / On Hold', ['Blocked', 'On Hold']], ['Rework Required', ['Rework Required']], ['Submitted for QA', ['Submitted for QA']], ['Done', ['QA Approved', 'Completed']]];
  const t = today();
  const since = addMonths(currentMonth(), -1);
  return html`<div class="kanban">${cols.map(([label, sts]) => {
    let items = rows.filter((r) => sts.includes(r.status));
    if (label === 'Done') items = items.filter((r) => (r.approvedAt || '').slice(0, 7) >= since).sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || ''));
    return html`<div class="kb-col"><div class="kb-head">${label}<span class="tab-count">${items.length}</span></div><div class="kb-list">
      ${items.slice(0, 40).map((r) => html`<a class="${cx('kb-card', isTaskOverdue(r, t) && 'kb-overdue')}" href="#/tasks/${r.id}"><div class="kb-top"><span class="mono small">${r.code}</span>${badge(r.priority)}</div><div class="kb-title">${r.title}</div><div class="muted small">${projectName(ctx.db, r.projectId)} · qty ${r.quantity}</div>
        <div class="kb-foot">${person(userById(ctx.db, r.assigneeId))}<span class="${cx('small', isTaskOverdue(r, t) && 'text-red strong')}">${fmtDate(r.dueDate)}</span></div></a>`)}
      ${items.length > 40 ? html`<div class="muted small pad">+${items.length - 40} more — use filters</div>` : ''}${items.length ? '' : html`<div class="kb-empty">No tasks</div>`}</div></div>`;
  })}</div>`;
}

function calendar(ctx: Ctx, rows: Task[], id: string): Raw {
  const month = viewState<string>('cal-month-' + id, currentMonth());
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startDow = (first.getDay() + 6) % 7; // Monday-first
  const days = Number(monthEnd(month).slice(8));
  const t = today();
  const cells: Raw[] = [];
  for (let i = 0; i < startDow; i++) cells.push(html`<div class="cal-cell cal-out"></div>`);
  for (let d = 1; d <= days; d++) {
    const date = `${month}-${pad(d)}`;
    const items = rows.filter((r) => r.dueDate === date && r.status !== 'Cancelled');
    cells.push(html`<div class="${cx('cal-cell', date === t && 'cal-today')}"><div class="cal-day">${d}</div>${items.slice(0, 4).map((r) => html`<a class="${cx('cal-item', 'cal-' + (isTaskOverdue(r, t) ? 'red' : ['QA Approved', 'Completed'].includes(r.status) ? 'green' : r.status === 'Submitted for QA' ? 'violet' : 'blue'))}" href="#/tasks/${r.id}" title="${r.code} ${r.title} · ${r.status}">${r.code} ${r.title}</a>`)}${items.length > 4 ? html`<div class="muted small">+${items.length - 4} more</div>` : ''}</div>`);
  }
  return html`<div class="cal"><div class="cal-nav"><button class="btn btn-sm" data-act="cal.shift" data-id="${id}" data-delta="-1" aria-label="Previous month">${icon('chevronLeft', 14)}</button><strong>${fmtMonth(month, true)}</strong><button class="btn btn-sm" data-act="cal.shift" data-id="${id}" data-delta="1" aria-label="Next month">${icon('chevronRight', 14)}</button><button class="btn btn-sm btn-ghost" data-act="cal.today" data-id="${id}">Today</button></div>
    <div class="cal-grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => html`<div class="cal-dow">${d}</div>`)}${cells}</div></div>`;
}

export function tasksPage(ctx: Ctx, mine: boolean): Raw {
  const { db, me } = ctx;
  const mineOpen = db.tasks.filter((t) => t.assigneeId === me.id && isOpenTask(t));
  return html`<div class="page">${pageHeader(mine ? 'My Tasks' : 'All Tasks', mine ? `${mineOpen.length} open task${mineOpen.length === 1 ? '' : 's'} assigned to you` : 'Every task you can see, across projects and teams')}
    ${mine && mineOpen.some((t) => t.status === 'Rework Required') ? alertBox('warning', 'Some tasks were returned by QA. Open them to read the feedback, correct the work and resubmit.') : ''}
    ${tasksSection(ctx, { mine, id: mine ? 'mytasks' : 'alltasks' })}</div>`;
}

export function calendarPage(ctx: Ctx): Raw {
  setDefault('tasks-view-cal', 'calendar');
  return html`<div class="page">${pageHeader('Calendar', 'Task due dates across your projects')}${tasksSection(ctx, { id: 'cal', mine: ROLE_GROUP[ctx.me.role] === 'executive' })}</div>`;
}
function setDefault(key: string, v: string) {
  if (!(key in uiState.view)) uiState.view[key] = v;
}

// ---------------- Task detail ----------------
export function taskPage(ctx: Ctx, id: string): Raw {
  const { db, me } = ctx;
  const t = db.tasks.find((x) => x.id === id);
  if (!t || isClient(me) || !tasksFor(db, me).some((x) => x.id === id)) return notFound('Task');
  const p = db.projects.find((x) => x.id === t.projectId)!;
  const transitions = S.allowedTransitions(db, me, t);
  const isOwner = t.assigneeId === me.id;
  const planner = transitions.length > 0 && !isOwner ? true : can(me, 'edit', 'tasks') && ROLE_GROUP[me.role] !== 'executive' && ROLE_GROUP[me.role] !== 'qa';
  const canSubmit = (isOwner || planner) && ['Assigned', 'In Progress', 'Rework Required'].includes(t.status);
  const evOk = evidenceSatisfied(t);
  const evidenceEditable = (isOwner || planner) && ['Assigned', 'In Progress', 'Rework Required', 'Blocked', 'On Hold'].includes(t.status);
  const reviews = db.qaReviews.filter((r) => r.taskId === t.id).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
  const deps = db.dependencies.filter((d) => t.dependencyIds.includes(d.id));
  const src = t.source.kind === 'deliverable' ? db.deliverables.find((d) => d.id === t.source.id) : null;
  const bl = t.source.kind === 'backlog' ? db.backlog.find((b) => b.id === t.source.id) : null;
  const lastRework = reviews.find((r) => r.decision !== 'Approved');
  const row = (l: string, v: Raw | string) => html`<div class="dl-row"><dt>${l}</dt><dd>${v}</dd></div>`;
  return html`<div class="page">
    ${pageHeader(`${t.code} · ${t.title}`, html`${projectChip(p)} · ${t.deliverableType} · qty ${t.quantity}`, html`
      ${transitions.map((s) => html`<button class="btn" data-act="task.status" data-id="${t.id}" data-status="${s}">${s === 'In Progress' ? icon('play', 14) : s === 'Completed' ? icon('check', 14) : ''} ${s === 'In Progress' && t.status === 'Rework Required' ? 'Start rework' : s === 'In Progress' && t.status !== 'Assigned' ? 'Resume' : s === 'In Progress' ? 'Start work' : `Mark ${s}`}</button>`)}
      ${canSubmit ? html`<button class="btn btn-primary" data-act="task.submit" data-id="${t.id}" title="${evOk.ok ? '' : evOk.message}">${icon('send', 14)} Submit for QA</button>` : ''}
      ${planner && isOpenTask(t) ? html`<button class="btn" data-act="task.edit" data-id="${t.id}">${icon('edit', 14)} Edit</button><button class="btn btn-ghost" data-act="task.cancel" data-id="${t.id}">Cancel task</button>` : ''}`,
      [[ROLE_GROUP[me.role] === 'executive' ? 'My Tasks' : 'Tasks', ROLE_GROUP[me.role] === 'executive' ? '#/my-tasks' : '#/tasks'], [t.code]])}
    <div class="badges" style="margin:-6px 0 14px">${taskStatus(t)} ${badge(t.priority)} ${t.reworkCount ? badge(`Rework ×${t.reworkCount}`, 'orange') : ''}</div>
    ${t.status === 'Rework Required' && lastRework ? alertBox('warning', html`<strong>QA feedback:</strong> ${lastRework.comments} <span class="muted small">— ${userName(db, lastRework.reviewerId)}, ${timeAgo(lastRework.reviewedAt)}</span>`) : ''}
    ${t.status === 'Blocked' ? alertBox('error', html`This task is blocked${deps.length ? ` by ${deps.map((d) => d.code).join(', ')}` : ''}. It resumes automatically when its dependencies are resolved.`) : ''}
    <div class="grid-2-1">
      <div class="stack">
        ${card('Supporting evidence', html`
          <div class="${cx('ev-req', evOk.ok ? 'ok' : 'missing')}">${icon(evOk.ok ? 'check' : 'warning', 15)} Required: <strong>${t.evidenceRequirement}</strong>${evOk.ok ? ' — requirement met' : ' — ' + evOk.message}</div>
          ${t.evidence.length ? html`<div class="list bordered">${t.evidence.map((e) => evidenceRow(t, e, evidenceEditable))}</div>` : html`<p class="muted">No evidence attached yet.</p>`}
          ${evidenceEditable ? html`<form class="ev-form" data-submit="ev.addUrl" data-id="${t.id}" novalidate><div class="form-inline">
              <div class="field grow" data-field="url"><label for="ev-url">Live URL / external document link</label><input id="ev-url" name="url" type="url" placeholder="https://"></div>
              <div class="field" data-field="label"><label for="ev-label">Label</label><input id="ev-label" name="label" placeholder="e.g. Live backlink"></div>
              <button class="btn" type="submit">${icon('link', 14)} Add link</button></div>${formError()}</form>
            <div class="field" data-field="file"><label for="ev-file">Upload files (PDF, Word, Excel, PowerPoint, images · max ${db.settings.maxUploadMB} MB each)</label><input id="ev-file" type="file" multiple data-change="ev.upload" data-id="${t.id}" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.gif"></div>` : ''}`)}
        ${card('Discussion (internal)', html`${t.comments.length ? html`<div class="comments">${t.comments.map((c) => html`<div class="comment">${person(userById(db, c.userId))}<div class="comment-body"><div class="muted small">${fmtDateTime(c.at)}</div><div>${c.text}</div></div></div>`)}</div>` : html`<p class="muted">No comments yet.</p>`}
          <form data-submit="task.comment" data-id="${t.id}" class="comment-form"><textarea name="text" rows="2" placeholder="Add an internal comment (never shown to clients)…" aria-label="Comment"></textarea><button class="btn btn-sm" type="submit">${icon('message', 14)} Comment</button>${formError()}</form>`)}
        ${card('QA history', reviews.length ? html`<div class="timeline">${reviews.map((r) => html`<div class="tl-item"><div class="tl-dot tl-${r.decision === 'Approved' ? 'green' : 'orange'}"></div><div><div>${badge(r.decision)} <span class="muted small">Round ${r.round} · ${userName(db, r.reviewerId)} · ${fmtDateTime(r.reviewedAt)}</span></div>${r.comments ? html`<div class="small">${r.comments}</div>` : ''}${r.selfApprovalException ? html`<div class="small text-amber">Self-review exception: ${r.selfApprovalException}</div>` : ''}</div></div>`)}</div>` : html`<p class="muted">Not reviewed yet.</p>`)}
      </div>
      <div class="stack">
        ${card('Details', html`<dl class="dl dl-tight">
          ${row('Project', projectChip(p))}
          ${row('Source', src ? html`${fmtMonth(src.month)} deployment · ${src.name}${src.kind === 'AdHoc' ? ' (ad hoc)' : ''}` : bl ? html`Backlog <a class="link" href="#/backlog?id=${bl.id}">${bl.code}</a> · original month ${badge(fmtMonth(bl.originalMonth), 'navy')}` : 'Standalone (not counted in SOW)')}
          ${row('Assignee', who(db, t.assigneeId))}${row('Assigned by', who(db, t.assignedById))}${row('Team', t.team)}${row('Quantity', String(t.quantity))}${t.estimatedHours !== undefined ? row('Estimated effort', `${t.estimatedHours} hours`) : ''}
          ${row('Start', fmtDate(t.startDate))}${row('Due', html`<span class="${isTaskOverdue(t, today()) ? 'text-red strong' : ''}">${fmtDate(t.dueDate)}</span>`)}
          ${row('Created', fmtDateTime(t.createdAt))}${t.submittedAt ? row('Submitted for QA', fmtDateTime(t.submittedAt)) : ''}${t.approvedAt ? row('QA approved', `${fmtDateTime(t.approvedAt)} by ${userName(db, t.approvedById)}`) : ''}
          ${src?.completionCriteria ? row('Completion criteria', src.completionCriteria) : ''}
        </dl>${t.description ? html`<p class="small" style="margin-top:10px">${t.description}</p>` : ''}`)}
        ${card('Dependencies', html`${deps.length ? html`<div class="list">${deps.map((d) => html`<a class="list-row" href="#/dependencies?id=${d.id}"><span class="mono small">${d.code}</span><span class="list-main small">${d.description}<span class="muted block">${d.responsibleParty} · expected ${fmtDate(d.expectedDate)}</span></span>${badge(depDisplayStatus(d, today()))}</a>`)}</div>` : html`<p class="muted small">${t.dependencyNA ? 'No dependency (explicit N/A).' : 'None linked.'}</p>`}`, { pad: false, actions: isOpenTask(t) && can(me, 'create', 'dependencies') ? html`<button class="btn btn-sm" data-act="task.raiseDep" data-id="${t.id}">${icon('plus', 14)} Raise</button>` : '' })}
        ${card('Activity history', html`<div class="timeline compact">${[...t.history].reverse().map((h) => html`<div class="tl-item"><div class="tl-dot"></div><div><div class="small">${h.text}</div><div class="muted small">${userName(db, h.userId)} · ${fmtDateTime(h.at)}</div></div></div>`)}</div>`)}
      </div>
    </div></div>`;
}

function evidenceRow(t: Task, e: Evidence, editable: boolean): Raw {
  return html`<div class="list-row">${icon(e.kind === 'file' ? 'paperclip' : 'external', 15)}<span class="list-main"><button class="link-btn" data-act="ev.open" data-task="${t.id}" data-id="${e.id}">${e.label || e.fileName || e.url}</button><span class="muted small block">${e.kind === 'file' ? `${e.fileName} · ${fmtSize(e.fileSize)}` : e.url} · ${userName(getDb(), e.addedBy)} · ${timeAgo(e.addedAt)}</span></span>
    ${editable ? html`<button class="icon-btn" data-act="ev.remove" data-task="${t.id}" data-id="${e.id}" aria-label="Remove evidence">${icon('trash', 15)}</button>` : ''}</div>`;
}

// ---------------- Allocation (Team Leader → Executives) ----------------
interface AllocRow { assigneeId: string; qty: number; due: string; priority: string }

export function openAllocate(kind: 'deliverable' | 'backlog', id: ID) {
  setView('alloc-rows', null);
  openModal(() => allocModal(kind, id), 'lg');
}

function allocModal(kind: 'deliverable' | 'backlog', id: ID): Raw {
  const db = getDb();
  const src = kind === 'deliverable' ? db.deliverables.find((d) => d.id === id)! : null;
  const bl = kind === 'backlog' ? db.backlog.find((b) => b.id === id)! : null;
  const name = src ? src.name : bl!.deliverableName;
  const team = src ? src.team : bl!.team;
  const projectId = src ? src.projectId : bl!.projectId;
  const stats = src ? deliverableStats(db, src) : backlogStats(db, bl!);
  const unalloc = stats.unallocated;
  const due = src ? src.dueDate : addDays(today(), 10);
  const options = assigneeOptions(db, team);
  const recommendations = recommendAssignees(db, team, projectId, due, name, 4);
  let rows = viewState<AllocRow[] | null>('alloc-rows', null);
  if (!rows) {
    const n = Math.min(Math.max(1, Math.min(4, options.length)), unalloc || 1);
    rows = Array.from({ length: n }, (_, k) => ({ assigneeId: recommendations[k]?.userId || options[k % Math.max(1, options.length)]?.[0] || '', qty: Math.floor(unalloc / n) + (k < unalloc % n ? 1 : 0), due, priority: 'Medium' }));
    uiState.view['alloc-rows'] = rows;
  }
  const deps = db.dependencies.filter((d) => d.projectId === projectId && d.status !== 'Resolved');
  const existing = (src ? deliverableStats(db, src).tasks : backlogStats(db, bl!).tasks).filter((t) => t.status !== 'Cancelled');
  return modalShell(`Allocate: ${name}`, html`<form id="alloc-form" data-submit="alloc.save" data-kind="${kind}" data-id="${id}" novalidate>
    <div class="alloc-summary">${projectChip(db.projects.find((p) => p.id === projectId))} <span>${bl ? html`Backlog from ${badge(fmtMonth(bl.originalMonth), 'navy')}` : html`${fmtMonth(src!.month)} · planned <strong>${src!.plannedQty}</strong>`}</span><span>Already allocated <strong>${stats.allocated}</strong></span><span class="${unalloc ? '' : 'text-red'}">Unallocated <strong>${unalloc}</strong></span></div>
    ${existing.length ? html`<details class="small"><summary>${existing.length} existing allocation(s)</summary><ul class="bullets">${existing.map((t) => html`<li>${t.code} · ${userName(db, t.assigneeId)} · qty ${t.quantity} · ${t.status}</li>`)}</ul></details>` : ''}
    ${alertBox('info', html`<strong>Private local suggestions — manager review required.</strong> Ranking uses department/role, declared skills, open workload, overdue tasks, declared capacity and this deadline. Missing skills or capacity remain unknown; no employee information is sent to an AI service.
      ${recommendations.length ? html`<ul class="plain-list">${recommendations.map((r) => html`<li><strong>${userName(db, r.userId)}</strong> · ${r.reasons.join(' · ')}</li>`)}</ul>` : html`<p>No eligible active account is available for this team. Create/authorize an account separately; directory import never creates logins.`}`)}
    <table class="table table-compact alloc-table"><thead><tr><th>Assignee (suggested; editable)</th><th style="width:90px">Qty</th><th style="width:150px">Due date</th><th style="width:120px">Priority</th><th></th></tr></thead><tbody>
      ${rows.map((r, i) => html`<tr data-field="row.${i}"><td><select name="r.${i}.assigneeId" aria-label="Assignee" required><option value="">Select…</option>${options.map(([v, l]) => html`<option value="${v}" ${v === r.assigneeId ? 'selected' : ''}>${l}</option>`)}</select></td>
        <td><input name="r.${i}.qty" type="number" min="1" step="1" value="${r.qty}" aria-label="Quantity" data-input="alloc.sum"></td><td><input name="r.${i}.due" type="date" value="${r.due}" aria-label="Due date"></td>
        <td><select name="r.${i}.priority" aria-label="Priority">${PRIORITIES.map((p) => html`<option ${p === r.priority ? 'selected' : ''}>${p}</option>`)}</select></td>
        <td>${rows!.length > 1 ? html`<button type="button" class="icon-btn" data-act="alloc.remove" data-index="${i}" aria-label="Remove row">${icon('trash', 15)}</button>` : ''}</td></tr>`)}
    </tbody><tfoot><tr><td><button type="button" class="btn btn-sm" data-act="alloc.add">${icon('plus', 14)} Split further</button></td><td colspan="4"><span id="alloc-total" class="small">Total ${rows.reduce((s, r) => s + (Number(r.qty) || 0), 0)} of ${unalloc} available</span></td></tr></tfoot></table>
    <div class="field" data-field="dependencyIds"><label>Dependency</label>${checkbox('dependencyNA', 'No dependency (N/A)', true)}
      ${deps.length ? html`<select name="dependencyIds" multiple size="${Math.min(4, deps.length)}" aria-label="Link dependencies">${deps.map((d) => html`<option value="${d.id}">${d.code} · ${d.description}</option>`)}</select><div class="hint">Every task needs a dependency or an explicit N/A. Ctrl/Cmd-click to select several.</div>` : html`<div class="hint">No open dependencies on this project.</div>`}</div>
    ${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="alloc-form">Create ${rows.length} task${rows.length > 1 ? 's' : ''}</button>`, `${team} · evidence required: ${src ? src.evidence : bl!.evidence}`);
}

function readAllocRows(form: HTMLFormElement): AllocRow[] {
  const v = formValues(form);
  const out: AllocRow[] = [];
  for (let i = 0; `r.${i}.qty` in v; i++) out.push({ assigneeId: v[`r.${i}.assigneeId`], qty: Number(v[`r.${i}.qty`]), due: v[`r.${i}.due`], priority: v[`r.${i}.priority`] });
  return out;
}

// ---------------- New / edit task ----------------
function taskForm(ctx: { projectId?: string; task?: Task }): Raw {
  const db = getDb();
  const me = currentUser()!;
  const t = ctx.task;
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active');
  const sources = projects.filter((p) => !ctx.projectId || p.id === ctx.projectId).map((p) => {
    const ds = db.deliverables.filter((d) => d.projectId === p.id && db.deployments.find((x) => x.id === d.deploymentId)?.status === 'Deployed').filter((d) => deliverableStats(db, d).unallocated > 0);
    const bs = db.backlog.filter((b) => b.projectId === p.id && (b.status === 'Open' || b.status === 'In Progress')).filter((b) => backlogStats(db, b).unallocated > 0);
    return { p, ds, bs };
  });
  const deps = db.dependencies.filter((d) => d.status !== 'Resolved' && projects.some((p) => p.id === d.projectId) && (!ctx.projectId || d.projectId === ctx.projectId) && (!t || d.projectId === t.projectId));
  const assignees = assigneeOptions(db, t?.team || 'SEO').concat(assigneeOptions(db, 'Content'), assigneeOptions(db, 'Technical'), assigneeOptions(db, 'Outreach'), assigneeOptions(db, 'Account Management'));
  const uniqueAssignees = Array.from(new Map(assignees.map((a) => [a[0], a])).values());
  return html`<form id="task-form" data-submit="${t ? 'task.update' : 'task.create'}" data-id="${t?.id || ''}" novalidate>
    ${t ? '' : html`<div class="field" data-field="sourceId"><label>Deliverable (source)<span class="req">*</span></label><select name="source" required><option value="">Select the deliverable this task delivers…</option>
      ${sources.map((s) => html`<optgroup label="${s.p.productName}">${s.ds.map((d) => html`<option value="deliverable|${d.id}|${s.p.id}">${fmtMonth(d.month)} · ${d.name} (${deliverableStats(db, d).unallocated} unallocated)</option>`)}${s.bs.map((b) => html`<option value="backlog|${b.id}|${s.p.id}">Backlog ${b.code} · ${b.deliverableName} from ${fmtMonth(b.originalMonth)} (${backlogStats(db, b).unallocated})</option>`)}<option value="standalone||${s.p.id}">Standalone task (not counted in SOW)</option></optgroup>`)}</select>
      <div class="hint">Quantities can never exceed what is unallocated — the same deliverable cannot be allocated twice.</div></div>`}
    ${field({ label: 'Task title', name: 'title', value: t?.title, required: true })}
    ${textarea({ label: 'Description', name: 'description', value: t?.description, rows: 2 })}
    <div class="form-grid">
      ${select({ label: 'Assignee (with current workload)', name: 'assigneeId', value: t?.assigneeId, options: uniqueAssignees, empty: 'Select owner…', required: true })}
      ${field({ label: 'Quantity', name: 'quantity', type: 'number', min: 1, step: '1', value: t?.quantity || 1, required: true })}
      ${field({ label: 'Start date', name: 'startDate', type: 'date', value: t?.startDate || today(), required: true })}
      ${field({ label: 'Due date', name: 'dueDate', type: 'date', value: t?.dueDate || addDays(today(), 7), required: true })}
      ${select({ label: 'Priority', name: 'priority', value: t?.priority || 'Medium', options: PRIORITIES })}
      ${t ? '' : select({ label: 'Team (standalone only)', name: 'team', value: 'SEO', options: TEAMS })}
    </div>
    <div class="field" data-field="dependencyIds"><label>Dependency<span class="req">*</span></label>${checkbox('dependencyNA', 'No dependency (N/A)', t ? t.dependencyNA : true)}
      ${deps.length ? html`<select name="dependencyIds" multiple size="${Math.min(4, deps.length)}" aria-label="Dependencies">${deps.map((d) => html`<option value="${d.id}" ${t?.dependencyIds.includes(d.id) ? 'selected' : ''}>${projectName(db, d.projectId)} · ${d.code} · ${d.description}</option>`)}</select>` : ''}</div>
    ${formError()}</form>`;
}

// ---------------- Actions ----------------
actions({
  'tasks.view': (el) => setView('tasks-view-' + el.closest('[data-view-id]')!.getAttribute('data-view-id'), el.dataset.value),
  'tasks.group': (el) => setView('tasks-group-' + el.dataset.id, (el as HTMLSelectElement).value),
  'cal.shift': (el) => setView('cal-month-' + el.dataset.id, addMonths(viewState('cal-month-' + el.dataset.id, currentMonth()), Number(el.dataset.delta))),
  'cal.today': (el) => setView('cal-month-' + el.dataset.id, currentMonth()),
  'task.status': (el) => {
    const status = el.dataset.status as TaskStatus;
    if (status === 'Blocked' || status === 'On Hold') {
      confirmDialog({ title: `Mark as ${status}?`, body: status === 'Blocked' ? 'Explain what is blocking the work (or raise a dependency).' : 'Explain why the task is on hold.', confirmLabel: `Mark ${status}`, reason: 'Reason', onConfirm: (r) => { S.changeTaskStatus(currentUser()!.id, el.dataset.id!, status, r); toast(`Task marked ${status}.`, 'info'); } });
      return;
    }
    attempt(() => S.changeTaskStatus(currentUser()!.id, el.dataset.id!, status), el, `Task moved to ${status}.`);
  },
  'task.submit': (el) => {
    const t = getDb().tasks.find((x) => x.id === el.dataset.id)!;
    const ev = evidenceSatisfied(t);
    if (!ev.ok) {
      attempt(() => S.submitForQA(currentUser()!.id, t.id), document.querySelector('.ev-form'));
      return;
    }
    confirmDialog({ title: 'Submit for QA?', body: `${t.evidence.length} evidence item(s) attached. Evidence is locked while QA reviews the task.`, confirmLabel: 'Submit for QA', tone: 'primary', onConfirm: () => { S.submitForQA(currentUser()!.id, t.id); toast('Submitted for QA review.', 'success'); } });
  },
  'task.cancel': (el) => confirmDialog({ title: 'Cancel this task?', body: 'The task stays in history but its quantity is released for re-allocation.', confirmLabel: 'Cancel task', tone: 'danger', reason: 'Cancellation reason', onConfirm: (r) => { S.cancelTask(currentUser()!.id, el.dataset.id!, r); toast('Task cancelled.', 'info'); } }),
  'task.comment': (el) => {
    const f = el as HTMLFormElement;
    attempt(() => { S.addTaskComment(currentUser()!.id, f.dataset.id!, formValues(f).text || ''); }, f);
  },
  'task.raiseDep': (el) => {
    const t = getDb().tasks.find((x) => x.id === el.dataset.id)!;
    openDependencyForm({ projectId: t.projectId, taskId: t.id });
  },
  'task.new': (el) => openModal(() => modalShell('New task', taskForm({ projectId: el.dataset.project || undefined }), html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="task-form">Create task</button>`), 'lg'),
  'task.edit': (el) => {
    const t = getDb().tasks.find((x) => x.id === el.dataset.id)!;
    openModal(() => modalShell(`Edit ${t.code}`, taskForm({ task: t }), html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="task-form">Save changes</button>`), 'lg');
  },
  'task.create': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const [kind, sid, pid] = (v.source || '||').split('|');
    attempt(() => {
      if (!pid) throw new AppError('Select the deliverable (or standalone) this task belongs to.', 'validation', 'sourceId');
      const t = S.createTask(currentUser()!.id, { projectId: pid, sourceKind: (kind || 'standalone') as 'deliverable', sourceId: sid || null, title: v.title, description: v.description, assigneeId: v.assigneeId || null, startDate: v.startDate, dueDate: v.dueDate, priority: v.priority as 'Medium', quantity: Number(v.quantity), dependencyNA: !!v.dependencyNA, dependencyIds: v._all.dependencyIds || [], team: v.team as 'SEO', deliverableType: kind === 'standalone' ? 'General' : undefined });
      closeModal();
      toast(`${t.code} created and assigned.`, 'success');
    }, f);
  },
  'task.update': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.updateTask(currentUser()!.id, f.dataset.id!, { title: v.title, description: v.description, assigneeId: v.assigneeId, quantity: Number(v.quantity), startDate: v.startDate, dueDate: v.dueDate, priority: v.priority as 'Medium', dependencyNA: !!v.dependencyNA, dependencyIds: v._all.dependencyIds || [] }); closeModal(); }, f, 'Task updated.');
  },
  'ev.addUrl': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.addEvidence(currentUser()!.id, f.dataset.id!, { kind: 'url', label: v.label || 'Live URL', url: v.url || '', fileName: '', fileSize: 0, mime: '' }); }, f, 'Evidence link added.');
  },
  'ev.upload': async (el) => {
    const input = el as HTMLInputElement;
    const files = Array.from(input.files || []);
    for (const file of files) {
      const id = uid('ev');
      const ok = attempt(() => { S.addEvidence(currentUser()!.id, input.dataset.id!, { id, kind: 'file', label: file.name, url: '', fileName: file.name, fileSize: file.size, mime: file.type }); }, input);
      if (ok) {
        try { await putFile(id, file); } catch { toast(`Stored metadata for ${file.name}, but the browser could not keep the file bytes.`, 'warning'); }
        toast(`Uploaded ${file.name}`, 'success');
      }
    }
    input.value = '';
  },
  'ev.open': (el) => {
    const t = getDb().tasks.find((x) => x.id === el.dataset.task)!;
    const e = t.evidence.find((x) => x.id === el.dataset.id)!;
    if (e.kind === 'file') void openStoredFile(e.id, e.fileName, toast);
    else window.open(e.url, '_blank', 'noopener,noreferrer');
  },
  'ev.remove': (el) => confirmDialog({ title: 'Remove evidence?', body: 'This item will be detached from the task.', confirmLabel: 'Remove', tone: 'danger', onConfirm: () => { S.removeEvidence(currentUser()!.id, el.dataset.task!, el.dataset.id!); } }),
  'alloc.add': (el) => {
    const rows = readAllocRows(el.closest('form') as HTMLFormElement);
    rows.push({ assigneeId: '', qty: 1, due: rows[0]?.due || today(), priority: 'Medium' });
    uiState.view['alloc-rows'] = rows;
    rerender();
  },
  'alloc.remove': (el) => {
    const rows = readAllocRows(el.closest('form') as HTMLFormElement).filter((_, i) => i !== Number(el.dataset.index));
    uiState.view['alloc-rows'] = rows;
    rerender();
  },
  'alloc.sum': (el) => {
    const rows = readAllocRows(el.closest('form') as HTMLFormElement);
    const out = document.getElementById('alloc-total');
    if (out) out.textContent = out.textContent!.replace(/^Total \d+/, `Total ${rows.reduce((s, r) => s + (Number(r.qty) || 0), 0)}`);
  },
  'alloc.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const rows = readAllocRows(f);
    const kind = f.dataset.kind as 'deliverable' | 'backlog';
    const db = getDb();
    const src = kind === 'deliverable' ? db.deliverables.find((d) => d.id === f.dataset.id)! : null;
    const bl = kind === 'backlog' ? db.backlog.find((b) => b.id === f.dataset.id)! : null;
    const projectId = src ? src.projectId : bl!.projectId;
    const name = src ? src.name : bl!.deliverableName;
    const pName = projectName(db, projectId);
    attempt(() => {
      const created = S.createTasksBulk(currentUser()!.id, rows.map((r) => ({
        projectId, sourceKind: kind, sourceId: f.dataset.id!, title: `${bl ? 'Backlog: ' : ''}${name} (${r.qty}) – ${pName}`, description: src?.completionCriteria ? `Criteria: ${src.completionCriteria}` : bl ? `Carried forward from ${fmtMonth(bl.originalMonth)}` : '',
        assigneeId: r.assigneeId || null, startDate: today(), dueDate: r.due, priority: r.priority as 'Medium', quantity: r.qty, dependencyNA: !!v.dependencyNA, dependencyIds: v._all.dependencyIds || [],
      })));
      uiState.view['alloc-rows'] = null;
      closeModal();
      toast(`${created.length} task(s) created: ${created.map((t) => t.code).join(', ')}`, 'success');
    }, f);
  },
});

