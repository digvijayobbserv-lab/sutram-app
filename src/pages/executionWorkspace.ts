import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { computeCanonicalDelivery, isTaskVerified } from '../core/canonicalMetrics.ts';
import { accountApi } from '../data/authClient.ts';
import { fetchWorkspaceBundle, type WorkspaceBundle } from '../data/workspaceBundle.ts';
import { viewState, rerender } from '../app/core.ts';
import { askWorkspace } from '../core/operationalAnswers.ts';
import { renderWorkspaceAskSutram } from '../components/askSutramHelper.ts';
import { renderTeamsSmartDigestSettings } from '../components/TeamsSettingsPanel.ts';
import { DashboardHeader, dashboardSkeleton, formatStandardDate, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';
import type { Collection, OperationRow } from '../core/operations.ts';
import { resolveStage, stageLabel, stageTone } from '../core/workflowEngine.ts';
import type { QcFinding } from '../core/workflowEngine.ts';

type Row = Record<string, any>;

export const EXEC_NAV_GROUPS = [
  { heading: 'MY WORKSPACE', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'clients', label: 'Assigned Clients', icon: 'building' },
    { id: 'tasks', label: 'My Tasks', icon: 'checkSquare' },
    { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  ]},
  { heading: 'EXECUTION & QUALITY', items: [
    { id: 'deliverables', label: 'Deliverables', icon: 'layers' },
    { id: 'workflows', label: 'Workflows', icon: 'folder' },
    { id: 'quality', label: 'Quality Centre', icon: 'shield' },
    { id: 'documents', label: 'Documents', icon: 'file' },
    { id: 'performance', label: 'My Performance', icon: 'chart' },
  ]},
  { heading: 'AI INTELLIGENCE', items: [
    { id: 'ask', label: 'Ask Sutram', icon: 'sparkles' },
  ]},
] as const;

