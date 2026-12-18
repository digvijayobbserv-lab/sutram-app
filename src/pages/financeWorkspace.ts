import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, empty, badge, progress, alertBox } from '../ui/components.ts';
import { loadLedger } from './liveFinance.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import { fetchWorkspaceBundle, type WorkspaceBundle } from '../data/workspaceBundle.ts';
import { viewState, rerender } from '../app/core.ts';
import { askWorkspace } from '../core/operationalAnswers.ts';
import { renderWorkspaceAskSutram } from '../components/askSutramHelper.ts';
import { renderTeamsSmartDigestSettings } from '../components/TeamsSettingsPanel.ts';
import { DashboardHeader, dashboardSkeleton, formatStandardDate, formatStandardInr, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';
import { pulseCsv } from '../core/pulse.ts';
import { computeCanonicalFinance } from '../core/canonicalMetrics.ts';

type Row = Record<string, any>;

export const FINANCE_NAV_GROUPS = [
  { heading: 'FINANCIAL OVERVIEW', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'revenue', label: 'Revenue', icon: 'trending' },
    { id: 'commercials', label: 'Client Commercials', icon: 'building' },
  ]},
  { heading: 'FINANCIAL OPERATIONS', items: [
    { id: 'invoices', label: 'Invoices', icon: 'receipt' },
    { id: 'collections', label: 'Collections', icon: 'checkSquare' },
    { id: 'expenses', label: 'Expenses & Vendors', icon: 'layers' },
    { id: 'approvals', label: 'Approvals', icon: 'thumbsUp' },
    { id: 'documents', label: 'Documents', icon: 'file' },
  ]},
  { heading: 'FINANCIAL INTELLIGENCE', items: [
    { id: 'profitability', label: 'Profitability', icon: 'chart' },
    { id: 'reports', label: 'Reports & Forecasts', icon: 'folder' },
    { id: 'ask', label: 'Ask Sutram', icon: 'sparkles' },
  ]},
] as const;

