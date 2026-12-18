import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { viewState, rerender } from '../app/core.ts';
import { fetchWorkspaceBundle } from '../data/workspaceBundle.ts';
import { dashboardSkeleton } from '../components/DashboardHeader.ts';
import type { DatePreset } from '../core/dateRange.ts';
import {
  buildFounderPdfBytes,
  downloadFounderPdf,
  classifyClientHealth,
  classifyDeliveryHealth,
  formatCompactInr,
  formatDisplayDate,
  formatFullInr,
} from '../core/founderPdf.ts';
import {
  buildFounderClientCsv,
  buildFounderReportSnapshot,
  DEFAULT_FOUNDER_WEIGHTS,
  type FounderAiInsights,
  type FounderHealthWeights,
  type FounderPdfData,
  type FounderReportFormat,
} from '../core/founderReportEngine.ts';
export { buildFounderClientCsv };
import type { Collection, OperationRow } from '../core/operations.ts';

export { classifyClientHealth, classifyDeliveryHealth };
export type HealthWeights = FounderHealthWeights;
export const DEFAULT_HEALTH_WEIGHTS: FounderHealthWeights = DEFAULT_FOUNDER_WEIGHTS;

type Row = Record<string, any>;

const FOUNDER_PERIOD_OPTIONS: ReadonlyArray<[DatePreset, string]> = [
  ['today', 'Today'],
  ['last_7_days', 'Last 7 Days'],
  ['last_28_days', 'Last 28 Days'],
  ['this_month', 'This Month'],
  ['last_month', 'Last Month'],
  ['custom', 'Custom Date Range'],
];

async function loadFoundersData(agencyId: string) {
  try {
    const bundle = await fetchWorkspaceBundle(agencyId, { role: 'agency_admin' });
    return {
      agencyName: bundle.agencyName,
      timeZone: bundle.timeZone || 'Asia/Kolkata',
      fetchedAt: bundle.fetchedAt,
      today: bundle.today,
      clients: bundle.clients || [],
      projects: bundle.projects || [],
      employees: bundle.employees || [],
      tasks: bundle.tasks || [],
      contracts: bundle.contracts || [],
      schedules: bundle.schedules || [],
      invoices: bundle.invoices || [],
      balances: bundle.balances || [],
      payments: bundle.payments || [],
      views: bundle.views || [],
    };
  } catch {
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
      agencyName: '',
      timeZone: 'Asia/Kolkata',
      fetchedAt: new Date().toISOString(),
      today: new Date().toISOString().slice(0, 10),
      projects,
      clients: clientsRes.clients || [],
      employees: employeesRes.employees || [],
      tasks,
      contracts,
      schedules,
      invoices,
      balances: [],
      payments,
      views: [],
    };
  }
}

