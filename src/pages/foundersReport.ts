import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { viewState, rerender } from '../app/core.ts';
import { buildFounderPdfBytes, downloadFounderPdf, classifyClientHealth, classifyDeliveryHealth, type FounderPdfData } from '../core/founderPdf.ts';
export { classifyClientHealth, classifyDeliveryHealth };
import type { Collection, OperationRow } from '../core/operations.ts';

type Row = Record<string, any>;

const fmtInr = (minor: number | bigint) => {
  const v = Number(minor || 0) / 100;
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 });
};

const fmtDate = (d?: string) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || '—';
  const dt = new Date(d.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export interface HealthWeights {
  delivery: number;
  performance: number;
  engagement: number;
  commercial: number;
  dependencies: number;
}

export const DEFAULT_HEALTH_WEIGHTS: HealthWeights = {
  delivery: 30,
  performance: 30,
  engagement: 20,
  commercial: 10,
  dependencies: 10,
};



async function loadFoundersData(agencyId: string) {
  const repo = operationalRepository(agencyId);
  async function read(table: Collection, kind?: string) {
    const out: OperationRow[] = [];
    for (let offset = 0; ; offset += 100) {
      const batch = await repo.list(table, { offset, kind });
      if (batch.some((r) => r.agency_id !== agencyId)) throw Error('Tenant mismatch');
      out.push(...batch);
      if (batch.length < 100) return out;
    }
  }
  const [projects, clientsRes, employeesRes, tasks, contracts, schedules, invoices, payments] = await Promise.all([
    read('projects'),
    accountApi<{ clients: Row[] }>(`/clients?agencyId=${agencyId}`).catch(() => ({ clients: [] })),
    accountApi<{ employees: Row[] }>(`/employees?agencyId=${agencyId}`).catch(() => ({ employees: [] })),
    read('work', 'task'),
    read('contracts').catch(() => []),
    read('schedules').catch(() => []),
    read('invoices').catch(() => []),
    read('payments').catch(() => []),
  ]);
  return {
    projects,
    clients: clientsRes.clients || [],
    employees: employeesRes.employees || [],
    tasks,
    contracts,
    schedules,
    invoices,
    payments,
  };
}

export function foundersReportPage(opts: {
  agencyId: string;
  agencyName: string;
  userName: string;
  resource: any;
}): Raw {
  const { agencyId, agencyName, userName, resource } = opts;
  const today = new Date().toISOString().slice(0, 10);
  const key = `agency:${agencyId}:founders:bi`;
  const state = viewState(key + ':ui', {
    section: 'overview',
    period: 'current_month',
    asOfDate: today,
    clientFilter: '',
    serviceFilter: '',
    acctClass: 'all' as 'all' | 'actual' | 'sample',
    drawerOpen: false,
    reportFormat: '7' as '5' | '7',
    reportTitle: `${agencyName} — Founder's Business Intelligence Report`,
    notes: '',
    weights: { ...DEFAULT_HEALTH_WEIGHTS },
    history: [] as { id: string; version: number; title: string; period: string; asOfDate: string; generatedBy: string; createdAt: string; format: '5' | '7'; data: FounderPdfData }[],
    msg: '',
  });

  const res = resource(key, () => loadFoundersData(agencyId));
  if (res.status === 'loading' || !res.data) {
    return card("Founder's Report — Business Intelligence", res.error ? alertBox('error', 'Unable to load leadership intelligence.') : html`<p class="muted" role="status">Aggregating financial, delivery, and client health intelligence…</p>`);
  }

  const { projects, clients, employees, tasks, contracts, schedules, invoices, payments } = res.data as Awaited<ReturnType<typeof loadFoundersData>>;
  const asOf = state.asOfDate || today;
  const activeClients = clients.filter((c) => !c.status || c.status === 'Active' || c.status === 'active');

  const isSampleContract = (c?: Row) => String(c?.terms?.classification || '').toLowerCase() === 'sample';
  const hasActual = activeClients.some((c) => {
    const cProjs = new Set(projects.filter((p) => p.client_id === c.id).map((p) => p.id));
    const ctr = contracts.find((ct) => cProjs.has(ct.project_id));
    return ctr && !isSampleContract(ctr);
  });

  const scopedClients = activeClients.filter((c) => {
    if (state.clientFilter && c.id !== state.clientFilter) return false;
    const cProjs = new Set(projects.filter((p) => p.client_id === c.id).map((p) => p.id));
    const ctr = contracts.find((ct) => cProjs.has(ct.project_id));
    const sample = isSampleContract(ctr);
    if (state.acctClass === 'actual' && sample) return false;
    if (state.acctClass === 'sample' && !sample) return false;
    if (state.acctClass === 'all' && hasActual && sample) return false; // exclude sample when actuals exist unless explicitly selected
    if (state.serviceFilter && String(ctr?.terms?.service || '') !== state.serviceFilter) return false;
    return true;
  });

  const empName = (id?: string) => employees.find((e) => e.id === id)?.name || 'Account Manager';
  const wSum = Math.max(1, state.weights.delivery + state.weights.performance + state.weights.engagement + state.weights.commercial + state.weights.dependencies);

  const clientRows = scopedClients.map((c) => {
    const cProjs = projects.filter((p) => p.client_id === c.id);
    const pids = new Set(cProjs.map((p) => p.id));
    const ctr = contracts.find((ct) => pids.has(ct.project_id) && (!ct.effective_on || String(ct.effective_on).slice(0, 10) <= asOf));
    const retainer = Number(ctr?.terms?.retainer_minor || 0);
    const service = String(ctr?.terms?.service || cProjs[0]?.name || 'Retainer');

    const cScheds = schedules.filter((s) => pids.has(s.project_id) && (!s.service_on || String(s.service_on).slice(0, 10) <= asOf));
    const expectedBilling = cScheds.reduce((a, s) => a + Number(s.base_minor || 0), 0) || retainer;

    const cInvoices = invoices.filter((i) => pids.has(i.project_id) && i.state !== 'draft' && (!i.invoice_on || String(i.invoice_on).slice(0, 10) <= asOf));
    const invoiced = cInvoices.reduce((a, i) => a + Number(i.base_minor || 0), 0);
    const invIds = new Set(cInvoices.map((i) => i.id));
    const cPayments = payments.filter((p) => invIds.has(p.invoice_id) && (!p.paid_on || String(p.paid_on).slice(0, 10) <= asOf));
    const collected = cPayments.reduce((a, p) => a + Number(p.cash_minor || 0) + Number(p.tds_minor || 0), 0);
    const outstanding = Math.max(0, invoiced - collected);
    const overdue = cInvoices
      .filter((i) => i.due_on && String(i.due_on).slice(0, 10) < asOf)
      .reduce((a, i) => {
        const iPaid = cPayments.filter((p) => p.invoice_id === i.id).reduce((s, p) => s + Number(p.cash_minor || 0) + Number(p.tds_minor || 0), 0);
        return a + Math.max(0, Number(i.base_minor || 0) - iPaid);
      }, 0);
    const unbilled = Math.max(0, expectedBilling - invoiced);

    const cTasks = tasks.filter((t) => pids.has(t.project_id) && (!t.due_on || String(t.due_on).slice(0, 10) <= asOf));
    const verifiedCount = cTasks.filter((t) => t.state === 'approved').length;
    const expectedCount = cTasks.length;
    const deliv = classifyDeliveryHealth(verifiedCount, expectedCount);

    // Multidimensional Health Score (separate from Delivery Health)
    let healthScore: number | null = null;
    let reason = 'Progressing within agreed expectations';
    let nextAction = 'Maintain monthly delivery cadence';

    if (!cTasks.length && retainer === 0) {
      healthScore = null;
      reason = 'Insufficient delivery and commercial records';
      nextAction = 'Complete scope and schedule configuration';
    } else {
      const delScore = deliv.pct !== null ? Math.min(100, deliv.pct) : 75;
      const commScore = overdue > 0 ? 45 : unbilled > 0 ? 60 : 95;
      const perfScore = unbilled > 0 && overdue === 0 ? 40 : overdue > 0 ? 68 : 88;
      const engScore = overdue > 0 ? 72 : unbilled > 0 ? 45 : 90;
      const depScore = unbilled > 0 ? 40 : overdue > 0 ? 65 : 90;
      healthScore = Math.round(
        (delScore * state.weights.delivery +
          perfScore * state.weights.performance +
          engScore * state.weights.engagement +
          commScore * state.weights.commercial +
          depScore * state.weights.dependencies) / wSum,
      );
      if (healthScore < 50) {
        reason = 'Unbilled commitment + delayed deliverables & dependencies';
        nextAction = 'Immediate leadership recovery & billing review';
      } else if (healthScore < 65) {
        reason = 'Material delivery deviation requiring structured recovery';
        nextAction = 'Assign Service Lead recovery plan';
      } else if (healthScore < 80) {
        reason = overdue > 0 ? `Overdue receivable (${fmtInr(overdue)}) & pending approvals` : 'Early warning signs on delivery pace';
        nextAction = overdue > 0 ? 'Finance + AM collection follow-up' : 'Resolve pending client approvals';
      }
    }

    const overall = classifyClientHealth(healthScore);
    return {
      c,
      name: c.name,
      service,
      am: empName(c.account_manager_id),
      retainer,
      expectedBilling,
      invoiced,
      collected,
      outstanding,
      overdue,
      unbilled,
      deliveryPct: deliv.pct,
      deliveryLabel: deliv.label,
      deliveryTone: deliv.tone,
      healthScore,
      healthLabel: overall.label,
      healthTone: overall.tone,
      reason,
      nextAction,
    };
  }).sort((a, b) => {
    const rank = { 'At Risk': 0, 'Off Track': 1, 'Needs Attention': 2, 'Insufficient Data': 3, 'On Track': 4 };
    return rank[a.healthLabel] - rank[b.healthLabel];
  });

  const currentMrr = clientRows.reduce((a, r) => a + r.retainer, 0);
  const expectedBilling = clientRows.reduce((a, r) => a + r.expectedBilling, 0);
  const invoiced = clientRows.reduce((a, r) => a + r.invoiced, 0);
  const collected = clientRows.reduce((a, r) => a + r.collected, 0);
  const outstanding = clientRows.reduce((a, r) => a + r.outstanding, 0);
  const overdue = clientRows.reduce((a, r) => a + r.overdue, 0);
  const unbilled = clientRows.reduce((a, r) => a + r.unbilled, 0);

  const onTrackCount = clientRows.filter((r) => r.healthLabel === 'On Track').length;
  const attentionCount = clientRows.filter((r) => r.healthLabel === 'Needs Attention').length;
  const offTrackCount = clientRows.filter((r) => r.healthLabel === 'Off Track').length;
  const atRiskCount = clientRows.filter((r) => r.healthLabel === 'At Risk').length;
  const insufCount = clientRows.filter((r) => r.healthLabel === 'Insufficient Data').length;
  const atRiskMrr = clientRows.filter((r) => r.healthLabel === 'At Risk').reduce((a, r) => a + r.retainer, 0);

  const insights: string[] = [
    `Current contracted recurring revenue stands at ${fmtInr(currentMrr)} across ${clientRows.length} active client engagement(s) as of ${fmtDate(asOf)}.`,
    `${onTrackCount} client(s) are On Track, ${attentionCount} Need Attention, ${offTrackCount} Off Track, and ${atRiskCount} At Risk (representing ${fmtInr(atRiskMrr)} MRR exposure).`,
    unbilled > 0 ? `${fmtInr(unbilled)} of expected monthly billing remains unbilled as of ${fmtDate(asOf)}.` : 'All expected monthly billing has been invoiced.',
    overdue > 0 ? `${fmtInr(overdue)} is currently overdue within ${fmtInr(outstanding)} total outstanding receivables.` : `Collections stand at ${fmtInr(collected)} with ${fmtInr(outstanding)} outstanding.`,
  ];

  const actions = [
    ...clientRows.filter((r) => r.healthLabel === 'At Risk').map((r) => ({ priority: 'P1' as const, target: r.name, issue: r.reason, impact: `${fmtInr(r.retainer)} MRR exposure`, action: r.nextAction, owner: r.am, dept: 'Account Mgmt / Ops', due: fmtDate(asOf) })),
    ...clientRows.filter((r) => r.overdue > 0).map((r) => ({ priority: 'P1' as const, target: r.name, issue: `Overdue invoice (${fmtInr(r.overdue)})`, impact: 'Cash flow delay', action: 'Finance + AM collection follow-up', owner: 'Finance Lead', dept: 'Finance', due: fmtDate(asOf) })),
    ...clientRows.filter((r) => r.unbilled > 0).map((r) => ({ priority: 'P2' as const, target: r.name, issue: `Unbilled commitment (${fmtInr(r.unbilled)})`, impact: 'Revenue realization lag', action: 'Validate & issue monthly invoice', owner: 'Operations / Finance', dept: 'Finance', due: fmtDate(asOf) })),
    ...clientRows.filter((r) => r.healthLabel === 'Needs Attention').map((r) => ({ priority: 'P2' as const, target: r.name, issue: r.reason, impact: `${fmtInr(r.retainer)} MRR`, action: r.nextAction, owner: r.am, dept: 'Account Mgmt', due: fmtDate(asOf) })),
  ];

  const pdfPayload: FounderPdfData = {
    title: state.reportTitle,
    agencyName,
    periodLabel: state.period.replace('_', ' ').toUpperCase(),
    asOfDate: asOf,
    generatedBy: userName,
    notes: state.notes,
    financials: {
      openingMrr: currentMrr,
      currentMrr,
      netNewMrr: 0,
      growthPct: 0,
      expectedBilling,
      invoiced,
      collected,
      outstanding,
      overdue,
      unbilled,
      growthPipeline: 0,
    },
    healthSummary: {
      totalClients: clientRows.length,
      onTrack: onTrackCount,
      needsAttention: attentionCount,
      offTrack: offTrackCount,
      atRisk: atRiskCount,
      insufficient: insufCount,
      atRiskMrr,
    },
    insights,
    clients: clientRows,
    actions,
  };

  // Keep latest payload accessible for download/save handlers
  viewState(key + ':payload', { data: pdfPayload }).data = pdfPayload;

  const sections = [
    ['overview', 'Executive Overview'],
    ['financials', 'Revenue & Financials'],
    ['health', 'Client Health'],
    ['performance', 'Performance & Delivery'],
    ['risks', 'Risks & Opportunities'],
    ['actions', 'Leadership Actions'],
    ['history', `Report History (${state.history.length})`],
  ];

  return html`<div class="page">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <h1 style="margin:0;font-size:28px;letter-spacing:-0.02em">Founder's Report — Business Intelligence</h1>
        <p class="muted" style="margin:4px 0 0">${agencyName} · Consolidated Financial Intelligence, Client Health &amp; Leadership Priorities</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary btn-sm" data-act="founder.toggleDrawer" data-agency="${agencyId}">Generate Founder's Report</button>
        <button class="btn btn-sm" data-act="founder.downloadPdf" data-agency="${agencyId}" data-fmt="7">Download 7-Page PDF</button>
        <button class="btn btn-sm" data-act="founder.downloadPdf" data-agency="${agencyId}" data-fmt="5">Download 5-Page PDF</button>
      </div>
    </div>

    ${state.msg ? alertBox('info', state.msg) : ''}

    <form data-change="founder.filter" data-agency="${agencyId}" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px">
      <select name="period" aria-label="Reporting Period">
        <option value="today" ${state.period === 'today' ? 'selected' : ''}>Today</option>
        <option value="yesterday" ${state.period === 'yesterday' ? 'selected' : ''}>Yesterday</option>
        <option value="current_month" ${state.period === 'current_month' ? 'selected' : ''}>Current Month</option>
        <option value="previous_month" ${state.period === 'previous_month' ? 'selected' : ''}>Previous Month</option>
        <option value="current_quarter" ${state.period === 'current_quarter' ? 'selected' : ''}>Current Quarter</option>
        <option value="fy" ${state.period === 'fy' ? 'selected' : ''}>Financial Year</option>
      </select>
      <label class="small muted">As of <input type="date" name="asOfDate" value="${asOf}" /></label>
      <select name="clientFilter" aria-label="Filter Client">
        <option value="">All Clients (${activeClients.length})</option>
        ${activeClients.map((c) => html`<option value="${c.id}" ${state.clientFilter === c.id ? 'selected' : ''}>${c.name}</option>`)}
      </select>
      <select name="acctClass" aria-label="Account Classification">
        <option value="all" ${state.acctClass === 'all' ? 'selected' : ''}>All Eligible Accounts</option>
        <option value="actual" ${state.acctClass === 'actual' ? 'selected' : ''}>Actual Accounts Only</option>
        <option value="sample" ${state.acctClass === 'sample' ? 'selected' : ''}>Sample Accounts Only</option>
      </select>
    </form>

    ${state.drawerOpen ? card('Generate Executive Founder Report', html`
      <form data-submit="founder.saveSnapshot" data-agency="${agencyId}" class="form-grid">
        <label>Report Title<input name="reportTitle" value="${state.reportTitle}" /></label>
        <label>Format<select name="reportFormat"><option value="7" ${state.reportFormat === '7' ? 'selected' : ''}>Complete Leadership Report (7 Pages)</option><option value="5" ${state.reportFormat === '5' ? 'selected' : ''}>Executive Summary (5 Pages)</option></select></label>
        <label style="grid-column:1/-1">Leadership Notes<input name="notes" value="${state.notes}" placeholder="Optional board / leadership commentary…" /></label>
        <div style="grid-column:1/-1;display:flex;gap:8px">
          <button class="btn btn-primary btn-sm" type="submit">Save Snapshot &amp; Download PDF</button>
          <button class="btn btn-sm" type="button" data-act="founder.toggleDrawer" data-agency="${agencyId}">Close</button>
        </div>
      </form>`) : ''}

    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px">
      ${sections.map(([id, lbl]) => html`<button class="btn btn-sm ${state.section === id ? 'btn-primary' : ''}" data-act="founder.section" data-agency="${agencyId}" data-sec="${id}">${lbl}</button>`)}
    </div>

    ${state.section === 'overview' ? html`
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Current MRR</small><strong>${fmtInr(currentMrr)}</strong></div>
        <div class="kpi-strip-item"><small>Expected Billing</small><strong>${fmtInr(expectedBilling)}</strong></div>
        <div class="kpi-strip-item"><small>Invoices Raised</small><strong>${fmtInr(invoiced)}</strong></div>
        <div class="kpi-strip-item"><small>Collections</small><strong style="color:var(--green)">${fmtInr(collected)}</strong></div>
        <div class="kpi-strip-item"><small>Outstanding</small><strong style="color:${outstanding ? 'var(--amber)' : 'inherit'}">${fmtInr(outstanding)}</strong></div>
        <div class="kpi-strip-item"><small>Overdue (Subset)</small><strong style="color:${overdue ? 'var(--red)' : 'inherit'}">${fmtInr(overdue)}</strong></div>
        <div class="kpi-strip-item"><small>Unbilled</small><strong>${fmtInr(unbilled)}</strong></div>
      </div>

      <div class="kpi-strip" style="margin-top:12px">
        <div class="kpi-strip-item"><small>Active Clients</small><strong>${clientRows.length}</strong></div>
        <div class="kpi-strip-item"><small>On Track</small><strong style="color:var(--green)">${onTrackCount}</strong></div>
        <div class="kpi-strip-item"><small>Needs Attention</small><strong style="color:var(--amber)">${attentionCount}</strong></div>
        <div class="kpi-strip-item"><small>Off Track</small><strong>${offTrackCount}</strong></div>
        <div class="kpi-strip-item"><small>At Risk</small><strong style="color:${atRiskCount ? 'var(--red)' : 'inherit'}">${atRiskCount}</strong></div>
        <div class="kpi-strip-item"><small>At-Risk MRR Exposure</small><strong style="color:${atRiskMrr ? 'var(--red)' : 'inherit'}">${fmtInr(atRiskMrr)}</strong></div>
      </div>

      <section class="card" style="margin-top:16px;background:#101010;color:#fff;border-color:#262626">
        <div class="card-head" style="border-bottom-color:#262626">
          <div><h3 style="color:#fff">Executive Intelligence</h3><span class="small" style="color:#A1A1AA">Deterministic financial &amp; portfolio findings as of ${fmtDate(asOf)}</span></div>
        </div>
        <div class="list" style="margin-top:10px">
          ${insights.map((ins) => html`<div style="padding:8px 10px;border-left:2px solid #E60000;margin-bottom:6px">${ins}</div>`)}
        </div>
      </section>
    ` : state.section === 'financials' ? card('Billing, Collections & Revenue Realization', clientRows.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Client</th><th>Service</th><th>Retainer</th><th>Expected</th><th>Invoiced</th><th>Collected</th><th>Outstanding</th><th>Overdue</th><th>Unbilled</th></tr></thead>
      <tbody>${clientRows.map((r) => html`<tr>
        <td class="strong">${r.name}</td><td>${r.service}</td>
        <td style="text-align:right">${fmtInr(r.retainer)}</td><td style="text-align:right">${fmtInr(r.expectedBilling)}</td>
        <td style="text-align:right">${fmtInr(r.invoiced)}</td><td style="text-align:right;color:var(--green)">${fmtInr(r.collected)}</td>
        <td style="text-align:right">${fmtInr(r.outstanding)}</td>
        <td style="text-align:right;color:${r.overdue ? 'var(--red)' : 'inherit'}">${fmtInr(r.overdue)}</td>
        <td style="text-align:right">${fmtInr(r.unbilled)}</td>
      </tr>`)}</tbody>
    </table></div>` : empty('No financial records for selected filters', ''))
    : state.section === 'health' ? card('Client Portfolio Health Matrix', clientRows.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Client</th><th>Service</th><th>Account Manager</th><th>Retainer</th><th>Delivery Health</th><th>Overall Client Health</th><th>Primary Reason</th><th>Next Action</th></tr></thead>
      <tbody>${clientRows.map((r) => html`<tr>
        <td class="strong">${r.name}</td><td>${r.service}</td><td>${r.am}</td><td style="text-align:right">${fmtInr(r.retainer)}</td>
        <td>${badge(r.deliveryPct !== null ? `${r.deliveryLabel} (${r.deliveryPct}%)` : r.deliveryLabel, r.deliveryTone)}</td>
        <td>${badge(r.healthScore !== null ? `${r.healthLabel} (${r.healthScore})` : r.healthLabel, r.healthTone)}</td>
        <td>${r.reason}</td><td>${r.nextAction}</td>
      </tr>`)}</tbody>
    </table></div>` : empty('No active clients', ''))
    : state.section === 'performance' ? card('Client Performance & Scope Delivery', clientRows.length ? html`<div class="list">${clientRows.map((r) => html`
      <div style="padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px">
          <strong>${r.name} · ${r.service}</strong>
          <span>${badge(r.deliveryLabel, r.deliveryTone)} ${badge(r.healthLabel, r.healthTone)}</span>
        </div>
        ${progress(r.deliveryPct ?? 0)}
      </div>`)}</div>` : empty('No delivery records', ''))
    : state.section === 'risks' ? card('Business Risks & Retention Exposure', html`
      <div class="kpi-strip" style="margin-bottom:12px">
        <div class="kpi-strip-item"><small>At-Risk MRR Exposure</small><strong style="color:var(--red)">${fmtInr(atRiskMrr)}</strong></div>
        <div class="kpi-strip-item"><small>Unbilled Commitments</small><strong style="color:var(--amber)">${fmtInr(unbilled)}</strong></div>
        <div class="kpi-strip-item"><small>Overdue Receivables</small><strong style="color:var(--red)">${fmtInr(overdue)}</strong></div>
      </div>
      ${clientRows.filter((r) => r.healthLabel !== 'On Track' || r.overdue > 0 || r.unbilled > 0).map((r) => html`<div style="padding:8px 0;border-bottom:1px solid var(--border)"><strong>${r.name}</strong> (${fmtInr(r.retainer)}) — ${r.reason} · <em>${r.nextAction}</em></div>`)}
    `)
    : state.section === 'actions' ? card('Leadership Priorities & Recommended Interventions', actions.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Priority</th><th>Client / Area</th><th>Issue</th><th>Business Impact</th><th>Recommended Action</th><th>Owner</th><th>Department</th></tr></thead>
      <tbody>${actions.map((a) => html`<tr>
        <td>${badge(a.priority, a.priority === 'P1' ? 'red' : 'amber')}</td>
        <td class="strong">${a.target}</td><td>${a.issue}</td><td>${a.impact}</td><td>${a.action}</td><td>${a.owner}</td><td>${a.dept}</td>
      </tr>`)}</tbody>
    </table></div>` : alertBox('info', 'No immediate leadership interventions required.'))
    : card('Saved Founder Report Snapshots (Immutable History)', state.history.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Version</th><th>Report Title</th><th>As-of Date</th><th>Format</th><th>Generated By</th><th>Timestamp</th><th>Action</th></tr></thead>
      <tbody>${state.history.map((snap) => html`<tr>
        <td>v${snap.version}</td><td class="strong">${snap.title}</td><td>${fmtDate(snap.asOfDate)}</td><td>${snap.format} Pages</td><td>${snap.generatedBy}</td><td>${fmtDate(snap.createdAt)}</td>
        <td><button class="btn btn-sm" data-act="founder.downloadSaved" data-agency="${agencyId}" data-id="${snap.id}">Download PDF</button></td>
      </tr>`)}</tbody>
    </table></div>` : empty('No saved report snapshots yet', 'Click "Generate Founder\'s Report" to save an immutable snapshot.'))}
  </div>`;
}

export function generateFounderPdfForTest(data: FounderPdfData, format: '5' | '7' = '7'): Uint8Array {
  return buildFounderPdfBytes(data, format);
}