const fmtDate = (d?: string) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || '—';
  const dt = new Date(d.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const toBigInt = (n: unknown): bigint | null => {
  if (typeof n === 'bigint') return n;
  if (typeof n === 'number' && Number.isSafeInteger(n)) return BigInt(n);
  if (typeof n === 'string' && /^-?\d+$/.test(n)) return BigInt(n);
  return null;
};

const fmtMoney = (currency: string | undefined, minor: unknown) => {
  const n = toBigInt(minor);
  if (n === null || !currency) return 'Unavailable';
  const v = n < 0n ? -n : n;
  const sym = currency === 'INR' ? '₹' : currency + ' ';
  const frac = v % 100n;
  return (n < 0n ? '-' : '') + sym + (v / 100n).toLocaleString('en-IN') + (frac ? '.' + String(frac).padStart(2, '0') : '');
};

const sumBig = (rows: Row[], field: string) => rows.reduce((acc, r) => acc + (toBigInt(r[field]) ?? 0n), 0n);

async function loadFinanceWorkspace(agencyId: string, role = 'finance') {
  try {
    const bundle = await fetchWorkspaceBundle(agencyId, { role });
    const balMap = new Map((bundle.balances || []).map((b: Row) => [b.invoice_id, b]));
    const balances = (bundle.invoices || []).map((inv: Row) => {
      const b = balMap.get(inv.id);
      const gross = Number(inv.gross_minor || Number(inv.base_minor || 0) + Number(inv.gst_minor || 0));
      const rec = Number(b?.received_minor ?? 0);
      const tds = Number(b?.tds_minor ?? 0);
      const out = Number(b?.outstanding_minor ?? Math.max(0, gross - rec - tds));
      return {
        id: inv.id,
        agency_id: agencyId,
        project_id: inv.project_id,
        currency: inv.currency || bundle.currency || 'INR',
        base_minor: inv.base_minor || 0,
        gst_minor: inv.gst_minor || 0,
        gross_minor: gross,
        expected_tds_minor: inv.expected_tds_minor || 0,
        received_minor: rec,
        tds_minor: tds,
        outstanding_minor: out,
      };
    });
    return {
      ledger: {
        projects: bundle.projects || [],
        contracts: bundle.contracts || [],
        schedules: bundle.schedules || [],
        invoices: bundle.invoices || [],
        payments: bundle.payments || [],
        balances,
      },
      clients: bundle.clients || [],
      views: bundle.views,
      bundle: bundle as WorkspaceBundle | null,
    };
  } catch {
    const repo = operationalRepository(agencyId);
    const [ledger, clientsRes] = await Promise.all([
      loadLedger(agencyId, repo),
      accountApi<{ clients: Row[] }>(`/clients?agencyId=${agencyId}`).catch(() => ({ clients: [] })),
    ]);
    return { ledger, clients: clientsRes.clients || [], views: [] as Row[], bundle: null as WorkspaceBundle | null };
  }
}

export function financeWorkspacePage(opts: {
  agencyId: string;
  agencyName: string;
  role: string;
  userId: string;
  userName: string;
  userEmail: string;
  pageTab: string;
  resource: any;
}): { page: Raw; title: string } {
  const { agencyId, agencyName, role, userName, userEmail, pageTab, resource } = opts;
  const tab = pageTab || 'dashboard';
  const isLead = role === 'finance_lead';
  const key = `fin:${agencyId}:workspace`;
  const state = viewState(key + ':ui', { clientId: '', period: 'all', subTab: '', search: '', question: '' });
  const res = resource(key, () => loadFinanceWorkspace(agencyId));
  const base = `#/agency/${agencyId}/finance`;

  if (res.status === 'loading' || !res.data) {
    return {
      title: `${agencyName} · Finance Workspace`,
      page: res.error ? html`<div class="page">${card('Finance Workspace', html`${alertBox('error', 'Unable to load authorized ledger records.')}<div style="margin-top:10px"><button class="btn btn-sm btn-primary" data-act="acct.refresh" data-prefix="${key}">Retry Loading Ledger</button></div>`)}</div>` : dashboardSkeleton('Finance & Billing Command Centre'),
    };
  }

  const { ledger, clients, views, bundle } = res.data as Awaited<ReturnType<typeof loadFinanceWorkspace>>;
  const selectedClient = clients.find((c) => c.id === state.clientId);
  const scopedProjects = selectedClient ? ledger.projects.filter((p) => p.client_id === selectedClient.id) : ledger.projects;
  const pids = new Set(scopedProjects.map((p) => p.id));
  const scopedViews = views.filter((x) => pids.has(x.project.id));
  const today = bundle?.today || scopedViews[0]?.view.today || new Date().toISOString().slice(0, 10);
  const tz = bundle?.timeZone || 'Asia/Kolkata';
  const finWsKey = `fin:${agencyId}`;
  const { range } = getResolvedWorkspaceRange(finWsKey, 'this_month', tz);
  const finHeader = (hTitle: string, hSub: string, showComp = false) => DashboardHeader({
    workspaceKey: finWsKey,
    agencyId,
    role: 'finance',
    title: hTitle,
    subtitle: `${hSub} · ${formatStandardDate(range.from)} – ${formatStandardDate(range.to)}`,
    askHref: `${base}/ask`,
    bundle,
    defaultPreset: 'this_month',
    showDateFilter: tab !== 'settings',
    showComparison: showComp,
    onRefreshTrigger: () => { res.data = undefined; },
  });

  const schedules = ledger.schedules.filter((s) => pids.has(s.project_id));
  const invoices = ledger.invoices.filter((i) => pids.has(i.project_id));
  const balances = ledger.balances.filter((b) => pids.has(b.project_id));
  const pendingReceipts: Row[] = scopedViews.flatMap((x) => (x.view.pending || []).map((r: Row) => ({ ...r, projectId: x.project.id, currency: x.view.currency })));

  const projectName = (pid: string) => ledger.projects.find((p) => p.id === pid)?.name || 'Project';
  const clientNameOf = (pid: string) => {
    const p = ledger.projects.find((x) => x.id === pid);
    return clients.find((c) => c.id === p?.client_id)?.name || 'Client';
  };
  const balMap = new Map(balances.map((b) => [b.id, b]));
  const currency = balances[0]?.currency || invoices[0]?.currency || schedules[0]?.currency || 'INR';

  const issuedInvoices = invoices.filter((i) => i.state === 'historical' || i.state === 'issued');
  const issuedIds = new Set(issuedInvoices.map((i) => i.id));
  const draftInvoices = invoices.filter((i) => i.state === 'draft');
  const activeBalances = balances.filter((b) => issuedIds.has(b.id));
  const yr = Number(today.slice(0, 4));
  const mo = Number(today.slice(5, 7));
  const prevM = mo === 1 ? 12 : mo - 1;
  const prevY = mo === 1 ? yr - 1 : yr;
  const prevLastDay = new Date(Date.UTC(prevY, prevM, 0)).toISOString().slice(0, 10);
  const fyStart = mo >= 4 ? `${yr}-04-01` : `${yr - 1}-04-01`;
  const pFrom = state.period === 'current' ? `${today.slice(0, 7)}-01` : state.period === 'prev' ? `${prevY}-${String(prevM).padStart(2, '0')}-01` : state.period === 'fy' ? fyStart : undefined;
  const pTo = state.period === 'current' || state.period === 'fy' ? today : state.period === 'prev' ? prevLastDay : undefined;
  const canonFin = computeCanonicalFinance({
    contracts: ledger.contracts.filter((ct) => pids.has(ct.project_id)),
    schedules,
    invoices: issuedInvoices,
    balances: activeBalances,
    viewFees: scopedViews.map((x) => Number(x.view.fee || 0)).filter((n) => n > 0),
    periodFrom: pFrom,
    periodTo: pTo,
    today,
  });
  const totalInvoicedNet = BigInt(canonFin.invoicedBaseMinor);
  const totalInvoicedGst = BigInt(canonFin.invoicedGstMinor);
  const totalInvoiced = BigInt(canonFin.invoicedGrossMinor);
  const totalCollectedNet = BigInt(canonFin.collectedBaseMinor);
  const totalCollected = BigInt(canonFin.collectedCashMinor);
  const totalTds = BigInt(canonFin.collectedTdsMinor);
  const totalOutstandingNet = BigInt(canonFin.outstandingBaseMinor);
  const totalOutstanding = BigInt(canonFin.outstandingMinor);
  const totalOverdueNet = BigInt(canonFin.overdueBaseMinor);
  const totalUnbilledNet = BigInt(canonFin.unbilledMinor);
  const mrr = BigInt(canonFin.mrrMinor);
  const scheduledTotal = BigInt(canonFin.expectedBillingMinor);

  const daysOverdue = (due?: string) => {
    if (!due || due >= today) return 0;
    return Math.max(0, Math.floor((Date.parse(today) - Date.parse(due)) / 86400000));
  };

  const overdueInvoices = issuedInvoices.filter((i) => {
    const b = balMap.get(i.id);
    return (toBigInt(b?.outstanding_minor) ?? 0n) > 0n && i.due_on && i.due_on < today;
  });
  const totalOverdue = overdueInvoices.reduce((acc, i) => acc + (toBigInt(balMap.get(i.id)?.outstanding_minor) ?? 0n), 0n);

  const filterBar = html`<section class="card" style="margin-bottom:16px"><div class="card-body" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
    <form class="cx-filter" data-agency="${agencyId}" data-change="fin.selectFilter" style="margin:0;align-items:center">
      <label style="display:flex;align-items:center;gap:8px"><span class="small muted">Client</span>
        <select name="clientId">
          <option value="">All Clients (${clients.length})</option>
          ${clients.map((c) => html`<option value="${c.id}" ${state.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}
        </select>
      </label>
      <label style="display:flex;align-items:center;gap:8px"><span class="small muted">Period</span>
        <select name="period">
          ${[['all', 'All Active Periods'], ['current', 'Current Month'], ['prev', 'Previous Month'], ['fy', 'Financial Year']].map(([id, lbl]) =>
            html`<option value="${id}" ${state.period === id ? 'selected' : ''}>${lbl}</option>`)}
        </select>
      </label>
    </form>
    <div class="page-actions">
      <button class="btn btn-sm" data-act="acct.refresh" data-prefix="agency:${agencyId}:">Refresh Ledger</button>
    </div>
  </div></section>`;

  const deskForm = (projectId: string, cmd: string, label: string, content: any = '', id = '') =>
    html`<form class="workspace-form" data-submit="acct.desk" data-agency="${agencyId}" data-client="" data-project="${projectId}" data-command="${cmd}" data-id="${id}">${content}<button class="btn btn-sm btn-primary" type="submit">${label}</button></form>`;

  const invoiceStatusBadge = (inv: Row) => {
    if (inv.state === 'draft') return badge('Draft', 'gray');
    const b = balMap.get(inv.id);
    const out = toBigInt(b?.outstanding_minor ?? inv.gross_minor) ?? 0n;
    const rec = toBigInt(b?.received_minor) ?? 0n;
    if (out === 0n) return badge('Paid', 'green');
    if (inv.due_on && inv.due_on < today) return badge(`Overdue · ${daysOverdue(inv.due_on)}d`, 'red');
    if (rec > 0n) return badge('Partially Paid', 'amber');
    return badge('Issued', 'blue');
  };

  // Ageing buckets
  const buckets = [
    { label: 'Not Yet Due', min: 0, max: 0, tone: 'blue' },
    { label: '1–30 Days', min: 1, max: 30, tone: 'amber' },
    { label: '31–60 Days', min: 31, max: 60, tone: 'amber' },
    { label: '61–90 Days', min: 61, max: 90, tone: 'red' },
    { label: '90+ Days', min: 91, max: 99999, tone: 'red' },
  ].map((bk) => {
    const items = issuedInvoices.filter((i) => {
      const out = toBigInt(balMap.get(i.id)?.outstanding_minor) ?? 0n;
      if (out <= 0n) return false;
      const d = daysOverdue(i.due_on);
      return d >= bk.min && d <= bk.max;
    });
    const amt = items.reduce((acc, i) => acc + (toBigInt(balMap.get(i.id)?.outstanding_minor) ?? 0n), 0n);
    return { ...bk, count: items.length, amount: amt };
  });

  // 1. DASHBOARD
  if (tab === 'dashboard') {
    const clientSummary = (selectedClient ? [selectedClient] : clients).map((c) => {
      const cp = new Set(ledger.projects.filter((p) => p.client_id === c.id).map((p) => p.id));
      const cv = views.filter((x) => cp.has(x.project.id));
      const cb = ledger.balances.filter((b) => cp.has(b.project_id) && issuedIds.has(b.id));
      const ci = ledger.invoices.filter((i) => cp.has(i.project_id) && (i.state === 'historical' || i.state === 'issued'));
      const viewRet = cv.reduce((acc, x) => acc + (toBigInt(x.view.fee) ?? 0n), 0n);
      const schedRet = ledger.schedules.filter((s) => cp.has(s.project_id) && s.phase !== 'setup').reduce((acc, s) => acc + (toBigInt(s.base_minor) ?? 0n), 0n);
      const ctrRet = ledger.contracts.filter((ct) => cp.has(ct.project_id)).reduce((acc, ct) => acc + (toBigInt((ct.terms as any)?.retainer_minor) ?? 0n), 0n);
      const ret = viewRet > 0n ? viewRet : ctrRet > 0n ? ctrRet : schedRet;
      const inv = sumBig(cb, 'gross_minor');
      const col = sumBig(cb, 'received_minor');
      const out = sumBig(cb, 'outstanding_minor');
      const od = ci.some((i) => (toBigInt(balMap.get(i.id)?.outstanding_minor) ?? 0n) > 0n && i.due_on < today);
      const nextBill = ledger.schedules.filter((s) => cp.has(s.project_id) && !ledger.invoices.some((i) => i.schedule_id === s.id)).sort((a, b) => a.bill_on.localeCompare(b.bill_on))[0];
      return { c, ret, inv, col, out, od, nextBill };
    });

    const intelPanel = html`<section class="card" style="background:#101010;color:#fff;border-color:#262626;margin-top:16px">
      <div class="card-head" style="border-bottom-color:#262626"><div><h3 style="color:#fff">Stay ahead of your financial commitments.</h3><span class="small" style="color:#a3a3a3">Sutram Financial Intelligence · Grounded in verified ledger records</span></div><a class="btn btn-sm btn-primary" href="${base}/ask">Ask Sutram →</a></div>
      <div class="card-body"><div class="list">
        ${overdueInvoices.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/collections"><span class="badge badge-red">Collection Risk</span><span class="list-main">${overdueInvoices.length} issued invoice(s) totalling ${fmtMoney(currency, totalOverdue)} are overdue.</span></a>` : ''}
        ${draftInvoices.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/approvals"><span class="badge badge-amber">Awaiting Approval</span><span class="list-main">${draftInvoices.length} draft invoice(s) are ready for finance review and issuance.</span></a>` : ''}
        ${pendingReceipts.length ? html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${base}/approvals"><span class="badge badge-amber">Unreconciled</span><span class="list-main">${pendingReceipts.length} submitted payment receipt(s) require independent verification.</span></a>` : ''}
        ${!overdueInvoices.length && !draftInvoices.length && !pendingReceipts.length ? html`<div class="list-row" style="border-color:#262626;color:#f5f5f5"><span class="badge badge-green">Healthy</span><span class="list-main">All recorded receivables are currently within their payment terms.</span></div>` : ''}
      </div></div>
    </section>`;

    return {
      title: `${agencyName} · Financial Command Centre`,
      page: html`<div class="page">
        ${finHeader('Financial Command Centre', `Financial clarity & collections · ${userName}`, true)}
        ${filterBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Active Retainer (MRR)</small><strong>${fmtMoney(currency, mrr)}</strong><span>Before applicable taxes</span></div>
          <div class="kpi-strip-item"><small>Invoice Raised (Net)</small><strong>${fmtMoney(currency, totalInvoicedNet)}</strong><span>GST ${fmtMoney(currency, totalInvoicedGst)} · Gross ${fmtMoney(currency, totalInvoiced)}</span></div>
          <div class="kpi-strip-item"><small>Collected (Net)</small><strong style="color:var(--green)">${fmtMoney(currency, totalCollectedNet)}</strong><span>Gross cash ${fmtMoney(currency, totalCollected)} + TDS ${fmtMoney(currency, totalTds)}</span></div>
          <div class="kpi-strip-item"><small>Outstanding (Net)</small><strong style="color:${totalOutstandingNet > 0n ? 'var(--red)' : 'var(--green)'}">${fmtMoney(currency, totalOutstandingNet)}</strong><span>Gross due ${fmtMoney(currency, totalOutstanding)}</span></div>
          <div class="kpi-strip-item"><small>Overdue (Net)</small><strong style="color:${totalOverdueNet > 0n ? 'var(--red)' : 'inherit'}">${fmtMoney(currency, totalOverdueNet)}</strong><span>${overdueInvoices.length} overdue · Gross ${fmtMoney(currency, totalOverdue)}</span></div>
          <div class="kpi-strip-item"><small>Unbilled Retainer</small><strong style="color:${totalUnbilledNet > 0n ? 'var(--amber)' : 'inherit'}">${fmtMoney(currency, totalUnbilledNet)}</strong><span>Draft / ready to raise</span></div>
        </div>
        ${card('Receivables Ageing', html`<div class="kpi-strip" style="margin:0">${buckets.map((bk) => html`<div class="kpi-strip-item"><small>${bk.label}</small><strong>${fmtMoney(currency, bk.amount)}</strong><span>${bk.count} invoice(s)</span></div>`)}</div>`)}
        ${card('Client Financial Overview', clientSummary.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th style="text-align:right">Monthly Retainer</th><th style="text-align:right">Invoiced</th><th style="text-align:right">Collected</th><th style="text-align:right">Outstanding</th><th>Next Billing</th><th>Status</th></tr></thead>
          <tbody>${clientSummary.map((r) => html`<tr><td class="strong">${r.c.name}</td><td style="text-align:right">${fmtMoney(currency, r.ret)}</td><td style="text-align:right">${fmtMoney(currency, r.inv)}</td><td style="text-align:right">${fmtMoney(currency, r.col)}</td><td class="strong" style="text-align:right">${fmtMoney(currency, r.out)}</td><td>${r.nextBill ? fmtDate(r.nextBill.bill_on) : '—'}</td><td>${r.od ? badge('Overdue', 'red') : r.out > 0n ? badge('Open Balance', 'amber') : r.ret > 0n && r.inv === 0n ? badge('Pending Invoice', 'amber') : badge('Current', 'green')}</td></tr>`)}</tbody>
        </table></div>` : empty('No active client financials yet'))}
        ${intelPanel}
      </div>`,
    };
  }

  // 2. REVENUE
  if (tab === 'revenue') {
    const arr = mrr * 12n;
    const oneTime = schedules.filter((s) => s.phase === 'setup' || s.phase === 'milestone').reduce((acc, s) => acc + (toBigInt(s.base_minor) ?? 0n), 0n);
    return {
      title: `${agencyName} · Revenue`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Revenue</h1><p class="muted">Understand where your revenue comes from and how it is evolving.</p></div></div>
        ${filterBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Monthly Recurring Revenue</small><strong>${fmtMoney(currency, mrr)}</strong><span>Normalized retainers</span></div>
          <div class="kpi-strip-item"><small>Annualized Recurring (ARR)</small><strong>${fmtMoney(currency, arr)}</strong><span>MRR × 12</span></div>
          <div class="kpi-strip-item"><small>One-Time / Setup</small><strong>${fmtMoney(currency, oneTime)}</strong><span>Excluded from MRR</span></div>
          <div class="kpi-strip-item"><small>Total Invoiced</small><strong>${fmtMoney(currency, totalInvoiced)}</strong><span>Issued gross</span></div>
        </div>
        ${card('Revenue Register', schedules.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th>Project</th><th>Revenue Type</th><th>Bill Date</th><th style="text-align:right">Taxable Amount</th><th>GST / TDS</th></tr></thead>
          <tbody>${schedules.map((s) => html`<tr><td class="strong">${clientNameOf(s.project_id)}</td><td>${projectName(s.project_id)}</td><td>${badge(s.phase === 'setup' ? 'One-Time Setup' : 'Recurring Retainer', s.phase === 'setup' ? 'gray' : 'blue')}</td><td>${fmtDate(s.bill_on)}</td><td style="text-align:right">${fmtMoney(s.currency, s.base_minor)}</td><td class="small">${(s.gst_bps || 0) / 100}% / ${(s.tds_bps || 0) / 100}%</td></tr>`)}</tbody>
        </table></div>` : empty('No revenue schedules recorded'))}
      </div>`,
    };
  }

  // 3. CLIENT COMMERCIALS
  if (tab === 'commercials') {
    return {
      title: `${agencyName} · Client Commercials`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Client Commercials</h1><p class="muted">Manage the financial commitments behind every client engagement.</p></div></div>
        ${filterBar}
        ${card('Commercial Schedules & Commitments', schedules.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th>Project</th><th>Service Date</th><th>Bill Date</th><th>Phase</th><th style="text-align:right">Taxable</th><th>GST / TDS</th><th>Status</th></tr></thead>
          <tbody>${schedules.map((s) => {
            const inv = invoices.find((i) => i.schedule_id === s.id);
            return html`<tr><td class="strong">${clientNameOf(s.project_id)}</td><td>${projectName(s.project_id)}</td><td>${fmtDate(s.service_on)}</td><td>${fmtDate(s.bill_on)}</td><td>${s.phase}</td><td style="text-align:right">${fmtMoney(s.currency, s.base_minor)}</td><td>${(s.gst_bps || 0) / 100}% / ${(s.tds_bps || 0) / 100}%</td><td>${inv ? invoiceStatusBadge(inv) : badge('Scheduled', 'blue')}</td></tr>`;
          })}</tbody>
        </table></div>` : empty('No commercial schedules configured'))}
      </div>`,
    };
  }

  // 4. INVOICES
  if (tab === 'invoices') {
    const primaryView = scopedViews[0];
    return {
      title: `${agencyName} · Invoices`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Invoices</h1><p class="muted">Create, manage and track every client invoice.</p></div>
          ${primaryView ? html`<div class="page-actions">${deskForm(primaryView.project.id, 'drafts', 'Check Eligible Drafts')}</div>` : ''}
        </div>
        ${filterBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Draft Invoices</small><strong>${draftInvoices.length}</strong><span>Awaiting issuance</span></div>
          <div class="kpi-strip-item"><small>Issued Invoices</small><strong>${issuedInvoices.length}</strong><span>Active register</span></div>
          <div class="kpi-strip-item"><small>Overdue</small><strong style="color:${overdueInvoices.length ? 'var(--red)' : 'inherit'}">${overdueInvoices.length}</strong><span>${fmtMoney(currency, totalOverdue)}</span></div>
          <div class="kpi-strip-item"><small>Fully Paid</small><strong style="color:var(--green)">${issuedInvoices.filter((i) => (toBigInt(balMap.get(i.id)?.outstanding_minor) ?? 1n) === 0n).length}</strong><span>Settled</span></div>
        </div>
        ${card('Invoice Register', invoices.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Invoice</th><th>Client / Project</th><th>Invoice Date</th><th>Due Date</th><th style="text-align:right">Total Amount</th><th style="text-align:right">Outstanding</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${invoices.map((i) => {
            const b = balMap.get(i.id);
            const out = i.state === 'draft' ? null : (toBigInt(b?.outstanding_minor ?? i.gross_minor) ?? 0n);
            return html`<tr>
              <td class="strong">${i.external_no || i.phase}</td>
              <td class="small">${clientNameOf(i.project_id)} · ${projectName(i.project_id)}</td>
              <td>${fmtDate(i.invoice_on)}</td><td>${fmtDate(i.due_on)}</td>
              <td style="text-align:right">${fmtMoney(i.currency, i.gross_minor)}</td>
              <td style="text-align:right">${out === null ? '—' : fmtMoney(i.currency, out)}</td>
              <td>${invoiceStatusBadge(i)}</td>
              <td>
                ${i.state === 'draft' ? html`<button class="btn btn-sm btn-primary" type="button" data-act="fin.openRaiseModal" data-agency="${agencyId}" data-id="${i.id}" data-client="${clientNameOf(i.project_id)}" data-project="${projectName(i.project_id)}" data-base="${Number(i.base_minor || 0)}" data-currency="${i.currency || 'INR'}">Review &amp; Raise Invoice →</button>` : ''}
                ${i.file_id ? deskForm(i.project_id, 'invoice', 'Download PDF', '', i.file_id) : ''}
              </td>
            </tr>`;
          })}</tbody>
        </table></div>` : empty('No invoices in register'))}
      </div>`,
    };
  }

  // 5. COLLECTIONS
  if (tab === 'collections') {
    const colRate = totalInvoiced > 0n ? Number((totalCollected * 100n) / totalInvoiced) : 0;
    return {
      title: `${agencyName} · Collections`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Collections</h1><p class="muted">Track receivables, follow up on payments and improve collection efficiency.</p></div></div>
        ${filterBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Total Receivables</small><strong>${fmtMoney(currency, totalInvoiced)}</strong><span>Issued invoices</span></div>
          <div class="kpi-strip-item"><small>Collections Received</small><strong style="color:var(--green)">${fmtMoney(currency, totalCollected)}</strong><span>Verified cash</span></div>
          <div class="kpi-strip-item"><small>Outstanding Receivables</small><strong style="color:${totalOutstanding > 0n ? 'var(--red)' : 'var(--green)'}">${fmtMoney(currency, totalOutstanding)}</strong><span>Balance due</span></div>
          <div class="kpi-strip-item"><small>Collection Rate</small><strong>${colRate}%</strong><span>${pendingReceipts.length} awaiting verification</span></div>
        </div>
        ${card('Collection Register & Payment Recording', issuedInvoices.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th>Invoice</th><th style="text-align:right">Invoice Amount</th><th style="text-align:right">Received</th><th style="text-align:right">Outstanding</th><th>Due Date</th><th>Actions</th></tr></thead>
          <tbody>${issuedInvoices.map((i) => {
            const b = balMap.get(i.id);
            const rec = toBigInt(b?.received_minor) ?? 0n;
            const out = toBigInt(b?.outstanding_minor ?? i.gross_minor) ?? 0n;
            const cName = clientNameOf(i.project_id);
            const daysOv = i.due_on && i.due_on < today ? Math.max(1, Math.round((Date.parse(today) - Date.parse(i.due_on)) / 86400000)) : 0;
            return html`<tr><td class="strong">${cName}</td><td>${i.external_no || i.phase}</td>
              <td style="text-align:right">${fmtMoney(i.currency, i.gross_minor)}</td>
              <td style="text-align:right">${fmtMoney(i.currency, rec)}</td>
              <td class="strong" style="text-align:right">${fmtMoney(i.currency, out)}</td>
              <td>${fmtDate(i.due_on)}</td>
              <td>${out > 0n ? html`<div class="page-actions" style="flex-wrap:wrap;gap:6px">
                <button class="btn btn-sm btn-primary" type="button" data-act="fin.openPaymentModal" data-agency="${agencyId}" data-id="${i.id}" data-client="${cName}" data-invoice="${i.external_no || i.phase}" data-out="${Number(out)}" data-base="${Number(i.base_minor || 0)}">Record Payment</button>
                <button class="btn btn-sm" type="button" data-act="fin.draftNudge" data-agency="${agencyId}" data-client="${cName}" data-invoice="${i.external_no || i.phase}" data-currency="${i.currency}" data-amount="${fmtMoney(i.currency, out)}" data-due="${i.due_on}" data-days="${daysOv}">Draft Reminder</button>
              </div>` : badge('Settled', 'green')}</td></tr>`;
          })}</tbody>
        </table></div>` : empty('All recorded receivables are currently within their payment terms.'))}
      </div>`,
    };
  }

  // 6. EXPENSES & VENDORS
  if (tab === 'expenses') {
    return {
      title: `${agencyName} · Expenses & Vendors`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Expenses &amp; Vendors</h1><p class="muted">Track operational expenditure and understand the cost of delivering client engagements.</p></div></div>
        ${filterBar}
        ${card('Expense & Vendor Ledger', empty('Expense tracking not yet configured', 'Vendor and direct client expense tables require backend expense schema activation before recording expenditures.'))}
      </div>`,
    };
  }

  // 7. APPROVALS
  if (tab === 'approvals') {
    return {
      title: `${agencyName} · Financial Approvals`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Approvals</h1><p class="muted">Maintain financial control through structured approvals and maker-checker governance.</p></div></div>
        ${filterBar}
        <div class="kpi-strip">
          <div class="kpi-strip-item"><small>Draft Invoices Awaiting Approval</small><strong>${draftInvoices.length}</strong><span>${isLead ? 'Ready for your issuance' : 'Requires Finance Head'}</span></div>
          <div class="kpi-strip-item"><small>Payment Reconciliations</small><strong>${pendingReceipts.length}</strong><span>Independent verification</span></div>
        </div>
        ${card('Pending Payment Reconciliations', pendingReceipts.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Reference</th><th>Cash</th><th>TDS</th><th>Receipt</th><th>Verification</th></tr></thead>
          <tbody>${pendingReceipts.map((x) => html`<tr><td class="strong">${x.reference}</td><td style="text-align:right">${fmtMoney(x.currency, x.cash)}</td><td style="text-align:right">${fmtMoney(x.currency, x.tds)}</td>
            <td>${deskForm(x.projectId, 'receipt', 'Review Receipt', '', x.file)}</td>
            <td>${x.canVerify ? deskForm(x.projectId, 'verify', 'Confirm Reconciliation', '', x.id) : badge('Independent verification required', 'amber')}</td></tr>`)}</tbody>
        </table></div>` : empty('No pending payment reconciliations'))}
      </div>`,
    };
  }

  // 8. DOCUMENTS
  if (tab === 'documents') {
    const docs = issuedInvoices.filter((i) => i.file_id);
    return {
      title: `${agencyName} · Financial Documents`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Documents</h1><p class="muted">Access and manage financial records in one organized workspace.</p></div></div>
        ${filterBar}
        ${card('Client Invoices & Commercial Documents', docs.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Document</th><th>Client</th><th>Date</th><th>Visibility</th><th>Action</th></tr></thead>
          <tbody>${docs.map((i) => html`<tr><td class="strong">${i.external_no || i.phase}</td><td>${clientNameOf(i.project_id)}</td><td>${fmtDate(i.invoice_on)}</td><td>${badge('Shared with Client', 'green')}</td><td>${deskForm(i.project_id, 'invoice', 'Download PDF', '', i.file_id)}</td></tr>`)}</tbody>
        </table></div>` : empty('No issued financial documents available'))}
      </div>`,
    };
  }

  // 9. PROFITABILITY
  if (tab === 'profitability') {
    if (!isLead) {
      return { title: `${agencyName} · Profitability`, page: html`<div class="page">${alertBox('info', 'Profitability intelligence is restricted to Finance Managers and Finance Heads.')}</div>` };
    }
    return {
      title: `${agencyName} · Profitability`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Profitability</h1><p class="muted">Understand which clients, services and engagements contribute most to your business.</p></div></div>
        ${filterBar}
        ${card('Client-wise Profitability', clients.length ? html`<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Client</th><th style="text-align:right">Invoiced Revenue</th><th>Direct Delivery Costs</th><th>Gross Margin</th></tr></thead>
          <tbody>${(selectedClient ? [selectedClient] : clients).map((c) => {
            const cp = new Set(ledger.projects.filter((p) => p.client_id === c.id).map((p) => p.id));
            const inv = sumBig(ledger.balances.filter((b) => cp.has(b.project_id) && issuedIds.has(b.id)), 'gross_minor');
            return html`<tr><td class="strong">${c.name}</td><td style="text-align:right">${fmtMoney(currency, inv)}</td><td>${badge('Insufficient Cost Data', 'gray')}</td><td class="muted small">Configure employee &amp; vendor cost rates</td></tr>`;
          })}</tbody>
        </table></div>` : empty('Insufficient Cost Data'))}
      </div>`,
    };
  }

  // 10. REPORTS & FORECASTS
  if (tab === 'reports') {
    const sub = state.subTab || 'agency';
    return {
      title: `${agencyName} · Reports & Forecasts`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">Reports &amp; Forecasts</h1><p class="muted">Turn financial information into actionable business intelligence.</p></div>
          <div class="page-actions"><button class="btn btn-sm" data-act="fin.exportCsv" data-agency="${agencyId}">Export CSV</button></div>
        </div>
        ${filterBar}
        <nav class="page-actions" style="margin-bottom:14px">
          ${[['agency', 'Agency Reports'], ['forecasts', 'Revenue Forecasts']].map(([id, lbl]) =>
            html`<button class="btn btn-sm ${sub === id ? 'btn-primary' : ''}" data-act="fin.subTab" data-agency="${agencyId}" data-sub="${id}">${lbl}</button>`)}
        </nav>
        ${sub === 'forecasts' ? html`${card('Revenue & 60-Day Cashflow Forecast (Deterministic)', html`<div class="kpi-strip">
          <div class="kpi-strip-item"><small>Confirmed Revenue (Scheduled)</small><strong>${fmtMoney(currency, scheduledTotal)}</strong><span>Approved active contracts</span></div>
          <div class="kpi-strip-item"><small>Confirmed Monthly Retainers</small><strong>${fmtMoney(currency, mrr)}</strong><span>Recurring base</span></div>
          <div class="kpi-strip-item"><small>Expected Cash Collection</small><strong>${fmtMoney(currency, totalOutstanding)}</strong><span>Issued outstanding receivables</span></div>
        </div>
        <div class="page-actions" style="margin-top:10px"><button class="btn btn-primary btn-sm" type="button" data-act="fin.loadCashflowForecast" data-agency="${agencyId}">Run 60-Day Cashflow &amp; TDS Check</button></div>
        ${(() => {
          const cf = (state as Record<string, any>).cashflowForecast;
          if (!cf) return '';
          return html`<div style="margin-top:14px">
            <div class="kpi-strip">
              <div class="kpi-strip-item"><small>Next 30 Days Inflow</small><strong>${fmtMoney(currency, cf.forecast.days1to30.totalExpectedInflowMinor)}</strong><span>Scheduled: ${fmtMoney(currency, cf.forecast.days1to30.confirmedScheduledMinor)} · Projected: ${fmtMoney(currency, cf.forecast.days1to30.projectedReceivablesMinor)}</span></div>
              <div class="kpi-strip-item"><small>Days 31–60 Inflow</small><strong>${fmtMoney(currency, cf.forecast.days31to60.totalExpectedInflowMinor)}</strong><span>Scheduled: ${fmtMoney(currency, cf.forecast.days31to60.confirmedScheduledMinor)} · Projected: ${fmtMoney(currency, cf.forecast.days31to60.projectedReceivablesMinor)}</span></div>
              <div class="kpi-strip-item"><small>Discrepancies / Unbilled</small><strong style="color:${cf.discrepancies.length ? 'var(--red)' : 'var(--green)'}">${cf.discrepancies.length}</strong><span>TDS &amp; billing checks</span></div>
            </div>
            ${cf.discrepancies.length ? html`<ul class="small" style="margin:10px 0 0 18px">${cf.discrepancies.map((d: any) => html`<li><strong>${d.clientName} (${d.invoiceNo}):</strong> ${d.issue}</li>`)}</ul>` : ''}
          </div>`;
        })()}`)}`
        : card('Agency Financial Summary', html`<div class="table-wrap" data-fin-table><table class="data-table">
          <thead><tr><th>Metric</th><th style="text-align:right">Amount</th></tr></thead>
          <tbody>
            <tr><td>Monthly Recurring Revenue (MRR)</td><td style="text-align:right" class="strong">${fmtMoney(currency, mrr)}</td></tr>
            <tr><td>Scheduled Contracted Billing</td><td style="text-align:right">${fmtMoney(currency, scheduledTotal)}</td></tr>
            <tr><td>Total Invoiced</td><td style="text-align:right">${fmtMoney(currency, totalInvoiced)}</td></tr>
            <tr><td>Verified Collections</td><td style="text-align:right">${fmtMoney(currency, totalCollected)}</td></tr>
            <tr><td>Verified TDS</td><td style="text-align:right">${fmtMoney(currency, totalTds)}</td></tr>
            <tr><td>Outstanding Receivables</td><td style="text-align:right" class="strong">${fmtMoney(currency, totalOutstanding)}</td></tr>
          </tbody>
        </table></div>`)}
      </div>`,
    };
  }

  // 11. ASK SUTRAM
  if (tab === 'ask') {
    const v = scopedViews[0]?.view;
    return {
      title: `${agencyName} · Ask Sutram`,
      page: html`<div class="page">
        <div class="page-head"><div><h1 style="margin:0">What would you like to know about your finances?</h1><p class="muted">Deterministic financial metrics &amp; AI-powered anomaly explanation.</p></div></div>
        ${filterBar}
        ${renderWorkspaceAskSutram({
          workspaceKey: `fin:${agencyId}`,
          role: 'finance',
          agencyId,
          userName: userName || 'Finance Team',
          greetingSummary: `MRR: ${fmtMoney(currency, mrr)} · Total Invoiced: ${fmtMoney(currency, totalInvoiced)} · Outstanding: ${fmtMoney(currency, totalOutstanding)}.`,
          suggestedPrompts: [
            'What is our current retainer, how much has been invoiced, and what is overdue?',
            'What is our total outstanding amount?',
            'How many invoices are pending generation?',
            'Show 60-day expected cashflow.',
          ],
          context: {
            currency,
            mrrFormatted: fmtMoney(currency, mrr),
            totalInvoicedFormatted: fmtMoney(currency, totalInvoiced),
            totalCollectedFormatted: fmtMoney(currency, totalCollected),
            totalOutstandingFormatted: fmtMoney(currency, totalOutstanding),
            draftInvoicesCount: draftInvoices.length,
            reportingPeriod: range,
          },
          fallbackFn: (q) => (v ? askWorkspace(v, q) : ''),
          cardsFn: () => [{
            title: 'Agency Financial Snapshot',
            items: [
              { label: 'Active MRR', value: fmtMoney(currency, mrr), tone: 'gray' },
              { label: 'Total Invoiced', value: fmtMoney(currency, totalInvoiced), tone: 'gray' },
              { label: 'Collected', value: fmtMoney(currency, totalCollected), tone: 'green' },
              { label: 'Outstanding', value: fmtMoney(currency, totalOutstanding), tone: totalOutstanding > 0n ? 'amber' : 'green' },
            ],
          }],
          navFn: (q) => {
            const ql = q.toLowerCase();
            const links: { label: string; href: string }[] = [];
            if (/invoic|draft/.test(ql)) links.push({ label: 'Open Invoices', href: `${base}/invoices` });
            if (/collect|overdu|pay/.test(ql)) links.push({ label: 'Open Collections', href: `${base}/collections` });
            if (/cashflow|forecast|report/.test(ql)) links.push({ label: 'Reports & Forecasts', href: `${base}/reports` });
            return links;
          },
        })}
      </div>`,
    };
  }

  // 12. SETTINGS
  return {
    title: `${agencyName} · Finance Settings`,
    page: html`<div class="page">
      <div class="page-head"><div><h1 style="margin:0">Settings</h1><p class="muted">Manage your financial workspace, preferences and authorized integrations.</p></div></div>
      ${card('My Profile & Role Access', html`<div class="table-wrap"><table class="data-table"><tbody>
        <tr><th scope="row">Name</th><td class="strong">${userName}</td></tr>
        <tr><th scope="row">Email</th><td>${userEmail}</td></tr>
        <tr><th scope="row">Agency</th><td>${agencyName}</td></tr>
        <tr><th scope="row">Finance Role</th><td>${badge(isLead ? 'Finance Lead / Manager' : 'Finance Executive', 'blue')}</td></tr>
      </tbody></table></div>`)}
      ${card('Accounting Integrations', html`<div class="cx-portfolio">${['Zoho Books', 'TallyPrime', 'QuickBooks', 'Xero'].map((n) => html`<div style="border:1px solid var(--border);border-radius:8px;padding:14px"><div style="display:flex;justify-content:space-between;margin-bottom:6px"><strong>${n}</strong>${badge('Connection Required', 'gray')}</div><p class="muted small">OAuth credentials and ledger sync mapping required.</p></div>`)}</div>`)}
      ${renderTeamsSmartDigestSettings({ agencyId, role: 'finance', userEmail })}
      ${card('Appearance & Security', html`<div class="page-actions">
        <button class="btn" data-act="acct.theme">Toggle Light / Dark Mode</button>
        <a class="btn" href="#/account">My Access</a>
        <button class="btn" data-act="acct.signout">Sign Out</button>
      </div>`)}
    </div>`,
  };
}

export function exportFinanceTable(el: HTMLElement) {
  const rows = Array.from(document.querySelectorAll('[data-fin-table] tr'), (tr) => Array.from((tr as HTMLTableRowElement).cells, (c) => c.textContent || ''));
  if (!rows.length) return;
  const url = URL.createObjectURL(new Blob([pulseCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'sutram-finance-summary.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
