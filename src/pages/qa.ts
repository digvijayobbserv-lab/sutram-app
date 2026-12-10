// Quality Assurance: review queue, review dialog, QA history and KPIs.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, kpi, alertBox, formError, checkbox } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, toast, me as currentUser, db as getDb, viewState, setView, ui } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { who, projectChip } from './common.ts';
import { tasksFor, projectsFor, projectName } from '../data/queries.ts';
import { can } from '../core/permissions.ts';
import { qaStats, userName, evidenceSatisfied, deliverableStats } from '../core/calc.ts';
import { fmtDateTime, fmtMonth, timeAgo, daysBetween, today } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { Task, QAReview, ID } from '../core/types.ts';
import { openStoredFile, fmtSize } from '../app/files.ts';
import { aiGatePanel, latestAiCheck, openGateForTask } from './qaGate.ts';

export function qaPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const pids = new Set(projectsFor(db, me).map((p) => p.id));
  const visible = tasksFor(db, me);
  const queue = visible.filter((t) => t.status === 'Submitted for QA').sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || ''));
  const reviews = db.qaReviews.filter((r) => pids.has(r.projectId));
  const st = qaStats({ ...db, qaReviews: reviews });
  const tab = viewState<string>('qa-tab', 'queue');
  const canReview = can(me, 'approve', 'qa');
  if (route.query.task && canReview && !getDbModalOpen()) {
    const t = queue.find((x) => x.id === route.query.task);
    if (t) setTimeout(() => openReview(t.id), 0);
    history.replaceState(null, '', '#/qa');
  }
  const oldest = queue[0];
  return html`<div class="page">${pageHeader('Quality Assurance', 'Only QA-approved work counts as completed. Review evidence against the completion criteria, then approve or return for rework.')}
    <div class="kpi-grid kpi-6">
      ${kpi('Pending QA', queue.length, { icon: 'shield', tone: 'violet', sub: oldest ? `Oldest waiting ${timeAgo(oldest.submittedAt!)}` : 'Queue is clear' })}
      ${kpi('Approved', st.approved, { icon: 'check', tone: 'green', sub: 'All time, your projects' })}
      ${kpi('Rejected', st.rejected, { icon: 'x', tone: 'red' })}
      ${kpi('Rework requested', st.rework, { icon: 'refresh', tone: 'amber' })}
      ${kpi('Avg. review time', st.avgReviewHours ? `${st.avgReviewHours} h` : '—', { icon: 'clock', tone: 'navy', sub: 'Submission → decision' })}
      ${kpi('Approval rate', `${st.approvalRate}%`, { icon: 'trending', tone: 'blue', sub: `${st.total} reviews` })}
    </div>
    ${html`<div class="tabs" role="tablist">
      <button class="tab ${tab === 'queue' ? 'active' : ''}" role="tab" aria-selected="${tab === 'queue'}" data-act="qa.tab" data-value="queue">Review queue <span class="tab-count">${queue.length}</span></button>
      <button class="tab ${tab === 'history' ? 'active' : ''}" role="tab" aria-selected="${tab === 'history'}" data-act="qa.tab" data-value="history">Review history <span class="tab-count">${reviews.length}</span></button>
      <button class="tab ${tab === 'ai' ? 'active' : ''}" role="tab" aria-selected="${tab === 'ai'}" data-act="qa.tab" data-value="ai">${icon('shield', 14)} AI QA Gate <span class="badge badge-violet">New</span></button></div>`}
    ${!canReview && tab !== 'ai' ? alertBox('info', 'You can see the QA queue for your projects. Only QA Executives and Super Admins can record QA decisions.') : ''}
    ${tab === 'queue' ? queueTable(ctx, queue, canReview) : tab === 'ai' ? aiGatePanel(ctx) : historyTable(ctx, reviews, 'qa-hist')}
  </div>`;
}

function getDbModalOpen(): boolean {
  return !!document.querySelector('.modal');
}

