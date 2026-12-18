import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { fetchWorkspaceBundle, type WorkspaceBundle } from '../data/workspaceBundle.ts';
import { viewState, rerender } from '../app/core.ts';
import { askWorkspace } from '../core/operationalAnswers.ts';
import { renderWorkspaceAskSutram } from '../components/askSutramHelper.ts';
import { renderGrowthIntelligencePage } from '../components/GrowthIntelligenceView.ts';
import { renderTeamsSmartDigestSettings } from '../components/TeamsSettingsPanel.ts';
import { DashboardHeader, dashboardSkeleton, formatStandardDate, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';
import type { Collection, OperationRow } from '../core/operations.ts';

type Row = Record<string, any>;

export const OPS_NAV_GROUPS = [
  { heading: 'CLIENT MANAGEMENT', items: [
    { id: 'dashboard', label: 'Command Centre', icon: 'dashboard' },
    { id: 'onboarding', label: 'Client Onboarding', icon: 'userPlus' },
    { id: 'client-health', label: 'Client Health', icon: 'heart' },
  ]},
  { heading: 'DELIVERY GOVERNANCE', items: [
    { id: 'scope-delivery', label: 'Delivery Tracker', icon: 'layers' },
    { id: 'workflows', label: 'Work Allocation', icon: 'gitBranch' },
    { id: 'departments', label: 'Department Performance', icon: 'users' },
    { id: 'calendar', label: 'Delivery Calendar', icon: 'calendar' },
    { id: 'quality', label: 'QC & Approvals', icon: 'shield' },
    { id: 'escalations', label: 'Escalations', icon: 'alertTriangle' },
  ]},
  { heading: 'BUSINESS GOVERNANCE', items: [
    { id: 'billing', label: 'Billing Validation', icon: 'creditCard' },
    { id: 'reporting', label: 'Reporting Governance', icon: 'file' },
    { id: 'closure', label: 'Monthly Closure', icon: 'checkSquare' },
  ]},
  { heading: 'AI INTELLIGENCE', items: [
    { id: 'reports', label: 'Reports & Insights', icon: 'chart' },
    { id: 'growth', label: 'Growth Intelligence', icon: 'trending' },
    { id: 'ask', label: 'Ask Sutram', icon: 'sparkles' },
  ]},
] as const;

const fmtDate = (d?: string) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || '—';
  const dt = new Date(d.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const fmtMoney = (minor: number | bigint, cur = 'INR') => {
  const n = Number(minor || 0) / 100;
  try {
    return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur || 'INR', maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${cur} ${n.toFixed(0)}`;
  }
};

const isOpsLead = (role: string) => ['ops_head', 'ops_manager', 'operations_head', 'operations_manager', 'super_admin'].includes(role);

function healthFromPace(verified: number, expected: number, thresholds = { onTrack: 80, attention: 50 }): { label: string; tone: string; pct: number | null } {
  if (expected <= 0) return { label: 'Not Yet Due', tone: 'gray', pct: null };
  const pct = Math.round((verified / expected) * 100);
  if (pct >= 100) return { label: 'On Schedule', tone: 'green', pct };
  if (pct >= thresholds.onTrack) return { label: 'On Track', tone: 'green', pct };
  if (pct >= thresholds.attention) return { label: 'Needs Attention', tone: 'amber', pct };
  return { label: 'At Risk', tone: 'red', pct };
}

async function loadOperationsWorkspace(agencyId: string) {
  try {
    const [bundle, invitesRes] = await Promise.all([
      fetchWorkspaceBundle(agencyId, { role: 'operations' }),
      accountApi<{ invitations: Row[] }>(`/invitations?agencyId=${agencyId}`).catch(() => ({ invitations: [] })),
    ]);
    const activeProjects = (bundle.projects || []).filter((p) => p.status === 'active');
    const activePids = new Set(activeProjects.map((p) => p.id));
    const employees = (bundle.employees || []).map((e: Row) => ({ ...e, name: e.full_name || e.name }));
    return {
      projects: activeProjects,
      clients: bundle.clients || [],
      employees,
      invitations: (invitesRes.invitations || []).filter((i) => i.invite_type === 'client'),
      tasks: bundle.tasks.filter((t) => activePids.has(t.project_id)),
      evidence: bundle.evidence.filter((e) => activePids.has(e.project_id)),
      qaDecisions: bundle.qaDecisions.filter((q) => activePids.has(q.project_id)),
      schedules: bundle.schedules,
      invoices: bundle.invoices,
      payments: bundle.payments,
      reports: bundle.reports,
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
    const [projects, clientsRes, employeesRes, invitesRes, tasks, evidence, qaDecisions, schedules, invoices, payments, reports] = await Promise.all([
      read('projects').catch(() => []),
      accountApi<{ clients: Row[] }>(`/clients?agencyId=${agencyId}`).catch(() => ({ clients: [] })),
      accountApi<{ employees: Row[] }>(`/employees?agencyId=${agencyId}`).catch(() => ({ employees: [] })),
      accountApi<{ invitations: Row[] }>(`/invitations?agencyId=${agencyId}`).catch(() => ({ invitations: [] })),
      read('work', 'task').catch(() => []),
      read('work', 'evidence').catch(() => []),
      read('work', 'qa').catch(() => []),
      read('schedules').catch(() => []),
      read('invoices').catch(() => []),
      read('payments').catch(() => []),
      read('reports').catch(() => []),
    ]);
    const activeProjects = projects.filter((p) => p.status === 'active');
    const activePids = new Set(activeProjects.map((p) => p.id));
    return {
      projects: activeProjects,
      clients: clientsRes.clients || [],
      employees: employeesRes.employees || [],
      invitations: (invitesRes.invitations || []).filter((i) => i.invite_type === 'client'),
      tasks: tasks.filter((t) => activePids.has(t.project_id)),
      evidence: evidence.filter((e) => activePids.has(e.project_id)),
      qaDecisions: qaDecisions.filter((q) => activePids.has(q.project_id)),
      schedules,
      invoices,
      payments,
      reports,
      bundle: null as WorkspaceBundle | null,
    };
  }
}

export function exportOperationsReport(agencyId: string, format: 'csv' | 'excel') {
  const s = viewState(`ops:${agencyId}:export`, { rows: [] as string[][] });
  const rows = s.rows.length ? s.rows : [['Client', 'Service', 'Expected', 'Verified', 'Overdue', 'Billing Status', 'Closure Status']];
  const sep = format === 'csv' ? ',' : '\t';
  const body = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(sep)).join('\n');
  const blob = new Blob([body], { type: format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/vnd.ms-excel;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sutram-operations-governance.${format === 'csv' ? 'csv' : 'xls'}`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function operationsWorkspacePage(opts: {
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
  const lead = isOpsLead(role);
  const key = `ops:${agencyId}:workspace`;
  const state = viewState(key + ':ui', {
    clientId: '',
    service: '',
    dept: '',
    period: 'month',
    subTab: '',
    calView: 'month',
    expandedClient: '',
    selectedDept: '',
    selectedEvidenceId: '',
    question: '',
    actionMsg: '',
    escalations: [] as Row[],
    flaggedIds: [] as string[],
    closureChecks: {} as Record<string, Record<string, boolean>>,
    closureStatus: {} as Record<string, string>,
    thresholds: { onTrack: 80, attention: 50, reportDueDay: 5, billingDueDay: 7 },
  });

  const res = resource(key, () => loadOperationsWorkspace(agencyId));
  const base = `#/agency/${agencyId}/operations`;

  if (res.status === 'loading' || !res.data) {
    return {
      title: `${agencyName} · Operations Workspace`,
      page: res.error ? html`<div class="page">${card('Operations Workspace', alertBox('error', 'Unable to load operations governance data.'))}</div>` : dashboardSkeleton('Operations Command Centre'),
    };
  }

  const { projects, clients, employees, invitations, tasks, evidence, qaDecisions, schedules, invoices, payments, reports, bundle } = res.data as Awaited<ReturnType<typeof loadOperationsWorkspace>>;
  const today = bundle?.today || new Date().toISOString().slice(0, 10);
  const opsWsKey = `ops:${agencyId}`;
  const { range } = getResolvedWorkspaceRange(opsWsKey, 'this_month', bundle?.timeZone || 'Asia/Kolkata');

  const clientName = (id?: string) => clients.find((c) => c.id === id)?.name || projects.find((p) => p.client_id === id)?.title || 'Unassigned Client';
  const empName = (id?: string) => employees.find((e) => e.id === id || e.user_id === id)?.name || 'Unassigned';
  const activeClients = clients.filter((c) => !c.status || c.status === 'Active' || c.status === 'active');

  const servicesList = Array.from(new Set(projects.map((p) => String(p.service || p.category || p.title || 'General')).filter(Boolean)));
  const deptList = Array.from(new Set([
    ...employees.map((e) => String(e.department || '')).filter(Boolean),
    ...tasks.map((t) => String(t.department || t.team || '')).filter(Boolean),
    'Reddit Marketing', 'SEO', 'GEO & AEO', 'Content', 'Account Management', 'Finance',
  ]));

  const filteredProjects = projects.filter((p) =>
    (!state.clientId || p.client_id === state.clientId) &&
    (!state.service || String(p.service || p.category || p.title || '') === state.service),
  );
  const projIds = new Set(filteredProjects.map((p) => p.id));
  const filteredTasks = tasks.filter((t) => {
    if (state.clientId && t.client_id !== state.clientId && !projIds.has(t.project_id)) return false;
    if (state.service && !projIds.has(t.project_id) && String(t.service || '') !== state.service) return false;
    if (state.dept && String(t.department || t.team || '') !== state.dept) return false;
    return true;
  });

  const isCompleted = (t: Row) => ['approved', 'verified', 'done', 'completed', 'delivered'].includes(String(t.state || t.status || '').toLowerCase());
  const isOverdue = (t: Row) => !isCompleted(t) && Boolean(t.due_on || t.due_date) && String(t.due_on || t.due_date).slice(0, 10) < today;
  const isBlocked = (t: Row) => ['blocked', 'dependency', 'waiting_client', 'revision', 'rework'].includes(String(t.state || t.status || '').toLowerCase());
  const isPendingApproval = (t: Row) => ['qa', 'review', 'awaiting_qa', 'awaiting_approval', 'client_approval', 'submitted'].includes(String(t.state || t.status || '').toLowerCase());

  const clientMetrics = activeClients
    .filter((c) => !state.clientId || c.id === state.clientId)
    .map((c) => {
      const cProjs = projects.filter((p) => p.client_id === c.id);
      const cProjIds = new Set(cProjs.map((p) => p.id));
      const cTasks = tasks.filter((t) => t.client_id === c.id || cProjIds.has(t.project_id));
      const committed = cTasks.length || Number(c.monthly_commitment || 0);
      const expectedToDate = cTasks.filter((t) => !t.due_on || String(t.due_on).slice(0, 10) <= today).length;
      const verified = cTasks.filter(isCompleted).length;
      const overdue = cTasks.filter(isOverdue).length;
      const blocked = cTasks.filter(isBlocked).length;
      const pendingApp = cTasks.filter(isPendingApproval).length;
      const health = healthFromPace(verified, expectedToDate, state.thresholds);

      const cInvoices = invoices.filter((i) => i.client_id === c.id || cProjIds.has(i.project_id));
      const cScheds = schedules.filter((s) => s.client_id === c.id || cProjIds.has(s.project_id));
      const expectedBill = cScheds.reduce((a, s) => a + Number(s.base_minor || s.amount_minor || s.taxable_minor || 0), 0);
      const raisedBill = cInvoices.reduce((a, i) => a + Number(i.gross_minor || i.amount_minor || 0), 0);
      const paidBill = payments.filter((p) => cInvoices.some((i) => i.id === p.invoice_id)).reduce((a, p) => a + Number(p.cash_minor || 0) + Number(p.tds_minor || 0) + Number(p.amount_minor || 0), 0);
      const billStatus = expectedBill > 0 && raisedBill === 0 ? 'Pending Generation' : Math.abs(expectedBill - raisedBill) > 100 && expectedBill > 0 ? 'Discrepancy Identified' : raisedBill > 0 ? 'Validated' : 'Not Yet Due';

      const cReports = reports.filter((r) => r.client_id === c.id || cProjIds.has(r.project_id));
      const reportStatus = cReports.some((r) => r.status === 'shared' || r.status === 'approved') ? 'Shared' : cReports.length ? 'In Review' : cTasks.length ? 'Awaiting Data' : 'Not Due';

      const svcs = Array.from(new Set(cProjs.map((p) => String(p.service || p.category || p.title || 'Retainer')).filter(Boolean)));
      return {
        c, cProjs, cTasks, committed, expectedToDate, verified, overdue, blocked, pendingApp, health,
        svcs, expectedBill, raisedBill, paidBill, billStatus, reportStatus,
        am: empName(c.account_manager_id || cProjs[0]?.owner_id),
      };
    });

  // Update export buffer
  viewState(`ops:${agencyId}:export`, { rows: [] as string[][] }).rows = [
    ['Client', 'Services', 'Expected to Date', 'Verified', 'Delivery Health', 'Reporting Status', 'Billing Status', 'Closure Status'],
    ...clientMetrics.map((m) => [
      m.c.name || clientName(m.c.id),
      m.svcs.join(' / ') || 'General',
      String(m.expectedToDate),
      String(m.verified),
      m.health.label,
      m.reportStatus,
      m.billStatus,
      state.closureStatus[m.c.id] || 'In Progress',
    ]),
  ];

  const totalCommitted = filteredTasks.length;
  const totalExpected = filteredTasks.filter((t) => !t.due_on || String(t.due_on).slice(0, 10) <= today).length;
  const totalVerified = filteredTasks.filter(isCompleted).length;
  const totalOverdue = filteredTasks.filter(isOverdue).length;
  const totalBlocked = filteredTasks.filter(isBlocked).length;
  const totalPendingApp = filteredTasks.filter(isPendingApproval).length;
  const clientsAtRisk = clientMetrics.filter((m) => m.health.label === 'At Risk').length;
  const onTimeRate = totalExpected > 0 ? Math.round(((totalVerified) / totalExpected) * 100) : null;

  const filterBar = html`<form class="filter-bar" data-change="ops.selectFilter" data-agency="${agencyId}" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px">
    <select name="clientId" aria-label="Filter by client">
      <option value="">All Clients (${activeClients.length})</option>
      ${activeClients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}
    </select>
    <select name="service" aria-label="Filter by service">
      <option value="">All Services</option>
      ${servicesList.map((s) => html`<option value="${s}" ${state.service === s ? 'selected' : ''}>${s}</option>`)}
    </select>
    <select name="dept" aria-label="Filter by department">
      <option value="">All Departments</option>
      ${deptList.map((d) => html`<option value="${d}" ${state.dept === d ? 'selected' : ''}>${d}</option>`)}
    </select>
    <select name="period" aria-label="Reporting period">
      <option value="month" ${state.period === 'month' ? 'selected' : ''}>Current Month</option>
      <option value="prev" ${state.period === 'prev' ? 'selected' : ''}>Previous Month</option>
      <option value="quarter" ${state.period === 'quarter' ? 'selected' : ''}>Current Quarter</option>
    </select>
    ${state.actionMsg ? badge(state.actionMsg, 'green') : ''}
  </form>`;

  const headerBlock = (heading: string, desc: string, extra?: Raw) => html`
    ${DashboardHeader({
      workspaceKey: opsWsKey,
      agencyId,
      role: 'operations',
      title: heading,
      subtitle: `${desc} · ${formatStandardDate(range.from)} – ${formatStandardDate(range.to)}`,
      askHref: `${base}/ask`,
      bundle,
      defaultPreset: 'this_month',
      showDateFilter: tab !== 'settings' && tab !== 'ask' && tab !== 'onboarding',
      showComparison: tab === 'dashboard' || tab === 'reports' || tab === 'departments',
      extraActions: extra,
      onRefreshTrigger: () => { res.data = undefined; },
    })}
    ${tab !== 'settings' && tab !== 'ask' ? filterBar : ''}`;

  // ---------------- PAGE: CLIENT ONBOARDING & ACCESS MANAGEMENT ----------------
  if (tab === 'onboarding') {
    const obState = viewState(`ops:${agencyId}:onboarding:ui`, {
      mode: 'register' as 'register' | 'wizard' | 'access',
      step: 1,
      activeClientId: '',
      search: '',
      draft: {
        brandName: '', legalEntity: '', industry: 'Digital Marketing', website: '', contactName: '', contactEmail: '',
        startDate: today, onboardingOwner: userName, country: 'India', timezone: 'Asia/Kolkata', gstNumber: '', address: '', notes: '',
        services: ['Reddit Marketing'] as string[],
        deliverables: [
          { service: 'Reddit Marketing', name: 'Reddit Threads', qty: 20, unit: 'Threads', freq: 'Monthly', clientApproval: true },
          { service: 'Reddit Marketing', name: 'Reddit Comments', qty: 60, unit: 'Comments', freq: 'Monthly', clientApproval: true },
          { service: 'Reddit Marketing', name: 'Monthly Performance Report', qty: 1, unit: 'Report', freq: 'Monthly', clientApproval: true },
        ] as Row[],
        retainer: '', setupFee: '', billingModel: 'Monthly Retainer', billingFreq: 'Monthly', billingStart: today, paymentTerms: 'Net 15', currency: 'INR', gstBps: '1800', renewalDate: '',
        amId: '', leadId: '', contentLeadId: '', financeId: '', opsId: userId,
        reportDay: '5', billingDay: '7',
      },
      accessOverrides: {} as Record<string, string>,
      msg: '',
      err: '',
    });

    const filteredReg = clients.filter((c) => !obState.search || `${c.name} ${c.industry || ''}`.toLowerCase().includes(obState.search.toLowerCase()));
    const accessGrantedCount = clients.filter((c) => invitations.some((i) => i.client_id === c.id && i.status === 'accepted')).length;
    const accessPendingCount = clients.filter((c) => invitations.some((i) => i.client_id === c.id && ['draft', 'sent', 'awaiting_email'].includes(i.status))).length;

    const steps = [
      '1. Client Info', '2. Services & Scope', '3. Commercials & Docs',
      '4. Team Allocation', '5. Delivery & Approvals', '6. Review & Activate', '7. Grant Client Access',
    ];

    const missingReqs: string[] = [];
    if (!obState.draft.brandName.trim()) missingReqs.push('Brand Name');
    if (!obState.draft.legalEntity.trim()) missingReqs.push('Legal Entity Name');
    if (!obState.draft.contactName.trim() || !obState.draft.contactEmail.trim()) missingReqs.push('Primary Contact');
    if (!obState.draft.services.length) missingReqs.push('At least 1 Service');
    if (!obState.draft.retainer || Number(obState.draft.retainer) <= 0) missingReqs.push('Monthly Retainer');

    const selectedClient = clients.find((c) => c.id === obState.activeClientId) || clients[0];
    const clientInvites = selectedClient ? invitations.filter((i) => i.client_id === selectedClient.id) : [];

    const page = html`<div class="page">
      ${headerBlock('Client Onboarding', 'Manage new client engagements, operational readiness and workspace access.', html`
        <div style="display:flex;gap:8px">
          <button class="btn btn-sm ${obState.mode === 'register' ? 'btn-primary' : ''}" data-act="ops.obMode" data-agency="${agencyId}" data-mode="register">Onboarding Register</button>
          <button class="btn btn-sm ${obState.mode === 'wizard' ? 'btn-primary' : ''}" data-act="ops.obMode" data-agency="${agencyId}" data-mode="wizard">Onboard New Client</button>
          <button class="btn btn-sm ${obState.mode === 'access' ? 'btn-primary' : ''}" data-act="ops.obMode" data-agency="${agencyId}" data-mode="access">Client Access Management</button>
        </div>`)}
      ${obState.msg ? alertBox('info', obState.msg) : ''}
      ${obState.err ? alertBox('error', obState.err) : ''}

      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Total Clients</small><strong>${clients.length}</strong></div>
        <div class="kpi-strip-item"><small>Active Clients</small><strong style="color:var(--green)">${activeClients.length}</strong></div>
        <div class="kpi-strip-item"><small>Onboarding in Progress</small><strong>${obState.draft.brandName ? 1 : 0}</strong></div>
        <div class="kpi-strip-item"><small>Pending Activation</small><strong>${clients.filter((c) => c.status !== 'Active').length}</strong></div>
        <div class="kpi-strip-item"><small>Client Access Granted</small><strong style="color:var(--green)">${accessGrantedCount}</strong></div>
        <div class="kpi-strip-item"><small>Client Access Pending</small><strong style="color:var(--amber)">${accessPendingCount}</strong></div>
      </div>

      ${obState.mode === 'register' ? card('Onboarding Register', html`
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <input type="search" placeholder="Filter clients by name or industry…" value="${obState.search}" data-input="ops.obSearch" data-agency="${agencyId}" style="min-width:240px" />
          <button class="btn btn-primary btn-sm" data-act="ops.obMode" data-agency="${agencyId}" data-mode="wizard">+ Onboard New Client</button>
        </div>
        ${filteredReg.length ? html`<div class="table-wrap"><table class="table">
          <thead><tr><th>Client Name</th><th>Industry</th><th>Services</th><th>Onboarding Status</th><th>Engagement Status</th><th>Client Access</th><th>Actions</th></tr></thead>
          <tbody>${filteredReg.map((c) => {
            const cProjs = projects.filter((p) => p.client_id === c.id);
            const cInvs = invitations.filter((i) => i.client_id === c.id);
            const activeInv = cInvs.filter((i) => i.status === 'accepted').length;
            const pendInv = cInvs.filter((i) => ['draft', 'sent', 'awaiting_email'].includes(i.status)).length;
            const accessStatus = activeInv ? `Active (${activeInv} user${activeInv > 1 ? 's' : ''})` : pendInv ? 'Invitation Pending' : 'Not Granted';
            return html`<tr>
              <td class="strong">${c.name}</td>
              <td>${c.industry || '—'}</td>
              <td>${cProjs.map((p) => p.name).join(', ') || 'Pending Scope'}</td>
              <td>${badge(cProjs.length ? 'Completed' : 'In Progress', cProjs.length ? 'green' : 'amber')}</td>
              <td>${badge(c.status || 'Active', c.status === 'Active' ? 'green' : 'amber')}</td>
              <td>${badge(accessStatus, activeInv ? 'green' : pendInv ? 'amber' : 'gray')}</td>
              <td><div style="display:flex;gap:6px;flex-wrap:wrap">
                <button class="btn btn-sm" data-act="ops.obOpenAccess" data-agency="${agencyId}" data-client="${c.id}">Grant / Manage Access</button>
              </div></td>
            </tr>`;
          })}</tbody>
        </table></div>` : empty('No clients onboarded yet', 'Click "Onboard New Client" to start the 7-step onboarding workflow.')}
      `) : obState.mode === 'wizard' ? html`
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
          ${steps.map((lbl, idx) => html`<button class="btn btn-sm ${obState.step === idx + 1 ? 'btn-primary' : ''}" data-act="ops.obStep" data-agency="${agencyId}" data-step="${idx + 1}">${lbl}</button>`)}
        </div>
        <div class="grid-2">
          ${card(steps[obState.step - 1], obState.step === 1 ? html`
            <form data-submit="ops.obSaveStep1" data-agency="${agencyId}" class="form-grid">
              <label>Brand Name *<input name="brandName" value="${obState.draft.brandName}" required /></label>
              <label>Legal Entity Name *<input name="legalEntity" value="${obState.draft.legalEntity}" required /></label>
              <label>Industry *<input name="industry" value="${obState.draft.industry}" required /></label>
              <label>Website<input name="website" value="${obState.draft.website}" placeholder="https://example.com" /></label>
              <label>Primary Contact Name *<input name="contactName" value="${obState.draft.contactName}" required /></label>
              <label>Primary Contact Email *<input type="email" name="contactEmail" value="${obState.draft.contactEmail}" required /></label>
              <label>Engagement Start Date *<input type="date" name="startDate" value="${obState.draft.startDate}" required /></label>
              <label>GST Number<input name="gstNumber" value="${obState.draft.gstNumber}" /></label>
              <div style="grid-column:1/-1;display:flex;gap:8px;margin-top:8px">
                <button class="btn btn-sm" type="submit">Save Draft</button>
                <button class="btn btn-primary btn-sm" type="submit" data-next="2">Save & Continue →</button>
              </div>
            </form>` : obState.step === 2 ? html`
            <form data-submit="ops.obSaveStep2" data-agency="${agencyId}" class="form-grid">
              <div style="grid-column:1/-1"><strong>Select Services:</strong>
                <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
                  ${['Reddit Marketing', 'SEO', 'GEO', 'AEO', 'Content Marketing', 'ORM'].map((svc) => html`
                    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" name="svc" value="${svc}" ${obState.draft.services.includes(svc) ? 'checked' : ''} /> ${svc}</label>`)}
                </div>
              </div>
              <div style="grid-column:1/-1;margin-top:8px">
                <button class="btn btn-sm" type="button" data-act="ops.obApplyTpl" data-agency="${agencyId}" data-tpl="reddit">Apply Reddit Template (20T/60C)</button>
                <button class="btn btn-sm" type="button" data-act="ops.obApplyTpl" data-agency="${agencyId}" data-tpl="seo">Apply SEO+GEO Template</button>
              </div>
              <div style="grid-column:1/-1">
                <table class="table"><thead><tr><th>Service</th><th>Deliverable</th><th>Qty</th><th>Freq</th></tr></thead>
                <tbody>${obState.draft.deliverables.map((d: Row) => html`<tr><td>${d.service}</td><td>${d.name}</td><td>${d.qty} ${d.unit}</td><td>${d.freq}</td></tr>`)}</tbody></table>
              </div>
              <div style="grid-column:1/-1;display:flex;gap:8px">
                <button class="btn btn-primary btn-sm" type="submit">Save Scope & Continue →</button>
              </div>
            </form>` : obState.step === 3 ? html`
            <form data-submit="ops.obSaveStep3" data-agency="${agencyId}" class="form-grid">
              <label>Monthly Retainer (${obState.draft.currency}) *<input type="number" name="retainer" value="${obState.draft.retainer}" min="1" required /></label>
              <label>Setup Fee<input type="number" name="setupFee" value="${obState.draft.setupFee}" min="0" /></label>
              <label>Billing Model<select name="billingModel">${['Monthly Retainer', 'Quarterly Retainer', 'Annual Contract', 'Project-based', 'Milestone-based', 'One-time'].map((m) => html`<option value="${m}" ${obState.draft.billingModel === m ? 'selected' : ''}>${m}</option>`)}</select></label>
              <label>Payment Terms<input name="paymentTerms" value="${obState.draft.paymentTerms}" /></label>
              <label>Billing Start Date<input type="date" name="billingStart" value="${obState.draft.billingStart}" /></label>
              <label>Renewal Date<input type="date" name="renewalDate" value="${obState.draft.renewalDate}" /></label>
              <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" type="submit">Save Commercials & Continue →</button></div>
            </form>` : obState.step === 4 ? html`
            <form data-submit="ops.obSaveStep4" data-agency="${agencyId}" class="form-grid">
              <label>Primary Account Manager *<select name="amId"><option value="">Select Employee</option>${employees.map((e) => html`<option value="${e.id}" ${obState.draft.amId === e.id ? 'selected' : ''}>${e.name} (${e.department || e.designation || 'Team'})</option>`)}</select></label>
              <label>Service Lead *<select name="leadId"><option value="">Select Employee</option>${employees.map((e) => html`<option value="${e.id}" ${obState.draft.leadId === e.id ? 'selected' : ''}>${e.name} (${e.department || e.designation || 'Team'})</option>`)}</select></label>
              <label>Content Lead<select name="contentLeadId"><option value="">Select Employee</option>${employees.map((e) => html`<option value="${e.id}" ${obState.draft.contentLeadId === e.id ? 'selected' : ''}>${e.name} (${e.department || e.designation || 'Team'})</option>`)}</select></label>
              <label>Finance POC *<select name="financeId"><option value="">Select Employee</option>${employees.map((e) => html`<option value="${e.id}" ${obState.draft.financeId === e.id ? 'selected' : ''}>${e.name} (${e.department || e.designation || 'Team'})</option>`)}</select></label>
              <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" type="submit">Save Team Allocation & Continue →</button></div>
            </form>` : obState.step === 5 ? html`
            <form data-submit="ops.obSaveStep5" data-agency="${agencyId}" class="form-grid">
              <label>Monthly Report Due Day<input type="number" name="reportDay" value="${obState.draft.reportDay}" min="1" max="28" /></label>
              <label>Billing Validation Due Day<input type="number" name="billingDay" value="${obState.draft.billingDay}" min="1" max="28" /></label>
              <div style="grid-column:1/-1">${alertBox('info', 'Mandatory Approval Hierarchy Enforced: Writer → AI QC → Execution QC → Account Manager Approval → Client Approval (where required).')}</div>
              <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" type="submit">Save Schedules & Review →</button></div>
            </form>` : obState.step === 6 ? html`
            <div class="list">
              <div><strong>Brand / Legal Entity:</strong> ${obState.draft.brandName || '—'} (${obState.draft.legalEntity || '—'})</div>
              <div><strong>Services:</strong> ${obState.draft.services.join(', ') || '—'}</div>
              <div><strong>Monthly Retainer:</strong> ${obState.draft.retainer ? `${obState.draft.currency} ${obState.draft.retainer}` : 'Not set'}</div>
              <div><strong>Readiness Status:</strong> ${missingReqs.length ? badge(`Missing: ${missingReqs.join(', ')}`, 'red') : badge('Ready for Activation', 'green')}</div>
            </div>
            <div style="display:flex;gap:8px;margin-top:14px">
              ${lead ? html`<button class="btn btn-primary btn-sm" data-act="ops.obActivate" data-agency="${agencyId}" ${missingReqs.length ? 'disabled' : ''}>Activate Client</button>` : alertBox('info', 'Operations Manager or Agency Admin authority required to activate client.')}
            </div>` : html`
            <p class="muted small">Client activation and login access are separate. Grant Client Workspace access below:</p>
            <form data-submit="ops.grantAccess" data-agency="${agencyId}" class="form-grid">
              <label>Client Account<select name="clientId">${clients.map((c) => html`<option value="${c.id}" ${selectedClient?.id === c.id ? 'selected' : ''}>${c.name}</option>`)}</select></label>
              <label>User Full Name *<input name="name" value="${obState.draft.contactName}" required /></label>
              <label>Email Address *<input type="email" name="email" value="${obState.draft.contactEmail}" required /></label>
              <label>Client Role<select name="role"><option value="client_admin">Client Admin</option><option value="client_viewer">Marketing / Leadership Viewer</option></select></label>
              <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" type="submit">Create & Send Client Access Invitation</button></div>
            </form>`)}

          ${card('Onboarding Summary', html`
            <div class="list">
              <div><strong>Client Name:</strong> ${obState.draft.brandName || 'Draft Client'}</div>
              <div><strong>Selected Services:</strong> ${obState.draft.services.join(', ') || 'None'}</div>
              <div><strong>Monthly Retainer:</strong> ${obState.draft.retainer ? `${obState.draft.currency} ${obState.draft.retainer}` : '—'}</div>
              <div><strong>Onboarding Owner:</strong> ${obState.draft.onboardingOwner}</div>
              <div><strong>Missing Requirements:</strong> ${missingReqs.length ? missingReqs.join(', ') : 'None — Ready'}</div>
            </div>`)}
        </div>
      ` : card(`Client Access Management · ${selectedClient?.name || 'Select Client'}`, html`
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
          <select data-change="ops.obSelectAccessClient" data-agency="${agencyId}">
            ${clients.map((c) => html`<option value="${c.id}" ${selectedClient?.id === c.id ? 'selected' : ''}>${c.name}</option>`)}
          </select>
          <button class="btn btn-primary btn-sm" data-act="ops.obGoStep7" data-agency="${agencyId}">+ Grant Client Access</button>
        </div>
        ${clientInvites.length ? html`<div class="table-wrap"><table class="table">
          <thead><tr><th>User Name</th><th>Email</th><th>Role</th><th>Invitation Status</th><th>Access Status</th><th>Actions</th></tr></thead>
          <tbody>${clientInvites.map((inv) => {
            const ov = obState.accessOverrides[inv.id];
            const accStat = ov || (inv.status === 'accepted' ? 'Active' : 'Invitation Pending');
            return html`<tr>
              <td class="strong">${inv.name || 'Client User'}</td>
              <td>${inv.email}</td>
              <td>${inv.role}</td>
              <td>${badge(inv.status, inv.status === 'accepted' ? 'green' : 'amber')}</td>
              <td>${badge(accStat, accStat === 'Active' ? 'green' : accStat === 'Suspended' ? 'red' : 'amber')}</td>
              <td><div style="display:flex;gap:6px">
                ${accStat === 'Suspended' ? html`<button class="btn btn-sm" data-act="ops.accessState" data-agency="${agencyId}" data-id="${inv.id}" data-state="Active">Restore</button>` : html`<button class="btn btn-sm" data-act="ops.accessState" data-agency="${agencyId}" data-id="${inv.id}" data-state="Suspended">Suspend</button>`}
                <button class="btn btn-sm" data-act="ops.accessState" data-agency="${agencyId}" data-id="${inv.id}" data-state="Revoked">Revoke</button>
              </div></td>
            </tr>`;
          })}</tbody>
        </table></div>` : empty('No client users invited yet', 'Use "Grant Client Access" to invite Client Admin, Marketing, Finance, or Leadership users.')}
      `)}
    </div>`;
    return { title: `${agencyName} · Client Onboarding`, page };
  }

  // ---------------- PAGE 01: COMMAND CENTRE ----------------
  if (tab === 'dashboard') {
    const healthCounts = {
      onSchedule: clientMetrics.filter((m) => m.health.label === 'On Schedule').length,
      onTrack: clientMetrics.filter((m) => m.health.label === 'On Track').length,
      attention: clientMetrics.filter((m) => m.health.label === 'Needs Attention').length,
      atRisk: clientMetrics.filter((m) => m.health.label === 'At Risk').length,
      awaiting: clientMetrics.filter((m) => m.blocked > 0 || m.health.label === 'Not Yet Due').length,
    };
    const deptRows = deptList.map((d) => {
      const dt = filteredTasks.filter((t) => String(t.department || t.team || 'General') === d);
      return {
        dept: d,
        allocated: dt.length,
        completed: dt.filter(isCompleted).length,
        overdue: dt.filter(isOverdue).length,
        blocked: dt.filter(isBlocked).length,
        pendingApp: dt.filter(isPendingApproval).length,
      };
    }).filter((r) => r.allocated > 0);

    const priorityExceptions: { title: string; client: string; severity: 'red' | 'amber'; link: string }[] = [
      ...clientMetrics.filter((m) => m.health.label === 'At Risk').map((m) => ({ title: `Delivery pace at ${m.health.pct ?? 0}% (${m.verified}/${m.expectedToDate})`, client: m.c.name, severity: 'red' as const, link: `${base}/client-health` })),
      ...filteredTasks.filter(isOverdue).slice(0, 4).map((t) => ({ title: `Overdue deliverable: ${t.title || t.name || 'Task'}`, client: clientName(t.client_id), severity: 'red' as const, link: `${base}/scope-delivery` })),
      ...clientMetrics.filter((m) => m.billStatus === 'Discrepancy Identified' || m.billStatus === 'Pending Generation').map((m) => ({ title: `Billing ${m.billStatus}`, client: m.c.name, severity: 'amber' as const, link: `${base}/billing` })),
      ...filteredTasks.filter(isPendingApproval).slice(0, 3).map((t) => ({ title: `Approval pending: ${t.title || 'Deliverable'}`, client: clientName(t.client_id), severity: 'amber' as const, link: `${base}/quality` })),
    ];

    const page = html`<div class="page">
      ${headerBlock('Operational Command Centre', 'Every commitment. Every deadline. Every department.', html`<div style="display:flex;gap:8px"><a class="btn btn-primary btn-sm" href="${base}/onboarding">Onboard New Client</a><a class="btn btn-sm" href="${base}/closure">Monthly Closure</a></div>`)}
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Active Clients</small><strong>${activeClients.length}</strong></div>
        <div class="kpi-strip-item"><small>Active Services</small><strong>${servicesList.length}</strong></div>
        <div class="kpi-strip-item"><small>Commitments</small><strong>${totalCommitted}</strong></div>
        <div class="kpi-strip-item"><small>Expected to Date</small><strong>${totalExpected}</strong></div>
        <div class="kpi-strip-item"><small>Verified Delivery</small><strong style="color:var(--green)">${totalVerified}</strong></div>
        <div class="kpi-strip-item"><small>On-Time Attainment</small><strong>${onTimeRate === null ? 'Not Yet Due' : `${onTimeRate}%`}</strong></div>
        <div class="kpi-strip-item"><small>Overdue</small><strong style="color:${totalOverdue ? 'var(--red)' : 'inherit'}">${totalOverdue}</strong></div>
        <div class="kpi-strip-item"><small>Clients at Risk</small><strong style="color:${clientsAtRisk ? 'var(--red)' : 'inherit'}">${clientsAtRisk}</strong></div>
        <div class="kpi-strip-item"><small>Pending Approvals</small><strong style="color:${totalPendingApp ? 'var(--amber)' : 'inherit'}">${totalPendingApp}</strong></div>
      </div>

      <div class="grid-2" style="margin-top:16px">
        ${card('Expected vs Actual Delivery (By Service)', servicesList.length ? html`<div class="list">${servicesList.map((svc) => {
          const sProjs = new Set(projects.filter((p) => String(p.service || p.category || p.title || '') === svc).map((p) => p.id));
          const sTasks = filteredTasks.filter((t) => sProjs.has(t.project_id) || String(t.service || '') === svc);
          const exp = sTasks.filter((t) => !t.due_on || String(t.due_on).slice(0, 10) <= today).length;
          const ver = sTasks.filter(isCompleted).length;
          const pct = exp > 0 ? Math.min(100, Math.round((ver / exp) * 100)) : 0;
          return html`<div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px"><strong>${svc}</strong><span class="muted small">${ver} verified / ${exp} expected (${sTasks.length} contracted)</span></div>
            ${progress(pct)}
          </div>`;
        })}</div>` : empty('No active service scopes', 'Onboard a client with an approved SOW to track service-level delivery pace.'))}

        ${card('Client Health Overview', html`
          <div class="kpi-strip" style="margin:0 0 12px">
            <div class="kpi-strip-item"><small>On Schedule</small><strong style="color:var(--green)">${healthCounts.onSchedule}</strong></div>
            <div class="kpi-strip-item"><small>On Track</small><strong style="color:var(--green)">${healthCounts.onTrack}</strong></div>
            <div class="kpi-strip-item"><small>Needs Attention</small><strong style="color:var(--amber)">${healthCounts.attention}</strong></div>
            <div class="kpi-strip-item"><small>At Risk</small><strong style="color:var(--red)">${healthCounts.atRisk}</strong></div>
            <div class="kpi-strip-item"><small>Awaiting / Not Due</small><strong>${healthCounts.awaiting}</strong></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${clientMetrics.slice(0, 6).map((m) => html`<a class="btn btn-sm" href="${base}/client-health">${m.c.name} · ${badge(m.health.label, m.health.tone)}</a>`)}
          </div>`)}
      </div>

      <div class="grid-2" style="margin-top:16px">
        ${card('Department Performance', deptRows.length ? html`<div class="table-wrap"><table class="table">
          <thead><tr><th>Department</th><th>Allocated</th><th>Completed</th><th>Overdue</th><th>Blocked</th><th>Approvals</th></tr></thead>
          <tbody>${deptRows.map((d) => html`<tr><td class="strong">${d.dept}</td><td>${d.allocated}</td><td>${d.completed}</td><td style="color:${d.overdue ? 'var(--red)' : 'inherit'}">${d.overdue}</td><td>${d.blocked}</td><td>${d.pendingApp}</td></tr>`)}</tbody>
        </table></div>` : empty('No departmental tasks assigned', 'Tasks assigned to teams will appear here automatically.'))}

        ${card('Operational Priorities & Exceptions', priorityExceptions.length ? html`<div class="list">${priorityExceptions.slice(0, 7).map((ex) => html`
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
            <div><div class="strong">${ex.title}</div><div class="muted small">${ex.client}</div></div>
            <a class="btn btn-sm" href="${ex.link}">${badge(ex.severity === 'red' ? 'Critical' : 'Attention', ex.severity)} Inspect</a>
          </div>`)}</div>` : alertBox('info', 'All monitored client engagements are currently within configured delivery thresholds.'))}
      </div>

      <section class="card" style="margin-top:16px;background:#101010;color:#fff;border-color:#262626">
        <div class="card-head" style="border-bottom-color:#262626">
          <div><h3 style="color:#fff">AI Operational Intelligence</h3><p class="muted small" style="color:#A1A1AA">Source-grounded delivery risk, dependency bottlenecks, and closure readiness.</p></div>
          <a class="btn btn-primary btn-sm" href="${base}/ask">Open Ask Sutram</a>
        </div>
        <div class="grid-3" style="margin-top:12px">
          <div style="padding:10px;border-left:2px solid #E60000">
            <div class="small" style="color:#A1A1AA">Delivery Shortfall Risk</div>
            <div style="margin-top:4px">${clientsAtRisk ? `${clientsAtRisk} client engagement(s) below ${state.thresholds.attention}% pace threshold.` : 'All active engagements pacing within threshold.'}</div>
          </div>
          <div style="padding:10px;border-left:2px solid #E60000">
            <div class="small" style="color:#A1A1AA">Dependency & Approval Queue</div>
            <div style="margin-top:4px">${totalBlocked} blocked task(s) and ${totalPendingApp} item(s) awaiting QA/approval.</div>
          </div>
          <div style="padding:10px;border-left:2px solid #E60000">
            <div class="small" style="color:#A1A1AA">Monthly Governance Status</div>
            <div style="margin-top:4px">${clientMetrics.filter((m) => m.billStatus === 'Discrepancy Identified').length} billing discrepancy flag(s); ${clientMetrics.filter((m) => m.reportStatus === 'Shared').length}/${clientMetrics.length} monthly reports shared.</div>
          </div>
        </div>
      </section>
    </div>`;
    return { title: `${agencyName} · Operational Command Centre`, page };
  }

  // ---------------- PAGE 02: CLIENT HEALTH ----------------
  if (tab === 'client-health') {
    const selected = clientMetrics.find((m) => m.c.id === state.expandedClient) || clientMetrics[0];
    const sub = state.subTab || 'overview';
    const page = html`<div class="page">
      ${headerBlock('Client Health', 'Date-based delivery pace attainment and 360-degree operational governance.')}
      ${card('Client Health Directory', clientMetrics.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Account Manager</th><th>Services</th><th>Expected</th><th>Verified</th><th>Delivery Health</th><th>Reporting</th><th>Billing</th><th>Action</th></tr></thead>
        <tbody>${clientMetrics.map((m) => html`<tr>
          <td class="strong">${m.c.name}</td>
          <td>${m.am}</td>
          <td>${m.svcs.join(', ') || '—'}</td>
          <td>${m.expectedToDate}</td>
          <td>${m.verified}</td>
          <td>${badge(m.health.pct === null ? m.health.label : `${m.health.label} (${m.health.pct}%)`, m.health.tone)}</td>
          <td>${badge(m.reportStatus, m.reportStatus === 'Shared' ? 'green' : m.reportStatus === 'Awaiting Data' ? 'amber' : 'gray')}</td>
          <td>${badge(m.billStatus, m.billStatus === 'Validated' ? 'green' : m.billStatus === 'Discrepancy Identified' ? 'red' : 'amber')}</td>
          <td><button class="btn btn-sm" data-act="ops.expandClient" data-agency="${agencyId}" data-id="${m.c.id}">Inspect 360</button></td>
        </tr>`)}</tbody>
      </table></div>` : empty('No active clients found', 'Onboard clients in Agency Workspace to monitor delivery health.'))}

      ${selected ? card(`Client Operations 360 · ${selected.c.name}`, html`
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
          ${['overview', 'scope', 'delivery', 'dependencies', 'quality', 'reports', 'billing', 'closure'].map((t) => html`
            <button class="btn btn-sm ${sub === t ? 'btn-primary' : ''}" data-act="ops.subTab" data-agency="${agencyId}" data-sub="${t}">${t.charAt(0).toUpperCase() + t.slice(1)}</button>`)}
        </div>
        ${sub === 'overview' ? html`
          <div class="kpi-strip">
            <div class="kpi-strip-item"><small>Delivery Pace</small><strong>${selected.health.pct === null ? 'Not Yet Due' : `${selected.health.pct}%`}</strong></div>
            <div class="kpi-strip-item"><small>Timeline Health</small><strong>${selected.overdue} Overdue</strong></div>
            <div class="kpi-strip-item"><small>Dependencies</small><strong>${selected.blocked} Blocked</strong></div>
            <div class="kpi-strip-item"><small>Pending Approvals</small><strong>${selected.pendingApp}</strong></div>
            <div class="kpi-strip-item"><small>Reporting Health</small><strong>${selected.reportStatus}</strong></div>
            <div class="kpi-strip-item"><small>Commercial Health</small><strong>${selected.billStatus}</strong></div>
          </div>
          <p class="muted small">Formula: Delivery Pace Attainment = Verified Delivery to Date (${selected.verified}) / Expected Delivery to Date (${selected.expectedToDate}) × 100. Thresholds: ≥100% On Schedule, ≥${state.thresholds.onTrack}% On Track, ≥${state.thresholds.attention}% Needs Attention, &lt;${state.thresholds.attention}% At Risk.</p>
        ` : html`
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Item</th><th>Department / Service</th><th>Due Date</th><th>Status</th></tr></thead>
            <tbody>${(selected.cTasks.length ? selected.cTasks.slice(0, 12) : []).map((t) => html`<tr>
              <td class="strong">${t.title || t.name || 'Deliverable'}</td>
              <td>${t.department || t.team || 'General'}</td>
              <td>${fmtDate(t.due_on || t.due_date)}</td>
              <td>${badge(String(t.state || t.status || 'pending'), isCompleted(t) ? 'green' : isOverdue(t) ? 'red' : 'amber')}</td>
            </tr>`)}</tbody>
          </table></div>
        `}
      `) : ''}
    </div>`;
    return { title: `${agencyName} · Client Health`, page };
  }

  // ---------------- PAGE 03: DEPARTMENT OVERVIEW ----------------
  if (tab === 'departments') {
    const deptStats = deptList.map((d) => {
      const dt = filteredTasks.filter((t) => String(t.department || t.team || '') === d);
      const dEmps = employees.filter((e) => String(e.department || '') === d);
      const leadEmp = dEmps.find((e) => /lead|head|tl|manager|cod/i.test(String(e.designation || e.role || '')));
      const activeC = new Set(dt.map((t) => t.client_id).filter(Boolean)).size;
      const completed = dt.filter(isCompleted).length;
      const overdue = dt.filter(isOverdue).length;
      const blocked = dt.filter(isBlocked).length;
      return { dept: d, lead: leadEmp?.name || '—', activeC, allocated: dt.length, completed, onTime: Math.max(0, completed - overdue), overdue, blocked, dEmps, dt };
    });
    const activeDept = deptStats.find((d) => d.dept === state.selectedDept) || deptStats[0];
    const blockedTasks = filteredTasks.filter(isBlocked);

    const page = html`<div class="page">
      ${headerBlock('Department Overview', 'Monitor departmental performance, capacity, and cross-department dependencies.')}
      ${card('Department Performance', html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Department</th><th>Lead</th><th>Clients</th><th>Allocated</th><th>Completed</th><th>On Time</th><th>Overdue</th><th>Blocked</th><th>Action</th></tr></thead>
        <tbody>${deptStats.map((d) => html`<tr>
          <td class="strong">${d.dept}</td><td>${d.lead}</td><td>${d.activeC}</td><td>${d.allocated}</td><td>${d.completed}</td><td>${d.onTime}</td>
          <td style="color:${d.overdue ? 'var(--red)' : 'inherit'}">${d.overdue}</td><td>${d.blocked}</td>
          <td><button class="btn btn-sm" data-act="ops.selectDept" data-agency="${agencyId}" data-dept="${d.dept}">Detail</button></td>
        </tr>`)}</tbody>
      </table></div>`)}

      <div class="grid-2" style="margin-top:16px">
        ${card(`Department Detail · ${activeDept?.dept || 'All'}`, activeDept ? html`
          <p class="muted small">Team members: ${activeDept.dEmps.length} · Allocated tasks: ${activeDept.allocated} · Overdue: ${activeDept.overdue}</p>
          <div class="list">${activeDept.dt.slice(0, 6).map((t) => html`<div style="padding:6px 0;border-bottom:1px solid var(--border)"><strong>${t.title || t.name}</strong> <span class="muted small">· ${clientName(t.client_id)} · ${fmtDate(t.due_on)}</span></div>`)}</div>
          ${!activeDept.dt.length ? empty('No tasks in this department', 'Assignments for this department will appear automatically.') : ''}
        ` : empty('Select a department', '') )}

        ${card('Cross-Department Dependency Monitoring', blockedTasks.length ? html`<div class="table-wrap"><table class="table">
          <thead><tr><th>Blocked Task</th><th>Department</th><th>Client</th><th>Due</th><th>Type</th></tr></thead>
          <tbody>${blockedTasks.slice(0, 8).map((t) => html`<tr>
            <td class="strong">${t.title || t.name}</td><td>${t.department || t.team || 'General'}</td><td>${clientName(t.client_id)}</td><td>${fmtDate(t.due_on)}</td>
            <td>${badge(/client/i.test(String(t.state || t.blocker || '')) ? 'Client Dependency' : 'Internal Blocker', 'amber')}</td>
          </tr>`)}</tbody>
        </table></div>` : alertBox('info', 'No active cross-department blockers detected.'))}
      </div>
    </div>`;
    return { title: `${agencyName} · Department Overview`, page };
  }

  // ---------------- PAGE 04: SCOPE & DELIVERY ----------------
  if (tab === 'scope-delivery') {
    const scopeRows = filteredTasks.map((t) => {
      const done = isCompleted(t);
      const ev = evidence.find((e) => e.task_id === t.id || e.parent_id === t.id);
      const qa = qaDecisions.find((q) => q.task_id === t.id || q.parent_id === t.id);
      return { t, done, ev, qa };
    });
    const selectedEv = scopeRows.find((r) => r.t.id === state.selectedEvidenceId);

    const page = html`<div class="page">
      ${headerBlock('Scope & Delivery', 'Track every contractual commitment from planning to verified delivery.')}
      ${card('Scope Register & Delivery Reconciliation', scopeRows.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Service / Dept</th><th>Deliverable</th><th>Due Date</th><th>Evidence</th><th>AI QC</th><th>Status</th><th>Inspect</th></tr></thead>
        <tbody>${scopeRows.slice(0, 50).map(({ t, done, ev, qa }) => html`<tr>
          <td>${clientName(t.client_id)}</td>
          <td>${t.department || t.service || 'General'}</td>
          <td class="strong">${t.title || t.name || 'Deliverable'}</td>
          <td>${fmtDate(t.due_on || t.due_date)}</td>
          <td>${ev ? badge('Submitted', 'green') : badge('Missing', 'amber')}</td>
          <td>${qa ? badge(String(qa.status || 'Validated'), qa.status === 'rejected' ? 'red' : 'green') : badge('Pending', 'gray')}</td>
          <td>${badge(String(t.state || t.status || 'pending'), done ? 'green' : isOverdue(t) ? 'red' : 'blue')}</td>
          <td><button class="btn btn-sm" data-act="ops.inspectEv" data-agency="${agencyId}" data-id="${t.id}">Evidence</button></td>
        </tr>`)}</tbody>
      </table></div>` : empty('No contractual deliverables recorded', 'Approved client SOW deliverables will populate this governance register.'))}

      ${selectedEv ? card(`Evidence Inspection · ${selectedEv.t.title || 'Deliverable'}`, html`
        <p class="muted small">Client: ${clientName(selectedEv.t.client_id)} · Owner: ${empName(selectedEv.t.assignee_id || selectedEv.t.owner_id)} · Due: ${fmtDate(selectedEv.t.due_on)}</p>
        <p>${selectedEv.ev?.url ? html`Publication URL: <a href="${selectedEv.ev.url}" target="_blank" rel="noopener">${selectedEv.ev.url}</a>` : 'No publication URL submitted yet.'}</p>
        <div style="display:flex;gap:8px">
          <button class="btn btn-sm btn-primary" data-act="ops.flagDiscrepancy" data-agency="${agencyId}" data-id="${selectedEv.t.id}" data-label="${selectedEv.t.title || 'Deliverable'}">Flag Discrepancy & Request Correction</button>
        </div>
      `) : ''}
    </div>`;
    return { title: `${agencyName} · Scope & Delivery`, page };
  }

  // ---------------- PAGE 05: WORKFLOW MONITOR ----------------
  if (tab === 'workflows') {
    const stages = [
      { key: 'scope', label: 'Strategy & Scope' },
      { key: 'brief', label: 'Content Brief' },
      { key: 'creation', label: 'Content Creation' },
      { key: 'review', label: 'Editorial Review' },
      { key: 'execution', label: 'Execution' },
      { key: 'qc', label: 'Evidence QC' },
      { key: 'verified', label: 'Verified Delivery' },
    ];
    const stageCounts = stages.map((st, idx) => ({
      ...st,
      count: filteredTasks.filter((t) => {
        const s = String(t.state || t.status || '').toLowerCase();
        if (idx === 6) return isCompleted(t);
        if (idx === 5) return s.includes('qa') || s.includes('qc');
        if (idx === 4) return s.includes('progress') || s.includes('exec');
        if (idx === 3) return s.includes('review');
        if (idx === 2) return s.includes('draft') || s.includes('content');
        if (idx === 1) return s.includes('brief');
        return !isCompleted(t) && !s.includes('progress') && !s.includes('qa') && !s.includes('review');
      }).length,
    }));

    const unallocatedTasks = filteredTasks.filter((t) => t.details?.awaiting_allocation === true || (!t.assignee && !t.details?.assigned_owner && !isCompleted(t)));
    const page = html`<div class="page">
      ${headerBlock('Work Allocation & Workflow Monitor', 'Allocate pending deliverables to departments and owners without duplicating tasks.')}
      ${card(`Pending Work Allocation Queue (${unallocatedTasks.length})`, unallocatedTasks.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Deliverable / Task</th><th>Service</th><th>Allocate Department, Owner &amp; Due Date</th></tr></thead>
        <tbody>${unallocatedTasks.slice(0, 15).map((t) => html`<tr>
          <td class="strong">${clientName(t.client_id)}</td>
          <td><span class="strong">${t.title || t.name}</span>${t.details?.awaiting_allocation ? html`<span style="margin-left:6px">${badge('Awaiting Allocation', 'amber')}</span>` : ''}</td>
          <td class="small">${t.details?.service || t.service || 'General'}</td>
          <td><form data-submit="workflow.transition" data-agency="${agencyId}" data-project="${t.project_id}" data-id="${t.id}" data-action="allocate_task" class="page-actions" style="margin:0;flex-wrap:wrap;gap:6px">
            <select name="department" required>
              ${['Reddit & Content', 'SEO & GEO', 'Execution', 'Client Servicing', 'Quality Assurance'].map((dp) => html`<option value="${dp}" ${String(t.details?.department || '').includes(dp) ? 'selected' : ''}>${dp}</option>`)}
            </select>
            <select name="assigned_owner_name" required>
              ${employees.map((e) => html`<option value="${e.name || e.full_name}" ${String(t.details?.assigned_owner_name || '') === (e.name || e.full_name) ? 'selected' : ''}>${e.name || e.full_name} (${e.designation || e.role || 'Team'})</option>`)}
            </select>
            <input type="date" name="due_on" value="${String(t.due_on || today).slice(0, 10)}" required />
            <label class="small" style="display:flex;align-items:center;gap:4px"><input type="checkbox" name="client_approval_required" ${t.details?.client_approval_required !== false ? 'checked' : ''} /> Client Approval</label>
            <button class="btn btn-sm btn-primary" type="submit">Allocate Task →</button>
          </form></td>
        </tr>`)}</tbody>
      </table></div>` : alertBox('info', 'All current monthly deliverables are allocated to responsible team owners.'))}
      ${card('Configured Lifecycle Pipeline', html`<div class="kpi-strip">${stageCounts.map((st) => html`
        <div class="kpi-strip-item"><small>${st.label}</small><strong>${st.count}</strong></div>`)}</div>`)}
      ${card('Active Workflow Exceptions', filteredTasks.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Deliverable</th><th>Client</th><th>Department</th><th>Owner</th><th>Stage</th><th>Planned</th><th>Action</th></tr></thead>
        <tbody>${filteredTasks.slice(0, 25).map((t) => html`<tr>
          <td class="strong">${t.title || t.name}</td>
          <td>${clientName(t.client_id)}</td>
          <td>${t.details?.department || t.department || t.team || 'General'}</td>
          <td>${t.details?.assigned_owner_name || empName(t.assignee_id || t.owner_id)}</td>
          <td>${badge(String(t.details?.stage || t.state || t.status || 'Open'), isCompleted(t) ? 'green' : isBlocked(t) ? 'red' : 'blue')}</td>
          <td>${fmtDate(t.due_on || t.due_date)}</td>
          <td><button class="btn btn-sm" data-act="ops.flagDiscrepancy" data-agency="${agencyId}" data-id="${t.id}" data-label="Delay flagged: ${t.title || 'Task'}">Flag Delay</button></td>
        </tr>`)}</tbody>
      </table></div>` : empty('No workflow tasks active', ''))}
    </div>`;
    return { title: `${agencyName} · Workflow Monitor`, page };
  }

  // ---------------- PAGE 06: DELIVERY CALENDAR ----------------
  if (tab === 'calendar') {
    const dated = filteredTasks.filter((t) => t.due_on || t.due_date).sort((a, b) => String(a.due_on || a.due_date).localeCompare(String(b.due_on || b.due_date)));
    const page = html`<div class="page">
      ${headerBlock('Delivery Calendar', 'Every operational commitment, approval deadline, report date, and monthly closure in one timeline.')}
      <div style="display:flex;gap:6px;margin-bottom:14px">
        ${['day', 'week', 'month', 'agenda'].map((v) => html`<button class="btn btn-sm ${state.calView === v ? 'btn-primary' : ''}" data-act="ops.calView" data-agency="${agencyId}" data-view="${v}">${v.toUpperCase()} View</button>`)}
      </div>
      ${card(`Operational Deadlines (${state.calView.toUpperCase()})`, dated.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Date</th><th>Milestone / Deliverable</th><th>Client</th><th>Department</th><th>Status</th></tr></thead>
        <tbody>${dated.slice(0, 40).map((t) => html`<tr>
          <td class="strong">${fmtDate(t.due_on || t.due_date)}</td>
          <td>${t.title || t.name}</td>
          <td>${clientName(t.client_id)}</td>
          <td>${t.department || t.team || 'General'}</td>
          <td>${isOverdue(t) ? badge('Overdue', 'red') : isCompleted(t) ? badge('Verified', 'green') : badge('Scheduled', 'blue')}</td>
        </tr>`)}</tbody>
      </table></div>` : empty('No dated deadlines found', 'Assign due dates to deliverables to populate the operational calendar.'))}
    </div>`;
    return { title: `${agencyName} · Delivery Calendar`, page };
  }

  // ---------------- PAGE 07: QUALITY & APPROVALS ----------------
  if (tab === 'quality') {
    const pendingQC = filteredTasks.filter(isPendingApproval);
    const rejectedQC = qaDecisions.filter((q) => String(q.status || '').toLowerCase() === 'rejected');
    const page = html`<div class="page">
      ${headerBlock('Quality & Approvals', 'Ensure every deliverable completes AI QC and mandatory human approval.')}
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Evidence Submitted</small><strong>${evidence.length}</strong></div>
        <div class="kpi-strip-item"><small>AI QC Decisions</small><strong>${qaDecisions.length}</strong></div>
        <div class="kpi-strip-item"><small>Corrections Required</small><strong style="color:${rejectedQC.length ? 'var(--red)' : 'inherit'}">${rejectedQC.length}</strong></div>
        <div class="kpi-strip-item"><small>Pending Human Approval</small><strong style="color:${pendingQC.length ? 'var(--amber)' : 'inherit'}">${pendingQC.length}</strong></div>
        <div class="kpi-strip-item"><small>Verified Deliverables</small><strong style="color:var(--green)">${totalVerified}</strong></div>
      </div>
      ${card('Approval Register', pendingQC.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Service / Dept</th><th>Deliverable</th><th>Submitted By</th><th>AI QC Status</th><th>Current Stage</th><th>Action</th></tr></thead>
        <tbody>${pendingQC.map((t) => html`<tr>
          <td class="strong">${clientName(t.client_id)}</td>
          <td>${t.department || t.service || 'General'}</td>
          <td>${t.title || t.name}</td>
          <td>${empName(t.assignee_id || t.owner_id)}</td>
          <td>${badge('AI QC Reviewed', 'blue')}</td>
          <td>${badge(String(t.state || 'Pending Approver'), 'amber')}</td>
          <td><button class="btn btn-sm" data-act="ops.flagDiscrepancy" data-agency="${agencyId}" data-id="${t.id}" data-label="Approval escalated for ${t.title || 'deliverable'}">Escalate Approval</button></td>
        </tr>`)}</tbody>
      </table></div>` : alertBox('info', 'No pending approvals or quality exceptions in the current filter.'))}
    </div>`;
    return { title: `${agencyName} · Quality & Approvals`, page };
  }

  // ---------------- PAGE 08: BILLING GOVERNANCE ----------------
  if (tab === 'billing') {
    const expTotal = clientMetrics.reduce((a, m) => a + m.expectedBill, 0);
    const invTotal = clientMetrics.reduce((a, m) => a + m.raisedBill, 0);
    const discCount = clientMetrics.filter((m) => m.billStatus === 'Discrepancy Identified').length;
    const pendCount = clientMetrics.filter((m) => m.billStatus === 'Pending Generation').length;

    const page = html`<div class="page">
      ${headerBlock('Billing Governance', 'Validate monthly billing against approved commercial commitments. Finance remains the source of truth for issued invoices.')}
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Expected Monthly Billing</small><strong>${fmtMoney(expTotal)}</strong></div>
        <div class="kpi-strip-item"><small>Actual Invoices Raised</small><strong>${fmtMoney(invTotal)}</strong></div>
        <div class="kpi-strip-item"><small>Billing Pending</small><strong style="color:${pendCount ? 'var(--amber)' : 'inherit'}">${pendCount}</strong></div>
        <div class="kpi-strip-item"><small>Billing Validated</small><strong style="color:var(--green)">${clientMetrics.filter((m) => m.billStatus === 'Validated').length}</strong></div>
        <div class="kpi-strip-item"><small>Discrepancies</small><strong style="color:${discCount ? 'var(--red)' : 'inherit'}">${discCount}</strong></div>
      </div>
      ${card('Monthly Billing Register', clientMetrics.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Services</th><th>Expected Billing</th><th>Invoice Raised</th><th>Variance</th><th>Validation Status</th><th>Action</th></tr></thead>
        <tbody>${clientMetrics.map((m) => {
          const variance = m.raisedBill - m.expectedBill;
          return html`<tr>
            <td class="strong">${m.c.name}</td>
            <td>${m.svcs.join(', ') || 'Retainer'}</td>
            <td style="text-align:right">${fmtMoney(m.expectedBill)}</td>
            <td style="text-align:right">${fmtMoney(m.raisedBill)}</td>
            <td style="text-align:right;color:${variance !== 0 && m.expectedBill > 0 ? 'var(--red)' : 'inherit'}">${fmtMoney(variance)}</td>
            <td>${badge(m.billStatus, m.billStatus === 'Validated' ? 'green' : m.billStatus === 'Discrepancy Identified' ? 'red' : 'amber')}</td>
            <td><button class="btn btn-sm" data-act="ops.flagDiscrepancy" data-agency="${agencyId}" data-id="${m.c.id}" data-label="Billing review requested for ${m.c.name}">Flag to Finance</button></td>
          </tr>`;
        })}</tbody>
      </table></div>` : empty('No commercial billing records found', 'Billing schedules and invoices from Finance Workspace appear here automatically.'))}
    </div>`;
    return { title: `${agencyName} · Billing Governance`, page };
  }

  // ---------------- PAGE 09: REPORTING GOVERNANCE ----------------
  if (tab === 'reporting') {
    const page = html`<div class="page">
      ${headerBlock('Reporting Governance', 'Ensure every monthly client report is impact-first, reconciled, approved, and shared on time.')}
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Reports Due</small><strong>${clientMetrics.length}</strong></div>
        <div class="kpi-strip-item"><small>Awaiting Data</small><strong style="color:var(--amber)">${clientMetrics.filter((m) => m.reportStatus === 'Awaiting Data').length}</strong></div>
        <div class="kpi-strip-item"><small>In Review</small><strong>${clientMetrics.filter((m) => m.reportStatus === 'In Review').length}</strong></div>
        <div class="kpi-strip-item"><small>Shared with Clients</small><strong style="color:var(--green)">${clientMetrics.filter((m) => m.reportStatus === 'Shared').length}</strong></div>
      </div>
      ${card('Reporting Register', clientMetrics.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Service</th><th>Account Manager</th><th>Due Day</th><th>Status</th><th>AI Validation</th></tr></thead>
        <tbody>${clientMetrics.map((m) => html`<tr>
          <td class="strong">${m.c.name}</td>
          <td>${m.svcs.join(', ') || 'General'}</td>
          <td>${m.am}</td>
          <td>Day ${state.thresholds.reportDueDay}</td>
          <td>${badge(m.reportStatus, m.reportStatus === 'Shared' ? 'green' : 'amber')}</td>
          <td>${m.verified < m.expectedToDate ? badge('Delivery Gap Check', 'amber') : badge('Reconciled', 'green')}</td>
        </tr>`)}</tbody>
      </table></div>` : empty('No reporting cycles active', ''))}
    </div>`;
    return { title: `${agencyName} · Reporting Governance`, page };
  }

  // ---------------- PAGE 10: MONTHLY CLOSURE ----------------
  if (tab === 'closure') {
    const stages = [
      { id: 'scope', label: 'Stage 1 — Scope Validation' },
      { id: 'delivery', label: 'Stage 2 — Delivery Reconciliation' },
      { id: 'quality', label: 'Stage 3 — Quality & Approvals' },
      { id: 'reporting', label: 'Stage 4 — Reporting' },
      { id: 'commercial', label: 'Stage 5 — Commercial Validation' },
      { id: 'next', label: 'Stage 6 — Next-Month Readiness' },
    ];
    const expClient = clientMetrics.find((m) => m.c.id === state.expandedClient) || clientMetrics[0];
    const page = html`<div class="page">
      ${headerBlock('Monthly Closure', 'Close every client engagement with complete operational, quality, reporting, and commercial reconciliation.')}
      ${card('Monthly Closure Register', clientMetrics.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Scope</th><th>Delivery</th><th>Quality</th><th>Reporting</th><th>Billing</th><th>Closure Status</th><th>Checklist</th></tr></thead>
        <tbody>${clientMetrics.map((m) => {
          const checks = state.closureChecks[m.c.id] || {};
          const doneCount = stages.filter((s) => checks[s.id]).length;
          const status = state.closureStatus[m.c.id] || (doneCount === 6 ? 'Ready for Closure' : doneCount > 0 ? 'In Progress' : 'Not Started');
          return html`<tr>
            <td class="strong">${m.c.name}</td>
            <td>${badge(m.committed > 0 ? 'Confirmed' : 'Pending', m.committed > 0 ? 'green' : 'amber')}</td>
            <td>${badge(m.health.label, m.health.tone)}</td>
            <td>${badge(m.pendingApp === 0 ? 'Verified' : `${m.pendingApp} Pending`, m.pendingApp === 0 ? 'green' : 'amber')}</td>
            <td>${badge(m.reportStatus, m.reportStatus === 'Shared' ? 'green' : 'amber')}</td>
            <td>${badge(m.billStatus, m.billStatus === 'Validated' ? 'green' : 'amber')}</td>
            <td>${badge(status, status === 'Closed' || status === 'Ready for Closure' ? 'green' : 'blue')}</td>
            <td><button class="btn btn-sm" data-act="ops.expandClient" data-agency="${agencyId}" data-id="${m.c.id}">Open Checklist</button></td>
          </tr>`;
        })}</tbody>
      </table></div>` : empty('No clients in monthly closure cycle', ''))}

      ${expClient ? card(`Closure Checklist · ${expClient.c.name}`, html`
        <div class="list">${stages.map((s) => {
          const checked = Boolean(state.closureChecks[expClient.c.id]?.[s.id]);
          return html`<label style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);cursor:pointer">
            <input type="checkbox" ${checked ? 'checked' : ''} data-change="ops.toggleClosure" data-agency="${agencyId}" data-client="${expClient.c.id}" data-stage="${s.id}" />
            <span class="${checked ? 'strong' : ''}">${s.label}</span>
          </label>`;
        })}</div>
        <div style="display:flex;gap:8px;margin-top:14px">
          ${lead ? html`<button class="btn btn-primary btn-sm" data-act="ops.approveClosure" data-agency="${agencyId}" data-client="${expClient.c.id}" data-status="Closed">Approve Monthly Closure</button>
          <button class="btn btn-sm" data-act="ops.approveClosure" data-agency="${agencyId}" data-client="${expClient.c.id}" data-status="Closed with Approved Exceptions">Close with Exceptions</button>` : alertBox('info', 'Operations Lead or Agency Admin approval is required to finalize monthly closure.')}
        </div>
      `) : ''}
    </div>`;
    return { title: `${agencyName} · Monthly Closure`, page };
  }

  // ---------------- PAGE 11: ESCALATIONS ----------------
  if (tab === 'escalations') {
    const autoEscalations: Row[] = [
      ...clientMetrics.filter((m) => m.health.label === 'At Risk').map((m) => ({
        id: `auto-risk-${m.c.id}`, issue: `Scope Shortfall Risk (${m.health.pct ?? 0}% pace)`, client: m.c.name, dept: 'Delivery', owner: m.am, priority: 'P1', raised: today, deadline: today, status: 'Open',
      })),
      ...state.escalations,
    ];
    const page = html`<div class="page">
      ${headerBlock('Escalations', 'Resolve operational exceptions before they become client or commercial risks.')}
      ${card('Raise Operational Escalation', html`<form data-submit="ops.createEscalation" data-agency="${agencyId}" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input name="issue" placeholder="Issue summary (e.g. Missing Reddit brief)" required style="min-width:240px" />
        <select name="client"><option value="">Select Client</option>${activeClients.map((c) => html`<option value="${c.name}">${c.name}</option>`)}</select>
        <select name="category">${['Delivery Delay', 'Scope Shortfall', 'Missing Content', 'Quality Failure', 'Approval Delay', 'Client Dependency', 'Billing Discrepancy', 'Reporting Delay'].map((cat) => html`<option value="${cat}">${cat}</option>`)}</select>
        <select name="priority"><option value="P1">P1 — Critical</option><option value="P2">P2 — High</option><option value="P3">P3 — Standard</option></select>
        <button class="btn btn-primary btn-sm" type="submit">Raise Escalation</button>
      </form>`)}
      ${card('Escalation Register', autoEscalations.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Issue</th><th>Client</th><th>Category / Dept</th><th>Owner</th><th>Priority</th><th>Raised</th><th>Status</th></tr></thead>
        <tbody>${autoEscalations.map((e) => html`<tr>
          <td class="strong">${e.issue}</td><td>${e.client}</td><td>${e.dept}</td><td>${e.owner}</td>
          <td>${badge(e.priority, e.priority === 'P1' ? 'red' : e.priority === 'P2' ? 'amber' : 'gray')}</td>
          <td>${fmtDate(e.raised)}</td><td>${badge(e.status, 'amber')}</td>
        </tr>`)}</tbody>
      </table></div>` : alertBox('info', 'No active escalations open.'))}
    </div>`;
    return { title: `${agencyName} · Escalations`, page };
  }

  // ---------------- PAGE 12: REPORTS & INSIGHTS ----------------
  if (tab === 'reports') {
    const rTab = state.subTab || 'agency';
    const page = html`<div class="page">
      ${headerBlock('Reports & Insights', 'Management-level operational intelligence and exportable governance reports.', html`
        <div style="display:flex;gap:6px">
          <button class="btn btn-primary btn-sm" data-act="doc.generate" data-agency="${agencyId}" data-tpl="client_health_report" data-fmt="pdf" data-audience="operations" data-title="${agencyName} — Operational Governance Report">Download PDF</button>
          <button class="btn btn-sm" data-act="ops.export" data-agency="${agencyId}" data-fmt="csv">Export CSV</button>
          <button class="btn btn-sm" data-act="ops.export" data-agency="${agencyId}" data-fmt="excel">Export Excel</button>
        </div>`)}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
        ${[['agency', 'Agency Operations'], ['client', 'Client Performance'], ['dept', 'Department Performance'], ['commercial', 'Commercial Governance']].map(([id, lbl]) => html`
          <button class="btn btn-sm ${rTab === id ? 'btn-primary' : ''}" data-act="ops.subTab" data-agency="${agencyId}" data-sub="${id}">${lbl}</button>`)}
      </div>
      ${card('Governance Report', html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th>Expected</th><th>Verified</th><th>Health</th><th>Reporting</th><th>Billing</th><th>Closure</th></tr></thead>
        <tbody>${clientMetrics.map((m) => html`<tr>
          <td class="strong">${m.c.name}</td><td>${m.expectedToDate}</td><td>${m.verified}</td>
          <td>${badge(m.health.label, m.health.tone)}</td><td>${m.reportStatus}</td><td>${m.billStatus}</td><td>${state.closureStatus[m.c.id] || 'In Progress'}</td>
        </tr>`)}</tbody>
      </table></div>`)}
    </div>`;
    return { title: `${agencyName} · Reports & Insights`, page };
  }

  // ---------------- PAGE 13: GROWTH INTELLIGENCE (OPERATIONS FEASIBILITY & ONBOARDING) ----------------
  if (tab === 'growth') {
    const page = html`<div class="page">
      ${renderGrowthIntelligencePage({ agencyId, role: 'operations', scopedClientId: state.clientId || '' })}
    </div>`;
    return { title: `${agencyName} · Growth Intelligence`, page };
  }

  // ---------------- PAGE 14: ASK SUTRAM ----------------
  if (tab === 'ask') {
    const prompts = [
      'Which clients are behind their monthly delivery targets?',
      'Which department has the most pending tasks?',
      'Which clients have not been invoiced this month?',
      'Which clients are ready for monthly closure?',
    ];
    const page = html`<div class="page">
      ${headerBlock('Ask Sutram', 'Your entire agency’s operational intelligence. One conversation.')}
      ${renderWorkspaceAskSutram({
        workspaceKey: `ops:${agencyId}`,
        role: 'operations',
        agencyId,
        userName: userName || 'Operations',
        greetingSummary: `${clients.length} client(s) · ${projects.length} active project(s) · ${tasks.filter((t) => t.state !== 'approved').length} open task(s).`,
        suggestedPrompts: prompts,
        context: {
          clientsCount: clients.length,
          projectsCount: projects.length,
          openTasksCount: tasks.filter((t) => t.state !== 'approved').length,
          reportingPeriod: range,
        },
        fallbackFn: (q) => askWorkspace(q, { projects, tasks, schedules, invoices, payments, clients, employees })?.summary || '',
        navFn: (q) => {
          const ql = q.toLowerCase();
          const links: { label: string; href: string }[] = [];
          if (/deliver|target|behind/.test(ql)) links.push({ label: 'Delivery Tracker', href: `${base}/delivery` });
          if (/depart|alloc/.test(ql)) links.push({ label: 'Work Allocation', href: `${base}/allocation` });
          if (/clos/.test(ql)) links.push({ label: 'Monthly Closure', href: `${base}/closure` });
          return links;
        },
      })}
    </div>`;
    return { title: `${agencyName} · Ask Sutram`, page };
  }

  // ---------------- PAGE 14: SETTINGS ----------------
  const page = html`<div class="page">
    ${headerBlock('Settings', 'Operational profile, SLA configuration, and governance thresholds.')}
    <div class="grid-2">
      ${card('My Profile', html`<div class="list">
        <div><strong>Name:</strong> ${userName}</div>
        <div><strong>Email:</strong> ${userEmail}</div>
        <div><strong>Role:</strong> ${role}</div>
        <div><strong>Department:</strong> ${department || 'Operations'}</div>
      </div>`)}
      ${card('Governance & SLA Configuration', lead ? html`<form data-submit="ops.saveSettings" data-agency="${agencyId}" class="form-grid">
        <label>On-Track Threshold (%)<input type="number" name="onTrack" value="${state.thresholds.onTrack}" min="50" max="100" /></label>
        <label>Needs Attention Threshold (%)<input type="number" name="attention" value="${state.thresholds.attention}" min="10" max="90" /></label>
        <label>Monthly Report Due Day<input type="number" name="reportDueDay" value="${state.thresholds.reportDueDay}" min="1" max="28" /></label>
        <label>Billing Validation Due Day<input type="number" name="billingDueDay" value="${state.thresholds.billingDueDay}" min="1" max="28" /></label>
        <div><button class="btn btn-primary btn-sm" type="submit">Save Thresholds</button></div>
      </form>` : alertBox('info', 'Only Operations Leads and Agency Admins can modify agency-wide governance thresholds.'))}
    </div>
    ${renderTeamsSmartDigestSettings({ agencyId, role: 'operations', userEmail })}
  </div>`;
  return { title: `${agencyName} · Settings`, page };
}
