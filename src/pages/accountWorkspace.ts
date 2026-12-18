import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { fetchWorkspaceBundle, type WorkspaceBundle } from '../data/workspaceBundle.ts';
import { viewState, rerender } from '../app/core.ts';
import { askWorkspace } from '../core/operationalAnswers.ts';
import { renderWorkspaceAskSutram } from '../components/askSutramHelper.ts';
import { DashboardHeader, dashboardSkeleton, formatStandardDate, formatStandardInr, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';
import { ClientOverviewDirectory, type ClientOverviewCardData } from '../components/ClientOverviewCards.ts';
import { computeCanonicalDelivery, computeCanonicalFinance, resolvePurchasedServices } from '../core/canonicalMetrics.ts';
import { growthStages } from '../core/showGrowth.ts';
import type { Collection, OperationRow } from '../core/operations.ts';
import { resolveStage, stageLabel, stageTone } from '../core/workflowEngine.ts';

type Row = Record<string, any>;

export const AM_NAV_GROUPS = [
  { heading: 'CLIENT MANAGEMENT', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'clients', label: 'My Clients', icon: 'building' },
    { id: 'scope', label: 'Scope & Agreement', icon: 'folder' },
    { id: 'reports', label: 'Performance & Reports', icon: 'chart' },
  ]},
  { heading: 'DELIVERY & OPERATIONS', items: [
    { id: 'deliverables', label: 'Deliverables', icon: 'checkSquare' },
    { id: 'tasks', label: 'Tasks & Dependencies', icon: 'clock' },
    { id: 'approvals', label: 'Approvals', icon: 'thumbsUp' },
    { id: 'calendar', label: 'Calendar', icon: 'calendar' },
    { id: 'meetings', label: 'Meetings', icon: 'users' },
    { id: 'documents', label: 'Documents', icon: 'file' },
    { id: 'billing', label: 'Billing & Invoices', icon: 'receipt' },
  ]},
  { heading: 'AI & GROWTH', items: [
    { id: 'growth', label: 'Growth Opportunities', icon: 'trending' },
    { id: 'ask', label: 'Ask Sutram', icon: 'sparkles' },
  ]},
] as const;

