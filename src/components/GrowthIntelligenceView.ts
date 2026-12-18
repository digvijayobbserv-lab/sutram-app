import { html } from '../ui/html.ts';
import { badge, card, empty } from '../ui/components.ts';
import {
  buildClientGrowthMonogram,
  OPPORTUNITY_STAGES,
  type ClientWhitespaceAnalysis,
  type OfferingBrand,
  type OpportunityPriority,
  type OpportunityStage,
  type ServiceCatalogueEntry,
  type StoredGrowthReportMeta,
  type TrackedGrowthOpportunity,
} from '../core/growthEngine.ts';
import { growthUiState, triggerGrowthLoadIfNeeded } from './growthActions.ts';

export interface GrowthClientSummary {
  id: string;
  name: string;
  industry: string;
  website?: string;
  currentServices: string[];
  confirmedRetainerInr: number | null;
  lastAnalysisDate: string | null;
  identifiedCount: number;
  highestPriority: OpportunityPriority | string;
  hasProject?: boolean;
  primaryProjectId?: string;
}

export interface GrowthWorkspacePayload {
  agencyName: string;
  role: string;
  canSeeCommercials: boolean;
  canManageCatalogue: boolean;
  serviceCatalogue: ServiceCatalogueEntry[];
  clients: GrowthClientSummary[];
  analyses: ClientWhitespaceAnalysis[];
  opportunities: TrackedGrowthOpportunity[];
  reports: StoredGrowthReportMeta[];
  owners: Array<{ user_id: string; full_name: string; designation?: string; department?: string }>;
}

function fmtInr(n: number | null | undefined): string {
  if (n == null) return 'Commercial assessment required';
  return `₹${Math.round(Number(n)).toLocaleString('en-IN')}`;
}

function priorityTone(p: string): 'red' | 'amber' | 'green' | 'gray' {
  if (p === 'High Priority') return 'red';
  if (p === 'Medium Priority') return 'amber';
  if (p === 'Explore Further') return 'green';
  return 'gray';
}

function stageTone(s: string): 'green' | 'blue' | 'amber' | 'red' | 'gray' {
  if (s === 'Converted') return 'green';
  if (s === 'Proposal Shared' || s === 'Client Discussion') return 'blue';
  if (s === 'Qualified' || s === 'Under Assessment') return 'amber';
  if (s === 'Closed') return 'red';
  return 'gray';
}