function renderInteractivePreview(data: FounderPdfData, format: FounderReportFormat, activePage: number, agencyId: string): Raw {
  const totalPages = format === '4' ? 4 : 8;
  const curPage = Math.max(1, Math.min(totalPages, activePage));
  const f = data.financials;
  const h = data.healthSummary;
  const pageLabels = format === '4'
    ? ['1. Snapshot', '2. Revenue Realization', '3. Health & Delivery', '4. Decision Plan']
    : ['1. Snapshot', '2. Revenue', '3. MRR & Concentration', '4. Client Billing', '5. Health & Risk', '6. Delivery', '7. Risk & Growth', '8. Strategic Actions'];

  const renderSlideBody = (): Raw => {
    if (curPage === 1) {
      return html`<div style="background:#101010;color:#fff;padding:24px;border-radius:10px;border-top:4px solid #E60000">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <span class="badge badge-red">${format === '4' ? 'EXECUTIVE BRIEF' : 'LEADERSHIP INTELLIGENCE'}</span>
          <span class="small" style="color:#a3a3a3">${data.agencyName}</span>
        </div>
        <h2 style="margin:0;font-size:26px;color:#fff">Founder's Business Intelligence</h2>
        <p style="margin:4px 0 14px;color:#cbd5e1">Revenue. Client health. Delivery. Decisions.</p>
        <div style="display:flex;gap:24px;flex-wrap:wrap;font-size:12px;color:#94a3b8;margin-bottom:18px">
          <div><strong>Period:</strong> ${formatDisplayDate(data.periodFrom)} – ${formatDisplayDate(data.periodTo)}</div>
          <div><strong>Data as of:</strong> ${data.dataAsOfTimestamp}</div>
          <div><strong>Generated:</strong> ${data.generatedAtTimestamp} by ${data.generatedBy}</div>
        </div>
        <div class="grid-3" style="gap:12px">
          <div style="background:#1c1c1e;padding:14px;border-radius:8px;border-top:2px solid #E60000">
            <div style="font-size:10px;color:#94a3b8">CURRENT MRR</div>
            <div style="font-size:22px;font-weight:700;margin:4px 0">${formatFullInr(f.currentMrr)}</div>
            <div style="font-size:11px;color:#cbd5e1">${f.hasHistoricalMovement ? `Net new MRR: ${formatFullInr(f.netNewMrr)}` : 'Active recurring retainers (before tax)'}</div>
          </div>
          <div style="background:#1c1c1e;padding:14px;border-radius:8px;border-top:2px solid #333">
            <div style="font-size:10px;color:#94a3b8">COLLECTIONS RECEIVED</div>
            <div style="font-size:22px;font-weight:700;color:#22c55e;margin:4px 0">${formatFullInr(f.collected)}</div>
            <div style="font-size:11px;color:#cbd5e1">${f.collectionEfficiencyPct !== null ? `${f.collectionEfficiencyPct}% efficiency` : 'No invoices in window'}</div>
          </div>
          <div style="background:#1c1c1e;padding:14px;border-radius:8px;border-top:2px solid #333">
            <div style="font-size:10px;color:#94a3b8">ACTIVE CLIENTS</div>
            <div style="font-size:22px;font-weight:700;color:#f59e0b;margin:4px 0">${h.totalClients}</div>
            <div style="font-size:11px;color:#cbd5e1">${h.onTrack} on track · ${h.needsAttention + h.offTrack + h.atRisk} intervention</div>
          </div>
        </div>
      </div>`;
    }

    if (curPage === 2) {
      const totalExp = Math.max(1, f.expectedBilling);
      const colPct = Math.round((f.collected / totalExp) * 100);
      const outNotPct = Math.round((f.outstandingNotOverdue / totalExp) * 100);
      const ovdPct = Math.round((f.overdue / totalExp) * 100);
      const unbPct = Math.max(0, 100 - colPct - outNotPct - ovdPct);
      return html`<div>
        <div class="kpi-strip" style="margin-bottom:14px">
          <div class="kpi-strip-item"><small>Expected Billing</small><strong>${formatFullInr(f.expectedBilling)}</strong></div>
          <div class="kpi-strip-item"><small>Invoices Raised</small><strong>${formatFullInr(f.invoiced)}</strong><span>${f.billingCoveragePct ?? 0}% coverage</span></div>
          <div class="kpi-strip-item"><small>Collections Received</small><strong style="color:var(--green)">${formatFullInr(f.collected)}</strong><span>${f.collectionEfficiencyPct ?? 0}% efficiency</span></div>
          <div class="kpi-strip-item"><small>Unbilled Revenue</small><strong style="color:${f.unbilled ? 'var(--amber)' : 'var(--green)'}">${formatFullInr(f.unbilled)}</strong></div>
        </div>
        ${f.stackedCohortReconciled && f.expectedBilling > 0 ? html`<div style="margin:12px 0">
          <div class="small strong" style="margin-bottom:6px">Expected Billing Breakdown (100% Reconciled)</div>
          <div style="display:flex;height:28px;border-radius:6px;overflow:hidden;border:1px solid var(--border)">
            ${f.collected > 0 ? html`<div style="width:${(f.collected / totalExp) * 100}%;background:#16a34a;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${colPct}%</div>` : ''}
            ${f.outstandingNotOverdue > 0 ? html`<div style="width:${(f.outstandingNotOverdue / totalExp) * 100}%;background:#d97706;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${outNotPct}%</div>` : ''}
            ${f.overdue > 0 ? html`<div style="width:${(f.overdue / totalExp) * 100}%;background:#dc2626;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${ovdPct}%</div>` : ''}
            ${f.unbilled > 0 ? html`<div style="width:${(f.unbilled / totalExp) * 100}%;background:#94a3b8;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${unbPct}%</div>` : ''}
          </div>
          <div class="small muted" style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px">
            <span>🟢 Collections: ${formatFullInr(f.collected)} (${colPct}%)</span>
            <span>🟡 Open Not Overdue: ${formatFullInr(f.outstandingNotOverdue)} (${outNotPct}%)</span>
            <span>🔴 Overdue (Subset): ${formatFullInr(f.overdue)} (${ovdPct}%)</span>
            <span>⚪ Unbilled: ${formatFullInr(f.unbilled)} (${unbPct}%)</span>
          </div>
        </div>` : ''}
        <div style="margin-top:12px;padding:10px 12px;background:#fff5f5;border-left:3px solid #E60000;border-radius:4px">
          <strong class="small" style="color:#E60000">FOUNDER PRIORITY INSIGHT:</strong> <span class="small">${data.aiInsights.revenueGapInsight}</span>
        </div>
      </div>`;
    }

    if (format === '8' && curPage === 3) {
      return html`<div>
        <div class="kpi-strip" style="margin-bottom:14px">
          <div class="kpi-strip-item"><small>Opening MRR</small><strong>${f.openingMrr !== null ? formatFullInr(f.openingMrr) : 'Baseline N/A'}</strong></div>
          <div class="kpi-strip-item"><small>New &amp; Expansion</small><strong style="color:var(--green)">${formatFullInr(f.newMrr + f.expansionMrr)}</strong></div>
          <div class="kpi-strip-item"><small>Contraction &amp; Churn</small><strong style="color:${f.contractionMrr + f.churnMrr ? 'var(--red)' : 'inherit'}">${formatFullInr(f.contractionMrr + f.churnMrr)}</strong></div>
          <div class="kpi-strip-item"><small>Closing MRR</small><strong>${formatFullInr(f.currentMrr)}</strong></div>
        </div>
        <div class="list">${data.clients.slice().sort((a, b) => b.retainer - a.retainer).slice(0, 6).map((c) => html`
          <div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px"><strong>${c.name}</strong><span>${formatFullInr(c.retainer)} (${c.shareOfMrrPct}% of MRR)</span></div>
            ${progress(c.shareOfMrrPct, { tone: c.shareOfMrrPct >= 30 ? 'red' : 'blue', size: 'sm' })}
          </div>`)}</div>
        <p class="small muted" style="margin-top:10px">${data.aiInsights.retainerMovementInsight}</p>
      </div>`;
    }

    if (format === '8' && curPage === 4) {
      return html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th style="text-align:right">Retainer</th><th style="text-align:right">Invoiced</th><th style="text-align:right">Collected</th><th style="text-align:right">Outstanding</th><th style="text-align:right">Overdue</th><th style="text-align:right">Unbilled</th></tr></thead>
        <tbody>
          ${data.clients.slice(0, 7).map((c) => html`<tr>
            <td class="strong">${c.name}</td>
            <td style="text-align:right">${formatCompactInr(c.retainer)}</td>
            <td style="text-align:right">${formatCompactInr(c.invoiced)}</td>
            <td style="text-align:right;color:var(--green)">${formatCompactInr(c.collected)}</td>
            <td style="text-align:right">${formatCompactInr(c.outstanding)}</td>
            <td style="text-align:right;color:${c.overdue ? 'var(--red)' : 'inherit'};font-weight:${c.overdue ? '700' : '400'}">${formatCompactInr(c.overdue)}</td>
            <td style="text-align:right;color:${c.unbilled ? 'var(--amber)' : 'inherit'}">${formatCompactInr(c.unbilled)}</td>
          </tr>`)}
          <tr style="background:var(--bg);font-weight:700">
            <td>Total (${data.clients.length} Clients)</td>
            <td style="text-align:right">${formatCompactInr(f.currentMrr)}</td>
            <td style="text-align:right">${formatCompactInr(f.invoiced)}</td>
            <td style="text-align:right;color:var(--green)">${formatCompactInr(f.collected)}</td>
            <td style="text-align:right">${formatCompactInr(f.outstanding)}</td>
            <td style="text-align:right;color:${f.overdue ? 'var(--red)' : 'inherit'}">${formatCompactInr(f.overdue)}</td>
            <td style="text-align:right">${formatCompactInr(f.unbilled)}</td>
          </tr>
        </tbody>
      </table></div>`;
    }

    if ((format === '4' && curPage === 3) || (format === '8' && (curPage === 5 || curPage === 6))) {
      return html`<div>
        <div class="kpi-strip" style="margin-bottom:12px">
          <div class="kpi-strip-item"><small>On Track</small><strong style="color:var(--green)">${h.onTrack}</strong><span>${formatCompactInr(h.onTrackMrr)} MRR</span></div>
          <div class="kpi-strip-item"><small>Needs Attention</small><strong style="color:var(--amber)">${h.needsAttention}</strong><span>${formatCompactInr(h.needsAttentionMrr)} MRR</span></div>
          <div class="kpi-strip-item"><small>Off Track</small><strong>${h.offTrack}</strong><span>${formatCompactInr(h.offTrackMrr)} MRR</span></div>
          <div class="kpi-strip-item"><small>At Risk</small><strong style="color:${h.atRisk ? 'var(--red)' : 'inherit'}">${h.atRisk}</strong><span>${formatCompactInr(h.atRiskMrr)} MRR</span></div>
        </div>
        <div class="list">${data.clients.slice(0, 6).map((c) => html`
          <div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <span><strong>${c.name}</strong> <span class="muted small">· ${c.service} · ${formatCompactInr(c.retainer)}</span></span>
              <span>${c.deliveryPct !== null ? `${c.deliveryPct}% (${c.verifiedUnits}/${c.expectedUnits})` : c.deliveryLabel} ${badge(c.healthLabel, c.healthTone)}</span>
            </div>
            ${progress(c.deliveryPct ?? 0, { tone: c.deliveryTone, size: 'sm' })}
            <div class="muted small" style="margin-top:3px">${c.reason}</div>
          </div>`)}</div>
      </div>`;
    }

    if (format === '8' && curPage === 7) {
      return html`<div class="grid-2" style="gap:14px">
        ${card('Revenue Protection (Confirmed Base)', html`<ul class="small" style="margin:0;padding-left:18px;line-height:1.8">
          <li>At-Risk MRR Exposure: <strong style="color:var(--red)">${formatFullInr(h.atRiskMrr)}</strong></li>
          <li>Off-Track MRR Exposure: <strong>${formatFullInr(h.offTrackMrr)}</strong></li>
          <li>Outstanding / Overdue: <strong>${formatFullInr(f.outstanding)}</strong> / <strong style="color:var(--red)">${formatFullInr(f.overdue)}</strong></li>
          <li>Unbilled Commitments: <strong style="color:var(--amber)">${formatFullInr(f.unbilled)}</strong></li>
        </ul><p class="small muted" style="margin-top:10px">${data.aiInsights.retentionRiskInsight}</p>`)}
        ${card('Growth Readiness (Separate from MRR)', data.growthOpportunities.length ? html`<ul class="small" style="margin:0;padding-left:18px;line-height:1.7">
          ${data.growthOpportunities.slice(0, 4).map((g) => html`<li><strong>${g.clientName} → ${g.targetService}:</strong> ${g.evidence} (${g.nextAction})</li>`)}
        </ul>` : empty('No recorded growth opportunities yet', data.aiInsights.growthReadinessInsight))}
      </div>`;
    }

    // Final Action Page (Page 4 in 4p or Page 8 in 8p)
    return html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Priority</th><th>Client / Area</th><th>Recommended Action</th><th>Supporting Data</th><th>Owner</th><th>Target</th></tr></thead>
      <tbody>${data.actions.slice(0, format === '4' ? 5 : 6).map((a) => html`<tr>
        <td>${badge(a.priority, a.priority === 'P1' ? 'red' : a.priority === 'P2' ? 'amber' : 'gray')}</td>
        <td class="strong">${a.target}</td>
        <td>${a.issue} → <strong>${a.action}</strong><div class="muted small">[${a.origin}]</div></td>
        <td class="small">${a.impact}</td>
        <td class="small">${a.owner}</td>
        <td class="small">${a.due}</td>
      </tr>`)}</tbody>
    </table></div>`;
  };

  return card(`Live Preview · ${format === '4' ? 'Founder Executive Brief (4 Pages)' : 'Founder Leadership Intelligence (8 Pages)'}`, html`
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
      ${pageLabels.map((lbl, idx) => html`<button type="button" class="btn btn-sm ${curPage === idx + 1 ? 'btn-primary' : ''}" data-act="founder.previewPage" data-agency="${agencyId}" data-page="${idx + 1}">${lbl}</button>`)}
    </div>
    ${renderSlideBody()}
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
      <span class="muted small">${data.agencyName} · ${data.periodLabel} · Page ${curPage} of ${totalPages}</span>
      <button type="button" class="btn btn-primary btn-sm" data-act="founder.downloadPdf" data-agency="${agencyId}" data-fmt="${format}">Download ${format}-Page PDF</button>
    </div>`, {
    actions: html`<button type="button" class="btn btn-sm" data-act="founder.closePreview" data-agency="${agencyId}">Close Preview</button>`,
  });
}

export function foundersReportPage(opts: {
  agencyId: string;
  agencyName: string;
  userName: string;
  resource: any;
}): Raw {
  const { agencyId, agencyName: propAgencyName, userName, resource } = opts;
  const key = `agency:${agencyId}:founders:bi`;
  const state = viewState(key + ':ui', {
    section: 'overview',
    period: 'this_month' as DatePreset,
    customFrom: '',
    customTo: '',
    clientFilter: '',
    serviceFilter: '',
    acctClass: 'all' as 'all' | 'actual' | 'sample',
    previewFormat: null as FounderReportFormat | null,
    previewPage: 1,
    generatingMsg: '',
    convertedIds: [] as string[],
    aiSnapshotHash: '',
    aiInsights: null as FounderAiInsights | null,
    weights: { ...DEFAULT_FOUNDER_WEIGHTS },
    history: [] as { id: string; version: number; title: string; period: string; asOfDate: string; generatedBy: string; createdAt: string; format: FounderReportFormat; data: FounderPdfData }[],
    msg: '',
  });

  const res = resource(key, () => loadFoundersData(agencyId));
  if (res.status === 'loading' || !res.data) {
    return dashboardSkeleton('Loading Founder Intelligence…');
  }

  const loaded = res.data as Awaited<ReturnType<typeof loadFoundersData>>;
  const agencyName = propAgencyName || loaded.agencyName || 'Agency';

  const snapshot = buildFounderReportSnapshot({
    agencyId,
    agencyName,
    timeZone: loaded.timeZone,
    userName,
    preset: state.period,
    customFrom: state.customFrom,
    customTo: state.customTo,
    fetchedAt: loaded.fetchedAt,
    today: loaded.today,
    clients: loaded.clients,
    projects: loaded.projects,
    contracts: loaded.contracts,
    schedules: loaded.schedules,
    invoices: loaded.invoices,
    balances: loaded.balances,
    payments: loaded.payments,
    tasks: loaded.tasks,
    employees: loaded.employees,
    views: loaded.views,
    clientFilter: state.clientFilter,
    serviceFilter: state.serviceFilter,
    acctClass: state.acctClass,
    weights: state.weights,
  });

  if (state.aiInsights && state.aiSnapshotHash === snapshot.snapshotHash) {
    snapshot.aiInsights = state.aiInsights;
    snapshot.insights = state.aiInsights.executiveSummaryBullets?.length
      ? state.aiInsights.executiveSummaryBullets
      : snapshot.insights;
  }

  viewState(key + ':payload', { data: snapshot }).data = snapshot;

  const f = snapshot.financials;
  const h = snapshot.healthSummary;
  const activeClients = (loaded.clients || []).filter((c) => !c.status || String(c.status).toLowerCase() === 'active');

  const sections = [
    ['overview', 'Executive Overview'],
    ['financials', 'Revenue & Billing'],
    ['health', 'Client Health & Risk'],
    ['performance', 'Delivery & Outcomes'],
    ['risks', 'Risk & Growth Readiness'],
    ['actions', 'Leadership Actions'],
    ['history', `Snapshots (${state.history.length})`],
  ];

  return html`<div class="page">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <h1 style="margin:0;font-size:28px;letter-spacing:-0.02em">Founder Intelligence</h1>
          <span class="dh-freshness-pill"><span class="dh-dot is-ok" aria-hidden="true"></span><span>Data as of ${snapshot.dataAsOfTimestamp}</span></span>
        </div>
        <p class="muted" style="margin:6px 0 0">Your agency’s financial position, client health, delivery performance and leadership priorities — in one consolidated view.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm" data-act="founder.refreshInsights" data-agency="${agencyId}">Generate AI Commentary</button>
        <button type="button" class="btn btn-sm" data-act="founder.preview" data-agency="${agencyId}" data-fmt="${state.previewFormat || '4'}">Preview Report</button>
        <button type="button" class="btn btn-primary btn-sm" data-act="founder.downloadPdf" data-agency="${agencyId}" data-fmt="8">Download PDF</button>
      </div>
    </div>

    ${state.generatingMsg ? alertBox('info', state.generatingMsg) : ''}
    ${state.msg ? alertBox('info', state.msg) : ''}

    <form data-change="founder.filter" data-agency="${agencyId}" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:16px;padding:10px 14px;background:var(--surface,#fff);border:1px solid var(--border);border-radius:10px">
      <label class="small muted">Reporting Date Range
        <select name="period" aria-label="Reporting Date Range" style="margin-left:6px">
          ${FOUNDER_PERIOD_OPTIONS.map(([val, lbl]) => html`<option value="${val}" ${state.period === val ? 'selected' : ''}>${lbl}</option>`)}
        </select>
      </label>
      ${state.period === 'custom' ? html`
        <label class="small muted">From <input type="date" name="customFrom" value="${state.customFrom || snapshot.periodFrom}" /></label>
        <label class="small muted">To <input type="date" name="customTo" value="${state.customTo || snapshot.periodTo}" /></label>
      ` : ''}
      <select name="clientFilter" aria-label="Filter Client">
        <option value="">All Clients (${activeClients.length})</option>
        ${activeClients.map((c) => html`<option value="${c.id}" ${state.clientFilter === c.id ? 'selected' : ''}>${c.name}</option>`)}
      </select>
      <select name="acctClass" aria-label="Account Classification">
        <option value="all" ${state.acctClass === 'all' ? 'selected' : ''}>All Eligible Accounts</option>
        <option value="actual" ${state.acctClass === 'actual' ? 'selected' : ''}>Actual Accounts Only</option>
        <option value="sample" ${state.acctClass === 'sample' ? 'selected' : ''}>Sample Accounts Only</option>
      </select>
      <span class="muted small" style="margin-left:auto">Period: <strong>${snapshot.periodLabel}</strong></span>
    </form>

    <div class="grid-2" style="gap:14px;margin-bottom:16px">
      <section class="card" style="border-top:3px solid #101010">
        <div class="card-body">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <h3 style="margin:0">Executive Brief</h3>
            ${badge('4 Pages · 16:9 PDF', 'gray')}
          </div>
          <p class="muted small" style="margin:0 0 12px">4-page report designed for quick leadership reviews and daily or weekly business decisions.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" data-act="founder.generateReport" data-agency="${agencyId}" data-fmt="4">Generate Executive Brief</button>
            <button type="button" class="btn btn-sm" data-act="founder.preview" data-agency="${agencyId}" data-fmt="4">Preview 4-Page Brief</button>
          </div>
        </div>
      </section>
      <section class="card" style="border-top:3px solid #E60000">
        <div class="card-body">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <h3 style="margin:0">Leadership Intelligence</h3>
            ${badge('8 Pages · 16:9 PDF', 'red')}
          </div>
          <p class="muted small" style="margin:0 0 12px">8-page detailed report designed for monthly reviews, strategic planning and business performance discussions.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" data-act="founder.generateReport" data-agency="${agencyId}" data-fmt="8">Generate Leadership Report</button>
            <button type="button" class="btn btn-sm" data-act="founder.preview" data-agency="${agencyId}" data-fmt="8">Preview 8-Page Report</button>
          </div>
        </div>
      </section>
    </div>

    ${state.previewFormat ? html`<div style="margin-bottom:16px">${renderInteractivePreview(snapshot, state.previewFormat, state.previewPage, agencyId)}</div>` : ''}

    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px">
      ${sections.map(([id, lbl]) => html`<button type="button" class="btn btn-sm ${state.section === id ? 'btn-primary' : ''}" data-act="founder.section" data-agency="${agencyId}" data-sec="${id}">${lbl}</button>`)}
    </div>

    ${state.section === 'overview' ? html`
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>Current MRR</small><strong>${formatFullInr(f.currentMrr)}</strong></div>
        <div class="kpi-strip-item"><small>Expected Billing</small><strong>${formatFullInr(f.expectedBilling)}</strong></div>
        <div class="kpi-strip-item"><small>Invoices Raised</small><strong>${formatFullInr(f.invoiced)}</strong><span>${f.billingCoveragePct ?? 0}% coverage</span></div>
        <div class="kpi-strip-item"><small>Collections</small><strong style="color:var(--green)">${formatFullInr(f.collected)}</strong><span>${f.collectionEfficiencyPct ?? 0}% efficiency</span></div>
        <div class="kpi-strip-item"><small>Outstanding</small><strong style="color:${f.outstanding ? 'var(--amber)' : 'inherit'}">${formatFullInr(f.outstanding)}</strong></div>
        <div class="kpi-strip-item"><small>Overdue (Subset)</small><strong style="color:${f.overdue ? 'var(--red)' : 'inherit'}">${formatFullInr(f.overdue)}</strong></div>
        <div class="kpi-strip-item"><small>Unbilled</small><strong>${formatFullInr(f.unbilled)}</strong></div>
      </div>

      <div class="kpi-strip" style="margin-top:12px">
        <div class="kpi-strip-item"><small>Active Clients</small><strong>${h.totalClients}</strong></div>
        <div class="kpi-strip-item"><small>On Track</small><strong style="color:var(--green)">${h.onTrack}</strong></div>
        <div class="kpi-strip-item"><small>Needs Attention</small><strong style="color:var(--amber)">${h.needsAttention}</strong></div>
        <div class="kpi-strip-item"><small>Off Track</small><strong>${h.offTrack}</strong></div>
        <div class="kpi-strip-item"><small>At Risk</small><strong style="color:${h.atRisk ? 'var(--red)' : 'inherit'}">${h.atRisk}</strong></div>
        <div class="kpi-strip-item"><small>Off-Track / At-Risk MRR</small><strong style="color:${h.atRiskMrr + h.offTrackMrr ? 'var(--red)' : 'inherit'}">${formatFullInr(h.atRiskMrr + h.offTrackMrr)}</strong></div>
      </div>

      <section class="card" style="margin-top:16px;background:#101010;color:#fff;border-color:#262626">
        <div class="card-head" style="border-bottom-color:#262626">
          <div><h3 style="color:#fff">Executive Intelligence Highlights</h3><span class="small" style="color:#A1A1AA">${snapshot.aiInsights.source === 'ai' ? 'AI-synthesized commentary on verified records' : 'Deterministic ledger & SLA findings'} · ${snapshot.dataAsOfTimestamp}</span></div>
          <span class="badge badge-red">${snapshot.aiInsights.source === 'ai' ? 'AI + Ledger' : 'Verified Ledger'}</span>
        </div>
        <div class="list" style="margin-top:10px">
          ${snapshot.insights.map((ins) => html`<div style="padding:8px 10px;border-left:2px solid #E60000;margin-bottom:6px">${ins}</div>`)}
        </div>
      </section>
    ` : state.section === 'financials' ? card('Client-wise Billing & Collections (Before Tax INR)', snapshot.clients.length ? html`
      <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <span class="muted small">${snapshot.financialBasisNote}</span>
        <button type="button" class="btn btn-sm" data-act="founder.exportCsv" data-agency="${agencyId}">Download Client Register CSV</button>
      </div>
      <div class="table-wrap"><table class="table">
      <thead><tr><th>Client</th><th>Services</th><th style="text-align:right">Retainer</th><th style="text-align:right">Invoiced</th><th style="text-align:right">Collected</th><th style="text-align:right">Outstanding</th><th style="text-align:right">Overdue</th><th style="text-align:right">Unbilled</th></tr></thead>
      <tbody>${snapshot.clients.map((r) => html`<tr>
        <td class="strong">${r.name}</td><td>${r.service}</td>
        <td style="text-align:right">${formatCompactInr(r.retainer)}</td>
        <td style="text-align:right">${formatCompactInr(r.invoiced)}</td>
        <td style="text-align:right;color:var(--green)">${formatCompactInr(r.collected)}</td>
        <td style="text-align:right">${formatCompactInr(r.outstanding)}</td>
        <td style="text-align:right;color:${r.overdue ? 'var(--red)' : 'inherit'};font-weight:${r.overdue ? '700' : '400'}">${formatCompactInr(r.overdue)}</td>
        <td style="text-align:right;color:${r.unbilled ? 'var(--amber)' : 'inherit'}">${formatCompactInr(r.unbilled)}</td>
      </tr>`)}
      <tr style="background:var(--bg);font-weight:700">
        <td colspan="2">Total Portfolio (${snapshot.clients.length} Clients)</td>
        <td style="text-align:right">${formatCompactInr(f.currentMrr)}</td>
        <td style="text-align:right">${formatCompactInr(f.invoiced)}</td>
        <td style="text-align:right;color:var(--green)">${formatCompactInr(f.collected)}</td>
        <td style="text-align:right">${formatCompactInr(f.outstanding)}</td>
        <td style="text-align:right;color:${f.overdue ? 'var(--red)' : 'inherit'}">${formatCompactInr(f.overdue)}</td>
        <td style="text-align:right">${formatCompactInr(f.unbilled)}</td>
      </tr></tbody>
    </table></div>` : empty('No financial records for selected filters', ''))
    : state.section === 'health' ? card('Client Portfolio Health & Retention Watchlist', snapshot.clients.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Client</th><th>Services</th><th>AM</th><th style="text-align:right">Retainer</th><th>Delivery Health</th><th>Overall Health</th><th>Primary Risk Reason</th><th>Intervention</th></tr></thead>
      <tbody>${snapshot.clients.map((r) => html`<tr>
        <td class="strong">${r.name}</td><td>${r.service}</td><td>${r.am}</td><td style="text-align:right">${formatCompactInr(r.retainer)}</td>
        <td>${badge(r.deliveryPct !== null ? `${r.deliveryLabel} (${r.deliveryPct}%)` : r.deliveryLabel, r.deliveryTone)}</td>
        <td>${badge(r.healthScore !== null ? `${r.healthLabel} (${r.healthScore})` : r.healthLabel, r.healthTone)}</td>
        <td class="small">${r.reason}</td><td class="small">${r.nextAction}</td>
      </tr>`)}</tbody>
    </table></div>` : empty('No active clients', ''))
    : state.section === 'performance' ? card('Verified Scope Delivery (Kept Separate from Outcomes)', snapshot.clients.length ? html`<div class="list">${snapshot.clients.map((r) => html`
      <div style="padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px">
          <strong>${r.name} · ${r.service} (${r.verifiedUnits}/${r.expectedUnits} verified · ${r.overdueUnits} overdue)</strong>
          <span>${badge(r.deliveryLabel, r.deliveryTone)} ${badge(r.healthLabel, r.healthTone)}</span>
        </div>
        ${progress(r.deliveryPct ?? 0, { tone: r.deliveryTone, size: 'sm' })}
        <div class="muted small" style="margin-top:4px">${r.outcomesNote}</div>
      </div>`)}</div>` : empty('No delivery records', ''))
    : state.section === 'risks' ? html`<div class="grid-2" style="gap:14px">
      ${card('Revenue Protection (Confirmed Base)', html`
        <div class="kpi-strip" style="margin-bottom:12px">
          <div class="kpi-strip-item"><small>At-Risk MRR</small><strong style="color:var(--red)">${formatFullInr(h.atRiskMrr)}</strong></div>
          <div class="kpi-strip-item"><small>Overdue</small><strong style="color:var(--red)">${formatFullInr(f.overdue)}</strong></div>
          <div class="kpi-strip-item"><small>Unbilled</small><strong style="color:var(--amber)">${formatFullInr(f.unbilled)}</strong></div>
        </div>
        <p class="small muted">${snapshot.aiInsights.retentionRiskInsight}</p>`)}
      ${card('Growth Readiness (Separate from MRR)', snapshot.growthOpportunities.length ? html`<div class="list">
        ${snapshot.growthOpportunities.map((g) => html`<div style="padding:8px 0;border-bottom:1px solid var(--border)">
          <strong>${g.clientName} → ${g.targetService}</strong> ${badge(g.stage, 'green')}
          <div class="small muted">${g.evidence} · Next: ${g.nextAction}</div>
        </div>`)}</div>` : empty('No recorded growth opportunities yet', snapshot.aiInsights.growthReadinessInsight))}
    </div>`
    : state.section === 'actions' ? card('Leadership Priorities & Explicit Task Conversion', snapshot.actions.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Priority</th><th>Client / Area</th><th>Recommended Action</th><th>Supporting Data</th><th>Owner &amp; Source</th><th>Target</th><th>Task Action</th></tr></thead>
      <tbody>${snapshot.actions.map((a) => {
        const converted = state.convertedIds.includes(a.id);
        return html`<tr>
          <td>${badge(a.priority, a.priority === 'P1' ? 'red' : a.priority === 'P2' ? 'amber' : 'gray')}</td>
          <td class="strong">${a.target}</td>
          <td>${a.issue} → <strong>${a.action}</strong></td>
          <td class="small">${a.impact}</td>
          <td class="small">${a.owner}<div class="muted">[${a.origin}]</div></td>
          <td class="small">${a.due}</td>
          <td>${converted ? badge('Task Created', 'green') : html`<button type="button" class="btn btn-sm" data-act="founder.convertAction" data-agency="${agencyId}" data-id="${a.id}">Convert to Task</button>`}</td>
        </tr>`;
      })}</tbody>
    </table></div>` : alertBox('info', 'No immediate leadership interventions required.'))
    : card('Saved Report Snapshots (Audit History)', state.history.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Version</th><th>Report Title</th><th>Period</th><th>Format</th><th>Generated By</th><th>Timestamp</th><th>Action</th></tr></thead>
      <tbody>${state.history.map((snap) => html`<tr>
        <td>v${snap.version}</td><td class="strong">${snap.title}</td><td>${snap.period}</td><td>${snap.format === '4' ? '4 Pages (Brief)' : '8 Pages (Leadership)'}</td><td>${snap.generatedBy}</td><td>${formatDisplayDate(snap.createdAt)}</td>
        <td><button type="button" class="btn btn-sm" data-act="founder.downloadSaved" data-agency="${agencyId}" data-id="${snap.id}">Download PDF</button></td>
      </tr>`)}</tbody>
    </table></div>` : empty('No generated reports yet', 'Click "Generate Executive Brief" or "Generate Leadership Report" above.'))}
  </div>`;
}

export function generateFounderPdfForTest(data: FounderPdfData, format: FounderReportFormat = '8'): Uint8Array {
  return buildFounderPdfBytes(data, format);
}