function queueTable(ctx: Ctx, queue: Task[], canReview: boolean): Raw {
  const { db } = ctx;
  const t0 = today();
  return card('', dataTable({
    id: 'qa-queue', rows: queue, rowKey: (r) => r.id, rowAct: canReview ? 'qa.review' : undefined, rowHref: canReview ? undefined : (r) => `#/tasks/${r.id}`, exportName: 'qa-queue', defaultSort: 'submitted',
    search: (r) => `${r.code} ${r.title} ${projectName(db, r.projectId)} ${userName(db, r.assigneeId)}`,
    filters: [
      { key: 'project', label: 'Project', options: Array.from(new Set(queue.map((t) => t.projectId))).map((id) => [id, projectName(db, id)] as [string, string]), get: (r) => r.projectId },
      { key: 'team', label: 'Team', options: Array.from(new Set(queue.map((t) => t.team))), get: (r) => r.team },
      { key: 'round', label: 'Submission', options: [['first', 'First submission'], ['resub', 'Resubmission']], get: (r) => (r.reworkCount ? 'resub' : 'first') },
    ],
    cols: [
      { key: 'code', label: 'Task', render: (r) => html`<span class="mono">${r.code}</span> <span class="strong">${r.title}</span>`, sort: (r) => r.code },
      { key: 'project', label: 'Project', render: (r) => projectName(db, r.projectId), sort: (r) => projectName(db, r.projectId) },
      { key: 'assignee', label: 'Submitted by', render: (r) => who(db, r.assigneeId), sort: (r) => userName(db, r.assigneeId) },
      { key: 'qty', label: 'Qty', align: 'right', render: (r) => r.quantity, sort: (r) => r.quantity },
      { key: 'ev', label: 'Evidence', render: (r) => { const e = evidenceSatisfied(r); return html`${r.evidence.length} item(s) ${e.ok ? '' : badge('Incomplete', 'red', e.message)}`; }, sort: (r) => r.evidence.length },
      { key: 'ai', label: 'AI score', align: 'center', render: (r) => { const c = latestAiCheck(db, r.id); return c ? badge(`${c.score}`, c.score >= 85 ? 'green' : c.score >= 65 ? 'amber' : 'red', c.verdict) : html`<span class="muted small">—</span>`; }, sort: (r) => latestAiCheck(db, r.id)?.score ?? -1, csv: (r) => String(latestAiCheck(db, r.id)?.score ?? '') },
      { key: 'round', label: 'Round', render: (r) => (r.reworkCount ? badge(`Resubmission ${r.reworkCount}`, 'orange') : badge('First', 'gray')), sort: (r) => r.reworkCount },
      { key: 'submitted', label: 'Waiting', render: (r) => html`<span title="${fmtDateTime(r.submittedAt)}">${timeAgo(r.submittedAt || '')}</span>`, sort: (r) => r.submittedAt || '', csv: (r) => r.submittedAt || '' },
      { key: 'due', label: 'Due', render: (r) => html`<span class="${r.dueDate < t0 ? 'text-red' : ''}">${r.dueDate}</span>`, sort: (r) => r.dueDate },
      { key: 'act', label: '', render: (r) => (canReview ? html`<button class="btn btn-sm btn-primary" data-act="qa.review" data-id="${r.id}">Review</button>` : html`<a class="btn btn-sm" href="#/tasks/${r.id}">Open</a>`) },
    ],
  }), { pad: false });
}

