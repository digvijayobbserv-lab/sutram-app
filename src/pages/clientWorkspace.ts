import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { viewState, rerender } from '../app/core.ts';
import { askWorkspace, compareDelivery, money } from '../core/operationalAnswers.ts';
import { renderWorkspaceAskSutram } from '../components/askSutramHelper.ts';
import type { Collection, OperationRow } from '../core/operations.ts';
import { resolveStage } from '../core/workflowEngine.ts';
import { fetchWorkspaceBundle, synthesizeProjectViews, type WorkspaceBundle } from '../data/workspaceBundle.ts';
import { DashboardHeader, dashboardSkeleton, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';

type Row = Record<string, any>;

export const CLIENT_NAV_GROUPS = [
  { heading: 'OVERVIEW', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'scope', label: 'Scope & Agreement', icon: 'folder' },
    { id: 'reports', label: 'Performance & Reports', icon: 'chart' },
  ]},
  { heading: 'COLLABORATION', items: [
    { id: 'deliverables', label: 'Deliverables', icon: 'checkSquare' },
    { id: 'actions', label: 'My Actions', icon: 'clock' },
    { id: 'approvals', label: 'Approvals', icon: 'thumbsUp' },
    { id: 'documents', label: 'Documents', icon: 'file' },
    { id: 'billing', label: 'Billing & Invoices', icon: 'receipt' },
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

const fmtMoney = (currency: string | undefined, minor: unknown) => {
  if (minor == null || !currency) return 'Unavailable';
  const n = typeof minor === 'bigint' ? minor : typeof minor === 'number' && Number.isSafeInteger(minor) ? BigInt(minor) : typeof minor === 'string' && /^-?\d+$/.test(minor) ? BigInt(minor) : null;
  if (n === null) return 'Unavailable';
  const v = n < 0n ? -n : n;
  const sym = currency === 'INR' ? '₹' : currency + ' ';
  const frac = v % 100n;
  return (n < 0n ? '-' : '') + sym + (v / 100n).toLocaleString('en-IN') + (frac ? '.' + String(frac).padStart(2, '0') : '');
};

const healthOf = (expected: number, verified: number) => {
  if (!expected) return { label: 'Not Yet Due', tone: 'gray', score: null as number | null };
  const s = Math.round((verified / expected) * 100);
  if (s >= 100) return { label: 'On Schedule', tone: 'green', score: s };
  if (s >= 80) return { label: 'On Track', tone: 'green', score: s };
  if (s >= 50) return { label: 'Needs Attention', tone: 'amber', score: s };
  return { label: 'At Risk', tone: 'red', score: s };
};

async function loadClientWorkspace(agencyId: string, clientId: string, userId: string) {
  let bundle: WorkspaceBundle | null = null;
  try {
    bundle = await fetchWorkspaceBundle(agencyId, { role: 'client', clientId });
    const projects = (bundle.projects || []).filter((p: any) => p.client_id === clientId);
    const pids = new Set(projects.map((p: any) => p.id));
    const allTasks = (bundle.tasks || []) as OperationRow[];
    const tasks = allTasks.filter((w) => pids.has(w.project_id) && (w.kind === 'task' || !w.kind));
    const dependencies = allTasks.filter((w) => pids.has(w.project_id) && w.kind === 'dependency');
    const reports = ((bundle.reports?.length ? bundle.reports : allTasks) as OperationRow[]).filter(
      (r) =>
        pids.has(r.project_id) &&
        r.state === 'published' &&
        r.details?.report_kind !== 'growth_whitespace_scan' &&
        (r.details?.report_kind !== 'growth_intelligence_pdf' ||
          (r.details?.meta?.audience === 'client' && r.details?.meta?.clientApproved)),
    );
    const contracts = (bundle.contracts || []).filter((c: any) => pids.has(c.project_id));
    const invoices = (bundle.invoices || []).filter((i: any) => pids.has(i.project_id) && i.state !== 'draft');
    const balances = (bundle.balances || []).filter((b: any) => pids.has(b.project_id) && invoices.some((i: any) => i.id === b.id));
    const views = synthesizeProjectViews(bundle, clientId) as Row[];
    return { projects, tasks, dependencies, contracts, views, reports, invoices, balances, userId, bundle };
  } catch {
    bundle = null;
  }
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
  const projectsPromise = read('projects').catch(() => []);
  const viewsPromise = Promise.race([
    projectsPromise.then((allP) =>
      Promise.all(allP.filter((p) => p.client_id === clientId && p.status === 'active').map(async (p) => {
        try {
          const res = await accountApi<any>('/workspace', { method: 'POST', body: { a: agencyId, p: p.id, cmd: 'view', d: { client: clientId } }, signal: AbortSignal.timeout(1200) });
          return res.result ? { project: p, view: res.result } : null;
        } catch { return null; }
      })).then((arr) => arr.filter((x): x is Row => Boolean(x))),
    ).catch(() => []),
    new Promise<Row[]>((resolve) => setTimeout(() => resolve([]), 1300)),
  ]);
  const [allProjects, allTasks, allDeps, allReports, allContracts, allInvoices, allBalances, views] = await Promise.all([
    projectsPromise,
    read('work', 'task').catch(() => []),
    read('work', 'dependency').catch(() => []),
    read('work', 'report').catch(() => []),
    read('contracts').catch(() => []),
    read('invoices').catch(() => []),
    read('balances').catch(() => []),
    viewsPromise,
  ]);
  const projects = allProjects.filter((p) => p.client_id === clientId);
  const pids = new Set(projects.map((p) => p.id));
  const tasks = allTasks.filter((t) => pids.has(t.project_id));
  const dependencies = allDeps.filter((d) => pids.has(d.project_id));
  const contracts = allContracts.filter((c) => pids.has(c.project_id));
  const reports = allReports.filter(
    (r) =>
      pids.has(r.project_id) &&
      r.state === 'published' &&
      r.details?.report_kind !== 'growth_whitespace_scan' &&
      (r.details?.report_kind !== 'growth_intelligence_pdf' ||
        (r.details?.meta?.audience === 'client' && r.details?.meta?.clientApproved)),
  );
  const invoices = allInvoices.filter((i) => pids.has(i.project_id) && i.state !== 'draft');
  const balances = allBalances.filter((b) => pids.has(b.project_id) && invoices.some((i) => i.id === b.id));
  return { projects, tasks, dependencies, contracts, views, reports, invoices, balances, userId, bundle };
}

export function clientWorkspacePage(opts: {
  agencyId: string;
  agencyName: string;
  clientId: string;
  clientName: string;
  role: string;
  userId: string;
  userName: string;
  userEmail: string;
  pageTab: string;
  resource: any;
}): { page: Raw; title: string } {
  const { agencyId, agencyName, clientId, clientName, role, userId, userName, userEmail, pageTab, resource } = opts;
  const tab = pageTab || 'dashboard';
  const key = `portal:${agencyId}:${clientId}:workspace`;
  const state = viewState(key + ':ui', { subTab: '', viewMode: 'list', docCat: '', question: '' });
  const res = resource(key, () => loadClientWorkspace(agencyId, clientId, userId));
  const base = `#/portal/${agencyId}/${clientId}`;
  const isCommercial = role === 'client_admin' || role === 'finance';

  if (res.status === 'loading' || !res.data) {
    return {
      title: `${clientName} · Client Workspace`,
      page: html`<div class="page">${res.error ? card(clientName, alertBox('error', 'Unable to load authorized client records.')) : dashboardSkeleton(clientName)}</div>`,
    };
  }

  const { projects, tasks, dependencies = [], contracts, views, reports, invoices, balances, bundle } = res.data as Awaited<ReturnType<typeof loadClientWorkspace>>;
  const { range: activeRange } = getResolvedWorkspaceRange(key, 'this_month', bundle?.timeZone || 'Asia/Kolkata');
  const projectOf = (pid?: string) => projects.find((p) => p.id === pid)?.name || clientName;
  const primary = views[0];
  const v = primary?.view;
  const today = v?.today || new Date().toISOString().slice(0, 10);
  const viewDelivery: Row[] = views.flatMap((x) => (x.view.delivery || []).map((d: Row) => ({ ...d, projectName: x.project.name, projectId: x.project.id, currency: x.view.currency })));
  const allDelivery: Row[] = viewDelivery.length ? viewDelivery : tasks.map((t) => ({
    id: t.id,
    title: t.title || 'Deliverable',
    due: t.due_on || '',
    verified: t.state === 'approved',
    accepted: t.state === 'approved',
    quantity: 1,
    projectName: projects.find((p) => p.id === t.project_id)?.name || clientName,
    projectId: t.project_id,
    currency: invoices[0]?.currency || 'INR',
  }));
  const allDeps: Row[] = views.flatMap((x) => (x.view.work || []).filter((w: Row) => w.kind === 'dependency').map((d: Row) => ({ ...d, projectName: x.project.name, projectId: x.project.id })));
  const viewServices = Array.from(new Set(views.flatMap((x) => x.view.purchased || []))) as string[];
  const services = viewServices.length ? viewServices : Array.from(new Set([
    ...contracts.map((c: Row) => String(c.terms?.service || '')).filter(Boolean),
    ...projects.map((p) => String(p.name || '')).filter(Boolean),
  ]));
  const pendingApprovals = allDelivery.filter((d) => d.verified && !d.accepted);
  const verifiedUnits = allDelivery.filter((d) => d.verified).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const committedUnits = allDelivery.reduce((s, d) => s + Number(d.quantity || 1), 0);
  const dueToDate = allDelivery.filter((d) => !d.due || d.due <= today).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const verifiedToDate = allDelivery.filter((d) => d.verified && (!d.due || d.due <= today)).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const health = healthOf(dueToDate, verifiedToDate);
  const pendingActions = allDeps.filter((d) => d.state !== 'approved' && d.state !== 'complete');
  const currency = v?.currency || invoices[0]?.currency || 'INR';
  const totalInvoiced = balances.reduce((s, b) => s + Number(b.gross_minor || 0), 0);
  const totalPaid = balances.reduce((s, b) => s + Number(b.received_minor || 0), 0);
  const totalOutstanding = balances.reduce((s, b) => s + Number(b.outstanding_minor || 0), 0);
  const overdueInvoices = invoices.filter((i) => {
    const bal = balances.find((b) => b.id === i.id);
    return Number(bal?.outstanding_minor || 0) > 0 && i.due_on && i.due_on < today;
  });

  const actionForm = (projectId: string, cmd: string, label: string, content: any = '', id = '') =>
    html`<form class="workspace-form" data-submit="acct.desk" data-agency="${agencyId}" data-client="${clientId}" data-project="${projectId}" data-command="${cmd}" data-id="${id}">${content}<button class="btn btn-sm btn-primary" type="submit">${label}</button></form>`;

  // 1. DASHBOARD
  if (tab === 'dashboard') {
    const priorityItems = [
      ...pendingApprovals.slice(0, 3).map((d) => ({ title: `Approve deliverable: ${d.title}`, sub: `Due ${fmtDate(d.due)}`, tone: 'amber', href: `${base}/approvals`, badge: 'Awaiting Your Approval' })),
      ...pendingActions.slice(0, 2).map((d) => ({ title: d.title, sub: d.projectName, tone: 'red', href: `${base}/actions`, badge: 'Action Required' })),
      ...(isCommercial ? overdueInvoices.slice(0, 2).map((i) => ({ title: `Invoice ${i.external_no || i.phase} overdue`, sub: `Due ${fmtDate(i.due_on)}`, tone: 'red', href: `${base}/billing`, badge: 'Overdue' })) : []),
    ].slice(0, 5);

    const kpiStrip = html`<div class="kpi-strip">
      <div class="kpi-strip-item"><small>Active Services</small><strong>${services.length || projects.length}</strong><span>${agencyName}</span></div>
      <div class="kpi-strip-item"><small>Verified Deliverables</small><strong>${verifiedUnits} / ${committedUnits}</strong><span>Current engagement</span></div>
      <div class="kpi-strip-item"><small>Delivery Health</small><strong style="color:var(--${health.tone === 'red' ? 'red' : health.tone === 'green' ? 'green' : 'text'})">${health.score != null ? `${health.score}%` : health.label}</strong><span>${health.label}</span></div>
      <div class="kpi-strip-item"><small>Pending Actions</small><strong>${pendingActions.length}</strong><span>Client inputs</span></div>
      <div class="kpi-strip-item"><small>Pending Approvals</small><strong style="color:${pendingApprovals.length ? 'var(--red)' : 'inherit'}">${pendingApprovals.length}</strong><span>Awaiting your review</span></div>
      ${isCommercial ? html`<div class="kpi-strip-item"><small>Outstanding Amount</small><strong>${fmtMoney(currency, totalOutstanding)}</strong><span>${overdueInvoices.length ? `${overdueInvoices.length} overdue` : 'Up to date'}</span></div>` : ''}
    </div>`;

    const perfCard = card('Performance that matters', html`
      <p class="muted small" style="margin-bottom:12px">Outcomes and verified progress from your active services and published reports.</p>
      <div class="kpi-strip" style="margin-bottom:12px">
        <div class="kpi-strip-item"><small>Published Reports</small><strong>${reports.length}</strong><span>Shared by ${agencyName}</span></div>
        <div class="kpi-strip-item"><small>Verified to Date</small><strong>${verifiedToDate} / ${dueToDate}</strong><span>Expected by ${fmtDate(today)}</span></div>
        <div class="kpi-strip-item"><small>Accepted by You</small><strong>${allDelivery.filter((d) => d.accepted).length}</strong><span>Completed sign-offs</span></div>
      </div>
      <a class="btn btn-sm" href="${base}/reports">View Performance Report →</a>`);

    const delivCard = card('From commitments to completion', html`
      ${services.length ? services.map((svc) => {
        const pct = health.score ?? 0;
        return html`<div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;margin-bottom:4px"><strong class="small">${svc}</strong><span class="small muted">${verifiedToDate} / ${dueToDate} verified</span></div>
          ${progress(Math.min(pct, 100), { tone: pct >= 80 ? 'green' : pct >= 50 ? 'amber' : 'red', size: 'sm' })}
        </div>`;
      }) : empty('No active service milestones yet', 'Your delivery progress will appear here once scope is active.')}
      <a class="btn btn-sm" href="${base}/deliverables">View All Deliverables →</a>`);

    const attentionCard = card("Let's keep things moving", priorityItems.length ? html`<div class="list">
      ${priorityItems.map((it) => html`<a class="list-row" href="${it.href}"><span class="list-main"><strong>${it.title}</strong><span class="muted small"> · ${it.sub}</span></span>${badge(it.badge, it.tone)}</a>`)}
    </div>` : empty("You're all caught up", 'New approval requests or required inputs will appear here.'), { pad: false, actions: html`<a class="btn btn-sm" href="${base}/approvals">View All</a>` });

    const askPanel = html`<section class="card" style="background:#101010;color:#fff;border-color:#262626;margin-top:16px">
      <div class="card-head" style="border-bottom-color:#262626"><div><h3 style="color:#fff">Your engagement. Instantly understood.</h3><span class="small" style="color:#a3a3a3">Ask anything about your performance, deliverables, commitments or pending actions.</span></div><span class="badge badge-red">Ask Sutram</span></div>
      <div class="card-body">
        <div class="page-actions" style="margin-bottom:12px">
          <a class="btn btn-sm btn-primary" href="${base}/ask">Open Ask Sutram →</a>
          <a class="btn btn-sm" style="background:#1f1f1f;color:#fff;border-color:#333" href="${base}/scope">View Scope &amp; Agreement</a>
        </div>
      </div>
    </section>`;

    return {
      title: `${clientName} · Dashboard`,
      page: html`<div class="page">
        ${DashboardHeader({
          workspaceKey: key,
          agencyId,
          role: 'client',
          clientId,
          title: 'Your engagement at a glance',
          subtitle: `Welcome, ${userName.split(' ')[0]} · ${clientName} with ${agencyName}`,
          askHref: `${base}/ask`,
          bundle,
          defaultPreset: 'this_month',
          showDateFilter: true,
          showComparison: false,
          onRefreshTrigger: key,
        })}
        ${kpiStrip}
        <div class="grid-2" style="margin-bottom:16px">${perfCard}${delivCard}</div>
        <div class="grid-2" style="margin-bottom:16px">${attentionCard}${card('Recent Updates', reports.length || allDelivery.some((d) => d.verified) ? html`<div class="list">
          ${reports.slice(0, 3).map((r) => html`<a class="list-row" href="${base}/reports"><span class="list-main"><strong>Report released:</strong> ${r.title}</span><span class="muted small">${fmtDate(r.period_start)}</span></a>`)}
          ${allDelivery.filter((d) => d.verified).slice(0, 3).map((d) => html`<a class="list-row" href="${base}/deliverables"><span class="list-main"><strong>Deliverable verified:</strong> ${d.title}</span><span class="muted small">${fmtDate(d.verified)}</span></a>`)}
        </div>` : empty('No recent updates', 'Published deliverables and reports will appear here.'), { pad: false })}</div>
        ${card('Your Account Team', html`<p class="muted small">Managed by <strong>${agencyName}</strong> · Dedicated delivery &amp; account support for ${services.join(', ') || 'your active engagement'}.</p>`)}
        ${askPanel}
      </div>`,
    };
  }

  // 2. SCOPE & AGREEMENT
  if (tab === 'scope') {
    return {
      title: `${clientName} · Scope & Agreement`,
      page: html`<div class="page">
        <div class="page-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><h1 style="margin:0">Scope &amp; Agreement</h1><p class="muted">Complete visibility into your engagement, agreed services and delivery commitments.</p></div><button class="btn btn-sm" data-act="doc.generate" data-agency="${agencyId}" data-client="${clientId}" data-cname="${clientName}" data-role="${role}" data-audience="client" data-tpl="statement_of_work" data-fmt="pdf" data-title="${clientName} — Statement of Work">Download SOW PDF</button></div>
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Client</small><strong>${clientName}</strong><span>${agencyName}</span></div>
          <div class="kpi-strip-item"><small>Active Services</small><strong>${services.length || '—'}</strong><span>${services.join(', ') || 'Pending'}</span></div>
          <div class="kpi-strip-item"><small>Active Projects</small><strong>${projects.length}</strong><span>Authorized engagement</span></div>
          <div class="kpi-strip-item"><small>Monthly Committed</small><strong>${committedUnits}</strong><span>Scheduled deliverables</span></div>
        </div>
        ${card('What we are committed to delivering', allDelivery.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Deliverable</th><th>Project</th><th style="text-align:right">Committed Quantity</th><th>Delivery Timeline</th><th>Status</th></tr></thead>
          <tbody>${allDelivery.map((d) => html`<tr><td class="strong">${d.title}</td><td>${d.projectName}</td><td style="text-align:right">${d.quantity || 1}</td><td>${fmtDate(d.due)}</td><td>${d.verified ? badge('Delivered', 'green') : badge('Scheduled', 'blue')}</td></tr>`)}</tbody>
        </table></div>` : empty('No committed deliverables visible', 'Your signed scope and deliverables will appear here once finalized.'))}
        ${isCommercial ? card('Commercial Commitments', invoices.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Phase / Reference</th><th>Service Period</th><th>Billing Due</th><th style="text-align:right">Amount (incl. Tax)</th><th>Status</th></tr></thead>
          <tbody>${invoices.map((i) => html`<tr><td class="strong">${i.external_no || i.phase}</td><td>${fmtDate(i.invoice_on)}</td><td>${fmtDate(i.due_on)}</td><td style="text-align:right">${fmtMoney(i.currency, i.gross_minor)}</td><td>${badge(i.state === 'historical' ? 'Issued' : i.state, 'blue')}</td></tr>`)}</tbody>
        </table></div>` : empty('No commercial schedules published')) : ''}
      </div>`,
    };
  }

  // 3. PERFORMANCE & REPORTS
  if (tab === 'reports') {
    const sub = state.subTab || 'overview';
    return {
      title: `${clientName} · Performance & Reports`,
      page: html`<div class="page">
        <div class="page-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><h1 style="margin:0">Performance &amp; Reports</h1><p class="muted">Understand the impact of your engagement through meaningful performance insights.</p></div><button class="btn btn-primary btn-sm" data-act="doc.generate" data-agency="${agencyId}" data-client="${clientId}" data-cname="${clientName}" data-role="${role}" data-audience="client" data-tpl="performance_report" data-fmt="pdf" data-title="${clientName} — Performance Report">Download Performance PDF</button></div>
        <nav class="page-actions" style="margin-bottom:16px">
          ${[['overview', 'Performance Overview'], ['service', 'Service Performance'], ['library', 'Report Library']].map(([id, lbl]) =>
            html`<button class="btn ${sub === id ? 'btn-primary' : ''}" data-act="portal.subTab" data-agency="${agencyId}" data-client="${clientId}" data-sub="${id}">${lbl}</button>`)}
        </nav>
        ${sub === 'library' ? card('Report Library', reports.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Report Name</th><th>Reporting Period</th><th>Status</th><th>Preview &amp; Download</th></tr></thead>
          <tbody>${reports.map((r) => html`<tr><td class="strong">${r.title}</td><td>${fmtDate(r.period_start)}</td><td>${badge('Published', 'green')}</td>
            <td>${r.details?.report_kind === 'growth_intelligence_pdf'
              ? html`<button class="btn btn-sm btn-primary" type="button" data-act="gi.downloadClientReport" data-agency="${agencyId}" data-client="${clientId}" data-report-id="${r.id}">Download PDF</button>`
              : r.details?.report_kind === 'client_performance_pdf'
                ? html`<div class="page-actions" style="gap:4px">
                    <button class="btn btn-sm" type="button" data-act="creport.preview" data-agency="${agencyId}" data-client="${clientId}" data-role="client" data-id="${r.id}">Preview PDF</button>
                    <button class="btn btn-sm btn-primary" type="button" data-act="creport.download" data-agency="${agencyId}" data-client="${clientId}" data-role="client" data-id="${r.id}">Download PDF</button>
                  </div>`
                : '—'}</td></tr>`)}</tbody>
        </table></div>` : empty('No published reports', 'Your performance reports will appear here once shared by your agency.'))
        : sub === 'service' ? card('Service Performance', services.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Subscribed Service</th><th style="text-align:right">Expected to Date</th><th style="text-align:right">Verified Delivery</th><th>Delivery Health</th></tr></thead>
          <tbody>${services.map((s) => html`<tr><td class="strong">${s}</td><td style="text-align:right">${dueToDate}</td><td style="text-align:right">${verifiedToDate}</td><td>${badge(health.score != null ? `${health.score}% · ${health.label}` : health.label, health.tone)}</td></tr>`)}</tbody>
        </table></div>` : empty('No active service performance data'))
        : html`<div class="kpi-strip">
          <div class="kpi-strip-item"><small>Delivery Health</small><strong>${health.score != null ? `${health.score}%` : health.label}</strong><span>${health.label}</span></div>
          <div class="kpi-strip-item"><small>Verified Deliverables</small><strong>${verifiedToDate} / ${dueToDate}</strong><span>Expected to date</span></div>
          <div class="kpi-strip-item"><small>Published Reports</small><strong>${reports.length}</strong><span>Available in library</span></div>
        </div>
        ${card('Performance Insights', reports.length ? html`<div class="list">${reports.map((r) => html`<div class="list-row"><span class="list-main"><strong>${r.title}</strong><span class="muted small"> · ${fmtDate(r.period_start)}</span></span><span class="page-actions" style="gap:6px">${badge('Published', 'green')}${r.details?.report_kind === 'client_performance_pdf' ? html`<button class="btn btn-sm" type="button" data-act="creport.preview" data-agency="${agencyId}" data-client="${clientId}" data-role="client" data-id="${r.id}">Preview</button><button class="btn btn-sm btn-primary" type="button" data-act="creport.download" data-agency="${agencyId}" data-client="${clientId}" data-role="client" data-id="${r.id}">Download PDF</button>` : ''}</span></div>`)}</div>` : empty('No published reports', 'Your performance reports will appear here once shared by your agency.'), { pad: false })}`}
      </div>`,
    };
  }

  // 4. DELIVERABLES
  if (tab === 'deliverables') {
    const mode = state.viewMode || 'list';
    return {
      title: `${clientName} · Deliverables`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Deliverables</h1><p class="muted">Track every commitment, milestone and completed deliverable across your services.</p></div>
          <div class="page-actions">
            <button class="btn btn-sm ${mode === 'list' ? 'btn-primary' : ''}" data-act="portal.viewMode" data-agency="${agencyId}" data-client="${clientId}" data-mode="list">List View</button>
            <button class="btn btn-sm ${mode === 'timeline' ? 'btn-primary' : ''}" data-act="portal.viewMode" data-agency="${agencyId}" data-client="${clientId}" data-mode="timeline">Timeline View</button>
          </div>
        </div>
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Monthly Committed</small><strong>${committedUnits}</strong><span>Total scope</span></div>
          <div class="kpi-strip-item"><small>Expected to Date</small><strong>${dueToDate}</strong><span>As of ${fmtDate(today)}</span></div>
          <div class="kpi-strip-item"><small>Verified Delivery</small><strong style="color:var(--green)">${verifiedUnits}</strong><span>Quality verified</span></div>
          <div class="kpi-strip-item"><small>Remaining</small><strong>${Math.max(0, committedUnits - verifiedUnits)}</strong><span>Scheduled</span></div>
          <div class="kpi-strip-item"><small>Awaiting Your Approval</small><strong style="color:${pendingApprovals.length ? 'var(--red)' : 'inherit'}">${pendingApprovals.length}</strong><span>Ready for sign-off</span></div>
        </div>
        ${card(mode === 'timeline' ? 'Delivery Timeline' : 'Deliverable Tracker', allDelivery.length ? (mode === 'timeline' ? html`<div class="list">
          ${allDelivery.slice().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).map((d) => {
            const st = d.accepted ? badge('Delivered', 'green') : d.verified ? badge('Awaiting Your Approval', 'amber') : d.due && d.due < today ? badge('Delayed', 'red') : badge('Scheduled', 'blue');
            return html`<div class="list-row"><span class="mono small">${fmtDate(d.due)}</span><span class="list-main"><strong>${d.title}</strong><span class="muted small"> · ${d.projectName} · Qty ${d.quantity || 1}</span></span>${st}</div>`;
          })}</div>` : html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Deliverable</th><th>Project</th><th>Planned Date</th><th>Delivery Date</th><th>Status</th><th>Evidence</th></tr></thead>
          <tbody>${allDelivery.map((d) => {
            const st = d.accepted ? badge('Delivered', 'green') : d.verified ? badge('Awaiting Your Approval', 'amber') : d.due && d.due < today ? badge('Delayed', 'red') : badge('Scheduled', 'blue');
            return html`<tr><td class="strong">${d.title}</td><td>${d.projectName}</td><td>${fmtDate(d.due)}</td><td>${fmtDate(d.verified)}</td><td>${st}</td>
              <td>${d.proof ? actionForm(d.projectId, 'evidence', 'Download Proof', '', d.proof) : '—'}</td></tr>`;
          })}</tbody></table></div>`) : empty('No deliverables scheduled yet', 'Committed deliverables will appear here once your engagement begins.'))}
      </div>`,
    };
  }

  // 5. MY ACTIONS
  if (tab === 'actions') {
    return {
      title: `${clientName} · My Actions`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">My Actions</h1><p class="muted">Stay aligned with your agency by completing the inputs and actions required from your team.</p></div></div>
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Action Required</small><strong style="color:${pendingActions.length ? 'var(--red)' : 'inherit'}">${pendingActions.length}</strong><span>Pending client input</span></div>
          <div class="kpi-strip-item"><small>Completed</small><strong>${allDeps.length - pendingActions.length}</strong><span>Resolved items</span></div>
        </div>
        ${card('Required Client Inputs & Dependencies', (dependencies.length || allDeps.length) ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Action Required</th><th>Project</th><th>Due Date</th><th>Status</th><th>Submit Input</th></tr></thead>
          <tbody>${(dependencies.length ? dependencies : allDeps).map((d) => {
            const done = d.state === 'approved' || d.state === 'complete';
            const resp = d.details?.client_response;
            return html`<tr>
              <td><span class="strong">${d.title}</span>${resp ? html`<span class="muted small block">Submitted: ${resp.note || resp.file_name || resp.reference_url}</span>` : ''}</td>
              <td>${projectOf(d.project_id) || d.projectName || 'Engagement'}</td>
              <td>${fmtDate(d.due_on || d.due)}</td>
              <td>${done ? badge('Completed', 'green') : badge('Action Required', 'amber')}</td>
              <td>${done ? badge('Received', 'green') : html`<form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${d.project_id}" data-id="${d.id}" data-action="submit_dependency_response" class="workspace-form" style="margin:0;min-width:220px">
                <input name="response_note" required placeholder="Provide response / confirmation">
                <input name="reference_url" placeholder="Link (optional)">
                <input type="file" name="file" accept=".pdf,.doc,.docx,.png,.jpg">
                <button class="btn btn-sm btn-primary" type="submit">Submit to Agency →</button>
              </form>`}</td>
            </tr>`;
          })}</tbody>
        </table></div>` : empty("You're up to date", 'Your agency will notify you when an input is required.'))}
      </div>`,
    };
  }

  // 6. APPROVALS
  if (tab === 'approvals') {
    const clientPending = (tasks as Row[]).filter((t) => resolveStage(t) === 'awaiting_client_approval');
    const clientApproved = (tasks as Row[]).filter((t) => t.details?.client_approval?.status === 'approved' || resolveStage(t) === 'released_to_client');
    const sub = state.subTab || 'pending';
    return {
      title: `${clientName} · Approvals`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Approvals</h1><p class="muted">Review Account Manager-approved submissions and authorize execution.</p></div></div>
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Awaiting Your Approval</small><strong style="color:${clientPending.length ? 'var(--red)' : 'inherit'}">${clientPending.length}</strong><span>Ready for sign-off</span></div>
          <div class="kpi-strip-item"><small>Approved</small><strong style="color:var(--green)">${clientApproved.length}</strong><span>Completed approvals</span></div>
        </div>
        <nav class="page-actions" style="margin-bottom:14px">
          <button class="btn btn-sm ${sub === 'pending' ? 'btn-primary' : ''}" data-act="portal.subTab" data-agency="${agencyId}" data-client="${clientId}" data-sub="pending">Pending Approvals (${clientPending.length})</button>
          <button class="btn btn-sm ${sub === 'history' ? 'btn-primary' : ''}" data-act="portal.subTab" data-agency="${agencyId}" data-client="${clientId}" data-sub="history">Approval History (${clientApproved.length})</button>
        </nav>
        ${sub === 'history'
          ? card('Approval History', clientApproved.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Deliverable</th><th>Service</th><th>Due Date</th><th>Status</th></tr></thead><tbody>${clientApproved.slice(0, 40).map((t) => html`<tr><td class="strong">${t.title}</td><td>${t.details?.service || 'Service'}</td><td>${fmtDate(t.due_on)}</td><td>${badge(resolveStage(t) === 'released_to_client' ? 'Released' : 'Approved', 'green')}</td></tr>`)}</tbody></table></div>` : empty('No approval history yet'))
          : card('Pending Approvals', clientPending.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Service &amp; Deliverable</th><th>Approved Content Preview</th><th>Version</th><th>Decision</th></tr></thead><tbody>
            ${clientPending.map((t) => {
              const d = (t.details || {}) as Record<string, any>;
              const qScore = d.ai_quality?.overall_score ?? d.qc_score;
              const qSummary = d.ai_quality?.client_quality_summary || '';
              return html`<tr>
                <td><span class="strong">${t.title}</span><span class="muted small block">${d.service || 'Service'} · Due ${fmtDate(t.due_on)}</span>${qSummary ? html`<span class="muted small block">${qSummary}</span>` : ''}</td>
                <td class="small">${String(d.submitted_content || '').slice(0, 180)}…</td>
                <td>${badge(`v${d.current_version || 1}`, 'sky')} ${qScore != null ? html`<span style="margin-left:4px">${badge(`AI Approved · ${qScore}/100`, 'green')}</span>` : ''}</td>
                <td><form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" class="page-actions" style="margin:0">
                  <input name="comment" placeholder="Feedback (required if requesting changes)" style="min-width:160px">
                  <button class="btn btn-sm btn-primary" type="submit" name="action" value="client_approve">Approve →</button>
                  <button class="btn btn-sm" type="submit" name="action" value="client_request_changes">Request Changes</button>
                </form></td>
              </tr>`;
            })}
          </tbody></table></div>` : empty("You're all caught up", 'New approval requests will appear here.'))}
      </div>`,
    };
  }

  // 7. DOCUMENTS
  if (tab === 'documents') {
    const docs = [
      ...reports.map((r) => ({
        id: r.id,
        isGrowthPdf: r.details?.report_kind === 'growth_intelligence_pdf',
        isClientPerfPdf: r.details?.report_kind === 'client_performance_pdf',
        name: r.title,
        category: r.details?.report_kind === 'growth_intelligence_pdf' ? 'Growth Opportunity Reports' : 'Performance Reports',
        date: r.period_start,
        projectId: '',
        fileId: '',
      })),
      ...allDelivery.filter((d) => d.proof).map((d) => ({ id: '', isGrowthPdf: false, isClientPerfPdf: false, name: d.title + ' (Proof of Work)', category: 'Deliverables & Evidence', date: d.verified, projectId: d.projectId, fileId: d.proof })),
      ...invoices.filter((i) => i.file_id).map((i) => ({ id: '', isGrowthPdf: false, isClientPerfPdf: false, name: i.external_no || i.phase, category: 'Agreements & Scope', date: i.invoice_on, projectId: i.project_id, fileId: i.file_id })),
    ];
    return {
      title: `${clientName} · Documents`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Documents</h1><p class="muted">Everything shared during your engagement, organized in one secure workspace.</p></div></div>
        ${card('Shared Document Repository', docs.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Document Name</th><th>Category</th><th>Updated On</th><th>Action</th></tr></thead>
          <tbody>${docs.map((doc) => html`<tr><td class="strong">${doc.name}</td><td>${badge(doc.category, doc.isGrowthPdf ? 'blue' : 'gray')}</td><td>${fmtDate(doc.date)}</td>
            <td>${doc.isGrowthPdf
              ? html`<button class="btn btn-sm btn-primary" type="button" data-act="gi.downloadClientReport" data-agency="${agencyId}" data-client="${clientId}" data-report-id="${doc.id}">Download PDF</button>`
              : doc.isClientPerfPdf
                ? html`<div class="page-actions" style="gap:4px">
                    <button class="btn btn-sm" type="button" data-act="creport.preview" data-agency="${agencyId}" data-client="${clientId}" data-role="client" data-id="${doc.id}">Preview</button>
                    <button class="btn btn-sm btn-primary" type="button" data-act="creport.download" data-agency="${agencyId}" data-client="${clientId}" data-role="client" data-id="${doc.id}">Download PDF</button>
                  </div>`
                : doc.fileId ? actionForm(doc.projectId, doc.category === 'Agreements & Scope' ? 'invoice' : 'evidence', 'Download', '', doc.fileId) : '—'}</td></tr>`)}</tbody>
        </table></div>` : empty('No shared documents yet', 'Approved reports, evidence and agreements will appear here.'))}
        ${card('Engagement Reference Pack (Downloadable PDFs)', html`
          <p class="muted small" style="margin-bottom:10px">Download structured engagement documents for review or offline archiving.</p>
          <div class="page-actions" style="flex-wrap:wrap;gap:8px">
            ${[
              ['statement_of_work', 'Scope of Work (SOW)', 'pdf'],
              ['client_agreement', 'Service Agreement', 'pdf'],
              ['content_brief', 'Reddit & SEO Content Brief', 'pdf'],
              ['performance_report', 'Monthly Performance Report', 'pdf'],
              ['meeting_summary', 'Meeting Summary & Action Plan', 'pdf'],
              ['quality_assessment', 'SEO/GEO Audit & QC Report', 'pdf'],
            ].map(([tpl, lbl, fmt]) => html`<button class="btn btn-sm" type="button" data-act="doc.generate" data-agency="${agencyId}" data-client="${clientId}" data-cname="${clientName}" data-role="${role}" data-audience="client" data-tpl="${tpl}" data-fmt="${fmt}" data-title="${clientName} — ${lbl}">Download ${lbl}</button>`)}
          </div>
        `)}
      </div>`,
    };
  }

  // 8. BILLING & INVOICES
  if (tab === 'billing') {
    if (!isCommercial) {
      return { title: `${clientName} · Billing`, page: html`<div class="page">${alertBox('info', 'Billing & Invoices is restricted to authorized commercial stakeholders.')}</div>` };
    }
    return {
      title: `${clientName} · Billing & Invoices`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Billing &amp; Invoices</h1><p class="muted">Manage your engagement's invoices, payments and billing information.</p></div></div>
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Total Invoiced</small><strong>${fmtMoney(currency, totalInvoiced)}</strong><span>Issued invoices</span></div>
          <div class="kpi-strip-item"><small>Payments Received</small><strong style="color:var(--green)">${fmtMoney(currency, totalPaid)}</strong><span>Verified by agency</span></div>
          <div class="kpi-strip-item"><small>Outstanding Amount</small><strong style="color:${totalOutstanding > 0 ? 'var(--red)' : 'var(--green)'}">${fmtMoney(currency, totalOutstanding)}</strong><span>Remaining balance</span></div>
          <div class="kpi-strip-item"><small>Overdue Invoices</small><strong>${overdueInvoices.length}</strong><span>${overdueInvoices.length ? 'Attention required' : 'Up to date'}</span></div>
        </div>
        ${card('Invoice Register', invoices.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Invoice Number</th><th>Invoice Date</th><th>Due Date</th><th style="text-align:right">Invoice Amount</th><th style="text-align:right">Outstanding</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${invoices.map((i) => {
            const bal = balances.find((b) => b.id === i.id);
            const out = Number(bal?.outstanding_minor ?? i.gross_minor ?? 0);
            const st = out === 0 ? badge('Paid', 'green') : i.due_on && i.due_on < today ? badge('Overdue', 'red') : Number(bal?.received_minor || 0) > 0 ? badge('Partially Paid', 'amber') : badge('Issued', 'blue');
            return html`<tr><td class="strong">${i.external_no || i.phase}</td><td>${fmtDate(i.invoice_on)}</td><td>${fmtDate(i.due_on)}</td>
              <td style="text-align:right">${fmtMoney(i.currency, i.gross_minor)}</td><td style="text-align:right">${fmtMoney(i.currency, out)}</td><td>${st}</td>
              <td>${i.file_id ? actionForm(i.project_id, 'invoice', 'Download Invoice', '', i.file_id) : '—'}</td></tr>`;
          })}</tbody>
        </table></div>` : empty("You're up to date with your payments", 'Issued invoices will appear here.'))}
      </div>`,
    };
  }

  // 9. ASK SUTRAM
  if (tab === 'ask') {
    const answerClientQuestion = (q: string): string => {
      const ql = q.trim().toLowerCase();
      if (!ql) return '';
      if (/deliver|scope|progress|done|complet|month/.test(ql)) {
        return `Delivery Summary for ${clientName} (as of ${fmtDate(today)}):\n• Verified Deliverables: ${verifiedUnits} of ${committedUnits} committed (${health.score != null ? `${health.score}% · ${health.label}` : health.label}).\n• Expected to Date: ${dueToDate} | Verified to Date: ${verifiedToDate}.\n• Active Services: ${services.join(', ') || 'Retainer'}.`;
      }
      if (/approv|review|sign/.test(ql)) {
        return pendingApprovals.length
          ? `${pendingApprovals.length} deliverable(s) are awaiting your approval:\n${pendingApprovals.slice(0, 5).map((d) => `• ${d.title} (Due ${fmtDate(d.due)})`).join('\n')}`
          : `No deliverables are currently pending your approval for ${clientName}.`;
      }
      if (/action|input|pending|depend/.test(ql)) {
        return pendingActions.length
          ? `${pendingActions.length} client action(s) require your input:\n${pendingActions.slice(0, 5).map((d) => `• ${d.title} (${d.projectName})`).join('\n')}`
          : `No client inputs or dependencies are currently pending from your team.`;
      }
      if (/invoic|bill|pay|outstand|due|retainer/.test(ql)) {
        if (!isCommercial) return 'Billing details are restricted to authorized commercial stakeholders.';
        return `Billing Overview for ${clientName}:\n• Issued Invoices: ${invoices.length} (${fmtMoney(currency, totalInvoiced)})\n• Payments Received: ${fmtMoney(currency, totalPaid)}\n• Outstanding Balance: ${fmtMoney(currency, totalOutstanding)}${overdueInvoices.length ? ` (${overdueInvoices.length} overdue)` : ''}.`;
      }
      if (/report|perform|impact/.test(ql)) {
        return reports.length
          ? `${reports.length} published performance report(s) are available in Performance & Reports.`
          : `No performance reports have been released to ${clientName} yet for the current cycle.`;
      }
      const fallback = v ? askWorkspace(v, q) : '';
      return fallback || `${clientName} Summary (${fmtDate(today)}): ${verifiedUnits}/${committedUnits} deliverables verified (${health.label}), ${pendingApprovals.length} pending approvals, ${pendingActions.length} pending actions.`;
    };

    const copilotContext = {
      today,
      services,
      committedUnits,
      verifiedUnits,
      dueToDate,
      verifiedToDate,
      healthLabel: health.label,
      healthScore: health.score,
      pendingApprovals: pendingApprovals.slice(0, 8).map((d) => ({ title: d.title, dueOn: d.due, service: d.projectName })),
      pendingActions: pendingActions.slice(0, 8).map((d) => ({ title: d.title, projectName: d.projectName })),
      recentReports: reports.slice(0, 5).map((r) => ({ title: r.title, periodStart: r.period_start })),
      commercial: isCommercial ? {
        currency,
        totalInvoicedFormatted: fmtMoney(currency, totalInvoiced),
        totalPaidFormatted: fmtMoney(currency, totalPaid),
        totalOutstandingFormatted: fmtMoney(currency, totalOutstanding),
        overdueCount: overdueInvoices.length,
      } : null,
    };
    (state as Record<string, any>)._copilotCtx = { isCommercial, context: copilotContext };
    return {
      title: `${clientName} · Ask Sutram`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">What would you like to know?</h1><p class="muted">24/7 Client AI Copilot — grounded strictly in your authorized ${clientName} workspace records.</p></div></div>
        ${renderWorkspaceAskSutram({
          workspaceKey: `client:${agencyId}:${clientId}`,
          role: 'client',
          agencyId,
          clientId,
          userName: userName || clientName,
          greetingSummary: `${verifiedUnits} of ${committedUnits} deliverables verified · ${pendingApprovals.length} approval(s) pending · ${pendingActions.length} client action(s) pending.`,
          suggestedPrompts: prompts,
          context: { isCommercial, copilotContext, reportingPeriod: activeRange },
          fallbackFn: answerClientQuestion,
          cardsFn: (q) => {
            const ql = q.toLowerCase();
            if (/deliver|scope|progress|done|month/.test(ql)) {
              return [{
                title: `${clientName} · Delivery Progress`,
                items: [
                  { label: 'Verified Deliverables', value: `${verifiedUnits} / ${committedUnits}`, tone: 'green' },
                  { label: 'Pending Approvals', value: String(pendingApprovals.length), tone: pendingApprovals.length ? 'amber' : 'green' },
                ],
              }];
            }
            if (isCommercial && /invoic|bill|pay|outstand/.test(ql)) {
              return [{
                title: `${clientName} · Billing Summary`,
                items: [
                  { label: 'Total Invoiced', value: fmtMoney(currency, totalInvoiced), tone: 'gray' },
                  { label: 'Outstanding', value: fmtMoney(currency, totalOutstanding), tone: totalOutstanding > 0n ? 'amber' : 'green' },
                ],
              }];
            }
            return [];
          },
          navFn: (q) => {
            const ql = q.toLowerCase();
            const links: { label: string; href: string }[] = [];
            if (/approv/.test(ql)) links.push({ label: 'Review Approvals', href: `${base}/approvals` });
            if (/deliver|scope/.test(ql)) links.push({ label: 'View Deliverables', href: `${base}/deliverables` });
            if (/report/.test(ql)) links.push({ label: 'Performance & Reports', href: `${base}/reports` });
            if (isCommercial && /invoic|bill|pay/.test(ql)) links.push({ label: 'Billing & Invoices', href: `${base}/billing` });
            return links;
          },
        })}
      </div>`,
    };
  }

  // 10. SETTINGS
  return {
    title: `${clientName} · Settings`,
    page: html`<div class="page">
      <div class="page-head"><div><h1 style="margin:0">Settings</h1><p class="muted">Manage your profile, preferences and workspace access.</p></div></div>
      ${card('My Profile', html`<div class="table-wrap"><table class="data-table"><tbody>
        <tr><th scope="row">Name</th><td class="strong">${userName}</td></tr>
        <tr><th scope="row">Email</th><td>${userEmail}</td></tr>
        <tr><th scope="row">Client Workspace</th><td>${clientName}</td></tr>
        <tr><th scope="row">Agency Partner</th><td>${agencyName}</td></tr>
      </tbody></table></div>`)}
      ${card('Appearance & Preferences', html`<div class="page-actions">
        <button class="btn" data-act="acct.theme">Toggle Light / Dark Mode</button>
        <a class="btn" href="#/account">My Access</a>
        <button class="btn" data-act="acct.signout">Sign Out</button>
      </div>`)}
    </div>`,
  };
}