export function renderGrowthIntelligencePage(opts: {
  agencyId: string;
  role: string;
  scopedClientId?: string;
  titlePrefix?: string;
}) {
  const st = growthUiState(opts.agencyId, opts.role);
  triggerGrowthLoadIfNeeded(opts.agencyId, opts.role, opts.scopedClientId || '');
  const data = st.data as GrowthWorkspacePayload | null;

  const loadingBanner = st.loading && !data
    ? card('Loading Growth Intelligence', html`<p class="muted small">Retrieving client contracts, deliverables, feedback, analytics connections, and service catalogue...</p>`)
    : '';

  const canSeeCommercials = data ? data.canSeeCommercials : !['execution', 'content', 'client'].includes(opts.role);
  const canManageCatalogue = data ? data.canManageCatalogue : opts.role === 'agency_admin';

  const allClients = data?.clients || [];
  const allOpps = data?.opportunities || [];
  const analyses = data?.analyses || [];
  const catalogue = data?.serviceCatalogue || [];

  // Apply interactive filters cleanly
  const f = st.filters;
  const dateCutoff =
    f.dateRange === 'last_30'
      ? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
      : f.dateRange === 'this_month'
        ? `${new Date().toISOString().slice(0, 7)}-01`
        : '';

  const matchesOppFilters = (o: TrackedGrowthOpportunity): boolean => {
    if (f.clientId && o.clientId !== f.clientId) return false;
    if (f.brand && o.parentBrand !== f.brand) return false;
    if (f.priority && o.priority !== f.priority) return false;
    if (f.stage && o.stage !== f.stage) return false;
    if (f.category) {
      const catEntry = catalogue.find((c) => c.offeringName === o.recommendedService);
      if (catEntry && catEntry.category !== f.category) return false;
    }
    if (dateCutoff && o.updatedAt && o.updatedAt.slice(0, 10) < dateCutoff) return false;
    return true;
  };

  const filteredOpps = allOpps.filter(matchesOppFilters);
  const filteredClients = allClients.filter((c) => {
    if (f.clientId && c.id !== f.clientId) return false;
    if (dateCutoff && c.lastAnalysisDate && c.lastAnalysisDate.slice(0, 10) < dateCutoff) return false;
    if (f.brand || f.priority || f.stage || f.category) {
      return filteredOpps.some((o) => o.clientId === c.id);
    }
    return true;
  });

  // Overview metrics calculated strictly from live backend records
  const clientsAnalysedCount = allClients.filter((c) => Boolean(c.lastAnalysisDate) || analyses.some((a) => a.clientId === c.id)).length;
  const qualifiedCount = allOpps.filter((o) => o.priority !== 'Needs Assessment' && o.stage !== 'Closed').length;
  const highPriorityCount = allOpps.filter((o) => o.priority === 'High Priority' && o.stage !== 'Closed').length;
  const convertedCount = allOpps.filter((o) => o.stage === 'Converted').length;
  const estAdditionalMonthly = allOpps
    .filter((o) => o.priority !== 'Needs Assessment' && !['Closed', 'On Hold'].includes(o.stage) && o.approvedMonthlyPotentialInr != null)
    .reduce((sum, o) => sum + Number(o.approvedMonthlyPotentialInr || 0), 0);

  const subTab = st.subTab || 'overview';
  const categories = Array.from(new Set(catalogue.map((c) => c.category))).sort();

  const headerHtml = html`
    <div class="page-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:18px">
      <div>
        <h1 style="margin:0">Growth Intelligence</h1>
        <p class="muted" style="margin:4px 0 0">Identify untapped opportunities, strengthen client relationships and unlock account growth.</p>
      </div>
      <div class="page-actions">
        ${canManageCatalogue ? html`<button class="btn btn-sm" type="button" data-act="gi.openCatalogueModal" data-agency="${opts.agencyId}" data-role="${opts.role}">Manage Offerings (O+ / Zedofy / SCRUB)</button>` : ''}
        <button class="btn btn-sm" type="button" data-act="gi.refresh" data-agency="${opts.agencyId}" data-role="${opts.role}">Refresh Data</button>
        <button class="btn btn-primary btn-sm" type="button" data-act="gi.scan" data-agency="${opts.agencyId}" data-role="${opts.role}" data-client="${f.clientId || ''}">
          ${st.scanning ? 'Scanning…' : 'Scan White Space Opportunity'}
        </button>
      </div>
    </div>

    <div class="kpi-strip" style="margin-bottom:16px">
      <div class="kpi-strip-item"><small>Clients Analysed</small><strong>${clientsAnalysedCount} / ${allClients.length}</strong><span>Active coverage</span></div>
      <div class="kpi-strip-item"><small>Qualified Opportunities</small><strong>${qualifiedCount}</strong><span>Across O+, Zedofy &amp; SCRUB</span></div>
      <div class="kpi-strip-item"><small>High-Priority Opportunities</small><strong style="color:var(--red,#E60000)">${highPriorityCount}</strong><span>Score 80–100</span></div>
      <div class="kpi-strip-item"><small>Opportunities Converted</small><strong style="color:var(--green,#16a34a)">${convertedCount}</strong><span>Active expansions</span></div>
      ${canSeeCommercials
        ? html`<div class="kpi-strip-item"><small>Est. Additional Monthly Retainer</small><strong>₹${estAdditionalMonthly.toLocaleString('en-IN')}</strong><span>Approved pricing basis</span></div>`
        : html`<div class="kpi-strip-item"><small>Expansion Readiness</small><strong>${qualifiedCount ? 'Active' : 'Assess'}</strong><span>Delivery &amp; growth</span></div>`}
    </div>

    <div class="gi-filter-bar" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-bottom:14px;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--surface,#fff)">
      <label class="small muted">Client
        <select data-change="gi.filter" data-field="clientId" data-agency="${opts.agencyId}" data-role="${opts.role}">
          <option value="">All Clients</option>
          ${allClients.map((c) => html`<option value="${c.id}" ${f.clientId === c.id ? 'selected' : ''}>${c.name}</option>`)}
        </select>
      </label>
      <label class="small muted">Offering Brand
        <select data-change="gi.filter" data-field="brand" data-agency="${opts.agencyId}" data-role="${opts.role}">
          <option value="">All Brands (O+ / Zedofy / SCRUB)</option>
          ${(['O+', 'Zedofy', 'SCRUB'] as OfferingBrand[]).map((b) => html`<option value="${b}" ${f.brand === b ? 'selected' : ''}>${b}</option>`)}
        </select>
      </label>
      <label class="small muted">Service Category
        <select data-change="gi.filter" data-field="category" data-agency="${opts.agencyId}" data-role="${opts.role}">
          <option value="">All Categories</option>
          ${categories.map((cat) => html`<option value="${cat}" ${f.category === cat ? 'selected' : ''}>${cat}</option>`)}
        </select>
      </label>
      <label class="small muted">Priority
        <select data-change="gi.filter" data-field="priority" data-agency="${opts.agencyId}" data-role="${opts.role}">
          <option value="">All Priorities</option>
          ${(['High Priority', 'Medium Priority', 'Explore Further', 'Needs Assessment'] as OpportunityPriority[]).map((p) => html`<option value="${p}" ${f.priority === p ? 'selected' : ''}>${p}</option>`)}
        </select>
      </label>
      <label class="small muted">Opportunity Stage
        <select data-change="gi.filter" data-field="stage" data-agency="${opts.agencyId}" data-role="${opts.role}">
          <option value="">All Stages</option>
          ${OPPORTUNITY_STAGES.map((s) => html`<option value="${s}" ${f.stage === s ? 'selected' : ''}>${s}</option>`)}
        </select>
      </label>
      <label class="small muted">Date Range
        <select data-change="gi.filter" data-field="dateRange" data-agency="${opts.agencyId}" data-role="${opts.role}">
          <option value="all" ${f.dateRange === 'all' ? 'selected' : ''}>All Dates</option>
          <option value="this_month" ${f.dateRange === 'this_month' ? 'selected' : ''}>This Month</option>
          <option value="last_30" ${f.dateRange === 'last_30' ? 'selected' : ''}>Last 30 Days</option>
        </select>
      </label>
    </div>

    <nav class="page-actions" style="margin-bottom:14px">
      <button class="btn btn-sm ${subTab === 'overview' ? 'btn-primary' : ''}" type="button" data-act="gi.subTab" data-sub="overview" data-agency="${opts.agencyId}" data-role="${opts.role}">Client White Space (${filteredClients.length})</button>
      <button class="btn btn-sm ${subTab === 'pipeline' ? 'btn-primary' : ''}" type="button" data-act="gi.subTab" data-sub="pipeline" data-agency="${opts.agencyId}" data-role="${opts.role}">Opportunity Pipeline (${filteredOpps.length})</button>
      <button class="btn btn-sm ${subTab === 'catalogue' ? 'btn-primary' : ''}" type="button" data-act="gi.subTab" data-sub="catalogue" data-agency="${opts.agencyId}" data-role="${opts.role}">Group Service Catalogue (${catalogue.filter((c) => c.active).length})</button>
    </nav>
  `;

  if (loadingBanner) return html`${headerHtml}${loadingBanner}`;

  if (subTab === 'catalogue') {
    const zedofyEntries = catalogue.filter((c) => c.parentBrand === 'Zedofy');
    const brandGroups: Array<{ brand: OfferingBrand; title: string; subtitle: string }> = [
      { brand: 'O+', title: 'O+ — Organic Growth & Search Intelligence', subtitle: 'Approved search, AI answer visibility, Reddit, technical & authority offerings.' },
      { brand: 'Zedofy', title: 'Zedofy — Growth Solutions', subtitle: 'Confirmed organizational growth offerings configured by Agency Admin (never invented).' },
      { brand: 'SCRUB', title: 'SCRUB — Reputation & Brand Trust', subtitle: 'Strict ethical & lawful reputation management, sentiment, and trust development.' },
    ];
    return html`${headerHtml}
      ${brandGroups.map(({ brand, title, subtitle }) => {
        const rowsList = catalogue.filter((c) => c.parentBrand === brand);
        return card(
          title,
          rowsList.length
            ? html`<p class="muted small" style="margin-bottom:10px">${subtitle}</p>
              <div class="table-wrap"><table class="data-table"><thead><tr><th>Offering</th><th>Category</th><th>Signals &amp; Expected Outcomes</th>${canSeeCommercials ? html`<th style="text-align:right">Approved Rate</th>` : ''}<th>Status</th>${canManageCatalogue ? html`<th>Admin</th>` : ''}</tr></thead><tbody>
                ${rowsList.map((entry) => html`<tr>
                  <td><div class="strong">${entry.offeringName}</div><div class="muted small">${entry.description}</div></td>
                  <td class="small">${entry.category}</td>
                  <td class="small"><div><strong>Signals:</strong> ${entry.identificationSignals.join(', ') || '—'}</div><div class="muted"><strong>Outcomes:</strong> ${entry.expectedOutcomes.join(', ') || '—'}</div></td>
                  ${canSeeCommercials ? html`<td style="text-align:right;white-space:nowrap">${entry.approvedMonthlyPriceInr != null ? `₹${entry.approvedMonthlyPriceInr.toLocaleString('en-IN')}/mo` : badge('Assessment Req.', 'gray')}</td>` : ''}
                  <td>${badge(entry.active ? 'Active' : 'Inactive', entry.active ? 'green' : 'gray')}</td>
                  ${canManageCatalogue ? html`<td><div class="page-actions" style="gap:4px">
                    <button class="btn btn-sm" type="button" data-act="gi.openCatalogueModal" data-entry-id="${entry.id}" data-agency="${opts.agencyId}" data-role="${opts.role}">Edit</button>
                    <button class="btn btn-sm" type="button" data-act="gi.toggleCatalogue" data-entry-id="${entry.id}" data-brand="${entry.parentBrand}" data-name="${entry.offeringName}" data-agency="${opts.agencyId}" data-role="${opts.role}">${entry.active ? 'Deactivate' : 'Activate'}</button>
                  </div></td>` : ''}
                </tr>`)}
              </tbody></table></div>`
            : empty(
                brand === 'Zedofy' && zedofyEntries.length === 0 ? 'No confirmed Zedofy offerings configured yet' : 'No offerings in this brand',
                canManageCatalogue
                  ? 'Click "Manage Offerings" above to add confirmed Zedofy services with approved deliverables and commercial rate cards.'
                  : 'Authorized Agency Admins configure approved Zedofy offerings.',
              ),
          canManageCatalogue && brand === 'Zedofy'
            ? { actions: html`<button class="btn btn-primary btn-sm" type="button" data-act="gi.openCatalogueModal" data-default-brand="Zedofy" data-agency="${opts.agencyId}" data-role="${opts.role}">+ Add Zedofy Offering</button>` }
            : undefined,
        );
      })}
    `;
  }

  if (subTab === 'pipeline') {
    return html`${headerHtml}
      ${card(
        `Account Growth Pipeline (${filteredOpps.length})`,
        filteredOpps.length
          ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client &amp; Opportunity</th><th>Brand</th><th>Score &amp; Priority</th><th>Stage</th><th>Owner &amp; Deadline</th>${canSeeCommercials ? html`<th style="text-align:right">Est. Monthly</th>` : ''}<th>Actions</th></tr></thead><tbody>
            ${filteredOpps.map((opp) => html`<tr>
              <td><div class="strong">${opp.clientName}</div><div class="small">${opp.opportunityName}</div><div class="muted small">${opp.recommendedNextAction}</div></td>
              <td>${badge(opp.parentBrand, 'gray')}</td>
              <td>${badge(opp.weightedScore != null ? `${opp.weightedScore}/100 · ${opp.priority}` : opp.priority, priorityTone(opp.priority))}</td>
              <td>${badge(opp.stage, stageTone(opp.stage))}</td>
              <td class="small"><div>${opp.ownerName || 'Unassigned'}</div><div class="muted">${opp.deadline || 'No deadline'}</div></td>
              ${canSeeCommercials ? html`<td style="text-align:right;white-space:nowrap">${fmtInr(opp.approvedMonthlyPotentialInr)}</td>` : ''}
              <td><div class="page-actions" style="flex-wrap:wrap;gap:4px">
                <button class="btn btn-sm" type="button" data-act="gi.openFollowUp" data-opp-id="${opp.id}" data-agency="${opts.agencyId}" data-role="${opts.role}">Follow-Up / Stage</button>
                ${opp.stage !== 'Converted' && opts.role !== 'operations'
                  ? html`<button class="btn btn-sm btn-primary" type="button" data-act="gi.openConvert" data-opp-id="${opp.id}" data-agency="${opts.agencyId}" data-role="${opts.role}">Convert Approved</button>`
                  : ''}
              </div></td>
            </tr>`)}
          </tbody></table></div>`
          : empty('No tracked opportunities match current filters', 'Run "Scan White Space Opportunity" to identify evidence-backed expansion opportunities.'),
      )}
    `;
  }

  // Primary sub-tab: Structured Client White-Space Overview Table
  return html`${headerHtml}
    ${card(
      'Client White-Space Coverage & Account Growth',
      filteredClients.length
        ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Current Services</th>${canSeeCommercials ? html`<th style="text-align:right">Confirmed Retainer</th>` : ''}<th>Opportunities</th><th>Priority</th><th>Last Analysis</th><th>Actions</th></tr></thead><tbody>
          ${filteredClients.map((c) => {
            const clientScan = analyses.find((a) => a.clientId === c.id);
            const firstClientOpp = allOpps.find((o) => o.clientId === c.id);
            return html`<tr>
              <td><div style="display:flex;align-items:center;gap:10px">
                <span style="display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:8px;background:#101010;color:#fff;font-weight:700;font-size:0.78rem;flex-shrink:0">${buildClientGrowthMonogram(c.name)}</span>
                <div><div class="strong">${c.name}</div><div class="muted small">${c.industry}${c.website ? ` · ${c.website.replace(/^https?:\/\//, '')}` : ''}</div></div>
              </div></td>
              <td class="small">${c.currentServices.length ? c.currentServices.join(', ') : badge('Onboarding', 'gray')}</td>
              ${canSeeCommercials ? html`<td style="text-align:right;white-space:nowrap">${c.confirmedRetainerInr != null ? `₹${c.confirmedRetainerInr.toLocaleString('en-IN')}/mo` : '—'}</td>` : ''}
              <td class="small"><strong>${c.identifiedCount}</strong> identified</td>
              <td>${badge(c.highestPriority || 'Needs Assessment', priorityTone(c.highestPriority || 'Needs Assessment'))}</td>
              <td class="small muted">${c.lastAnalysisDate ? c.lastAnalysisDate.slice(0, 10) : 'Not scanned yet'}</td>
              <td><div class="page-actions" style="flex-wrap:wrap;gap:4px">
                <button class="btn btn-primary btn-sm" type="button" data-act="gi.scan" data-client="${c.id}" data-agency="${opts.agencyId}" data-role="${opts.role}">Scan White Space Opportunity</button>
                <button class="btn btn-sm" type="button" data-act="gi.viewAnalysis" data-client="${c.id}" data-agency="${opts.agencyId}" data-role="${opts.role}" ${clientScan ? '' : 'disabled'}>View Analysis</button>
                <button class="btn btn-sm" type="button" data-act="gi.openReportModal" data-client="${c.id}" data-agency="${opts.agencyId}" data-role="${opts.role}" ${clientScan ? '' : 'disabled'}>Download Report</button>
                <button class="btn btn-sm" type="button" data-act="gi.openFollowUp" data-client="${c.id}" data-opp-id="${firstClientOpp?.id || ''}" data-agency="${opts.agencyId}" data-role="${opts.role}">Create Follow-up Action</button>
              </div></td>
            </tr>`;
          })}
        </tbody></table></div>`
        : empty('No clients match the selected filters', 'Adjust your filters above or scan a client to generate Growth Intelligence.'),
    )}
  `;
}