function historyTable(ctx: Ctx, reviews: QAReview[], id: string, compact = false): Raw {
  const { db } = ctx;
  const taskOf = (r: QAReview) => db.tasks.find((t) => t.id === r.taskId);
  return dataTable({
    id, rows: reviews, rowKey: (r) => r.id, rowHref: (r) => `#/tasks/${r.taskId}`, exportName: 'qa-history', defaultSort: 'at', defaultDir: -1, compact,
    search: (r) => `${taskOf(r)?.code} ${taskOf(r)?.title} ${r.comments} ${userName(db, r.reviewerId)}`,
    filters: [
      { key: 'decision', label: 'Decision', options: ['Approved', 'Rework Required', 'Rejected'], get: (r) => r.decision },
      ...(compact ? [] : [{ key: 'project', label: 'Project', options: Array.from(new Set(reviews.map((r) => r.projectId))).map((x) => [x, projectName(db, x)] as [string, string]), get: (r: QAReview) => r.projectId }]),
      { key: 'reviewer', label: 'Reviewer', options: Array.from(new Set(reviews.map((r) => r.reviewerId))).map((x) => [x, userName(db, x)] as [string, string]), get: (r) => r.reviewerId },
    ],
    cols: [
      { key: 'task', label: 'Task', render: (r) => html`<span class="mono">${taskOf(r)?.code}</span> ${taskOf(r)?.title}`, sort: (r) => taskOf(r)?.code || '' },
      ...(compact ? [] : [{ key: 'project', label: 'Project', render: (r: QAReview) => projectName(db, r.projectId), sort: (r: QAReview) => projectName(db, r.projectId) }]),
      { key: 'decision', label: 'Decision', render: (r) => badge(r.decision), sort: (r) => r.decision },
      { key: 'round', label: 'Round', align: 'center', render: (r) => r.round, sort: (r) => r.round },
      { key: 'reviewer', label: 'Reviewer', render: (r) => who(db, r.reviewerId), sort: (r) => userName(db, r.reviewerId) },
      { key: 'comments', label: 'Comments', render: (r) => html`<span class="small">${r.comments || '—'}</span>${r.selfApprovalException ? html` ${badge('Self-review exception', 'amber', r.selfApprovalException)}` : ''}`, sort: (r) => r.comments },
      { key: 'turn', label: 'Turnaround', align: 'right', render: (r) => `${Math.max(0, Math.round((new Date(r.reviewedAt).getTime() - new Date(r.submittedAt).getTime()) / 3600000))} h`, sort: (r) => new Date(r.reviewedAt).getTime() - new Date(r.submittedAt).getTime() },
      { key: 'at', label: 'Reviewed', render: (r) => fmtDateTime(r.reviewedAt), sort: (r) => r.reviewedAt },
    ],
  });
}

/** QA tab inside a project workspace. */
export function qaHistorySection(ctx: Ctx, projectId: ID): Raw {
  const { db, me } = ctx;
  const pending = tasksFor(db, me).filter((t) => t.projectId === projectId && t.status === 'Submitted for QA');
  const reviews = db.qaReviews.filter((r) => r.projectId === projectId);
  const st = qaStats({ ...db, qaReviews: reviews });
  const canReview = can(me, 'approve', 'qa');
  return html`<div class="kpi-grid kpi-4">${kpi('Pending QA', pending.length, { icon: 'shield', tone: 'violet' })}${kpi('Approved', st.approved, { icon: 'check', tone: 'green' })}${kpi('Returned', st.rework + st.rejected, { icon: 'refresh', tone: 'amber' })}${kpi('Approval rate', `${st.approvalRate}%`, { icon: 'trending', tone: 'blue' })}</div>
    ${pending.length ? card('Awaiting review', html`<div class="list">${pending.map((t) => html`<div class="list-row"><span class="mono small">${t.code}</span><span class="list-main">${t.title}<span class="muted small block">${userName(db, t.assigneeId)} · ${t.evidence.length} evidence item(s) · waiting ${timeAgo(t.submittedAt || '')}</span></span>${canReview ? html`<button class="btn btn-sm btn-primary" data-act="qa.review" data-id="${t.id}">Review</button>` : html`<a class="btn btn-sm" href="#/tasks/${t.id}">Open</a>`}</div>`)}</div>`, { pad: false }) : ''}
    ${card('Review history', historyTable(ctx, reviews, 'qa-proj-' + projectId, true), { pad: false })}`;
}

