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
import type { CentralBusinessKnowledgeBase } from '../core/businessKnowledgeBase.ts';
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
  knowledgeBase?: CentralBusinessKnowledgeBase;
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
          <option value="">All Brands (O+ / Reddify / SCRUB / Zedofy)</option>
          ${(['O+', 'Reddify', 'SCRUB', 'Zedofy'] as OfferingBrand[]).map((b) => html`<option value="${b}" ${f.brand === b ? 'selected' : ''}>${b}</option>`)}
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
      <button class="btn btn-sm ${subTab === 'knowledge' ? 'btn-primary' : ''}" type="button" data-act="gi.subTab" data-sub="knowledge" data-agency="${opts.agencyId}" data-role="${opts.role}">Business Knowledge Base${data?.knowledgeBase ? ` (v${data.knowledgeBase.version})` : ''}</button>
    </nav>
  `;

  if (loadingBanner) return html`${headerHtml}${loadingBanner}`;

  if (subTab === 'knowledge') {
    const kb = data?.knowledgeBase;
    const pendingConflicts = (kb?.conflictFlags || []).filter((c) => c.status === 'pending_review');
    return html`${headerHtml}
      ${pendingConflicts.length
        ? html`<div class="alert alert-error" style="margin-bottom:14px">
            <strong>${pendingConflicts.length} Classification Conflict(s) Pending Admin Review</strong>
            <ul class="small" style="margin:6px 0 0 18px">
              ${pendingConflicts.map((cf) => html`
                <li style="margin-bottom:6px">
                  <div>${cf.reason}</div>
                  ${canManageCatalogue
                    ? html`<div class="page-actions" style="margin-top:4px;gap:6px">
                        <button class="btn btn-sm" type="button" data-act="gi.resolveConflict" data-conflict-id="${cf.id}" data-resolution="resolved_kept_existing" data-agency="${opts.agencyId}" data-role="${opts.role}">Keep Approved (${cf.existingBrand})</button>
                        <button class="btn btn-sm btn-primary" type="button" data-act="gi.resolveConflict" data-conflict-id="${cf.id}" data-resolution="resolved_updated" data-agency="${opts.agencyId}" data-role="${opts.role}">Acknowledge Review</button>
                      </div>`
                    : ''}
                </li>
              `)}
            </ul>
          </div>`
        : ''}

      ${card(
        `Central Business Knowledge Base${kb ? ` · v${kb.version} (Last updated ${kb.lastUpdatedAt.slice(0, 10)} by ${kb.updatedBy})` : ''}`,
        kb
          ? html`
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:14px">
                ${kb.solutionBrands.map((b) => html`
                  <div style="padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--surface,#fff)">
                    <div class="row-between" style="margin-bottom:6px">
                      <strong>${b.brand}</strong>
                      ${badge(b.strategicRole, b.brand === 'O+' ? 'blue' : b.brand === 'SCRUB' ? 'red' : b.brand === 'Reddify' ? 'amber' : 'gray')}
                    </div>
                    <div class="small" style="margin-bottom:6px">${b.primaryObjective}</div>
                    <div class="muted small">${b.coreOfferings.length ? b.coreOfferings.join(', ') : 'No confirmed offerings configured yet (AI strictly restricted from inventing)'}</div>
                  </div>
                `)}
              </div>

              ${canManageCatalogue
                ? html`
                    <form data-submit="gi.saveKb" data-agency="${opts.agencyId}" data-role="${opts.role}" class="stack" style="margin-bottom:16px">
                      <div class="grid-2" style="gap:10px">
                        <label class="field"><span>Core Philosophy &amp; Customer Journey</span><input type="text" name="corePhilosophy" value="${kb.corePhilosophy}" /></label>
                        <label class="field"><span>Change Note</span><input type="text" name="changeSummary" placeholder="e.g., Updated Q1 positioning & AI guardrails" /></label>
                      </div>
                      <label class="field"><span>Business Overview</span><textarea name="businessOverview" rows="2">${kb.businessOverview}</textarea></label>
                      <label class="field"><span>AI Instructions &amp; Opportunity Grounding Rules</span><textarea name="aiInstructions" rows="3">${kb.aiInstructions}</textarea></label>
                      <div class="page-actions"><button class="btn btn-primary btn-sm" type="submit">Save Knowledge Base (Publish Next Version)</button></div>
                    </form>
                  `
                : html`<p class="small"><strong>Philosophy:</strong> ${kb.corePhilosophy} (${kb.customerJourney.join(' → ')})</p><p class="small muted">${kb.businessOverview}</p>`}
            `
          : empty('Knowledge Base initializing', 'Click Refresh Data to load Central Business Knowledge Base.'),
      )}

      ${canManageCatalogue
        ? card(
            'Upload Supporting Knowledge Documents (PDF, DOCX, TXT, Markdown)',
            html`
              <form data-submit="gi.uploadKbDoc" data-agency="${opts.agencyId}" data-role="${opts.role}" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
                <input type="file" name="kbFile" accept=".pdf,.docx,.txt,.md,.markdown" required />
                <button class="btn btn-primary btn-sm" type="submit">Extract &amp; Index into Knowledge Base</button>
              </form>
              ${kb?.supportingDocuments.length
                ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Document</th><th>Type</th><th>Indexed Keywords</th><th>Uploaded On</th></tr></thead><tbody>
                    ${kb.supportingDocuments.map((d) => html`<tr>
                      <td><div class="strong">${d.filename}</div><div class="muted small">${d.summary}…</div></td>
                      <td>${badge(d.fileType.toUpperCase(), 'gray')}</td>
                      <td class="small muted">${d.indexedKeywords.slice(0, 8).join(', ')}</td>
                      <td class="small">${d.uploadedAt.slice(0, 10)}</td>
                    </tr>`)}
                  </tbody></table></div>`
                : html`<p class="muted small">Upload brand decks, SOPs, pitch playbooks, or Zedofy offering sheets (PDF/DOCX/TXT/MD). Extracted content automatically feeds Ask Sutram and White Space Analysis.</p>`}
            `,
          )
        : ''}

      ${canManageCatalogue
        ? card(
            'Verified Case Studies & KB Version History',
            html`
              <form data-submit="gi.addCaseStudy" data-agency="${opts.agencyId}" data-role="${opts.role}" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:14px">
                <select name="brand"><option value="O+">O+</option><option value="Reddify">Reddify</option><option value="SCRUB">SCRUB</option><option value="Zedofy">Zedofy</option></select>
                <input type="text" name="industry" placeholder="Industry (e.g., FinTech)" required />
                <input type="text" name="title" placeholder="Case Study Title" required />
                <input type="text" name="challenge" placeholder="Client Challenge" />
                <input type="text" name="verifiedOutcome" placeholder="Verified Outcome" required />
                <button class="btn btn-sm btn-primary" type="submit">+ Add Case Study</button>
              </form>
              ${kb?.caseStudies.length
                ? html`<ul class="small" style="margin:0 0 12px 18px">${kb.caseStudies.map((cs) => html`<li><strong>[${cs.brand} · ${cs.industry}] ${cs.title}:</strong> ${cs.verifiedOutcome}</li>`)}</ul>`
                : ''}
              ${kb?.versionHistory.length
                ? html`<div class="small muted"><strong>Version History:</strong> ${kb.versionHistory.slice(0, 5).map((v) => `v${v.version} (${v.updatedAt.slice(0, 10)}: ${v.changeSummary})`).join(' · ')}</div>`
                : ''}
            `,
          )
        : ''}
    `;
  }

  if (subTab === 'catalogue') {
    const zedofyEntries = catalogue.filter((c) => c.parentBrand === 'Zedofy');
    const brandGroups: Array<{ brand: OfferingBrand; title: string; subtitle: string }> = [
      { brand: 'O+', title: 'O+ — AI, Search & Organic Growth', subtitle: 'Discovery role: SEO, GEO, AEO, Google AI Overviews, ChatGPT/Gemini/Perplexity visibility & authority.' },
      { brand: 'Reddify', title: 'Reddify — Reddit & Community Intelligence', subtitle: 'Validation role: Subreddit intelligence, community-led brand discovery, thread strategy & trust monitoring.' },
      { brand: 'SCRUB', title: 'SCRUB — Digital Reputation & Narrative Management', subtitle: 'Defence role: Ethical & lawful digital reputation audits, mitigation, positive narrative & PR.' },
      { brand: 'Zedofy', title: 'Zedofy — Verified Organizational Catalogue', subtitle: 'Confirmed organizational growth offerings configured by Agency Admin (never invented).' },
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
                <button class="btn btn-sm" type="button" data-act="gi.openReportModal" data-client="${c.id}" data-agency="${opts.agencyId}" data-role="${opts.role}" ${clientScan ? '' : 'disabled'}>Generate Report</button>
                <button class="btn btn-sm" type="button" data-act="gi.openFollowUp" data-client="${c.id}" data-opp-id="${firstClientOpp?.id || ''}" data-agency="${opts.agencyId}" data-role="${opts.role}">Create Follow-up Action</button>
              </div></td>
            </tr>`;
          })}
        </tbody></table></div>`
        : empty('No clients match the selected filters', 'Adjust your filters above or scan a client to generate Growth Intelligence.'),
    )}
  `;
}