const fmtDate = (d?: string) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || '—';
  const dt = new Date(d.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const fmtMoney = (currency: string | undefined, minor: unknown) => {
  if (minor == null || !currency) return 'Unavailable';
  const n = typeof minor === 'bigint' ? minor : typeof minor === 'number' && Number.isSafeInteger(minor) ? BigInt(minor) : typeof minor === 'string' && /^-?\d+$/.test(minor) ? BigInt(minor) : null;
  if (n === null) return 'Unavailable';
  const v = n < 0n ? -n : n;
  const sym = currency === 'INR' ? '₹' : currency + ' ';
  const frac = v % 100n;
  return (n < 0n ? '-' : '') + sym + (v / 100n).toLocaleString('en-IN') + (frac ? '.' + String(frac).padStart(2, '0') : '');
};

const deliveryHealth = (expected: number, verified: number) => {
  if (!expected) return { label: 'Not Yet Due', tone: 'gray', score: null as number | null };
  const s = Math.round((verified / expected) * 100);
  if (s >= 100) return { label: 'Target Achieved', tone: 'green', score: s };
  if (s >= 80) return { label: 'On Track', tone: 'green', score: s };
  if (s >= 50) return { label: 'Needs Attention', tone: 'amber', score: s };
  return { label: 'Critical Risk', tone: 'red', score: s };
};

const accountHealth = (dhScore: number | null, overdueCnt: number, depCnt: number) => {
  if (dhScore === null && !overdueCnt && !depCnt) return { label: 'Insufficient Data', tone: 'gray', reason: 'Awaiting milestone schedule' };
  if ((dhScore != null && dhScore < 50) || overdueCnt >= 3) return { label: 'Critical', tone: 'red', reason: `${overdueCnt} overdue deliverables` };
  if ((dhScore != null && dhScore < 80) || overdueCnt > 0) return { label: 'At Risk', tone: 'red', reason: `${overdueCnt} delayed items` };
  if (depCnt > 0) return { label: 'Needs Attention', tone: 'amber', reason: `${depCnt} pending client dependencies` };
  return { label: 'Healthy', tone: 'green', reason: 'On track across commitments' };
};

async function loadAccountWorkspace(agencyId: string) {
  try {
    const bundle = await fetchWorkspaceBundle(agencyId, { role: 'account_manager' });
    const activeProjects = bundle.projects.filter((x) => x.status === 'active');
    const assignedClientIds = new Set(activeProjects.map((p) => p.client_id).filter(Boolean));
    const clients = (bundle.clients || []).filter((c) => !['Archived', 'Inactive'].includes(String(c.status || '')) && assignedClientIds.has(c.id));
    return {
      projects: activeProjects,
      clients,
      tasks: bundle.tasks.filter((t) => t.kind === 'task' || t.kind === 'dependency'),
      views: bundle.views,
      reports: bundle.reports,
      invoices: bundle.invoices,
      balances: bundle.balances,
      bundle: bundle as WorkspaceBundle | null,
    };
  } catch {
    const repo = operationalRepository(agencyId);
    async function read(table: Collection, kind?: string) {
      const out: OperationRow[] = [];
      for (let offset = 0; ; offset += 500) {
        const batch = await repo.list(table, { offset, limit: 500, kind });
        if (batch.some((r) => r.agency_id !== agencyId)) throw Error('Tenant mismatch');
        out.push(...batch);
        if (batch.length < 500) return out;
      }
    }
    const [projects, clientsRes, tasks, reports, invoices, balances] = await Promise.all([
      read('projects').catch(() => []),
      accountApi<{ clients: Row[] }>(`/clients?agencyId=${agencyId}`).catch(() => ({ clients: [] })),
      read('work', 'task').catch(() => []),
      read('work', 'report').catch(() => []),
      read('invoices').catch(() => []),
      read('balances').catch(() => []),
    ]);
    const activeProjects = projects.filter((x) => x.status === 'active');
    const assignedClientIds = new Set(activeProjects.map((p) => p.client_id).filter(Boolean));
    const clients = (clientsRes.clients || []).filter((c) => !['Archived', 'Inactive'].includes(String(c.status || '')) && assignedClientIds.has(c.id));
    return { projects: activeProjects, clients, tasks, views: [] as Row[], reports, invoices, balances, bundle: null as WorkspaceBundle | null };
  }
}

export function accountWorkspacePage(opts: {
  agencyId: string;
  agencyName: string;
  role: string;
  userId: string;
  userName: string;
  userEmail: string;
  pageTab: string;
  resource: any;
}): { page: Raw; title: string } {
  const { agencyId, agencyName, role, userId, userName, userEmail, pageTab, resource } = opts;
  const tab = pageTab || 'dashboard';
  const key = `am:${agencyId}:workspace`;
  const state = viewState(key + ':ui', { clientId: '', subTab: '', viewMode: 'list', search: '', question: '' });
  const res = resource(key, () => loadAccountWorkspace(agencyId));
  const base = `#/agency/${agencyId}/client-management`;

  if (res.status === 'loading' || !res.data) {
    return {
      title: `${agencyName} · Account Workspace`,
      page: res.error ? html`<div class="page">${card('Account Workspace', alertBox('error', 'Unable to load assigned client portfolio.'))}</div>` : dashboardSkeleton('Account Manager Workspace'),
    };
  }

  const { projects, clients, tasks = [], views, reports, invoices, balances, bundle } = res.data as Awaited<ReturnType<typeof loadAccountWorkspace>>;
  const selectedClient = clients.find((c) => c.id === state.clientId);
  const scopedViews = selectedClient ? views.filter((x) => x.project.client_id === selectedClient.id) : views;
  const scopedProjects = selectedClient ? projects.filter((p) => p.client_id === selectedClient.id) : projects;
  const scopedPids = new Set(scopedProjects.map((p) => p.id));
  const today = bundle?.today || scopedViews[0]?.view.today || new Date().toISOString().slice(0, 10);
  const tz = bundle?.timeZone || 'Asia/Kolkata';
  const amWsKey = `am:${agencyId}`;
  const { range } = getResolvedWorkspaceRange(amWsKey, 'this_month', tz);
  const amHeader = (hTitle: string, hSub: string, showComp = false) => DashboardHeader({
    workspaceKey: amWsKey,
    agencyId,
    role: 'account_manager',
    title: hTitle,
    subtitle: `${hSub} · ${formatStandardDate(range.from)} – ${formatStandardDate(range.to)}`,
    askHref: `${base}/ask`,
    bundle,
    defaultPreset: 'this_month',
    showDateFilter: tab !== 'settings' && tab !== 'scope',
    showComparison: showComp,
    onRefreshTrigger: () => { res.data = undefined; },
  });

  const allDelivery: Row[] = scopedViews.flatMap((x) => (Array.isArray(x.view?.delivery) ? x.view.delivery : []).map((d: Row) => ({ ...d, projectName: x.project.name, projectId: x.project.id, clientId: x.project.client_id, clientName: clients.find((c) => c.id === x.project.client_id)?.name || 'Client', currency: x.view.currency })));
  const allWork: Row[] = scopedViews.flatMap((x) => (Array.isArray(x.view?.work) ? x.view.work : []).map((w: Row) => ({ ...w, projectName: x.project.name, projectId: x.project.id, clientId: x.project.client_id, clientName: clients.find((c) => c.id === x.project.client_id)?.name || 'Client' })));
  const allDeps = allWork.filter((w) => w.kind === 'dependency');
  const allTasks = allWork.filter((w) => w.kind === 'task');
  const allGrowth: Row[] = scopedViews.flatMap((x) => (Array.isArray(x.view?.growth) ? x.view.growth : Array.isArray(x.view?.pipeline) ? x.view.pipeline : []).map((g: Row) => ({ ...g, projectName: x.project.name, projectId: x.project.id, clientName: clients.find((c) => c.id === x.project.client_id)?.name || 'Client', currency: x.view.currency })));
  const scopedReports = reports.filter((r) => scopedPids.has(r.project_id));
  const scopedInvoices = invoices.filter((i) => scopedPids.has(i.project_id) && i.state !== 'draft');
  const scopedBalances = balances.filter((b) => scopedPids.has(b.project_id) && scopedInvoices.some((i) => i.id === b.id));

  const dueToDate = allDelivery.filter((d) => !d.due || d.due <= today).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const verifiedToDate = allDelivery.filter((d) => d.verified && (!d.due || d.due <= today)).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const committedUnits = allDelivery.reduce((s, d) => s + Number(d.quantity || 1), 0);
  const verifiedUnits = allDelivery.filter((d) => d.verified).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const dh = deliveryHealth(dueToDate, verifiedToDate);
  const pendingApprovals = allDelivery.filter((d) => d.verified && !d.accepted);
  const pendingClientDeps = allDeps.filter((d) => d.state !== 'approved' && d.state !== 'complete');
  const delayedDeliv = allDelivery.filter((d) => !d.verified && d.due && d.due < today);
  const awaitingInternal = allTasks.filter((t) => t.state === 'complete' || t.state === 'rework');
  const currency = scopedViews[0]?.view.currency || scopedInvoices[0]?.currency || 'INR';
  const totalInvoiced = scopedBalances.reduce((s, b) => s + Number(b.gross_minor || 0), 0);
  const totalPaid = scopedBalances.reduce((s, b) => s + Number(b.received_minor || 0), 0);
  const totalOutstanding = scopedBalances.reduce((s, b) => s + Number(b.outstanding_minor || 0), 0);

  const clientBar = html`<section class="card" style="margin-bottom:16px"><div class="card-body" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
    <form class="cx-filter" data-agency="${agencyId}" data-change="am.selectClient" style="margin:0;align-items:center">
      <label style="display:flex;align-items:center;gap:8px"><span class="small muted">Client Context</span>
        <select name="clientId">
          <option value="">All Assigned Clients (${clients.length})</option>
          ${clients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}
        </select>
      </label>
    </form>
    <div class="page-actions">
      ${selectedClient ? html`${badge(selectedClient.name, 'red')}<button class="btn btn-sm" data-act="am.pickClient" data-agency="${agencyId}" data-client="">All Assigned Clients</button>` : ''}
      <button class="btn btn-sm" data-act="acct.refresh" data-prefix="${key}">Refresh</button>
    </div>
  </div></section>`;

  const deskForm = (projectId: string, cmd: string, label: string, content: any = '', id = '') =>
    html`<form class="workspace-form" data-submit="acct.desk" data-agency="${agencyId}" data-client="" data-project="${projectId}" data-command="${cmd}" data-id="${id}">${content}<button class="btn btn-sm btn-primary" type="submit">${label}</button></form>`;

  // 1. DASHBOARD
  if (tab === 'dashboard') {
    const clientRows = (selectedClient ? [selectedClient] : clients).map((c) => {
      const cv = views.filter((x) => x.project.client_id === c.id);
      const cd = cv.flatMap((x) => x.view.delivery || []);
      const cw = cv.flatMap((x) => x.view.work || []);
      const exp = cd.filter((d) => !d.due || d.due <= today).reduce((s, d) => s + Number(d.quantity || 1), 0);
      const ver = cd.filter((d) => d.verified && (!d.due || d.due <= today)).reduce((s, d) => s + Number(d.quantity || 1), 0);
      const dHealth = deliveryHealth(exp, ver);
      const overdue = cd.filter((d) => !d.verified && d.due && d.due < today).length;
      const deps = cw.filter((w) => w.kind === 'dependency' && w.state !== 'approved').length;
      const app = cd.filter((d) => d.verified && !d.accepted).length;
      const ah = accountHealth(dHealth.score, overdue, deps);
      const svcs = Array.from(new Set(cv.flatMap((x) => x.view.purchased || []))) as string[];
      const nextDue = cd.filter((d) => !d.verified && d.due >= today).sort((a, b) => a.due.localeCompare(b.due))[0];
      return { c, svcs, dHealth, ah, pending: app + deps, nextDue };
    });

    const priorities = [
      ...delayedDeliv.slice(0, 3).map((d) => ({ title: `Delayed deliverable: ${d.title}`, sub: `${d.clientName} · Due ${fmtDate(d.due)}`, tone: 'red', tag: 'Delayed', href: `${base}/deliverables` })),
      ...pendingApprovals.slice(0, 3).map((d) => ({ title: `Follow up client approval: ${d.title}`, sub: `${d.clientName}`, tone: 'amber', tag: 'Client Approval', href: `${base}/approvals` })),
      ...pendingClientDeps.slice(0, 2).map((d) => ({ title: `Pending client input: ${d.title}`, sub: `${d.clientName}`, tone: 'amber', tag: 'Client Dependency', href: `${base}/tasks` })),
      ...awaitingInternal.slice(0, 2).map((t) => ({ title: `Internal review pending: ${t.title}`, sub: `${t.clientName}`, tone: 'sky', tag: 'Internal QA', href: `${base}/approvals` })),
    ].slice(0, 6);

    const radarState = (state as Record<string, any>).churnRadar as any[] | undefined;
    const intelPanel = html`<section class="card" style="background:#101010;color:#fff;border-color:#262626;margin-top:16px">
      <div class="card-head" style="border-bottom-color:#262626"><div><h3 style="color:#fff">Stay ahead of every account.</h3><span class="small" style="color:#a3a3a3">Sutram Intelligence · Predictive Churn &amp; Account Health Radar</span></div>
        <div class="page-actions">
          <button class="btn btn-sm" type="button" data-act="intel.loadChurnRadar" data-agency="${agencyId}" data-scope="am">${radarState ? 'Refresh Churn Radar' : 'Run Churn Radar'}</button>
          <a class="btn btn-sm btn-primary" href="${base}/ask">Ask Sutram →</a>
        </div>
      </div>
      <div class="card-body"><div class="list">
        ${delayedDeliv.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/deliverables"><span class="badge badge-red">Delivery Risk</span><span class="list-main">${delayedDeliv.length} deliverable(s) past due date require execution coordination.</span></a>` : ''}
        ${pendingApprovals.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/approvals"><span class="badge badge-amber">Client Commitment</span><span class="list-main">${pendingApprovals.length} verified deliverable(s) awaiting client sign-off.</span></a>` : ''}
        ${allGrowth.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/growth"><span class="badge badge-blue">Growth Opportunity</span><span class="list-main">${allGrowth.length} account expansion opportunity(ies) ready for review.</span></a>` : ''}
        ${!delayedDeliv.length && !pendingApprovals.length ? html`<div class="list-row" style="border-color:#262626;color:#f5f5f5"><span class="badge badge-green">On Track</span><span class="list-main">All assigned engagements are healthy with no delayed deliverables.</span></div>` : ''}
        ${radarState?.length ? radarState.map((r: any) => html`<div class="list-row" style="border-color:#262626;color:#f5f5f5">
          <span class="badge badge-${r.classification === 'Critical' || r.classification === 'High' ? 'red' : r.classification === 'Moderate' ? 'amber' : 'green'}">${r.classification} · ${r.riskScore}/100</span>
          <span class="list-main"><strong>${r.clientName}</strong> <span class="small" style="color:#a3a3a3">· ${(r.signals || []).join(' · ')}</span></span>
          <button type="button" class="btn btn-sm" data-act="intel.openRecovery" data-agency="${agencyId}" data-client="${r.clientId}">Recovery Plan</button>
        </div>`) : ''}
      </div></div>
    </section>`;

    return {
      title: `${agencyName} · Account Dashboard`,
      page: html`<div class="page">
        ${amHeader('Account Manager Dashboard', `Portfolio health & approvals · ${userName}`, true)}
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Assigned Clients</small><strong>${clients.length}</strong><span>Active portfolio</span></div>
          <div class="kpi-strip-item"><small>Active Engagements</small><strong>${scopedViews.length}</strong><span>${scopedProjects.length} total projects</span></div>
          <div class="kpi-strip-item"><small>Portfolio Delivery Health</small><strong style="color:var(--${dh.tone === 'red' ? 'red' : dh.tone === 'green' ? 'green' : 'text'})">${dh.score != null ? `${dh.score}%` : dh.label}</strong><span>${verifiedToDate} / ${dueToDate} to date</span></div>
          <div class="kpi-strip-item"><small>Accounts Requiring Attention</small><strong style="color:${clientRows.filter((r) => r.ah.tone !== 'green').length ? 'var(--red)' : 'inherit'}">${clientRows.filter((r) => r.ah.tone !== 'green').length}</strong><span>Delivery or dependency risk</span></div>
          <div class="kpi-strip-item"><small>Pending Approvals</small><strong>${pendingApprovals.length}</strong><span>Client sign-off</span></div>
          <div class="kpi-strip-item"><small>Pending Client Dependencies</small><strong>${pendingClientDeps.length}</strong><span>Client inputs</span></div>
          <div class="kpi-strip-item"><small>Outstanding Payments</small><strong>${fmtMoney(currency, totalOutstanding)}</strong><span>${fmtMoney(currency, totalPaid)} received</span></div>
        </div>
        ${card('Know where every account stands.', clientRows.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th>Active Services</th><th>Delivery Health</th><th>Account Health</th><th style="text-align:right">Pending Actions</th><th>Next Milestone</th><th>Action</th></tr></thead>
          <tbody>${clientRows.map((r) => html`<tr><td class="strong">${r.c.name}</td><td class="small">${r.svcs.join(', ') || '—'}</td>
            <td>${badge(r.dHealth.score != null ? `${r.dHealth.score}% · ${r.dHealth.label}` : r.dHealth.label, r.dHealth.tone)}</td>
            <td>${badge(r.ah.label, r.ah.tone)}<span class="muted small block">${r.ah.reason}</span></td>
            <td style="text-align:right">${r.pending}</td>
            <td>${r.nextDue ? html`${r.nextDue.title}<span class="muted small block">${fmtDate(r.nextDue.due)}</span>` : '—'}</td>
            <td><button class="btn btn-sm" data-act="am.pickClient" data-agency="${agencyId}" data-client="${r.c.id}" data-go="${base}/clients">Open Client 360 →</button></td></tr>`)}</tbody>
        </table></div>` : empty('No assigned clients yet', 'Assigned client projects will appear here.'))}
        <div class="grid-2" style="margin-top:16px">
          ${card('What needs your attention.', priorities.length ? html`<div class="list">${priorities.map((p) => html`<a class="list-row" href="${p.href}"><span class="list-main"><strong>${p.title}</strong><span class="muted small"> · ${p.sub}</span></span>${badge(p.tag, p.tone)}</a>`)}</div>` : empty('All caught up', 'No urgent delays or pending approvals.'), { pad: false })}
          ${card('Upcoming Schedule', allDelivery.filter((d) => !d.verified && d.due >= today).length ? html`<div class="list">${allDelivery.filter((d) => !d.verified && d.due >= today).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5).map((d) => html`<div class="list-row"><span class="mono small">${fmtDate(d.due)}</span><span class="list-main"><strong>${d.title}</strong><span class="muted small"> · ${d.clientName}</span></span>${badge('Milestone', 'blue')}</div>`)}</div>` : empty('No upcoming milestones'), { pad: false })}
        </div>
        ${intelPanel}
      </div>`,
    };
  }

  // 2. MY CLIENTS (Directory + Client 360)
  if (tab === 'clients') {
    const c360 = selectedClient;
    const amCards: ClientOverviewCardData[] = clients.map((c) => {
      const cProjs = projects.filter((p) => p.client_id === c.id);
      const cPids = new Set(cProjs.map((p) => p.id));
      const cWork = (bundle?.tasks || tasks).filter((t: Row) => cPids.has(t.project_id));
      const cd = computeCanonicalDelivery(cWork, [], today);
      const cf = bundle ? computeCanonicalFinance({
        contracts: (bundle.contracts || []).filter((x: Row) => cPids.has(x.project_id)),
        schedules: (bundle.schedules || []).filter((x: Row) => cPids.has(x.project_id)),
        invoices: (bundle.invoices || []).filter((x: Row) => cPids.has(x.project_id)),
        payments: (bundle.payments || []).filter((x: Row) => cPids.has(x.project_id)),
        balances: bundle.balances || [],
        today,
      }) : null;
      const svcs = resolvePurchasedServices(cProjs, (bundle?.contracts || []).filter((x: Row) => cPids.has(x.project_id)));
      const hasScope = cProjs.length > 0 && (cd.expectedToDate > 0 || cd.committed > 0);
      const hl = !hasScope ? 'Insufficient Data' : cd.overdue > 0 ? 'At Risk' : cd.clientApprovals > 0 ? 'Needs Attention' : 'On Track';
      const urgent = cWork.filter((t: Row) => t.kind === 'task' && t.state !== 'approved').sort((a: Row, b: Row) => (a.due_on || '9999').localeCompare(b.due_on || '9999'))[0];
      return {
        id: c.id,
        name: c.name,
        website: c.website,
        industry: c.industry,
        engagementStatus: c.status || 'Active',
        accountManager: userName,
        services: svcs,
        healthLabel: hl as ClientOverviewCardData['healthLabel'],
        healthTone: hl === 'On Track' ? 'green' : hl === 'Needs Attention' ? 'amber' : hl === 'At Risk' ? 'red' : 'gray',
        verifiedUnits: cd.verified,
        expectedUnits: cd.committed || cd.expectedToDate,
        achievementPct: cd.committed ? Math.round((cd.verified / cd.committed) * 100) : null,
        activeProjectsCount: cProjs.length,
        overdueCount: cd.overdue,
        pendingApprovalsCount: cd.clientApprovals,
        blockedCount: cd.blocked + cd.openDependencies,
        monthlyRetainerMinor: cf && cf.mrrMinor > 0 ? cf.mrrMinor : null,
        outstandingMinor: cf ? cf.outstandingBaseMinor : null,
        overdueMinor: cf ? cf.overdueBaseMinor : null,
        priorityAction: urgent ? { title: urgent.title, owner: urgent.details?.assigned_owner_name || userName, dueOn: urgent.due_on } : null,
        viewClientHref: `#/agency/${agencyId}/clients/${c.id}`,
        manageAccessHref: `#/portal/${agencyId}/${c.id}/dashboard`,
        scopeHref: `${base}/scope`,
        billingHref: `${base}/billing`,
      };
    });
    return {
      title: `${agencyName} · My Clients`,
      page: html`<div class="page">
        ${amHeader(c360 ? `${c360.name} · Client 360` : 'My Clients', 'Assigned client health, delivery achievement and priorities')}
        ${clientBar}
        ${c360 ? html`
          <div class="kpi-strip">
            <div class="kpi-strip-item"><small>Industry</small><strong>${c360.industry || '—'}</strong><span>${c360.website || 'No website'}</span></div>
            <div class="kpi-strip-item"><small>Delivery Health</small><strong>${dh.score != null ? `${dh.score}%` : dh.label}</strong><span>${verifiedToDate} / ${dueToDate} to date</span></div>
            <div class="kpi-strip-item"><small>Pending Approvals</small><strong>${pendingApprovals.length}</strong><span>Client review</span></div>
            <div class="kpi-strip-item"><small>Outstanding</small><strong>${formatStandardInr(totalOutstanding)}</strong><span>${formatStandardInr(totalInvoiced)} invoiced</span></div>
          </div>
          ${card('Active Engagements & Scope', scopedProjects.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Project</th><th>Status</th><th>Deliverables</th><th>Quick Link</th></tr></thead><tbody>
            ${scopedProjects.map((p) => html`<tr><td class="strong">${p.name}</td><td>${badge(p.status, p.status === 'active' ? 'green' : 'gray')}</td><td>${allDelivery.filter((d) => d.projectId === p.id).length}</td><td><a class="btn btn-sm" href="${base}/deliverables">Deliverables →</a></td></tr>`)}
          </tbody></table></div>` : empty('No projects for this client'))}
        ` : ClientOverviewDirectory({ workspaceKey: amWsKey, agencyId, clients: amCards, canViewFinance: true })}
      </div>`,
    };
  }

  // 3. SCOPE & AGREEMENT
  if (tab === 'scope') {
    return {
      title: `${agencyName} · Scope & Agreement`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Scope &amp; Agreement</h1><p class="muted">Understand every commitment made to your clients.</p></div></div>
        ${clientBar}
        ${card('Contractual Deliverables & Timelines', allDelivery.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Deliverable</th><th style="text-align:right">Committed Qty</th><th>Delivery Timeline</th><th>Status</th></tr></thead><tbody>
          ${allDelivery.map((d) => html`<tr><td class="strong">${d.clientName}</td><td>${d.title}</td><td style="text-align:right">${d.quantity || 1}</td><td>${fmtDate(d.due)}</td><td>${d.verified ? badge('Verified', 'green') : badge('Committed', 'blue')}</td></tr>`)}
        </tbody></table></div>` : empty('No contractual deliverables visible'))}
        ${card('Scope Change Requests', html`<p class="muted small">Account Managers can request scope amendments for authorized internal approval without directly altering signed commercial agreements.</p>`)}
      </div>`,
    };
  }

  // 4. PERFORMANCE & REPORTS
  if (tab === 'reports') {
    const primaryView = scopedViews[0];
    return {
      title: `${agencyName} · Performance & Reports`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Performance &amp; Reports</h1><p class="muted">Translate agency execution into meaningful client impact.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Delivery Health</small><strong>${dh.score != null ? `${dh.score}%` : dh.label}</strong><span>${dh.label}</span></div>
          <div class="kpi-strip-item"><small>Verified Deliverables</small><strong>${verifiedUnits} / ${committedUnits}</strong><span>Total committed</span></div>
          <div class="kpi-strip-item"><small>Published Reports</small><strong>${scopedReports.length}</strong><span>Visible in Client Workspace</span></div>
        </div>
        ${primaryView ? card('Publish Client Report', html`<p class="muted small">Publish verified period delivery to the Client Workspace once internal QA is complete.</p>
          ${deskForm(primaryView.project.id, 'report', 'Publish Client Report', html`<label>From<input type="date" name="from" required value="${today.slice(0, 8) + '01'}"></label><label>Through<input type="date" name="to" required value="${today}"></label>`)}`) : ''}
        ${card('Report Management', scopedReports.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Report Title</th><th>Period</th><th>Status</th></tr></thead><tbody>
          ${scopedReports.map((r) => html`<tr><td class="strong">${r.title}</td><td>${fmtDate(r.period_start)}</td><td>${badge(r.state === 'published' ? 'Published' : 'In Preparation', r.state === 'published' ? 'green' : 'amber')}</td></tr>`)}
        </tbody></table></div>` : empty('No reports recorded yet'))}
      </div>`,
    };
  }

  // 5. DELIVERABLES
  if (tab === 'deliverables') {
    const mode = state.viewMode || 'list';
    return {
      title: `${agencyName} · Deliverables`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Deliverables</h1><p class="muted">Monitor commitments, execution progress and verified delivery across your accounts.</p></div>
          <div class="page-actions">
            <button class="btn btn-sm ${mode === 'list' ? 'btn-primary' : ''}" data-act="am.viewMode" data-agency="${agencyId}" data-mode="list">List View</button>
            <button class="btn btn-sm ${mode === 'timeline' ? 'btn-primary' : ''}" data-act="am.viewMode" data-agency="${agencyId}" data-mode="timeline">Timeline View</button>
          </div>
        </div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Monthly Committed</small><strong>${committedUnits}</strong><span>Total scope</span></div>
          <div class="kpi-strip-item"><small>Expected to Date</small><strong>${dueToDate}</strong><span>As of ${fmtDate(today)}</span></div>
          <div class="kpi-strip-item"><small>Verified Delivery</small><strong style="color:var(--green)">${verifiedUnits}</strong><span>Quality verified</span></div>
          <div class="kpi-strip-item"><small>Awaiting Internal Review</small><strong>${awaitingInternal.length}</strong><span>QA stage</span></div>
          <div class="kpi-strip-item"><small>Awaiting Client Approval</small><strong>${pendingApprovals.length}</strong><span>Client review</span></div>
          <div class="kpi-strip-item"><small>Delayed Deliverables</small><strong style="color:${delayedDeliv.length ? 'var(--red)' : 'inherit'}">${delayedDeliv.length}</strong><span>Past due date</span></div>
        </div>
        ${card(mode === 'timeline' ? 'Deliverable Timeline' : 'Deliverable Tracker', allDelivery.length ? (mode === 'timeline' ? html`<div class="list">
          ${allDelivery.slice().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).map((d) => html`<div class="list-row"><span class="mono small">${fmtDate(d.due)}</span><span class="list-main"><strong>${d.title}</strong><span class="muted small"> · ${d.clientName}</span></span>${d.accepted ? badge('Approved', 'green') : d.verified ? badge('Awaiting Client Approval', 'amber') : d.due < today ? badge('Delayed', 'red') : badge('In Progress', 'blue')}</div>`)}
        </div>` : html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Deliverable</th><th>Planned Date</th><th>Actual Date</th><th>Status</th><th>Evidence</th></tr></thead><tbody>
          ${allDelivery.map((d) => html`<tr><td class="strong">${d.clientName}</td><td>${d.title}</td><td>${fmtDate(d.due)}</td><td>${fmtDate(d.verified)}</td>
            <td>${d.accepted ? badge('Approved', 'green') : d.verified ? badge('Awaiting Client Approval', 'amber') : d.due < today ? badge('Delayed', 'red') : badge('In Progress', 'blue')}</td>
            <td>${d.proof || d.candidate ? deskForm(d.projectId, 'evidence', 'Review Proof', '', d.proof || d.candidate) : '—'}</td></tr>`)}
        </tbody></table></div>`) : empty('No deliverables in scope'))}
      </div>`,
    };
  }

  // 6. TASKS & DEPENDENCIES
  if (tab === 'tasks') {
    const sub = state.subTab || 'exec';
    const items = sub === 'client' ? allDeps : sub === 'mine' ? allTasks.filter((t) => t.owner === userId) : allTasks;
    return {
      title: `${agencyName} · Tasks & Dependencies`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Tasks &amp; Dependencies</h1><p class="muted">Keep execution teams and client stakeholders aligned.</p></div></div>
        ${clientBar}
        <nav class="page-actions" style="margin-bottom:14px">
          <button class="btn btn-sm ${sub === 'exec' ? 'btn-primary' : ''}" data-act="am.subTab" data-agency="${agencyId}" data-sub="exec">Execution Dependencies (${allTasks.length})</button>
          <button class="btn btn-sm ${sub === 'client' ? 'btn-primary' : ''}" data-act="am.subTab" data-agency="${agencyId}" data-sub="client">Client Dependencies (${allDeps.length})</button>
          <button class="btn btn-sm ${sub === 'mine' ? 'btn-primary' : ''}" data-act="am.subTab" data-agency="${agencyId}" data-sub="mine">My Tasks</button>
        </nav>
        ${card(sub === 'client' ? 'Client Dependencies' : sub === 'mine' ? 'My Assigned Tasks' : 'Execution Dependencies', items.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Task / Dependency</th><th>Due Date</th><th>Status</th></tr></thead><tbody>
          ${items.map((t) => html`<tr><td class="strong">${t.clientName}</td><td>${t.title}</td><td>${fmtDate(t.due)}</td><td>${badge(t.state || 'open', t.state === 'approved' ? 'green' : t.state === 'rework' ? 'red' : 'amber')}</td></tr>`)}
        </tbody></table></div>` : empty('No items in this view'))}
      </div>`,
    };
  }

  // 7. APPROVALS (Cross-Validation & Final Client Release)
  if (tab === 'approvals') {
    const scopedTaskList = (tasks as Row[]).filter((t) => scopedPids.has(t.project_id));
    const amQueue = scopedTaskList.filter((t) => resolveStage(t) === 'awaiting_am_approval');
    const releaseQueue = scopedTaskList.filter((t) => resolveStage(t) === 'awaiting_final_am_release');
    const clientQueue = scopedTaskList.filter((t) => resolveStage(t) === 'awaiting_client_approval');
    const releasedCount = scopedTaskList.filter((t) => resolveStage(t) === 'released_to_client' || t.state === 'approved').length;
    const clientNameOf = (pid: string) => clients.find((c) => c.id === projects.find((p) => p.id === pid)?.client_id)?.name || 'Client';
    return {
      title: `${agencyName} · Approvals`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Account Manager Approvals</h1><p class="muted">Cross-validate QC-approved submissions before Client release, and publish verified deliverables.</p></div>
          <div class="page-actions"><button class="btn btn-sm" type="button" data-act="am.runApprovalNudges" data-agency="${agencyId}">Run 48h Nudges</button></div>
        </div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Pending AM Cross-Validation</small><strong style="color:${amQueue.length ? 'var(--amber)' : 'inherit'}">${amQueue.length}</strong><span>QC approved</span></div>
          <div class="kpi-strip-item"><small>Awaiting Client Approval</small><strong>${clientQueue.length}</strong><span>In Client Portal</span></div>
          <div class="kpi-strip-item"><small>Ready for Final Release</small><strong style="color:${releaseQueue.length ? 'var(--blue)' : 'inherit'}">${releaseQueue.length}</strong><span>Evidence verified</span></div>
          <div class="kpi-strip-item"><small>Released to Client</small><strong style="color:var(--green)">${releasedCount}</strong><span>Completed delivery</span></div>
        </div>
        ${clientQueue.length ? card(`Awaiting Client Approval (${clientQueue.length})`, html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client / Service</th><th>Deliverable</th><th>Version</th><th>1-Click Approval</th></tr></thead><tbody>
          ${clientQueue.map((t) => html`<tr>
            <td><span class="strong">${clientNameOf(t.project_id)}</span><span class="muted small block">${t.details?.service || 'Service'}</span></td>
            <td><span class="strong">${t.title}</span></td>
            <td>${badge(`v${t.details?.current_version || 1}`, 'sky')}</td>
            <td><button class="btn btn-sm btn-primary" type="button" data-act="am.createApprovalLink" data-agency="${agencyId}" data-id="${t.id}">Generate 1-Click Link</button></td>
          </tr>`)}
        </tbody></table></div>`) : ''}
        ${card(`Pending AM Cross-Validation (${amQueue.length})`, amQueue.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client / Service</th><th>Requirement &amp; QC</th><th>Version</th><th>AM Decision</th></tr></thead><tbody>
          ${amQueue.map((t) => {
            const d = (t.details || {}) as Record<string, any>;
            const needClient = d.client_approval_required !== false;
            return html`<tr>
              <td><span class="strong">${clientNameOf(t.project_id)}</span><span class="muted small block">${d.service || 'Service'}</span></td>
              <td><span class="strong">${t.title}</span><span class="muted small block">${String(d.submitted_content || '').slice(0, 140)}…</span>
                ${d.report_payload ? html`<details style="margin-top:6px"><summary class="small" style="cursor:pointer;color:var(--red)">View 7-Section Monthly Performance Report</summary>
                  <div class="small" style="margin-top:6px;padding:8px;border:1px solid var(--border);border-radius:6px">
                    <div><strong>Objectives:</strong> ${d.report_payload.objectives || '—'}</div>
                    <div><strong>Completed:</strong> ${d.report_payload.work_completed || '—'}</div>
                    <div><strong>Metrics:</strong> ${d.report_payload.metrics || '—'}</div>
                    <div><strong>Observations:</strong> ${d.report_payload.observations || '—'}</div>
                    <div><strong>Dependencies:</strong> ${d.report_payload.dependencies || '—'}</div>
                    <div><strong>Next Actions:</strong> ${d.report_payload.upcoming_actions || '—'}</div>
                    <div><strong>Growth:</strong> ${d.report_payload.growth_opportunities || '—'}</div>
                  </div>
                </details>` : ''}
                ${d.human_qc?.notes ? html`<span class="muted small block">${badge('Internal AI/QC Note (Private)', 'gray')} ${d.human_qc.notes}</span>` : ''}
              </td>
              <td>${badge(`v${d.current_version || 1}`, 'sky')} ${d.qc_auto_advanced ? html`<button type="button" class="badge badge-green" style="border:0;cursor:pointer;margin-left:4px" data-act="workflow.openQcReport" data-agency="${agencyId}" data-id="${t.id}">Auto-Verified by AI · ${d.qc_score || 90}%</button>` : ''}</td>
              <td><form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" class="page-actions" style="margin:0">
                <input name="comment" placeholder="AM review note" style="min-width:140px">
                <button class="btn btn-sm btn-primary" type="submit" name="action" value="am_approve">${needClient ? 'Approve → Client' : 'Authorize Execution'}</button>
                <button class="btn btn-sm" type="submit" name="action" value="am_return">Return</button>
              </form></td>
            </tr>`;
          })}
        </tbody></table></div>` : empty('No submissions awaiting AM cross-validation'))}
        ${card(`Verified Deliverables Awaiting Final Release (${releaseQueue.length})`, releaseQueue.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client / Service</th><th>Deliverable &amp; Evidence</th><th>Final QC</th><th>Release</th></tr></thead><tbody>
          ${releaseQueue.map((t) => {
            const d = (t.details || {}) as Record<string, any>;
            const ev = (d.evidence || {}) as Record<string, any>;
            return html`<tr>
              <td><span class="strong">${clientNameOf(t.project_id)}</span><span class="muted small block">${d.service || 'Service'}</span></td>
              <td><span class="strong">${t.title}</span><span class="muted small block">${ev.work_description || ev.execution_notes || 'Evidence verified'}</span></td>
              <td class="small">${d.final_qc?.notes || 'Verified'}</td>
              <td><form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" class="page-actions" style="margin:0">
                <button class="btn btn-sm btn-primary" type="submit" name="action" value="am_release">Release to Client →</button>
              </form></td>
            </tr>`;
          })}
        </tbody></table></div>` : empty('No verified deliverables awaiting release'))}
      </div>`,
    };
  }

  // 8. CALENDAR
  if (tab === 'calendar') {
    const events = [
      ...allDelivery.map((d) => ({ date: d.due, title: d.title, client: d.clientName, kind: !d.verified && d.due < today ? 'Overdue' : 'Delivery Milestone', tone: !d.verified && d.due < today ? 'red' : 'green' })),
      ...allDeps.map((d) => ({ date: d.due, title: d.title, client: d.clientName, kind: 'Client Dependency', tone: 'amber' })),
    ].filter((e) => e.date).sort((a, b) => a.date.localeCompare(b.date));
    return {
      title: `${agencyName} · Calendar`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Calendar</h1><p class="muted">Stay organized across client commitments, meetings and delivery milestones.</p></div></div>
        ${clientBar}
        ${card('Delivery & Dependency Agenda', events.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Client</th><th>Item</th><th>Category</th></tr></thead><tbody>
          ${events.map((e) => html`<tr><td style="white-space:nowrap">${fmtDate(e.date)}</td><td class="strong">${e.client}</td><td>${e.title}</td><td>${badge(e.kind, e.tone)}</td></tr>`)}
        </tbody></table></div>` : empty('No scheduled events in scope'))}
      </div>`,
    };
  }

  // 9. MEETINGS (Prep Call + Meeting Intelligence)
  if (tab === 'meetings') {
    const sub = state.subTab || 'prep';
    return {
      title: `${agencyName} · Meetings`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Meetings · SutraMeet AI</h1><p class="muted">Prepare smarter, capture commitments and drive every conversation forward.</p></div></div>
        ${clientBar}
        <nav class="page-actions" style="margin-bottom:14px">
          <button class="btn btn-sm ${sub === 'prep' ? 'btn-primary' : ''}" data-act="am.subTab" data-agency="${agencyId}" data-sub="prep">Prep Call (AI Brief)</button>
          <button class="btn btn-sm ${sub === 'intel' ? 'btn-primary' : ''}" data-act="am.subTab" data-agency="${agencyId}" data-sub="intel">Meeting Intelligence</button>
        </nav>
        ${sub === 'intel' ? html`
          ${card('AI Scope-Creep & Margin Guard', html`
            <p class="muted small" style="margin-bottom:10px">Compare meeting notes or incoming client requests against the client's signed SOW before committing execution bandwidth.</p>
            <form data-submit="am.checkScopeCreep" data-agency="${agencyId}" class="workspace-form">
              <div class="grid-2">
                <label>Client<select name="clientId" required>${clients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}</select></label>
                <label>Source Type<select name="sourceType"><option value="meeting_notes">Meeting Notes</option><option value="client_request">Client Request</option><option value="revision_cycle">Extra Revision Cycle</option></select></label>
              </div>
              <label>Meeting Notes or Request Text<textarea name="textContent" rows="4" required placeholder="e.g., Client asked for 10 extra Reddit threads and a new Instagram Reels campaign this month..."></textarea></label>
              <button class="btn btn-primary btn-sm" type="submit">Check Scope Creep</button>
            </form>
            ${(() => {
              const sc = (state as Record<string, any>).scopeCreep;
              if (!sc) return '';
              return sc.is_out_of_scope
                ? html`<div class="alert alert-error" style="margin-top:12px"><strong>Out-of-Scope Work Detected (${sc.confidence} confidence):</strong> ${sc.matched_sow_clause}
                  <div style="margin-top:8px"><button type="button" class="btn btn-sm btn-primary" data-act="am.reviewChangeOrder" data-agency="${agencyId}">Review Draft Add-on Quote</button></div>
                </div>`
                : html`<div class="alert alert-info" style="margin-top:12px"><strong>Within Signed SOW:</strong> ${sc.matched_sow_clause}</div>`;
            })()}
          `)}
          ${card('Meeting Intelligence · Auto-Action Creator & Recap', html`
            <p class="muted small" style="margin-bottom:10px">Extract trackable workspace tasks, client dependencies, and a ready-to-send client recap email from meeting transcripts or notes.</p>
            <form data-submit="am.extractMeetingActions" data-agency="${agencyId}" class="workspace-form">
              <label>Client<select name="clientId" required>${clients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}</select></label>
              <label>Meeting Transcript / Notes<textarea name="transcriptText" rows="4" required placeholder="Paste call notes or transcript to extract action items & client recap..."></textarea></label>
              <button class="btn btn-primary btn-sm" type="submit">Extract Action Items &amp; Recap</button>
            </form>
            ${(() => {
              const ma = (state as Record<string, any>).meetingActions;
              if (!ma) return '';
              const items = Array.isArray(ma.action_items) ? ma.action_items : [];
              return html`<div style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px">
                <p class="small"><strong>Summary:</strong> ${ma.summary}</p>
                <form data-submit="am.confirmMeetingActions" data-agency="${agencyId}" data-client="${ma.clientId || ''}" class="stack" style="gap:8px;margin-top:10px">
                  ${items.map((it: any, idx: number) => html`<label style="display:flex;align-items:flex-start;gap:8px;padding:8px;border:1px solid var(--border);border-radius:6px">
                    <input type="checkbox" name="pick_${idx}" checked />
                    <span><strong>${it.title}</strong> <span class="muted small">(${it.assignee_role_or_department} · Due in ${it.due_in_days}d)</span>
                    ${it.is_client_dependency ? badge('Client Dependency', 'amber') : ''} ${it.is_out_of_scope_flag ? badge('Scope Flag', 'red') : ''}
                    <span class="muted small block">${it.description}</span></span>
                  </label>`)}
                  <div class="page-actions"><button class="btn btn-primary btn-sm" type="submit">Create Selected Tasks in Workspace</button></div>
                </form>
                <div style="margin-top:12px;padding:10px;border:1px solid var(--border);border-radius:6px;background:var(--bg)">
                  <div class="small"><strong>Client Recap Draft:</strong> ${ma.client_recap_email?.subject || ''}</div>
                  <pre class="small" style="white-space:pre-wrap;margin:6px 0 0;font-family:inherit">${ma.client_recap_email?.body_text || ''}</pre>
                </div>
              </div>`;
            })()}
          `)}
        `
        : card('Prep Call · AI-Powered Meeting Preparation', html`
          <div class="kpi-strip">
            <div class="kpi-strip-item"><small>Verified Deliverables</small><strong>${verifiedUnits} / ${committedUnits}</strong><span>Work completed</span></div>
            <div class="kpi-strip-item"><small>Delivery Risks</small><strong style="color:${delayedDeliv.length ? 'var(--red)' : 'inherit'}">${delayedDeliv.length}</strong><span>Delayed items</span></div>
            <div class="kpi-strip-item"><small>Client Dependencies</small><strong>${pendingApprovals.length + pendingClientDeps.length}</strong><span>Approvals &amp; inputs</span></div>
            <div class="kpi-strip-item"><small>Growth Topics</small><strong>${allGrowth.length}</strong><span>Expansion ideas</span></div>
          </div>
          <h4 style="margin:12px 0 8px">Suggested Discussion Agenda (${selectedClient?.name || 'Portfolio'})</h4>
          <ul class="problem-list" style="margin:0;padding-left:18px">
            <li>Delivery status: ${verifiedToDate} of ${dueToDate} deliverables verified to date (${dh.score != null ? dh.score + '%' : dh.label}).</li>
            ${pendingApprovals.length ? html`<li>Pending client approvals (${pendingApprovals.length}): ${pendingApprovals.slice(0, 3).map((d) => d.title).join(', ')}.</li>` : ''}
            ${pendingClientDeps.length ? html`<li>Required client inputs (${pendingClientDeps.length}): ${pendingClientDeps.slice(0, 3).map((d) => d.title).join(', ')}.</li>` : ''}
            ${delayedDeliv.length ? html`<li>Recovery plan for delayed items: ${delayedDeliv.slice(0, 3).map((d) => d.title).join(', ')}.</li>` : ''}
          </ul>`)}
      </div>`,
    };
  }

  // 10. DOCUMENTS
  if (tab === 'documents') {
    const docs = [
      ...scopedReports.map((r) => ({ name: r.title, client: clients.find((c) => c.id === projects.find((p) => p.id === r.project_id)?.client_id)?.name || 'Client', cat: 'Performance Reports', date: r.period_start, vis: r.state === 'published' ? 'Shared with Client' : 'Internal Only', projectId: '', fileId: '' })),
      ...allDelivery.filter((d) => d.proof || d.candidate).map((d) => ({ name: d.title + ' · Proof', client: d.clientName, cat: 'Deliverables & Evidence', date: d.verified, vis: d.proof ? 'Shared with Client' : 'Internal Only', projectId: d.projectId, fileId: d.proof || d.candidate })),
      ...scopedInvoices.filter((i) => i.file_id).map((i) => ({ name: i.external_no || i.phase, client: clients.find((c) => c.id === projects.find((p) => p.id === i.project_id)?.client_id)?.name || 'Client', cat: 'Commercial Documents', date: i.invoice_on, vis: 'Shared with Client', projectId: i.project_id, fileId: i.file_id })),
    ];
    return {
      title: `${agencyName} · Documents`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Documents</h1><p class="muted">Manage everything related to your client engagements in one organized workspace.</p></div></div>
        ${clientBar}
        ${card('Document Repository', docs.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Document Name</th><th>Client</th><th>Category</th><th>Updated On</th><th>Visibility</th><th>Action</th></tr></thead><tbody>
          ${docs.map((d) => html`<tr><td class="strong">${d.name}</td><td>${d.client}</td><td>${badge(d.cat, 'gray')}</td><td>${fmtDate(d.date)}</td><td>${badge(d.vis, d.vis === 'Shared with Client' ? 'green' : 'amber')}</td>
            <td>${d.fileId ? deskForm(d.projectId, d.cat === 'Commercial Documents' ? 'invoice' : 'evidence', 'Download', '', d.fileId) : '—'}</td></tr>`)}
        </tbody></table></div>` : empty('No documents found'))}
      </div>`,
    };
  }

  // 11. BILLING & INVOICES
  if (tab === 'billing') {
    return {
      title: `${agencyName} · Billing & Invoices`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Billing &amp; Invoices</h1><p class="muted">Stay informed about the commercial health of your assigned accounts.</p></div></div>
        ${clientBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Total Invoiced</small><strong>${fmtMoney(currency, totalInvoiced)}</strong><span>Issued invoices</span></div>
          <div class="kpi-strip-item"><small>Payments Received</small><strong style="color:var(--green)">${fmtMoney(currency, totalPaid)}</strong><span>Verified collections</span></div>
          <div class="kpi-strip-item"><small>Outstanding Amount</small><strong style="color:${totalOutstanding > 0 ? 'var(--red)' : 'var(--green)'}">${fmtMoney(currency, totalOutstanding)}</strong><span>Balance due</span></div>
        </div>
        ${card('Invoice Register (Read-Only)', scopedInvoices.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Invoice</th><th>Invoice Date</th><th>Due Date</th><th style="text-align:right">Amount</th><th style="text-align:right">Outstanding</th><th>Status</th></tr></thead><tbody>
          ${scopedInvoices.map((i) => {
            const b = scopedBalances.find((x) => x.id === i.id);
            const out = Number(b?.outstanding_minor ?? i.gross_minor ?? 0);
            return html`<tr><td class="strong">${i.external_no || i.phase}</td><td>${fmtDate(i.invoice_on)}</td><td>${fmtDate(i.due_on)}</td><td style="text-align:right">${fmtMoney(i.currency, i.gross_minor)}</td><td style="text-align:right">${fmtMoney(i.currency, out)}</td><td>${badge(out === 0 ? 'Paid' : i.due_on < today ? 'Overdue' : 'Issued', out === 0 ? 'green' : i.due_on < today ? 'red' : 'blue')}</td></tr>`;
          })}
        </tbody></table></div>` : empty('No issued invoices in scope'))}
      </div>`,
    };
  }

  // 12. GROWTH OPPORTUNITIES
  if (tab === 'growth') {
    const scanned = ((state as Record<string, any>).whitespaceOpps as any[] | undefined) || [];
    return {
      title: `${agencyName} · Growth Opportunities`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Growth Opportunities</h1><p class="muted">Detect white-space service gaps, generate fixed cross-sell playbooks, and build 16:9 Expansion Decks.</p></div>
          <div class="page-actions">
            <button class="btn btn-primary btn-sm" type="button" data-act="growth.scanWhitespace" data-agency="${agencyId}" data-client="${state.clientId || ''}">Scan White-Space Opportunities</button>
          </div>
        </div>
        ${clientBar}
        ${clients.length ? card('Pro Cross-Sell Playbook Generator', html`<div class="page-actions">${clients.map((c) => html`<button class="btn btn-sm" type="button" data-act="growth.crossSellPitch" data-agency="${agencyId}" data-client="${c.id}">Cross-Sell Pitch: ${c.name}</button>`)}</div>`) : ''}
        ${scanned.length ? card(`Detected White-Space Opportunities (${scanned.length})`, html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Missing Service</th><th>Evidence &amp; Rationale</th><th>Actions</th></tr></thead><tbody>
          ${scanned.map((o: any, idx: number) => html`<tr><td class="strong">${o.clientName}</td><td>${badge(o.targetService, 'blue')}</td><td class="small">${o.rationale}</td>
            <td><div class="page-actions" style="flex-wrap:wrap;gap:4px">
              <button class="btn btn-sm" type="button" data-act="growth.crossSellPitch" data-agency="${agencyId}" data-client="${o.clientId || ''}">Cross-Sell Pitch</button>
              <button class="btn btn-sm" type="button" data-act="growth.convertToTask" data-agency="${agencyId}" data-client="${o.clientId || ''}" data-title="Expansion Kickoff: ${o.targetService} for ${o.clientName}" data-service="${o.targetService}">Convert → Task</button>
              <button class="btn btn-sm btn-primary" type="button" data-act="growth.generateDeck" data-agency="${agencyId}" data-idx="${idx}" data-scope="am">16:9 Deck</button>
            </div></td></tr>`)}
        </tbody></table></div>`) : ''}
        ${card('Opportunity Portfolio', allGrowth.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Service</th><th>Evidence</th><th style="text-align:right">Est. Monthly Value</th><th>Stage</th></tr></thead><tbody>
          ${allGrowth.map((g) => html`<tr><td class="strong">${g.clientName}</td><td>${g.target_service}</td><td class="small">${g.finding}</td><td style="text-align:right">${fmtMoney(g.currency, g.monthly_increment_minor)}</td><td>${badge(growthStages[Math.max(0, ['identified', 'review', 'ready', 'pitched', 'negotiation', 'won', 'lost', 'hold'].indexOf(g.state))] || g.state, g.state === 'won' ? 'green' : 'blue')}</td></tr>`)}
        </tbody></table></div>` : empty('No growth opportunities identified yet', 'Click "Scan White-Space Opportunities" above to surface evidence-backed cross-sell gaps.'))}
      </div>`,
    };
  }

  // 13. ASK SUTRAM
  if (tab === 'ask') {
    const v = scopedViews[0]?.view;
    return {
      title: `${agencyName} · Ask Sutram`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">What would you like to know about your accounts?</h1><p class="muted">Instant, permission-controlled intelligence across your assigned client portfolio.</p></div></div>
        ${clientBar}
        ${renderWorkspaceAskSutram({
          workspaceKey: `am:${agencyId}`,
          role: 'account_manager',
          agencyId,
          userName: userName || 'Account Manager',
          greetingSummary: `${clients.length} assigned client(s) · ${pendingApprovals.length} pending client approval(s) · ${delayedDeliv.length} delayed deliverable(s).`,
          suggestedPrompts: [
            'Which clients require my attention today?',
            'Show me the approvals waiting for my review.',
            'What deliverables are delayed across my accounts?',
            'Prepare me for tomorrow\'s client meeting.',
          ],
          context: {
            clients: clients.map((c) => c.name),
            pendingApprovalsCount: pendingApprovals.length,
            delayedCount: delayedDeliv.length,
            verifiedUnits,
            committedUnits,
            reportingPeriod: range,
          },
          fallbackFn: (q) => (v ? askWorkspace(v, q) : ''),
          navFn: (q) => {
            const ql = q.toLowerCase();
            const links: { label: string; href: string }[] = [];
            if (/approv/.test(ql)) links.push({ label: 'Open Approvals', href: `${base}/approvals` });
            if (/meet|prep/.test(ql)) links.push({ label: 'Open Meetings', href: `${base}/meetings` });
            if (/deliver|delay/.test(ql)) links.push({ label: 'Open Deliverables', href: `${base}/deliverables` });
            return links;
          },
        })}
      </div>`,
    };
  }

  // 14. SETTINGS
  return {
    title: `${agencyName} · Account Settings`,
    page: html`<div class="page">
      <div class="page-head"><div><h1 style="margin:0">Settings</h1><p class="muted">Manage your profile, preferences and workspace experience.</p></div></div>
      ${card('My Profile & Access Summary', html`<div class="table-wrap"><table class="data-table"><tbody>
        <tr><th scope="row">Name</th><td class="strong">${userName}</td></tr>
        <tr><th scope="row">Email</th><td>${userEmail}</td></tr>
        <tr><th scope="row">Agency</th><td>${agencyName}</td></tr>
        <tr><th scope="row">Role</th><td>${badge(role, 'blue')}</td></tr>
        <tr><th scope="row">Assigned Clients</th><td>${clients.map((c) => c.name).join(', ') || 'None'}</td></tr>
      </tbody></table></div>`)}
      ${card('Appearance & Security', html`<div class="page-actions">
        <button class="btn" data-act="acct.theme">Toggle Light / Dark Mode</button>
        <a class="btn" href="#/account">My Access</a>
        <button class="btn" data-act="acct.signout">Sign Out</button>
      </div>`)}
    </div>`,
  };
}