// ---------------- Review dialog ----------------
export function openReview(taskId: ID) {
  openModal(() => reviewModal(taskId), 'lg');
}

function reviewModal(taskId: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const t = db.tasks.find((x) => x.id === taskId);
  if (!t || t.status !== 'Submitted for QA') return modalShell('Review', alertBox('info', 'This task is no longer waiting for QA.'), html`<button class="btn" data-act="modal.close">Close</button>`);
  const p = db.projects.find((x) => x.id === t.projectId)!;
  const src = t.source.kind === 'deliverable' ? db.deliverables.find((d) => d.id === t.source.id) : null;
  const bl = t.source.kind === 'backlog' ? db.backlog.find((b) => b.id === t.source.id) : null;
  const criteria = src?.completionCriteria || (bl ? `Same as original ${fmtMonth(bl.originalMonth)} deliverable "${bl.deliverableName}"` : 'Work matches the task description');
  const prev = db.qaReviews.filter((r) => r.taskId === t.id).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
  const self = t.assigneeId === me.id;
  const ev = evidenceSatisfied(t);
  const room = src ? deliverableStats(db, src) : null;
  const ai = latestAiCheck(db, t.id);
  const pre = ui.view['qa-prefill'] as { taskId: string; text: string } | undefined;
  const prefill = pre && pre.taskId === t.id ? pre.text : '';
  const aiTone = ai ? (ai.score >= 85 ? 'green' : ai.score >= 65 ? 'amber' : 'red') : 'gray';
  return modalShell(`Review ${t.code}`, html`<form id="qa-form" data-submit="qa.submit" data-id="${t.id}" novalidate>
    <div class="review-head">${projectChip(p)}<span>${t.title}</span><span class="muted small">Qty ${t.quantity} · ${t.deliverableType} · submitted by ${userName(db, t.assigneeId)} ${timeAgo(t.submittedAt || '')}</span></div>
    ${self ? (db.settings.allowSelfApproval ? alertBox('warning', html`You are reviewing your own work. This is only permitted under the documented exception: <em>${db.settings.selfApprovalPolicy}</em>`) : alertBox('error', 'You submitted this task, so you cannot review it. Another QA reviewer must record the decision.')) : ''}
    ${room && room.approved + t.quantity > room.planned ? alertBox('error', `Approving would exceed the planned ${room.planned} for "${src!.name}" (already ${room.approved} approved).`) : ''}
    <div class="grid-2">
      <div><h4 class="sub-title">Completion criteria</h4><p class="small">${criteria}</p>
        <h4 class="sub-title">Evidence (${t.evidence.length}) · required: ${t.evidenceRequirement}</h4>
        ${ev.ok ? '' : alertBox('warning', ev.message)}
        <div class="list bordered">${t.evidence.map((e) => html`<div class="list-row">${icon(e.kind === 'file' ? 'paperclip' : 'external', 14)}<span class="list-main"><button type="button" class="link-btn" data-act="qa.openEv" data-task="${t.id}" data-id="${e.id}">${e.label || e.fileName || e.url}</button><span class="muted small block">${e.kind === 'file' ? `${e.fileName} · ${fmtSize(e.fileSize)}` : e.url}</span></span></div>`)}</div>
        ${t.description ? html`<h4 class="sub-title">Task notes</h4><p class="small">${t.description}</p>` : ''}
        <h4 class="sub-title">AI QA Gate</h4>
        <div class="aiqa-modal-box">${ai ? html`<span class="aiqa-mini aiqa-${aiTone}">${ai.score}</span><span class="list-main small">${badge(ai.verdict, aiTone)} <span class="muted">${ai.issueCount} issue(s), ${ai.highIssues} high · ${timeAgo(ai.createdAt)}</span><span class="block">${ai.summary}</span></span>` : html`<span class="muted small list-main">No AI check yet. Paste the post into the AI QA Gate to score it against the brief and brand rules.</span>`}
          <button type="button" class="btn btn-sm" data-act="qa.aiGate" data-id="${t.id}">${icon('shield', 14)} ${ai ? 'View AI report' : 'Run AI check'}</button></div>
      </div>
      <div>${prev.length ? html`<h4 class="sub-title">Previous reviews</h4><div class="timeline compact">${prev.map((r) => html`<div class="tl-item"><div class="tl-dot tl-orange"></div><div>${badge(r.decision)} <span class="muted small">Round ${r.round} · ${userName(db, r.reviewerId)} · ${fmtDateTime(r.reviewedAt)}</span><div class="small">${r.comments}</div></div></div>`)}</div>` : html`<p class="muted small">First submission — no previous reviews.</p>`}
        <div class="field" data-field="criteriaMet" style="margin-top:12px">${checkbox('criteriaMet', 'Completion criteria are met and the evidence is valid', false)}</div>
        <div class="field" data-field="comments"><label for="qa-comments">Review comments</label><textarea id="qa-comments" name="comments" rows="4" placeholder="Required when returning work. Be specific so the assignee can fix it.">${prefill}</textarea>${prefill ? html`<div class="hint">Pre-filled from the AI QA Gate. Edit before you send.</div>` : ''}</div>
        ${self && db.settings.allowSelfApproval ? html`<div class="field" data-field="exceptionReason"><label for="qa-ex">Exception reason<span class="req">*</span></label><textarea id="qa-ex" name="exceptionReason" rows="2" placeholder="Why no other reviewer is available (min. 10 characters)"></textarea></div>` : ''}
        <input type="hidden" name="decision" value="">
      </div>
    </div>${formError()}</form>`,
    html`<a class="btn btn-ghost" href="#/tasks/${t.id}" data-act="modal.close">Open task</a><span class="toolbar-spacer"></span>
      <button class="btn btn-danger-outline" data-act="qa.decide" data-value="Rejected">${icon('x', 14)} Reject</button>
      <button class="btn" data-act="qa.decide" data-value="Rework Required">${icon('refresh', 14)} Request rework</button>
      <button class="btn btn-primary" data-act="qa.decide" data-value="Approved">${icon('check', 14)} Approve</button>`, `Round ${prev.length + 1} · due ${t.dueDate}${t.dueDate < today() ? ` (${daysBetween(t.dueDate, today())} days overdue)` : ''}`);
}

