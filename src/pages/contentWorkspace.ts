import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { fetchWorkspaceBundle, type WorkspaceBundle } from '../data/workspaceBundle.ts';
import { viewState, rerender } from '../app/core.ts';
import { askWorkspace } from '../core/operationalAnswers.ts';
import { renderWorkspaceAskSutram } from '../components/askSutramHelper.ts';
import { renderTeamsSmartDigestSettings } from '../components/TeamsSettingsPanel.ts';
import { DashboardHeader, dashboardSkeleton, formatStandardDate, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';
import type { Collection, OperationRow } from '../core/operations.ts';
import { resolveStage, stageLabel, stageTone } from '../core/workflowEngine.ts';
import type { QcFinding, ContentVersion } from '../core/workflowEngine.ts';

type Row = Record<string, any>;

export const CONTENT_NAV_GROUPS = [
  { heading: 'MY WORKSPACE', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'clients', label: 'Assigned Clients', icon: 'building' },
    { id: 'briefs', label: 'Content Briefs', icon: 'file' },
    { id: 'assignments', label: 'My Assignments', icon: 'checkSquare' },
    { id: 'calendar', label: 'Content Calendar', icon: 'calendar' },
  ]},
  { heading: 'CONTENT OPERATIONS', items: [
    { id: 'studio', label: 'Content Studio', icon: 'edit' },
    { id: 'pipeline', label: 'Content Pipeline', icon: 'layers' },
    { id: 'review', label: 'Editorial Review', icon: 'shield' },
    { id: 'library', label: 'Content Library', icon: 'folder' },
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

const isContentLead = (role: string) => ['content_tl', 'content_lead'].includes(role);
const isContentReviewer = (role: string) => isContentLead(role) || role === 'qa_exec';

async function loadContentWorkspace(agencyId: string, role: string) {
  try {
    const bundle = await fetchWorkspaceBundle(agencyId, { role: 'content' });
    const activeProjects = (bundle.projects || []).filter((x) => x.status === 'active');
    const assignedClientIds = new Set(activeProjects.map((p) => p.client_id).filter(Boolean));
    const clients = (bundle.clients || []).filter((c) => !['Archived', 'Inactive'].includes(String(c.status || '')) && assignedClientIds.has(c.id));
    return {
      projects: activeProjects,
      clients,
      views: bundle.views,
      tasks: bundle.tasks.filter((t) => t.kind === 'task'),
      evidence: bundle.evidence,
      qaDecisions: bundle.qaDecisions,
      bundle: bundle as WorkspaceBundle | null,
    };
  } catch {
    const repo = operationalRepository(agencyId);
    const review = isContentReviewer(role);
    async function read(table: Collection, kind?: string, mine = false) {
      const out: OperationRow[] = [];
      for (let offset = 0; ; offset += 500) {
        const batch = await repo.list(table, { offset, limit: 500, kind, mine });
        if (batch.some((r) => r.agency_id !== agencyId)) throw Error('Tenant mismatch');
        out.push(...batch);
        if (batch.length < 500) return out;
      }
    }
    const [projects, clientsRes, tasks, evidence, qaDecisions] = await Promise.all([
      read('projects').catch(() => []),
      accountApi<{ clients: Row[] }>(`/clients?agencyId=${agencyId}`).catch(() => ({ clients: [] })),
      read('work', 'task', !review).catch(() => []),
      read('work', 'evidence', false).catch(() => []),
      read('work', 'qa', false).catch(() => []),
    ]);
    const activeProjects = projects.filter((x) => x.status === 'active');
    const assignedClientIds = new Set(activeProjects.map((p) => p.client_id).filter(Boolean));
    const clients = (clientsRes.clients || []).filter((c) => !['Archived', 'Inactive'].includes(String(c.status || '')) && assignedClientIds.has(c.id));
    return { projects: activeProjects, clients, views: [] as Row[], tasks, evidence, qaDecisions, bundle: null as WorkspaceBundle | null };
  }
}

export function contentWorkspacePage(opts: {
  agencyId: string;
  agencyName: string;
  department: string;
  role: string;
  userId: string;
  userName: string;
  userEmail: string;
  pageTab: string;
  resource: any;
}): { page: Raw; title: string } {
  const { agencyId, agencyName, department, role, userId, userName, userEmail, pageTab, resource } = opts;
  const tab = pageTab || 'dashboard';
  const isLead = isContentLead(role);
  const isReviewer = isContentReviewer(role);
  const key = `content:${agencyId}:${userId}:workspace`;
  const state = viewState(key + ':ui', {
    clientId: '', subTab: '', viewMode: 'list', briefTemplate: 'reddit',
    studioTaskId: '', studioTitle: '', studioBody: '', studioPanelLeft: true, studioPanelRight: true,
    question: '', checkMsg: '',
  });
  const res = resource(key, () => loadContentWorkspace(agencyId, role));
  const base = `#/agency/${agencyId}/content`;

  if (res.status === 'loading' || !res.data) {
    return {
      title: `${agencyName} · Content Workspace`,
      page: res.error ? html`<div class="page">${card('Content Workspace', alertBox('error', 'Unable to load content workspace.'))}</div>` : dashboardSkeleton('Content Production Workspace'),
    };
  }

  const { projects, clients, views, tasks, evidence, qaDecisions, bundle } = res.data as Awaited<ReturnType<typeof loadContentWorkspace>>;
  const selectedClient = clients.find((c) => c.id === state.clientId);
  const scopedProjects = selectedClient ? projects.filter((p) => p.client_id === selectedClient.id) : projects;
  const scopedPids = new Set(scopedProjects.map((p) => p.id));
  const scopedViews = views.filter((x) => scopedPids.has(x.project.id));
  const today = bundle?.today || scopedViews[0]?.view.today || new Date().toISOString().slice(0, 10);
  const tz = bundle?.timeZone || 'Asia/Kolkata';
  const contentWsKey = `content:${agencyId}`;
  const { range } = getResolvedWorkspaceRange(contentWsKey, 'this_month', tz);
  const contentHeader = (hTitle: string, hSub: string) => DashboardHeader({
    workspaceKey: contentWsKey,
    agencyId,
    role: 'content',
    title: hTitle,
    subtitle: `${hSub} · ${formatStandardDate(range.from)} – ${formatStandardDate(range.to)}`,
    askHref: `${base}/ask`,
    bundle,
    defaultPreset: 'this_month',
    showDateFilter: tab !== 'settings',
    onRefreshTrigger: () => { res.data = undefined; },
  });

  const clientOf = (pid: string) => {
    const p = projects.find((x) => x.id === pid);
    return clients.find((c) => c.id === p?.client_id)?.name || 'Client';
  };
  const projectOf = (pid: string) => projects.find((x) => x.id === pid)?.name || 'Project';

  const scopedTasks = tasks.filter((t) => scopedPids.has(t.project_id) && t.details?.content_required !== false);
  const myAssignments = isLead ? scopedTasks : scopedTasks.filter((t) => !t.assignee || t.assignee === userId || t.owner === userId);
  const dueToday = myAssignments.filter((t) => t.due_on === today && t.state !== 'approved');
  const inProgress = myAssignments.filter((t) => ['assigned', 'in_progress', 'planned'].includes(resolveStage(t)));
  const pendingReview = myAssignments.filter((t) => ['awaiting_exec_qc', 'awaiting_editorial', 'content_submitted', 'awaiting_am_approval', 'awaiting_client_approval'].includes(resolveStage(t)));
  const revisions = myAssignments.filter((t) => ['revision_required', 'client_changes_requested'].includes(resolveStage(t)));
  const approved = myAssignments.filter((t) => t.state === 'approved' || ['ready_for_execution', 'released_to_client', 'completed'].includes(resolveStage(t)));
  const firstPass = approved.length + revisions.length ? Math.round((approved.length / (approved.length + revisions.length)) * 100) : 100;

  const clientBar = html`<section class="card" style="margin-bottom:16px"><div class="card-body" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
    <form class="cx-filter" data-agency="${agencyId}" data-change="content.selectClient" style="margin:0;align-items:center">
      <label style="display:flex;align-items:center;gap:8px"><span class="small muted">Client Context</span>
        <select name="clientId">
          <option value="">All Assigned Clients (${clients.length})</option>
          ${clients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}
        </select>
      </label>
    </form>
    <div class="page-actions">
      <a class="btn btn-sm btn-primary" href="${base}/studio">Open Content Studio</a>
      <button class="btn btn-sm" data-act="acct.refresh" data-prefix="${key}">Refresh</button>
    </div>
  </div></section>`;

  const statusBadge = (t: Row) => {
    const st = resolveStage(t);
    return badge(stageLabel(st), stageTone(st));
  };

  // 1. DASHBOARD
  if (tab === 'dashboard') {
    const priorities = myAssignments.filter((t) => t.state !== 'approved')
      .sort((a, b) => (a.state === 'rework' ? -1 : 0) - (b.state === 'rework' ? -1 : 0) || (a.due_on || '9999').localeCompare(b.due_on || '9999'))
      .slice(0, 6);

    const copilot = html`<section class="card" style="background:#101010;color:#fff;border-color:#262626;margin-top:16px">
      <div class="card-head" style="border-bottom-color:#262626"><div><h3 style="color:#fff">From strategy to content. From content to impact.</h3><span class="small" style="color:#a3a3a3">AI Content Copilot · Brief alignment &amp; priority guidance</span></div><a class="btn btn-sm btn-primary" href="${base}/ask">Ask Sutram →</a></div>
      <div class="card-body"><div class="list">
        ${revisions.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/review"><span class="badge badge-red">Corrections Required</span><span class="list-main">${revisions.length} content piece(s) have editorial feedback awaiting revision.</span></a>` : ''}
        ${dueToday.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/assignments"><span class="badge badge-amber">Due Today</span><span class="list-main">${dueToday.length} content assignment(s) are due today.</span></a>` : ''}
        ${!revisions.length && !dueToday.length ? html`<div class="list-row" style="border-color:#262626;color:#f5f5f5"><span class="badge badge-green">Ready</span><span class="list-main">You're up to date with your content assignments.</span></div>` : ''}
      </div></div>
    </section>`;

    return {
      title: `${agencyName} · Content Dashboard`,
      page: html`<div class="page">
        ${contentHeader('Content Production Hub', `Assigned briefs, editorial drafts & QA · ${userName}`)}
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Assigned Pieces</small><strong>${myAssignments.length}</strong><span>Active scope</span></div>
          <div class="kpi-strip-item"><small>Due Today</small><strong>${dueToday.length}</strong><span>${fmtDate(today)}</span></div>
          <div class="kpi-strip-item"><small>In Progress</small><strong>${inProgress.length}</strong><span>In production</span></div>
          <div class="kpi-strip-item"><small>Pending Review</small><strong>${pendingReview.length}</strong><span>Editorial queue</span></div>
          <div class="kpi-strip-item"><small>Revisions Required</small><strong style="color:${revisions.length ? 'var(--red)' : 'inherit'}">${revisions.length}</strong><span>Corrections needed</span></div>
          <div class="kpi-strip-item"><small>Approved Content</small><strong style="color:var(--green)">${approved.length}</strong><span>Ready for handover</span></div>
          <div class="kpi-strip-item"><small>First-Pass Approval</small><strong>${firstPass}%</strong><span>Editorial rate</span></div>
        </div>
        ${card('Content Production Pipeline', html`<div class="kpi-strip" style="margin:0">
          <div class="kpi-strip-item"><small>Assigned / Ready</small><strong>${inProgress.length}</strong><span>Ready for writing</span></div>
          <div class="kpi-strip-item"><small>Revisions Required</small><strong style="color:${revisions.length ? 'var(--red)' : 'inherit'}">${revisions.length}</strong><span>Returned by editor</span></div>
          <div class="kpi-strip-item"><small>Editorial Review</small><strong>${pendingReview.length}</strong><span>Awaiting approval</span></div>
          <div class="kpi-strip-item"><small>Approved Content</small><strong style="color:var(--green)">${approved.length}</strong><span>Ready for handover</span></div>
        </div>`)}
        <div class="grid-2" style="margin-top:16px">
          ${card('Priority Assignments', priorities.length ? html`<div class="list">${priorities.map((t) => html`<a class="list-row" href="${base}/studio"><span class="list-main"><strong>${t.title}</strong><span class="muted small"> · ${clientOf(t.project_id)} · ${fmtDate(t.due_on)}</span></span>${statusBadge(t)}</a>`)}</div>` : empty("You're up to date with your content assignments"), { pad: false })}
          ${card('Upcoming Deadlines', myAssignments.filter((t) => t.due_on >= today && t.state !== 'approved').length ? html`<div class="list">${myAssignments.filter((t) => t.due_on >= today && t.state !== 'approved').slice(0, 5).map((t) => html`<div class="list-row"><span class="mono small">${fmtDate(t.due_on)}</span><span class="list-main"><strong>${t.title}</strong><span class="muted small"> · ${clientOf(t.project_id)}</span></span>${badge('Due', 'amber')}</div>`)}</div>` : empty('No upcoming deadlines'), { pad: false })}
        </div>
        ${copilot}
      </div>`,
    };
  }

  // 2. ASSIGNED CLIENTS (Non-commercial Brand & Strategy only)
  if (tab === 'clients') {
    return {
      title: `${agencyName} · Assigned Clients`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Assigned Clients</h1><p class="muted">Understand the brands, audiences and strategies behind your content.</p></div></div>
        ${clientBar}
        ${card('Brand & Content Context (Non-Commercial)', clients.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th>Industry / Website</th><th>Active Projects</th><th>Content Assignments</th></tr></thead>
          <tbody>${clients.map((c) => html`<tr><td class="strong">${c.name}</td><td class="small">${c.industry || '—'} · ${c.website || '—'}</td>
            <td>${projects.filter((p) => p.client_id === c.id).length}</td>
            <td>${myAssignments.filter((t) => clientOf(t.project_id) === c.name).length}</td></tr>`)}</tbody>
        </table></div>` : empty('No assigned clients yet'))}
      </div>`,
    };
  }

  // 3. CONTENT BRIEFS
  if (tab === 'briefs') {
    const tpl = state.briefTemplate || 'reddit';
    const fieldsByTpl: Record<string, [string, string][]> = {
      reddit: [['Content Type', 'Thread / Comment / Reply'], ['Target Subreddit', 'Verified community & rules'], ['Discussion Angle', 'Transparent, non-promotional context'], ['Compliance', 'No fabricated personal experiences or undisclosed claims']],
      seo: [['Primary & Secondary Keywords', 'Mapped search intent & target URL'], ['Heading Structure', 'H1 / H2 / H3 outline'], ['Meta & Internal Links', 'Meta title, description & internal link targets'], ['FAQ & References', 'Authoritative sources & FAQ block']],
      geo: [['Target Query & Entities', 'Answer-first structure & entity coverage'], ['Factual & Citation Rules', 'Verified authoritative references only'], ['Comparison & FAQ', 'Structured comparison & direct answer blocks'], ['Note', 'Brief compliance does not guarantee AI citations']],
    };
    return {
      title: `${agencyName} · Content Briefs`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Content Briefs</h1><p class="muted">Everything you need to understand before creating content.</p></div></div>
        ${clientBar}
        <nav class="page-actions" style="margin-bottom:14px">
          ${[['reddit', 'Reddit Marketing Brief'], ['seo', 'SEO Content Brief'], ['geo', 'GEO & AEO Brief']].map(([id, lbl]) =>
            html`<button class="btn btn-sm ${tpl === id ? 'btn-primary' : ''}" data-act="content.briefTpl" data-agency="${agencyId}" data-user="${userId}" data-tpl="${id}">${lbl}</button>`)}
        </nav>
        ${card('Service-Specific Brief Template', html`
          <div style="display:flex;gap:8px;margin-bottom:10px">
            <button class="btn btn-sm" data-act="doc.generate" data-agency="${agencyId}" data-tpl="content_brief" data-fmt="pdf" data-audience="internal" data-title="${tpl.toUpperCase()} Content Brief">Download Brief PDF</button>
            <button class="btn btn-sm" data-act="doc.generate" data-agency="${agencyId}" data-tpl="content_brief" data-fmt="docx" data-audience="internal" data-title="${tpl.toUpperCase()} Content Brief">Download Brief DOCX</button>
          </div>
          <div class="table-wrap"><table class="data-table"><tbody>
          ${(fieldsByTpl[tpl] || fieldsByTpl.reddit).map(([k, v]) => html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`)}
        </tbody></table></div>`)}
        ${card('Active Content Requirements', myAssignments.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Topic</th><th>Project</th><th>Deadline</th><th>Status</th><th>Action</th></tr></thead><tbody>
          ${myAssignments.map((t) => html`<tr><td class="strong">${clientOf(t.project_id)}</td><td>${t.title}</td><td class="small">${projectOf(t.project_id)}</td><td>${fmtDate(t.due_on)}</td><td>${statusBadge(t)}</td>
            <td><button class="btn btn-sm btn-primary" data-act="content.openStudio" data-agency="${agencyId}" data-user="${userId}" data-id="${t.id}" data-title="${t.title}">Open Studio →</button></td></tr>`)}
        </tbody></table></div>` : empty('No content requirements raised yet'))}
      </div>`,
    };
  }

  // 4. MY ASSIGNMENTS / CONTENT MANAGEMENT
  if (tab === 'assignments') {
    const sub = state.subTab || 'all';
    const list = sub === 'today' ? dueToday : sub === 'revisions' ? revisions : sub === 'completed' ? approved : myAssignments;
    return {
      title: `${agencyName} · ${isLead ? 'Content Management' : 'My Assignments'}`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">${isLead ? 'Content Management' : 'My Assignments'}</h1><p class="muted">Manage your content responsibilities and deadlines.</p></div></div>
        ${clientBar}
        <nav class="page-actions" style="margin-bottom:14px">
          ${[['all', `All (${myAssignments.length})`], ['today', `Due Today (${dueToday.length})`], ['revisions', `Revisions (${revisions.length})`], ['completed', `Approved (${approved.length})`]].map(([id, lbl]) =>
            html`<button class="btn btn-sm ${sub === id ? 'btn-primary' : ''}" data-act="content.subTab" data-agency="${agencyId}" data-user="${userId}" data-sub="${id}">${lbl}</button>`)}
        </nav>
        ${card('Assignments', list.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Content Topic</th><th>Client</th><th>Due Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          ${list.map((t) => html`<tr><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${fmtDate(t.due_on)}</td><td>${statusBadge(t)}</td>
            <td><button class="btn btn-sm btn-primary" data-act="content.openStudio" data-agency="${agencyId}" data-user="${userId}" data-id="${t.id}" data-title="${t.title}">Open Studio →</button></td></tr>`)}
        </tbody></table></div>` : empty("You're up to date with your content assignments"))}
      </div>`,
    };
  }

  // 5. CONTENT CALENDAR
  if (tab === 'calendar') {
    const events = myAssignments.filter((t) => t.due_on).sort((a, b) => a.due_on.localeCompare(b.due_on));
    return {
      title: `${agencyName} · Content Calendar`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Content Calendar</h1><p class="muted">Plan content production around client commitments.</p></div></div>
        ${clientBar}
        ${card('Writing & Review Deadlines', events.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Deadline</th><th>Content Topic</th><th>Client</th><th>Status</th></tr></thead><tbody>
          ${events.map((t) => html`<tr><td style="white-space:nowrap">${fmtDate(t.due_on)}</td><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${statusBadge(t)}</td></tr>`)}
        </tbody></table></div>` : empty('No scheduled content deadlines'))}
      </div>`,
    };
  }

  // 6. CONTENT STUDIO (Signature 3-Panel Writing Workspace)
  if (tab === 'studio') {
    const activeTask = myAssignments.find((t) => t.id === state.studioTaskId) || myAssignments.find((t) => t.state !== 'approved') || myAssignments[0];
    const d = (activeTask?.details || {}) as Record<string, any>;
    const brief = (d.brief || {}) as Record<string, any>;
    const stg = activeTask ? resolveStage(activeTask) : 'assigned';
    const bodyText = String(d.draft_body ?? (stg === 'revision_required' || stg === 'client_changes_requested' ? d.submitted_content || '' : '') ?? '');
    const titleText = String(d.draft_title || activeTask?.title || '');
    const words = bodyText.trim() ? bodyText.trim().split(/\s+/).length : 0;
    const chars = bodyText.length;
    const aiQc = d.ai_qc as QcFinding | undefined;
    const versions = (Array.isArray(d.versions) ? d.versions : []) as ContentVersion[];
    const cols = `${state.studioPanelLeft ? '280px ' : ''}minmax(0,1fr)${state.studioPanelRight ? ' 300px' : ''}`;
    return {
      title: `${agencyName} · Content Studio`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Content Studio</h1><p class="muted">Left: Approved Brief · Centre: Manual Content Editor · Right: AI QC &amp; Reviewer Feedback.</p></div>
          <div class="page-actions">
            ${activeTask ? html`<button class="btn btn-sm btn-primary" data-act="content.generateFirstDraft" data-agency="${agencyId}" data-project="${activeTask.project_id}" data-id="${activeTask.id}" data-user="${userId}" data-hasdraft="${bodyText.trim().length > 0 ? '1' : '0'}">${state.aiDraftLoading ? 'Analyzing client brief, brand guidelines & approved tone...' : 'Generate AI First Draft'}</button>` : ''}
            <button class="btn btn-sm" data-act="content.togglePanel" data-agency="${agencyId}" data-user="${userId}" data-side="left">${state.studioPanelLeft ? 'Hide Brief' : 'Show Brief'}</button>
            <button class="btn btn-sm" data-act="content.togglePanel" data-agency="${agencyId}" data-user="${userId}" data-side="right">${state.studioPanelRight ? 'Hide QC & Feedback' : 'Show QC & Feedback'}</button>
          </div>
        </div>
        ${state.aiBanner ? html`<div class="alert alert-info" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center"><span>${state.aiBanner}</span><button class="btn btn-sm" type="button" data-act="content.dismissBanner" data-agency="${agencyId}" data-user="${userId}">Dismiss</button></div>` : ''}
        ${state.aiError ? html`<div class="alert alert-error" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center"><span>${state.aiError}</span><button class="btn btn-sm" type="button" data-act="content.generateFirstDraft" data-agency="${agencyId}" data-project="${activeTask?.project_id || ''}" data-id="${activeTask?.id || ''}" data-user="${userId}">Retry</button></div>` : ''}
        ${clientBar}
        <div style="display:grid;grid-template-columns:${cols};gap:16px;align-items:start">
          ${state.studioPanelLeft ? card('Approved Content Brief', activeTask ? html`
            <p class="strong small" style="margin:0 0 6px">${activeTask.title}</p>
            <p class="muted small" style="margin:0 0 4px">Client: <strong>${clientOf(activeTask.project_id)}</strong></p>
            <p class="muted small" style="margin:0 0 4px">Service: <strong>${d.service || 'Content'}</strong> · ${d.deliverable_type || 'Deliverable'}</p>
            <p class="muted small" style="margin:0 0 8px">Deadline: ${fmtDate(activeTask.due_on)} · Target: ${d.word_count || brief.word_count || 350} words</p>
            <div style="margin-bottom:10px">${statusBadge(activeTask)}</div>
            ${brief.conversation_context ? html`<p class="small" style="margin:6px 0"><strong>Context:</strong> ${brief.conversation_context}</p>` : ''}
            ${brief.target_audience ? html`<p class="small" style="margin:6px 0"><strong>Audience:</strong> ${brief.target_audience}</p>` : ''}
            ${brief.tone ? html`<p class="small" style="margin:6px 0"><strong>Tone:</strong> ${brief.tone}</p>` : ''}
            ${brief.acceptance_criteria ? html`<p class="small muted" style="margin:6px 0"><strong>Acceptance:</strong> ${brief.acceptance_criteria}</p>` : ''}
          ` : empty('Select an assignment')) : ''}
          ${card('Editable Content Workspace', activeTask ? html`
            <form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${activeTask.project_id}" data-id="${activeTask.id}">
              <div class="form-field" style="margin-bottom:10px"><label>Submission Title<input name="title" value="${titleText}" placeholder="Enter headline, thread title, or article title"></label></div>
              <div class="form-field" style="margin-bottom:10px"><label>Content Body (type or paste manually)<textarea name="body" rows="13" placeholder="Write or paste content aligned with the brief...">${bodyText}</textarea></label></div>
              <div class="grid-2" style="margin-bottom:10px">
                <div class="form-field"><label>Authorized Document Link (optional)<input name="doc_link" value="${d.doc_link || ''}" placeholder="https://docs.google.com/..."></label></div>
                <div class="form-field"><label>Upload DOCX / PDF / TXT (optional)<input type="file" name="file" accept=".doc,.docx,.pdf,.txt,.md"></label></div>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;flex-wrap:wrap;gap:8px">
                <span class="mono small muted">${words} words · ${chars} chars · v${versions.length || 0}</span>
                <div class="page-actions">
                  <button class="btn btn-sm" type="submit" name="action" value="save_draft">Save Draft</button>
                  <button class="btn btn-sm btn-primary" type="submit" name="action" value="submit_content">${stg === 'revision_required' || stg === 'client_changes_requested' ? 'Resubmit Revised Content →' : 'Submit for Execution QC →'}</button>
                </div>
              </div>
            </form>
          ` : empty('Select an assignment to start writing'))}
          ${state.studioPanelRight ? card('AI QC & Reviewer Feedback', html`
            ${d.revision_reason ? html`<div style="margin-bottom:10px;padding:10px;border-left:3px solid var(--red);background:rgba(230,0,0,.06)" class="small"><strong>Revision Required:</strong> ${d.revision_reason}</div>` : ''}
            ${activeTask && (['revision_required', 'client_changes_requested'].includes(stg) || (aiQc?.failed?.length || 0) > 0) ? html`<div style="margin-bottom:12px">
              <button class="btn btn-sm btn-primary" style="width:100%" type="button" data-act="content.resolveRevision" data-agency="${agencyId}" data-project="${activeTask.project_id}" data-id="${activeTask.id}" data-user="${userId}">Resolve with AI (1-Click)</button>
            </div>` : ''}
            ${d.qc_auto_advanced ? html`<div style="margin-bottom:10px"><button type="button" class="badge badge-green" style="border:0;cursor:pointer" data-act="workflow.openQcReport" data-agency="${agencyId}" data-id="${activeTask?.id || ''}">Auto-Verified by AI · ${d.qc_score || 90}%</button></div>` : ''}
            ${aiQc ? html`<div class="list" style="margin-bottom:10px">
              ${(aiQc.passed || []).map((p) => html`<div class="list-row"><span class="list-main small">${p}</span>${badge('Pass', 'green')}</div>`)}
              ${(aiQc.failed || []).map((f) => html`<div class="list-row"><span class="list-main small">${f}</span>${badge('Fix', 'red')}</div>`)}
              ${(aiQc.recommendations || []).map((r) => html`<div class="small muted" style="padding:4px 0">• ${r}</div>`)}
            </div>` : html`<p class="small muted">AI/Manual QC findings run automatically when you submit content.</p>`}
            ${versions.length ? html`<div style="margin-top:10px"><strong class="small">Version History</strong><div class="list" style="margin-top:6px">
              ${versions.slice().reverse().map((v) => html`<div class="list-row"><span class="list-main small">v${v.version} · ${v.submitted_by}</span><span class="muted small">${fmtDate(v.submitted_at.slice(0, 10))}</span></div>`)}
            </div></div>` : ''}
          `) : ''}
        </div>
      </div>`,
    };
  }

  // 7. CONTENT PIPELINE
  if (tab === 'pipeline') {
    const stages = [
      ['Brief Ready / Assigned', inProgress.length],
      ['Corrections Required', revisions.length],
      ['Editorial Review', pendingReview.length],
      ['Approved Content', approved.length],
    ];
    return {
      title: `${agencyName} · Content Pipeline`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Content Pipeline</h1><p class="muted">Track every content piece from requirement to final handover.</p></div></div>
        ${clientBar}
        ${card('Production Stages', html`<div class="kpi-strip">${stages.map(([lbl, cnt]) => html`<div class="kpi-strip-item"><small>${lbl}</small><strong>${cnt}</strong></div>`)}</div>`)}
        ${card('All Content Pieces', myAssignments.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Topic</th><th>Client</th><th>Deadline</th><th>Stage</th></tr></thead><tbody>
          ${myAssignments.map((t) => html`<tr><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${fmtDate(t.due_on)}</td><td>${statusBadge(t)}</td></tr>`)}
        </tbody></table></div>` : empty('No content pieces in pipeline'))}
      </div>`,
    };
  }

  // 8. EDITORIAL REVIEW
  if (tab === 'review') {
    const queue = isReviewer ? evidence.filter((e) => e.created_by !== userId && e.file_id && !qaDecisions.some((d) => d.parent_id === e.id) && tasks.some((t) => t.id === e.parent_id && t.state === 'complete')) : [];
    const sub = state.subTab || (isReviewer && queue.length ? 'queue' : 'mine');
    return {
      title: `${agencyName} · Editorial Review`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Editorial Review</h1><p class="muted">Maintain consistent content quality through structured editorial approvals.</p></div></div>
        ${clientBar}
        <nav class="page-actions" style="margin-bottom:14px">
          <button class="btn btn-sm ${sub === 'mine' ? 'btn-primary' : ''}" data-act="content.subTab" data-agency="${agencyId}" data-user="${userId}" data-sub="mine">My Submissions</button>
          ${isReviewer ? html`<button class="btn btn-sm ${sub === 'queue' ? 'btn-primary' : ''}" data-act="content.subTab" data-agency="${agencyId}" data-user="${userId}" data-sub="queue">Review Queue (${queue.length})</button>` : ''}
        </nav>
        ${sub === 'queue' && isReviewer ? card('Editorial Review Queue', queue.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Project</th><th>Submission</th><th>Evidence</th><th>Decision</th></tr></thead><tbody>
          ${queue.map((e) => html`<tr><td class="strong">${projectOf(e.project_id)}</td><td>${e.title}</td>
            <td><button class="btn btn-sm" type="button" data-act="acct.evidence">Download Draft</button></td>
            <td><form data-submit="acct.live" data-agency="${agencyId}" data-id="${e.id}" data-command="review" class="page-actions">
              <select name="decision" required><option value="">Choose</option><option value="approved">Approve Content</option><option value="rework">Request Revision</option></select>
              <input name="title" placeholder="Editorial feedback" required maxlength="300">
              <button class="btn btn-sm btn-primary" type="submit">Save Decision</button>
            </form></td></tr>`)}
        </tbody></table></div>` : empty("You're all caught up", 'No content submissions awaiting editorial review.'))
        : card('My Submissions & Revisions', myAssignments.filter((t) => ['complete', 'rework', 'approved'].includes(t.state || '')).length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Topic</th><th>Client</th><th>Status</th><th>Editorial Feedback</th></tr></thead><tbody>
          ${myAssignments.filter((t) => ['complete', 'rework', 'approved'].includes(t.state || '')).map((t) => {
            const ev = evidence.find((e) => e.parent_id === t.id);
            const fb = ev && qaDecisions.find((d) => d.parent_id === ev.id);
            return html`<tr><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${statusBadge(t)}</td><td class="small">${fb ? fb.title : '—'}</td></tr>`;
          })}
        </tbody></table></div>` : empty('Your submitted content has no outstanding revision requests'))}
      </div>`,
    };
  }

  // 9. CONTENT LIBRARY
  if (tab === 'library') {
    return {
      title: `${agencyName} · Content Library`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Content Library</h1><p class="muted">One organized repository for all authorized content assets.</p></div></div>
        ${clientBar}
        ${card('Approved Content Repository', approved.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Content Title</th><th>Client</th><th>Approved Date</th><th>Status</th></tr></thead><tbody>
          ${approved.map((t) => html`<tr><td class="strong">${t.title}</td><td>${clientOf(t.project_id)}</td><td>${fmtDate(t.updated_at?.slice(0, 10) || t.due_on)}</td><td>${badge('Approved Content', 'green')}</td></tr>`)}
        </tbody></table></div>` : empty('No approved content assets yet'))}
      </div>`,
    };
  }

  // 10. MY PERFORMANCE / TEAM PERFORMANCE
  if (tab === 'performance') {
    const onTime = approved.filter((t) => !t.due_on || (t.updated_at && t.updated_at.slice(0, 10) <= t.due_on)).length;
    const onTimePct = approved.length ? Math.round((onTime / approved.length) * 100) : 100;
    return {
      title: `${agencyName} · ${isLead ? 'Team Performance' : 'My Performance'}`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">${isLead ? 'Team Performance' : 'My Performance'}</h1><p class="muted">Understand your content contribution, productivity and editorial quality.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Assigned Pieces</small><strong>${myAssignments.length}</strong><span>Active scope</span></div>
          <div class="kpi-strip-item"><small>Approved Content</small><strong style="color:var(--green)">${approved.length}</strong><span>Ready for handover</span></div>
          <div class="kpi-strip-item"><small>On-Time Submission</small><strong>${onTimePct}%</strong><span>Within deadline</span></div>
          <div class="kpi-strip-item"><small>First-Pass Approval</small><strong>${firstPass}%</strong><span>No revision required</span></div>
        </div>
        ${card('Dependency Attribution', html`<p class="muted small">Delays caused by missing briefs, pending strategy inputs or client dependencies are tracked separately from writer turnaround.</p>`)}
      </div>`,
    };
  }

  // 11. ASK SUTRAM
  if (tab === 'ask') {
    const v = scopedViews[0]?.view;
    return {
      title: `${agencyName} · Ask Sutram`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">What are we creating today?</h1><p class="muted">Content intelligence grounded in authorized client briefs, strategies and editorial feedback.</p></div></div>
        ${clientBar}
        ${renderWorkspaceAskSutram({
          workspaceKey: `content:${agencyId}`,
          role: 'content',
          agencyId,
          userName: userName || 'Content Team',
          greetingSummary: `Review assigned content briefs, pending drafts, revision requests, and submission deadlines across your clients.`,
          suggestedPrompts: [
            'What content briefs are assigned to me?',
            'Which articles need revisions?',
            'मुझे कौन-कौन से articles submit करने हैं?',
            'Show today\'s submission deadlines.',
          ],
          context: {
            clients: clients.map((c) => c.name),
            contentTasksCount: allTasks.length,
            reportingPeriod: range,
          },
          fallbackFn: (q) => (v ? askWorkspace(v, q) : ''),
          navFn: (q) => {
            const ql = q.toLowerCase();
            const links: { label: string; href: string }[] = [];
            if (/brief|assign|article/.test(ql)) links.push({ label: 'Open Content Briefs', href: `${base}/briefs` });
            if (/studio|write|submit/.test(ql)) links.push({ label: 'Open Content Studio', href: `${base}/studio` });
            if (/revis|review/.test(ql)) links.push({ label: 'Editorial Review', href: `${base}/review` });
            return links;
          },
        })}
      </div>`,
    };
  }

  // 12. SETTINGS
  return {
    title: `${agencyName} · Content Settings`,
    page: html`<div class="page">
      <div class="page-head"><div><h1 style="margin:0">Settings</h1><p class="muted">Manage your writing preferences, profile and workspace appearance.</p></div></div>
      ${card('My Profile & Role Access', html`<div class="table-wrap"><table class="data-table"><tbody>
        <tr><th scope="row">Name</th><td class="strong">${userName}</td></tr>
        <tr><th scope="row">Email</th><td>${userEmail}</td></tr>
        <tr><th scope="row">Agency</th><td>${agencyName}</td></tr>
        <tr><th scope="row">Department / Role</th><td>${department || 'Content'} · ${badge(role, 'blue')}</td></tr>
      </tbody></table></div>`)}
      ${renderTeamsSmartDigestSettings({ agencyId, role: 'content', userEmail })}
      ${card('Appearance & Security', html`<div class="page-actions">
        <button class="btn" data-act="acct.theme">Toggle Light / Dark Mode</button>
        <a class="btn" href="#/account">My Access</a>
        <button class="btn" data-act="acct.signout">Sign Out</button>
      </div>`)}
    </div>`,
  };
}