const fmtDate = (d?: string) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || '—';
  const dt = new Date(d.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const deliveryHealth = (expected: number, verified: number) => {
  if (!expected) return { label: 'Not Yet Due', tone: 'gray', score: null as number | null };
  const s = Math.round((verified / expected) * 100);
  if (s >= 100) return { label: 'Target Achieved', tone: 'green', score: s };
  if (s >= 80) return { label: 'On Track', tone: 'green', score: s };
  if (s >= 50) return { label: 'Needs Attention', tone: 'amber', score: s };
  return { label: 'Critical Risk', tone: 'red', score: s };
};

const isLeadRole = (role: string) => ['cod', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl'].includes(role);
const isReviewerRole = (role: string) => isLeadRole(role) || role === 'qa_exec';

async function loadExecutionWorkspace(agencyId: string, role: string) {
  try {
    const bundle = await fetchWorkspaceBundle(agencyId, { role: 'execution' });
    const activeProjects = (bundle.projects || []).filter((x) => x.status === 'active');
    const assignedClientIds = new Set(activeProjects.map((p) => p.client_id).filter(Boolean));
    const clients = (bundle.clients || []).filter((c) => !['Archived', 'Inactive'].includes(String(c.status || '')) && assignedClientIds.has(c.id));
    return {
      projects: activeProjects,
      clients,
      views: bundle.views,
      tasks: bundle.tasks.filter((t) => t.kind === 'task'),
      dependencies: bundle.tasks.filter((t) => t.kind === 'dependency'),
      evidence: bundle.evidence,
      qaDecisions: bundle.qaDecisions,
      reports: bundle.reports,
      bundle: bundle as WorkspaceBundle | null,
    };
  } catch {
    const repo = operationalRepository(agencyId);
    const review = isReviewerRole(role);
    async function read(table: Collection, kind?: string, mine = false) {
      const out: OperationRow[] = [];
      for (let offset = 0; ; offset += 500) {
        const batch = await repo.list(table, { offset, limit: 500, kind, mine });
        if (batch.some((r) => r.agency_id !== agencyId)) throw Error('Tenant mismatch');
        out.push(...batch);
        if (batch.length < 500) return out;
      }
    }
    const [projects, clientsRes, tasks, dependencies, evidence, qaDecisions, reports] = await Promise.all([
      read('projects').catch(() => []),
      accountApi<{ clients: Row[] }>(`/clients?agencyId=${agencyId}`).catch(() => ({ clients: [] })),
      read('work', 'task', !review).catch(() => []),
      read('work', 'dependency', false).catch(() => []),
      read('work', 'evidence', false).catch(() => []),
      read('work', 'qa', false).catch(() => []),
      read('work', 'report', false).catch(() => []),
    ]);
    const activeProjects = projects.filter((x) => x.status === 'active');
    const assignedClientIds = new Set(activeProjects.map((p) => p.client_id).filter(Boolean));
    const clients = (clientsRes.clients || []).filter((c) => !['Archived', 'Inactive'].includes(String(c.status || '')) && assignedClientIds.has(c.id));
    return { projects: activeProjects, clients, views: [] as Row[], tasks, dependencies, evidence, qaDecisions, reports, bundle: null as WorkspaceBundle | null };
  }
}

export function executionWorkspacePage(opts: {
  agencyId: string;
  agencyName: string;
  department: string;
  role: string;
  userId: string;
  userName: string;
  userEmail: string;
  basePath: string;
  pageTab: string;
  resource: any;
}): { page: Raw; title: string } {
  const { agencyId, agencyName, department, role, userId, userName, userEmail, basePath, pageTab, resource } = opts;
  const tab = pageTab || 'dashboard';
  const isLead = isLeadRole(role);
  const isReviewer = isReviewerRole(role);
  const key = `exec:${agencyId}:${userId}:workspace`;
  const state = viewState(key + ':ui', { clientId: '', scopeMode: isLead ? 'team' : 'mine', subTab: '', viewMode: 'list', question: '', aiStatus: '' });
  const res = resource(key, () => loadExecutionWorkspace(agencyId, role));

  if (res.status === 'loading' || !res.data) {
    return {
      title: `${agencyName} · Execution Workspace`,
      page: res.error ? html`<div class="page">${card('Execution Workspace', alertBox('error', 'Unable to load assigned execution workspace.'))}</div>` : dashboardSkeleton('Execution Workspace'),
    };
  }

  const { projects, clients, views, tasks, dependencies = [], evidence, qaDecisions, reports, bundle } = res.data as Awaited<ReturnType<typeof loadExecutionWorkspace>>;
  const selectedClient = clients.find((c) => c.id === state.clientId);
  const scopedProjects = selectedClient ? projects.filter((p) => p.client_id === selectedClient.id) : projects;
  const scopedPids = new Set(scopedProjects.map((p) => p.id));
  const scopedViews = views.filter((x) => scopedPids.has(x.project.id));
  const today = bundle?.today || scopedViews[0]?.view.today || new Date().toISOString().slice(0, 10);
  const tz = bundle?.timeZone || 'Asia/Kolkata';
  const execWsKey = `exec:${agencyId}`;
  const { range } = getResolvedWorkspaceRange(execWsKey, 'this_month', tz);
  const execHeader = (hTitle: string, hSub: string) => DashboardHeader({
    workspaceKey: execWsKey,
    agencyId,
    role: 'execution',
    title: hTitle,
    subtitle: `${hSub} · ${formatStandardDate(range.from)} – ${formatStandardDate(range.to)}`,
    askHref: `${basePath}/ask`,
    bundle,
    defaultPreset: 'this_month',
    showDateFilter: tab !== 'settings',
    onRefreshTrigger: () => { res.data = undefined; },
  });

  const rawTasks = tasks.filter((t) => scopedPids.has(t.project_id));
  const visibleTasks = state.scopeMode === 'mine' || !isLead ? rawTasks.filter((t) => t.assignee === userId || t.owner === userId) : rawTasks;
  const myTasks = rawTasks.filter((t) => t.assignee === userId || t.owner === userId);

  const clientOf = (pid: string) => {
    const p = projects.find((x) => x.id === pid);
    return clients.find((c) => c.id === p?.client_id)?.name || 'Assigned Client';
  };
  const projectOf = (pid: string) => projects.find((x) => x.id === pid)?.name || 'Project';

  const allDelivery: Row[] = scopedViews.flatMap((x) => (x.view.delivery || []).map((d: Row) => ({ ...d, projectName: x.project.name, projectId: x.project.id, clientName: clientOf(x.project.id) })));
  const depsFromWork = dependencies.filter((d) => scopedPids.has(d.project_id) && !isTaskVerified(d)).map((d) => ({ ...d, projectName: projectOf(d.project_id), projectId: d.project_id, clientName: clientOf(d.project_id) }));
  const depsFromViews = scopedViews.flatMap((x) => (x.view.work || []).filter((w: Row) => w.kind === 'dependency' && !isTaskVerified(w)).map((d: Row) => ({ ...d, projectName: x.project.name, projectId: x.project.id, clientName: clientOf(x.project.id) })));
  const allDeps: Row[] = depsFromWork.length ? depsFromWork : depsFromViews;

  const canonExec = computeCanonicalDelivery(visibleTasks, allDelivery, today);
  const dueToday = visibleTasks.filter((t) => t.due_on === today && t.state !== 'approved');
  const overdueTasks = visibleTasks.filter((t) => t.due_on && t.due_on < today && t.state !== 'approved');
  const inProgress = visibleTasks.filter((t) => t.state === 'open');
  const inReview = visibleTasks.filter((t) => t.state === 'complete');
  const revisions = visibleTasks.filter((t) => t.state === 'rework');
  const verifiedTasks = visibleTasks.filter((t) => t.state === 'approved');
  const dueToDate = canonExec.expectedToDate;
  const verifiedToDate = canonExec.verifiedToDate;
  const dh = deliveryHealth(dueToDate, verifiedToDate);
  const firstPassPct = verifiedTasks.length + revisions.length ? Math.round((verifiedTasks.length / (verifiedTasks.length + revisions.length)) * 100) : 100;

  const clientBar = html`<section class="card" style="margin-bottom:16px"><div class="card-body" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
    <form class="cx-filter" data-agency="${agencyId}" data-change="exec.selectClient" style="margin:0;align-items:center">
      <label style="display:flex;align-items:center;gap:8px"><span class="small muted">Client Context</span>
        <select name="clientId">
          <option value="">All Assigned Clients (${clients.length})</option>
          ${clients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}
        </select>
      </label>
    </form>
    <div class="page-actions">
      ${isLead ? html`
        <button class="btn btn-sm ${state.scopeMode === 'mine' ? 'btn-primary' : ''}" data-act="exec.scopeMode" data-agency="${agencyId}" data-user="${userId}" data-mode="mine">My Work</button>
        <button class="btn btn-sm ${state.scopeMode === 'team' ? 'btn-primary' : ''}" data-act="exec.scopeMode" data-agency="${agencyId}" data-user="${userId}" data-mode="team">Team Work</button>
      ` : ''}
      <button class="btn btn-sm" data-act="acct.refresh" data-prefix="${key}">Refresh</button>
    </div>
  </div></section>`;

  const statusBadge = (t: Row) => {
    const st = resolveStage(t);
    return badge(stageLabel(st), stageTone(st));
  };

  const priorityBadge = (t: Row) => t.state === 'rework' || (t.due_on && t.due_on <= today) ? badge('P1 · Critical', 'red')
    : t.due_on ? badge('P2 · High', 'amber') : badge('P3 · Standard', 'gray');

  // 1. DASHBOARD
  if (tab === 'dashboard') {
    const priorities = [...visibleTasks.filter((t) => t.state !== 'approved')]
      .sort((a, b) => (a.state === 'rework' ? -1 : 0) - (b.state === 'rework' ? -1 : 0) || (a.due_on || '9999').localeCompare(b.due_on || '9999'))
      .slice(0, 6);

    const copilot = html`<section class="card" style="background:#101010;color:#fff;border-color:#262626;margin-top:16px">
      <div class="card-head" style="border-bottom-color:#262626"><div><h3 style="color:#fff">Work smarter. Deliver better.</h3><span class="small" style="color:#a3a3a3">AI Execution Copilot · Daily priorities &amp; quality guidance</span></div><a class="btn btn-sm btn-primary" href="${basePath}/ask">Ask Sutram →</a></div>
      <div class="card-body"><div class="list">
        ${revisions.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${basePath}/quality"><span class="badge badge-red">Corrections Required</span><span class="list-main">${revisions.length} submission(s) returned with reviewer feedback.</span></a>` : ''}
        ${overdueTasks.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${basePath}/tasks"><span class="badge badge-red">Overdue Risk</span><span class="list-main">${overdueTasks.length} task(s) are past their due date. Prioritize evidence submission.</span></a>` : ''}
        ${allDeps.filter((d) => d.state !== 'approved').length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${basePath}/workflows"><span class="badge badge-amber">Dependency Blocker</span><span class="list-main">${allDeps.filter((d) => d.state !== 'approved').length} pending dependency item(s) affecting execution.</span></a>` : ''}
        ${!revisions.length && !overdueTasks.length ? html`<div class="list-row" style="border-color:#262626;color:#f5f5f5"><span class="badge badge-green">On Track</span><span class="list-main">You're up to date with today's execution priorities.</span></div>` : ''}
      </div></div>
    </section>`;

    return {
      title: `${agencyName} · Execution Dashboard`,
      page: html`<div class="page">
        ${execHeader(isLead ? 'Department Execution Overview' : 'Execution Workspace', `Daily priorities, strategy & proof of work · ${userName}`)}
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Assigned Clients</small><strong>${clients.length}</strong><span>${department || 'Execution'}</span></div>
          <div class="kpi-strip-item"><small>Active Tasks</small><strong>${inProgress.length + revisions.length}</strong><span>${inReview.length} in review</span></div>
          <div class="kpi-strip-item"><small>Due Today</small><strong>${dueToday.length}</strong><span>${fmtDate(today)}</span></div>
          <div class="kpi-strip-item"><small>Overdue Tasks</small><strong style="color:${overdueTasks.length ? 'var(--red)' : 'inherit'}">${overdueTasks.length}</strong><span>Immediate focus</span></div>
          <div class="kpi-strip-item"><small>Verified Deliverables</small><strong style="color:var(--green)">${verifiedTasks.length}</strong><span>Completed &amp; approved</span></div>
          <div class="kpi-strip-item"><small>First-Pass Quality</small><strong>${firstPassPct}%</strong><span>Approval rate</span></div>
        </div>
        ${card('My Execution Pipeline', html`<div class="kpi-strip" style="margin:0">
          <div class="kpi-strip-item"><small>To Do / In Progress</small><strong>${inProgress.length}</strong><span>Active execution</span></div>
          <div class="kpi-strip-item"><small>Corrections Required</small><strong style="color:${revisions.length ? 'var(--red)' : 'inherit'}">${revisions.length}</strong><span>Revision loop</span></div>
          <div class="kpi-strip-item"><small>In Review</small><strong>${inReview.length}</strong><span>Quality gate</span></div>
          <div class="kpi-strip-item"><small>Verified</small><strong style="color:var(--green)">${verifiedTasks.length}</strong><span>Approved delivery</span></div>
          <div class="kpi-strip-item"><small>Blocked</small><strong>${allDeps.filter((d) => d.state !== 'approved').length}</strong><span>Dependencies</span></div>
        </div>`)}
        <div class="grid-2" style="margin-top:16px">
          ${card('Focus on what matters today.', priorities.length ? html`<div class="list">${priorities.map((t) => html`<a class="list-row" href="${basePath}/tasks"><span class="list-main"><strong>${t.title}</strong><span class="muted small"> · ${clientOf(t.project_id)} · ${fmtDate(t.due_on)}</span></span>${priorityBadge(t)}</a>`)}</div>` : empty("You're up to date with today's assignments", 'No pending tasks due right now.'), { pad: false })}
          ${card('Blockers & Dependencies', allDeps.length ? html`<div class="list">${allDeps.slice(0, 5).map((d) => html`<div class="list-row"><span class="list-main"><strong>${d.title}</strong><span class="muted small"> · ${d.clientName}</span></span>${badge(d.state === 'approved' ? 'Resolved' : 'Action Required', d.state === 'approved' ? 'green' : 'amber')}</div>`)}</div>` : empty('No active blockers', 'All client and internal dependencies are clear.'), { pad: false })}
        </div>
        ${copilot}
      </div>`,
    };
  }

  // 2. ASSIGNED CLIENTS
  if (tab === 'clients') {
    return {
      title: `${agencyName} · Assigned Clients`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Assigned Clients</h1><p class="muted">Understand the clients, services and commitments you are responsible for.</p></div></div>
        ${clientBar}
        ${card('Client Scope & Deliverables (Non-Commercial)', clients.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th>Industry / Website</th><th>Active Projects</th><th>Deliverables</th></tr></thead>
          <tbody>${clients.map((c) => html`<tr><td class="strong">${c.name}</td><td class="small">${c.industry || '—'} · ${c.website || '—'}</td>
            <td>${projects.filter((p) => p.client_id === c.id).length}</td>
            <td>${allDelivery.filter((d) => d.clientName === c.name).length || rawTasks.filter((t) => clientOf(t.project_id) === c.name).length}</td></tr>`)}</tbody>
        </table></div>` : empty('No assigned clients yet'))}
      </div>`,
    };
  }

  // 3. PENDING SUBMISSIONS & EXECUTION TASKS
  if (tab === 'tasks') {
    const sub = state.subTab || 'pending';
    const svcFilter = (state as Record<string, any>).serviceFilter || 'all';
    const pendingList = visibleTasks.filter((t) => t.state !== 'approved' && resolveStage(t) !== 'released_to_client');
    const readyList = visibleTasks.filter((t) => resolveStage(t) === 'ready_for_execution');
    const baseList = sub === 'ready' ? readyList
      : sub === 'today' ? dueToday
      : sub === 'overdue' ? overdueTasks
      : sub === 'completed' ? verifiedTasks
      : sub === 'all' ? visibleTasks
      : pendingList;
    const filtered = svcFilter === 'all'
      ? baseList
      : baseList.filter((t) => String(t.details?.service || '').toLowerCase().includes(svcFilter));
    return {
      title: `${agencyName} · Pending Submissions`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Pending Submissions &amp; Execution</h1><p class="muted">Submit execution evidence, start work, or raise dependencies across Reddit, SEO, and GEO/AEO.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Pending</small><strong>${pendingList.length}</strong><span>Actionable</span></div>
          <div class="kpi-strip-item"><small>Ready for Execution</small><strong style="color:var(--blue)">${readyList.length}</strong><span>Client/AM approved</span></div>
          <div class="kpi-strip-item"><small>Due Today</small><strong>${dueToday.length}</strong><span>${fmtDate(today)}</span></div>
          <div class="kpi-strip-item"><small>Overdue</small><strong style="color:${overdueTasks.length ? 'var(--red)' : 'inherit'}">${overdueTasks.length}</strong><span>Needs attention</span></div>
          <div class="kpi-strip-item"><small>Completed</small><strong style="color:var(--green)">${verifiedTasks.length}</strong><span>Released</span></div>
        </div>
        <nav class="page-actions" style="margin-bottom:10px">
          ${[['pending', `Pending (${pendingList.length})`], ['ready', `Ready for Execution (${readyList.length})`], ['today', `Today (${dueToday.length})`], ['overdue', `Overdue (${overdueTasks.length})`], ['completed', `Completed (${verifiedTasks.length})`], ['all', `All (${visibleTasks.length})`]].map(([id, lbl]) =>
            html`<button class="btn btn-sm ${sub === id ? 'btn-primary' : ''}" data-act="exec.subTab" data-agency="${agencyId}" data-user="${userId}" data-sub="${id}">${lbl}</button>`)}
        </nav>
        <nav class="page-actions" style="margin-bottom:14px">
          ${[['all', 'All Services'], ['reddit', 'Reddit'], ['seo', 'SEO'], ['geo', 'GEO/AEO']].map(([sid, lbl]) =>
            html`<button class="btn btn-sm ${svcFilter === sid ? 'btn-primary' : ''}" data-act="exec.svcFilter" data-agency="${agencyId}" data-user="${userId}" data-svc="${sid}">${lbl}</button>`)}
        </nav>
        ${card('Pending Submissions', filtered.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client / Service</th><th>Requirement</th><th>Dependency</th><th>Due Date</th><th>Status</th><th>Action / Submit Evidence</th></tr></thead>
          <tbody>${filtered.slice(0, 60).map((t) => {
            const d = (t.details || {}) as Record<string, any>;
            const stg = resolveStage(t);
            const taskMode = String(d.task_mode || '').toLowerCase();
            const isStrategy = taskMode === 'strategy_prep' || (!taskMode && /strategy/i.test(t.title) && !d.strategy_submission);
            const isBriefTask = taskMode === 'content_brief' || (!taskMode && /brief/i.test(String(d.workflow_stage || '')) && !d.brief_submitted);
            const contentReq = d.content_required === true && !isBriefTask && !isStrategy;
            const canSubmitEvidence = !contentReq || ['ready_for_execution', 'execution_in_progress'].includes(stg);
            const btnLbl = isStrategy ? 'Prepare Strategy' : isBriefTask ? 'Create Content Brief' : canSubmitEvidence ? 'Submit Evidence' : 'Manage';
            return html`<tr>
              <td><span class="strong">${clientOf(t.project_id)}</span><span class="muted small block">${d.service || 'General'} · ${d.deliverable_type || 'Deliverable'}</span></td>
              <td class="strong">${t.title}${d.revision_reason ? html`<span class="muted small block" style="color:var(--red)">Feedback: ${d.revision_reason}</span>` : ''}</td>
              <td class="small">${isStrategy ? badge('Strategy Prep', 'blue') : isBriefTask ? badge('Brief Creation', 'amber') : contentReq ? badge(stg === 'ready_for_execution' ? 'Content Approved' : 'Content Required', stg === 'ready_for_execution' ? 'green' : 'amber') : badge('Execution-Only', 'gray')}</td>
              <td style="white-space:nowrap">${fmtDate(t.due_on)}</td>
              <td>${statusBadge(t)}</td>
              <td>${t.state !== 'approved' ? html`<details><summary class="btn btn-sm btn-primary" style="display:inline-flex;cursor:pointer">${btnLbl}</summary>
                <div style="margin-top:8px;min-width:300px;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--surface,#fff)">
                  ${['assigned', 'planned'].includes(stg) ? html`<button class="btn btn-sm" style="margin-bottom:8px" data-act="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-action="start_work">Start Work</button>` : ''}
                  ${isStrategy ? html`<form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-action="submit_strategy" class="workspace-form" style="margin:0">
                    <label>Relevant Communities<input name="communities" required placeholder="e.g., r/IndiaInvestments, r/CreditCardsIndia, r/PersonalFinanceIndia"></label>
                    <label>Topic &amp; Opportunity Mapping<input name="topic_mapping" required placeholder="High-intent investor queries & comparison gaps"></label>
                    <label>Audience Intent<input name="audience_intent" required placeholder="Salaried professionals comparing zero-fee instruments"></label>
                    <label>Recommended Content Formats<input name="recommended_formats" required placeholder="Educational breakdown threads, peer Q&amp;A comments"></label>
                    <label>Strategic Rationale<textarea name="strategic_rationale" rows="2" required placeholder="Why these communities & formats convert without self-promotion"></textarea></label>
                    <label>Quality &amp; Compliance Requirements<input name="compliance_requirements" required placeholder="SEBI/RBI compliant neutral framing; zero fabricated claims"></label>
                    <label>Strategy Attachment (optional)<input type="file" name="file" accept=".pdf,.doc,.docx"></label>
                    <button class="btn btn-sm btn-primary" type="submit">Submit Strategy for QC →</button>
                  </form>`
                  : isBriefTask ? html`<form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-action="submit_brief" class="workspace-form" style="margin:0">
                    <label>Topic<input name="topic" required value="${d.brief?.topic || t.title}"></label>
                    <label>Objective<input name="objective" required placeholder="Educate retail investors transparently"></label>
                    <label>Target Audience<input name="target_audience" required placeholder="Salaried professionals aged 24–40"></label>
                    <label>Recommended Community<input name="recommended_community" required placeholder="r/IndiaInvestments / r/PersonalFinanceIndia"></label>
                    <label>Search Intent<input name="search_intent" required placeholder="Informational + Comparison"></label>
                    <label>Word Count<input name="word_count" required value="${d.brief?.word_count || '300–450 words'}"></label>
                    <label>Key Discussion Points<textarea name="key_points" rows="2" required placeholder="Risk-adjusted comparisons, fee structure, disclosure rules"></textarea></label>
                    <label>Brand Guidelines<input name="brand_guidelines" required placeholder="Objective, zero jargon, RBI-safe phrasing"></label>
                    <label>Reference Links<input name="reference_links" placeholder="https://..."></label>
                    <label>Submission Deadline<input type="date" name="deadline" value="${String(t.due_on || today).slice(0, 10)}" required></label>
                    <button class="btn btn-sm btn-primary" type="submit">Submit Brief &amp; Activate Content Task →</button>
                  </form>`
                  : canSubmitEvidence ? html`<form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-action="submit_evidence" class="workspace-form" style="margin:0">
                    <label>Work Description / Findings<textarea name="work_description" rows="2" required placeholder="Summary of audit/execution completed"></textarea></label>
                    <label>Supporting / Publication URL<input name="publication_url" placeholder="https://... or internal ref"></label>
                    <label>Upload Audit / Spreadsheet / Screenshot<input type="file" name="file" accept=".pdf,.csv,.xlsx,.png,.jpg,.jpeg,.docx"></label>
                    <label>Performance Evidence &amp; Notes<input name="execution_notes" placeholder="Indexation, SERP/AI citation metrics or QC notes"></label>
                    <button class="btn btn-sm btn-primary" type="submit">Submit Evidence &amp; Run AI QC →</button>
                  </form>` : html`<p class="muted small">Waiting on Content / Approval pipeline (${stageLabel(stg)}).</p>`}
                </div>
              </details>` : badge('Released', 'green')}</td>
            </tr>`;
          })}</tbody>
        </table></div>` : empty('No matching requirements in this view'))}
      </div>`,
    };
  }

  // 4. CALENDAR
  if (tab === 'calendar') {
    const events = visibleTasks.filter((t) => t.due_on).sort((a, b) => a.due_on.localeCompare(b.due_on));
    return {
      title: `${agencyName} · Calendar`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Calendar</h1><p class="muted">Plan your work around deadlines, dependencies and delivery commitments.</p></div></div>
        ${clientBar}
        ${card('Deadlines & Milestones', events.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Due Date</th><th>Task</th><th>Client</th><th>Category</th></tr></thead><tbody>
          ${events.map((t) => html`<tr><td style="white-space:nowrap">${fmtDate(t.due_on)}</td><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td>
            <td>${t.due_on < today && t.state !== 'approved' ? badge('Overdue Item', 'red') : t.state === 'complete' ? badge('Review Deadline', 'amber') : badge('Execution Task', 'blue')}</td></tr>`)}
        </tbody></table></div>` : empty('No scheduled deadlines'))}
      </div>`,
    };
  }

  // 5. DELIVERABLES
  if (tab === 'deliverables') {
    return {
      title: `${agencyName} · Deliverables`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Deliverables</h1><p class="muted">Understand how your execution contributes to client commitments.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Expected to Date</small><strong>${dueToDate}</strong><span>As of ${fmtDate(today)}</span></div>
          <div class="kpi-strip-item"><small>Verified</small><strong style="color:var(--green)">${verifiedToDate}</strong><span>Approved delivery</span></div>
          <div class="kpi-strip-item"><small>Delivery Health</small><strong>${dh.score != null ? `${dh.score}%` : dh.label}</strong><span>${dh.label}</span></div>
          <div class="kpi-strip-item"><small>Revisions Required</small><strong style="color:${revisions.length ? 'var(--red)' : 'inherit'}">${revisions.length}</strong><span>Corrections needed</span></div>
        </div>
        ${card('Deliverable Tracker', allDelivery.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Deliverable</th><th>Client</th><th style="text-align:right">Qty</th><th>Due Date</th><th>Status</th></tr></thead><tbody>
          ${allDelivery.map((d) => html`<tr><td class="strong">${d.title}</td><td>${d.clientName}</td><td style="text-align:right">${d.quantity || 1}</td><td>${fmtDate(d.due)}</td><td>${d.verified ? badge('Verified', 'green') : d.due < today ? badge('Delayed', 'red') : badge('In Progress', 'blue')}</td></tr>`)}
        </tbody></table></div>` : empty('No deliverables scheduled yet'))}
      </div>`,
    };
  }

  // 6. WORKFLOWS
  if (tab === 'workflows') {
    const stages = [
      ['1. Planned', visibleTasks.filter((t) => t.state === 'open' && !t.due_on).length],
      ['2. In Execution', inProgress.length],
      ['3. Corrections Required', revisions.length],
      ['4. Quality Review', inReview.length],
      ['5. Verified Delivery', verifiedTasks.length],
    ];
    return {
      title: `${agencyName} · Workflows`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Workflows</h1><p class="muted">Follow a clear execution process from task assignment to verified delivery.</p></div></div>
        ${clientBar}
        ${card('Execution Stages', html`<div class="kpi-strip">${stages.map(([lbl, cnt]) => html`<div class="kpi-strip-item"><small>${lbl}</small><strong>${cnt}</strong></div>`)}</div>`)}
        ${card('Active Workflow Tasks', visibleTasks.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Task</th><th>Client</th><th>Due Date</th><th>Stage</th></tr></thead><tbody>
          ${visibleTasks.map((t) => html`<tr><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${fmtDate(t.due_on)}</td><td>${statusBadge(t)}</td></tr>`)}
        </tbody></table></div>` : empty('No workflow tasks assigned'))}
      </div>`,
    };
  }

  // 7. QUALITY CENTRE
  if (tab === 'quality') {
    const qcContentQueue = visibleTasks.filter((t) => resolveStage(t) === 'awaiting_exec_qc');
    const qcEvidenceQueue = visibleTasks.filter((t) => resolveStage(t) === 'awaiting_final_qc');
    const totalQueue = qcContentQueue.length + qcEvidenceQueue.length;
    const sub = state.subTab || (totalQueue ? 'review' : 'mine');
    return {
      title: `${agencyName} · Quality Centre`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Execution Quality Centre</h1><p class="muted">Review submitted content &amp; final execution evidence before Account Manager approval.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Content QC Queue</small><strong style="color:var(--amber)">${qcContentQueue.length}</strong><span>Awaiting Execution QC</span></div>
          <div class="kpi-strip-item"><small>Final Evidence QC</small><strong style="color:var(--blue)">${qcEvidenceQueue.length}</strong><span>Awaiting Verification</span></div>
          <div class="kpi-strip-item"><small>Corrections Required</small><strong style="color:${revisions.length ? 'var(--red)' : 'inherit'}">${revisions.length}</strong><span>Returned to writer</span></div>
          <div class="kpi-strip-item"><small>Verified</small><strong style="color:var(--green)">${verifiedTasks.length}</strong><span>Released</span></div>
        </div>
        <nav class="page-actions" style="margin-bottom:14px">
          <button class="btn btn-sm ${sub === 'review' ? 'btn-primary' : ''}" data-act="exec.subTab" data-agency="${agencyId}" data-user="${userId}" data-sub="review">Review Queue (${totalQueue})</button>
          <button class="btn btn-sm ${sub === 'mine' ? 'btn-primary' : ''}" data-act="exec.subTab" data-agency="${agencyId}" data-user="${userId}" data-sub="mine">All Submissions</button>
        </nav>
        ${sub === 'review' ? html`
          ${card(`Content Submissions Awaiting Execution QC (${qcContentQueue.length})`, qcContentQueue.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client / Service</th><th>Requirement &amp; Draft</th><th>AI QC</th><th>Reviewer Decision</th></tr></thead><tbody>
            ${qcContentQueue.map((t) => {
              const d = (t.details || {}) as Record<string, any>;
              const ai = d.ai_qc as QcFinding | undefined;
              return html`<tr>
                <td><span class="strong">${clientOf(t.project_id)}</span><span class="muted small block">${d.service || 'Service'} · v${d.current_version || 1}</span></td>
                <td><span class="strong">${t.title}</span><span class="muted small block">${String(d.submitted_content || '').slice(0, 160)}…</span></td>
                <td class="small">${ai ? html`${badge(`${(ai.passed || []).length} Pass`, 'green')} ${(ai.failed || []).length ? badge(`${ai.failed.length} Fix`, 'red') : ''}` : badge('Manual QC', 'gray')}</td>
                <td><form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" class="page-actions" style="margin:0;flex-wrap:wrap;gap:4px">
                  <input name="comment" placeholder="QC feedback / revision notes" style="min-width:160px">
                  <button class="btn btn-sm btn-primary" type="submit" name="action" value="exec_qc_approve">Approve QC → AM</button>
                  <button class="btn btn-sm" type="submit" name="action" value="exec_qc_rework">Request Revision</button>
                  <button class="btn btn-sm" type="submit" name="action" value="exec_qc_rework" onclick="const inp=this.form.querySelector('input[name=comment]');if(!inp.value.trim())inp.value='Rejected in Quality Centre: missing brief requirements.';">Reject</button>
                </form></td>
              </tr>`;
            })}
          </tbody></table></div>` : empty('No content submissions awaiting Execution QC'))}
          ${card(`Execution Evidence Awaiting Final Verification (${qcEvidenceQueue.length})`, qcEvidenceQueue.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client / Service</th><th>Deliverable &amp; Evidence</th><th>Submitted</th><th>Verification Decision</th></tr></thead><tbody>
            ${qcEvidenceQueue.map((t) => {
              const d = (t.details || {}) as Record<string, any>;
              const ev = (d.evidence || {}) as Record<string, any>;
              const lv = d.link_verification as Record<string, any> | undefined;
              const pubUrl = String(ev.publication_url || '');
              const lvBadge = lv?.verification_status === 'live'
                ? badge('Live Verified', 'green')
                : lv?.verification_status === 'removed'
                  ? badge('Removed / Broken', 'red')
                  : lv?.verification_status === 'unable_to_verify'
                    ? badge('Unable to Verify', 'amber')
                    : '';
              return html`<tr>
                <td><span class="strong">${clientOf(t.project_id)}</span><span class="muted small block">${d.service || 'Service'}</span></td>
                <td><span class="strong">${t.title}</span><span class="muted small block">${ev.work_description || ev.execution_notes || 'Evidence attached'} ${pubUrl ? `· ${pubUrl}` : ''}</span>
                  ${pubUrl ? html`<div class="page-actions" style="margin-top:6px">
                    <button type="button" class="btn btn-sm" data-act="exec.verifyLiveUrl" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-url="${pubUrl}">Verify Live URL</button>
                    ${lvBadge}
                    ${lv?.verification_status === 'removed' ? html`<button type="button" class="btn btn-sm" data-act="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-action="reject_evidence" data-comment="Auto-flagged: Submitted publication URL returned Removed / Broken.">Flag for Re-Execution</button>` : ''}
                  </div>` : ''}
                </td>
                <td class="small">${ev.submitted_by || 'Execution'} · ${fmtDate(String(ev.executed_on || '').slice(0, 10))}</td>
                <td><form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" class="page-actions" style="margin:0;flex-wrap:wrap;gap:4px">
                  <input name="comment" placeholder="Verification / rejection notes" style="min-width:150px">
                  <button class="btn btn-sm btn-primary" type="submit" name="action" value="verify_evidence">Approve → AM Release</button>
                  <button class="btn btn-sm" type="submit" name="action" value="reject_evidence">Request Revision</button>
                  <button class="btn btn-sm" type="submit" name="action" value="reject_evidence" onclick="const inp=this.form.querySelector('input[name=comment]');if(!inp.value.trim())inp.value='Rejected: incomplete or unverified audit evidence.';">Reject</button>
                </form></td>
              </tr>`;
            })}
          </tbody></table></div>` : empty('No execution evidence awaiting final verification'))}
        ` : card('All Submissions & Status', visibleTasks.filter((t) => resolveStage(t) !== 'assigned').length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Requirement</th><th>Client</th><th>Stage</th><th>Reviewer Notes</th></tr></thead><tbody>
          ${visibleTasks.filter((t) => resolveStage(t) !== 'assigned').slice(0, 40).map((t) => {
            const d = (t.details || {}) as Record<string, any>;
            return html`<tr><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${statusBadge(t)} ${d.qc_auto_advanced ? html`<button type="button" class="badge badge-green" style="border:0;cursor:pointer;margin-left:4px" data-act="workflow.openQcReport" data-agency="${agencyId}" data-id="${t.id}">Auto-Verified by AI · ${d.qc_score || 90}%</button>` : ''}</td><td class="small">${String(d.revision_reason || d.human_qc?.notes || '—')}</td></tr>`;
          })}
        </tbody></table></div>` : empty('No submissions yet'))}
      </div>`,
    };
  }

  // 8. DOCUMENTS (Non-commercial only)
  if (tab === 'documents') {
    const docs = [
      ...reports.filter((r) => scopedPids.has(r.project_id)).map((r) => ({ name: r.title, client: clientOf(r.project_id), cat: 'Performance Reports', date: r.period_start })),
      ...evidence.filter((e) => scopedPids.has(e.project_id)).map((e) => ({ name: e.title, client: clientOf(e.project_id), cat: 'Execution Evidence', date: e.created_at?.slice(0, 10) })),
    ];
    return {
      title: `${agencyName} · Documents`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Documents</h1><p class="muted">Access briefs, approved strategies, evidence and reports for your assigned work.</p></div></div>
        ${clientBar}
        ${card('Execution Document Library', docs.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Document</th><th>Client</th><th>Category</th><th>Updated On</th></tr></thead><tbody>
          ${docs.map((d) => html`<tr><td class="strong">${d.name}</td><td>${d.client}</td><td>${badge(d.cat, 'gray')}</td><td>${fmtDate(d.date)}</td></tr>`)}
        </tbody></table></div>` : empty('No documents available yet'))}
      </div>`,
    };
  }

  // 9. MY PERFORMANCE / TEAM PERFORMANCE
  if (tab === 'performance') {
    const onTime = verifiedTasks.filter((t) => !t.due_on || (t.updated_at && t.updated_at.slice(0, 10) <= t.due_on)).length;
    const onTimePct = verifiedTasks.length ? Math.round((onTime / verifiedTasks.length) * 100) : 100;
    return {
      title: `${agencyName} · ${isLead ? 'Team Performance' : 'My Performance'}`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">${isLead ? 'Team Performance' : 'My Performance'}</h1><p class="muted">Understand execution contribution, quality consistency and delivery blockers.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Assigned Tasks</small><strong>${visibleTasks.length}</strong><span>In view</span></div>
          <div class="kpi-strip-item"><small>Verified Delivery</small><strong style="color:var(--green)">${verifiedTasks.length}</strong><span>Completed &amp; approved</span></div>
          <div class="kpi-strip-item"><small>On-Time Completion</small><strong>${onTimePct}%</strong><span>Within due date</span></div>
          <div class="kpi-strip-item"><small>First-Pass Quality</small><strong>${firstPassPct}%</strong><span>Approved without rework</span></div>
          <div class="kpi-strip-item"><small>External Blockers</small><strong>${allDeps.filter((d) => d.state !== 'approved').length}</strong><span>Client / external dependencies</span></div>
        </div>
        ${card('Dependency & Blocker Attribution', html`<p class="muted small">Client-side dependencies and external approvals are tracked separately from internal execution delays.</p>`)}
      </div>`,
    };
  }

  // 10. ASK SUTRAM
  if (tab === 'ask') {
    const v = scopedViews[0]?.view;
    return {
      title: `${agencyName} · Ask Sutram`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">How can I help you execute better today?</h1><p class="muted">Permission-controlled execution intelligence for your assigned clients and tasks.</p></div></div>
        ${clientBar}
        ${renderWorkspaceAskSutram({
          workspaceKey: `exec:${agencyId}`,
          role: 'execution',
          agencyId,
          userName: userName || 'Execution Team',
          greetingSummary: `Track pending submissions, content dependencies, QC queue, and due dates across your assigned deliverables.`,
          suggestedPrompts: [
            'What do I need to submit today?',
            'What work is pending for Vardaan FinTech?',
            'Which tasks are blocked by content?',
            'Which of my tasks are overdue?',
          ],
          context: {
            clients: clients.map((c) => c.name),
            pendingTasksCount: allTasks.filter((t) => t.state !== 'approved').length,
            reportingPeriod: range,
          },
          fallbackFn: (q) => (v ? askWorkspace(v, q) : ''),
          navFn: (q) => {
            const ql = q.toLowerCase();
            const links: { label: string; href: string }[] = [];
            if (/submit|pending|vistara|task/.test(ql)) links.push({ label: 'Open Pending Submissions', href: `${base}/my-tasks` });
            if (/qc|quality/.test(ql)) links.push({ label: 'Open Quality Centre', href: `${base}/qa` });
            return links;
          },
        })}
      </div>`,
    };
  }

  // 11. SETTINGS
  return {
    title: `${agencyName} · Settings`,
    page: html`<div class="page">
      <div class="page-head"><div><h1 style="margin:0">Settings</h1><p class="muted">Manage your profile, preferences and workspace experience.</p></div></div>
      ${card('My Profile & Access Summary', html`<div class="table-wrap"><table class="data-table"><tbody>
        <tr><th scope="row">Name</th><td class="strong">${userName}</td></tr>
        <tr><th scope="row">Email</th><td>${userEmail}</td></tr>
        <tr><th scope="row">Agency</th><td>${agencyName}</td></tr>
        <tr><th scope="row">Department / Role</th><td>${department || 'Execution'} · ${badge(role, 'blue')}</td></tr>
        <tr><th scope="row">Assigned Clients</th><td>${clients.map((c) => c.name).join(', ') || 'None'}</td></tr>
      </tbody></table></div>`)}
      ${renderTeamsSmartDigestSettings({ agencyId, role: 'execution', userEmail })}
      ${card('Appearance & Security', html`<div class="page-actions">
        <button class="btn" data-act="acct.theme">Toggle Light / Dark Mode</button>
        <a class="btn" href="#/account">My Access</a>
        <button class="btn" data-act="acct.signout">Sign Out</button>
      </div>`)}
    </div>`,
  };
}