actions({
  'qa.tab': (el) => setView('qa-tab', el.dataset.value),
  'qa.aiGate': (el) => {
    closeModal();
    if (!location.hash.startsWith('#/qa')) location.hash = '#/qa';
    openGateForTask(el.dataset.id!);
  },
  'qa.review': (el) => openReview(el.dataset.id!),
  'qa.openEv': (el) => {
    const t = getDb().tasks.find((x) => x.id === el.dataset.task)!;
    const e = t.evidence.find((x) => x.id === el.dataset.id)!;
    if (e.kind === 'file') void openStoredFile(e.id, e.fileName, toast);
    else window.open(e.url, '_blank', 'noopener,noreferrer');
  },
  'qa.decide': (el) => {
    const form = document.getElementById('qa-form') as HTMLFormElement;
    (form.querySelector('[name=decision]') as HTMLInputElement).value = el.dataset.value!;
    form.requestSubmit();
  },
  'qa.submit': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const decision = v.decision as 'Approved' | 'Rejected' | 'Rework Required';
    if (!decision) return;
    const t = getDb().tasks.find((x) => x.id === f.dataset.id)!;
    attempt(() => {
      S.reviewTask(currentUser()!.id, f.dataset.id!, decision, v.comments || '', !!v.criteriaMet, v.exceptionReason || '');
      delete ui.view['qa-prefill'];
      closeModal();
      toast(decision === 'Approved' ? `${t.code} approved — it now counts as completed.` : `${t.code} returned to ${userName(getDb(), t.assigneeId)} for rework.`, decision === 'Approved' ? 'success' : 'info');
    }, f);
  },
});
