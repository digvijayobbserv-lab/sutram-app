import { closeModal, formValues, modalShell, openModal, rerender, toast, viewState } from '../app/core.ts';
import { html } from '../ui/html.ts';
import { badge, field, formError } from '../ui/components.ts';
import { AppError } from '../data/store.ts';
import { currentSession } from '../data/authClient.ts';
import { invalidateClientBundle } from '../data/workspaceBundle.ts';
import {
  OPPORTUNITY_STAGES,
  type ClientWhitespaceAnalysis,
  type OfferingBrand,
  type ScoredGrowthOpportunity,
  type ServiceCatalogueEntry,
  type StoredGrowthReportMeta,
  type TrackedGrowthOpportunity,
} from '../core/growthEngine.ts';
import type { GrowthWorkspacePayload } from './GrowthIntelligenceView.ts';

export interface GrowthUiState {
  loading: boolean;
  scanning: boolean;
  scanStatus: string;
  loadedKey: string;
  data: GrowthWorkspacePayload | null;
  subTab: 'overview' | 'pipeline' | 'catalogue' | 'knowledge';
  filters: {
    clientId: string;
    brand: string;
    category: string;
    priority: string;
    stage: string;
    dateRange: 'all' | 'this_month' | 'last_30';
  };
  reportStatus: string;
  reportError: string;
  previewPdf?: {
    filename: string;
    base64: string;
    meta?: StoredGrowthReportMeta;
  } | null;
}

export function growthUiState(agencyId: string, role: string): GrowthUiState {
  return viewState<GrowthUiState>(`gi:ui:${agencyId}:${role}`, {
    loading: false,
    scanning: false,
    scanStatus: '',
    loadedKey: '',
    data: null,
    subTab: 'overview',
    filters: {
      clientId: '',
      brand: '',
      category: '',
      priority: '',
      stage: '',
      dateRange: 'all',
    },
    reportStatus: '',
    reportError: '',
    previewPdf: null,
  });
}

async function apiJson<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const sess = currentSession();
  const res = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(sess?.accessToken ? { Authorization: 'Bearer ' + sess.accessToken } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(data.error || 'Growth Intelligence request failed.');
  return data as T;
}

export function triggerGrowthLoadIfNeeded(agencyId: string, role: string, clientId = '', force = false): void {
  if (!agencyId) return;
  const st = growthUiState(agencyId, role);
  const key = `${agencyId}:${role}:${clientId}`;
  if (!force && (st.loadedKey === key || st.loading)) return;
  st.loading = true;
  st.loadedKey = key;
  void apiJson<GrowthWorkspacePayload>(
    `/api/growth/workspace?agencyId=${encodeURIComponent(agencyId)}&role=${encodeURIComponent(role)}${clientId ? `&clientId=${encodeURIComponent(clientId)}` : ''}`,
  )
    .then((res) => {
      st.data = res;
      st.loading = false;
      rerender();
    })
    .catch((err) => {
      st.loading = false;
      if (force) toast(err instanceof Error ? err.message : 'Could not load Growth Intelligence.', 'error');
      rerender();
    });
}

function triggerPdfDownload(filename: string, base64: string): void {
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bin], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'Growth_Intelligence_Report.pdf';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function renderCoverageCellColor(status: string): { bg: string; fg: string; label: string } {
  if (status === 'existing_service') return { bg: '#ecfdf5', fg: '#15803d', label: 'Active Engagement' };
  if (status === 'expand_existing') return { bg: '#fffbeb', fg: '#b45309', label: 'Expand Existing' };
  if (status === 'untapped_opportunity') return { bg: '#fef2f2', fg: '#b91c1c', label: 'Untapped White Space' };
  if (status === 'needs_assessment') return { bg: '#f1f5f9', fg: '#475569', label: 'Needs Assessment' };
  return { bg: '#f8fafc', fg: '#64748b', label: 'Not Applicable' };
}

function openAnalysisDrawer(agencyId: string, role: string, analysis: ClientWhitespaceAnalysis, canSeeCommercials: boolean) {
  const brands: OfferingBrand[] = ['O+', 'Reddify', 'SCRUB', 'Zedofy'];
  openModal(
    () =>
      modalShell(
        `White-Space Analysis · ${analysis.clientName}`,
        html`
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px">
            ${badge(analysis.industry || 'Digital', 'gray')}
            ${badge(`Analysis v${analysis.analysisVersion || 1} · KB v${analysis.knowledgeBaseVersion || 1}`, 'blue')}
            ${analysis.cached ? badge('Cached Result (Zero Duplicate AI Cost)', 'green') : badge('Fresh Scan', 'blue')}
            <span class="muted small">Analyzed: ${analysis.analyzedAt.slice(0, 16).replace('T', ' ')} UTC</span>
            ${analysis.telemetry && canSeeCommercials
              ? html`<span class="muted small">· Model: ${analysis.telemetry.modelUsed} · Tokens: ${analysis.telemetry.inputTokens}+${analysis.telemetry.outputTokens} · ${analysis.telemetry.processingTimeMs}ms</span>`
              : ''}
          </div>
          ${analysis.executiveSummary
            ? html`<p class="small" style="margin:0 0 12px;padding:10px 12px;background:#F7F7F8;border-left:3px solid #E60000;border-radius:6px">${analysis.executiveSummary}</p>`
            : ''}

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-bottom:14px">
            <div style="padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--bg,#F7F7F8)">
              <strong class="small">Evidence Sources Reviewed</strong>
              <ul class="small" style="margin:6px 0 0 16px">${analysis.evidenceSourcesUsed.map((s) => html`<li>${s}</li>`)}</ul>
            </div>
            <div style="padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--bg,#F7F7F8)">
              <strong class="small">Evidence Gaps &amp; Required Diagnostics</strong>
              ${analysis.evidenceGaps.length
                ? html`<ul class="small" style="margin:6px 0 0 16px">${analysis.evidenceGaps.map((g) => html`<li>${g}</li>`)}</ul>`
                : html`<p class="small muted" style="margin:6px 0 0">Primary contract, delivery &amp; analytics sources verified.</p>`}
            </div>
          </div>

          <h4 style="margin:12px 0 6px">Group Service Coverage Heatmap (O+ · Reddify · SCRUB · Zedofy)</h4>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:14px">
            ${brands.map((b) => {
              const cells = analysis.coverageHeatmap.filter((c) => c.parentBrand === b);
              return html`<div style="border:1px solid var(--border);border-radius:8px;padding:8px">
                <strong class="small" style="display:block;margin-bottom:6px">${b}</strong>
                ${cells.length
                  ? cells.map((cell) => {
                      const st = renderCoverageCellColor(cell.status);
                      return html`<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 6px;margin-bottom:4px;border-radius:6px;background:${st.bg};color:${st.fg};font-size:0.74rem" title="${cell.reason}">
                        <span style="font-weight:600">${cell.offeringName}</span>
                        <span>${st.label}</span>
                      </div>`;
                    })
                  : html`<p class="muted small">No active ${b} offerings configured.</p>`}
              </div>`;
            })}
          </div>

          <h4 style="margin:12px 0 6px">Scored Growth Opportunities (Impact 35% · Alignment 30% · Evidence 20% · Feasibility 15%)</h4>
          ${analysis.opportunities.length
            ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Opportunity</th><th>Brand</th><th>Gap &amp; Evidence</th><th>Weighted Score &amp; Quadrant</th>${canSeeCommercials ? html`<th style="text-align:right">Est. Potential</th>` : ''}</tr></thead><tbody>
              ${analysis.opportunities.map((o: ScoredGrowthOpportunity) => html`<tr>
                <td><div class="strong">${o.opportunityName}</div><div class="muted small">${o.recommendedNextAction}</div></td>
                <td>${badge(o.parentBrand, 'gray')}</td>
                <td class="small"><div>${o.identifiedGap}</div><div class="muted">${o.supportingEvidence}</div>${o.evidenceGap ? html`<div style="color:#b45309">Assessment: ${o.recommendedAssessment}</div>` : ''}</td>
                <td class="small">
                  <div>${badge(o.score.weightedTotal != null ? `${o.score.weightedTotal}/100 · ${o.priority}` : o.priority, o.priority === 'High Priority' ? 'red' : o.priority === 'Medium Priority' ? 'amber' : 'gray')}</div>
                  <div class="muted">${o.quadrant} (I:${o.score.impactScore} A:${o.score.alignmentScore} E:${o.score.evidenceScore} F:${o.score.feasibilityScore})</div>
                </td>
                ${canSeeCommercials ? html`<td style="text-align:right">${o.approvedMonthlyPotentialInr != null ? `₹${o.approvedMonthlyPotentialInr.toLocaleString('en-IN')}/mo` : 'Commercial assessment required'}</td>` : ''}
              </tr>`)}
            </tbody></table></div>`
            : html`<p class="muted small">No untapped opportunities qualified without additional diagnostic evidence.</p>`}
        `,
        html`
          <button class="btn btn-sm" type="button" data-act="gi.scan" data-client="${analysis.clientId}" data-agency="${agencyId}" data-role="${role}" data-force="1">Regenerate Analysis</button>
          <button class="btn btn-sm btn-primary" type="button" data-act="gi.openReportModal" data-client="${analysis.clientId}" data-agency="${agencyId}" data-role="${role}">Preview &amp; Download 5-Page PDF</button>
          <button class="btn btn-sm" type="button" data-act="modal.close">Close</button>
        `,
      ),
    'xl',
  );
}

function openReportModal(
  agencyId: string,
  role: string,
  clientId: string,
  clientName: string,
  audience: 'internal' | 'client' = 'internal',
  forceOnOpen = false,
  targetReportId = '',
) {
  const st = growthUiState(agencyId, role);
  const canShare = ['agency_admin', 'account_manager'].includes(role);
  st.previewPdf = null;
  st.reportError = '';
  st.reportStatus = targetReportId ? 'Retrieving stored report…' : 'Preparing report & rendering 5-page PDF…';

  const renderReportDialog = (currentAud: 'internal' | 'client') => {
    const preview = st.previewPdf;
    const priorReports = (st.data?.reports || []).filter((r) => r.clientId === clientId);
    openModal(
      () =>
        modalShell(
          `5-Page 16:9 Growth Intelligence PDF · ${clientName}`,
          html`
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
              <div class="page-actions">
                ${role !== 'client'
                  ? html`<button class="btn btn-sm ${currentAud === 'internal' ? 'btn-primary' : ''}" type="button" data-act="gi.switchReportAudience" data-aud="internal" data-client="${clientId}" data-cname="${clientName}" data-agency="${agencyId}" data-role="${role}">Internal Growth Intelligence Report</button>`
                  : ''}
                <button class="btn btn-sm ${currentAud === 'client' ? 'btn-primary' : ''}" type="button" data-act="gi.switchReportAudience" data-aud="client" data-client="${clientId}" data-cname="${clientName}" data-agency="${agencyId}" data-role="${role}">Client Growth Opportunity Report</button>
              </div>
              <div class="page-actions">
                <button class="btn btn-sm" type="button" data-act="gi.regenReport" data-aud="${currentAud}" data-client="${clientId}" data-cname="${clientName}" data-agency="${agencyId}" data-role="${role}">Regenerate PDF</button>
                ${preview
                  ? html`<button class="btn btn-sm btn-primary" type="button" data-act="gi.downloadLoadedPdf" data-agency="${agencyId}" data-role="${role}">Download PDF (${preview.filename})</button>`
                  : ''}
                ${preview?.meta?.id && currentAud === 'client' && canShare
                  ? html`<button class="btn btn-sm" type="button" data-act="gi.shareReportWithClient" data-report-id="${preview.meta.id}" data-agency="${agencyId}" data-role="${role}">${preview.meta.clientApproved ? 'Shared with Client ✓' : 'Share Approved Report with Client'}</button>`
                  : ''}
              </div>
            </div>
            ${st.reportStatus ? html`<div class="small muted" style="margin-bottom:8px">Status: <strong>${st.reportStatus}</strong></div>` : ''}
            ${st.reportError
              ? html`<div class="alert alert-error" style="margin-bottom:10px">
                  <div><strong>Generation failed:</strong> ${st.reportError}</div>
                  <div style="margin-top:8px"><button class="btn btn-sm btn-primary" type="button" data-act="gi.regenReport" data-aud="${currentAud}" data-client="${clientId}" data-cname="${clientName}" data-agency="${agencyId}" data-role="${role}">Retry Generation</button></div>
                </div>`
              : preview
                ? html`<div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#101010">
                    <iframe title="Growth Report Preview" src="data:application/pdf;base64,${preview.base64}" style="width:100%;height:420px;border:none"></iframe>
                  </div>`
                : html`<div style="padding:28px;border:1px dashed var(--border);border-radius:8px;text-align:center"><p class="muted small" style="margin:0">${st.reportStatus || 'Rendering 5-page presentation preview…'}</p></div>`}
            ${priorReports.length
              ? html`<h5 style="margin:12px 0 6px">Previous Report Versions (${priorReports.length})</h5>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Version &amp; Edition</th><th>Generated On</th><th>Client Visibility</th><th>Action</th></tr></thead><tbody>
                  ${priorReports.slice(0, 6).map((r) => html`<tr>
                    <td class="small"><strong>v${r.version}</strong> · ${r.audience === 'client' ? 'Client Edition' : 'Internal Edition'} (${r.filename})</td>
                    <td class="small muted">${r.generatedAt.slice(0, 16).replace('T', ' ')}</td>
                    <td>${r.clientApproved ? badge('Approved & Visible to Client', 'green') : badge(r.audience === 'client' ? 'Pending Approval' : 'Internal Only', 'gray')}</td>
                    <td><div class="page-actions" style="gap:4px">
                      <button class="btn btn-sm" type="button" data-act="gi.previewSavedReport" data-report-id="${r.id}" data-aud="${r.audience}" data-agency="${agencyId}" data-role="${role}" data-client="${clientId}" data-cname="${clientName}">Preview</button>
                      <button class="btn btn-sm" type="button" data-act="gi.downloadSavedReport" data-report-id="${r.id}" data-agency="${agencyId}" data-role="${role}" data-client="${clientId}">Download</button>
                      ${r.audience === 'client' && canShare && !r.clientApproved
                        ? html`<button class="btn btn-sm" type="button" data-act="gi.shareReportWithClient" data-report-id="${r.id}" data-agency="${agencyId}" data-role="${role}">Approve &amp; Share</button>`
                        : ''}
                    </div></td>
                  </tr>`)}
                </tbody></table></div>`
              : ''}
          `,
          html`<button class="btn btn-sm" type="button" data-act="modal.close">Close</button>`,
        ),
      'xl',
    );
  };

  const loadPreview = async (aud: 'internal' | 'client', force = false, rId = '') => {
    st.reportError = '';
    st.reportStatus = rId ? 'Retrieving stored report & validating PDF binary…' : 'Retrieving saved analysis, rendering PDF & saving document…';
    renderReportDialog(aud);
    try {
      const res = await apiJson('/api/growth/report', 'POST', {
        agencyId,
        clientId,
        role,
        audience: aud,
        action: rId ? 'download' : 'generate',
        reportId: rId,
        forceRegenerate: force,
      });
      if (!res?.base64) {
        throw new Error('Server returned an empty PDF payload.');
      }
      st.previewPdf = { filename: res.filename, base64: res.base64, meta: res.meta };
      st.reportStatus = res.reused
        ? 'Report ready (reused saved PDF · zero AI cost)'
        : res.repairedPdf
          ? 'Report ready (rebuilt PDF cleanly from saved analysis)'
          : 'Report ready (saved to Document Centre)';
      if (st.data && res.meta && !st.data.reports.some((x) => x.id === res.meta.id)) {
        st.data.reports = [res.meta, ...st.data.reports];
      }
      triggerGrowthLoadIfNeeded(agencyId, role, '', true);
      renderReportDialog(aud);
    } catch (err) {
      st.reportError = err instanceof Error ? err.message : 'Unable to generate Growth Intelligence PDF.';
      st.reportStatus = 'Generation failed';
      toast(st.reportError, 'error');
      renderReportDialog(aud);
    }
  };

  renderReportDialog(audience);
  void loadPreview(audience, forceOnOpen, targetReportId);
}

export const growthActions: Record<string, (el: HTMLElement) => void> = {
  'gi.refresh': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    triggerGrowthLoadIfNeeded(a, r, '', true);
  },
  'gi.subTab': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const sub = (el.dataset.sub || 'overview') as 'overview' | 'pipeline' | 'catalogue' | 'knowledge';
    growthUiState(a, r).subTab = sub;
    rerender();
  },
  'gi.filter': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const fieldName = el.dataset.field as keyof GrowthUiState['filters'];
    const val = (el as HTMLSelectElement).value || '';
    const st = growthUiState(a, r);
    (st.filters as any)[fieldName] = val;
    rerender();
  },
  'gi.scan': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const clientId = el.dataset.client || '';
    const force = el.dataset.force === '1';
    const st = growthUiState(a, r);
    st.scanning = true;
    rerender();
    toast(clientId ? 'Scanning client data against O+, Zedofy & SCRUB catalogue…' : 'Scanning portfolio white-space gaps…', 'info');
    try {
      const res = await apiJson('/api/growth/detect-whitespace', 'POST', {
        agencyId: a,
        clientId: clientId || undefined,
        forceRegenerate: force,
      });
      st.scanning = false;
      triggerGrowthLoadIfNeeded(a, r, '', true);
      toast(
        res.analysis?.cached
          ? 'Loaded cached evidence-matched analysis (no duplicate AI cost).'
          : `Completed scan: ${(res.opportunities || []).length} opportunity(ies) evaluated.`,
        'success',
      );
      if (clientId && res.analysis) {
        openAnalysisDrawer(a, r, res.analysis, st.data?.canSeeCommercials ?? true);
      }
    } catch (err) {
      st.scanning = false;
      rerender();
      throw err;
    }
  },
  'gi.viewAnalysis': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const clientId = el.dataset.client || '';
    const st = growthUiState(a, r);
    const analysis = st.data?.analyses.find((x) => x.clientId === clientId);
    if (!analysis) throw new AppError('Run "Scan White Space Opportunity" for this client first.');
    openAnalysisDrawer(a, r, analysis, st.data?.canSeeCommercials ?? true);
  },
  'gi.openReportModal': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const clientId = el.dataset.client || '';
    const st = growthUiState(a, r);
    const cl = st.data?.clients.find((c) => c.id === clientId);
    openReportModal(a, r, clientId, cl?.name || 'Client', r === 'client' ? 'client' : 'internal');
  },
  'gi.switchReportAudience': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const clientId = el.dataset.client || '';
    const cname = el.dataset.cname || 'Client';
    const aud = (el.dataset.aud || 'internal') as 'internal' | 'client';
    openReportModal(a, r, clientId, cname, aud);
  },
  'gi.regenReport': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const clientId = el.dataset.client || '';
    const cname = el.dataset.cname || 'Client';
    const aud = (el.dataset.aud || 'internal') as 'internal' | 'client';
    openReportModal(a, r, clientId, cname, aud, true);
  },
  'gi.previewSavedReport': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const clientId = el.dataset.client || '';
    const cname = el.dataset.cname || 'Client';
    const aud = (el.dataset.aud || 'internal') as 'internal' | 'client';
    const reportId = el.dataset.reportId || '';
    openReportModal(a, r, clientId, cname, aud, false, reportId);
  },
  'gi.downloadLoadedPdf': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const st = a ? growthUiState(a, r) : null;
    if (st?.previewPdf?.base64) {
      triggerPdfDownload(st.previewPdf.filename, st.previewPdf.base64);
      toast(`Downloaded ${st.previewPdf.filename}`, 'success');
      return;
    }
    const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Growth Report Preview"]');
    const src = frame?.getAttribute('src') || '';
    if (src.startsWith('data:application/pdf;base64,')) {
      const btnText = document.querySelector('[data-act="gi.downloadLoadedPdf"]')?.textContent || '';
      const fname = btnText.replace(/^Download PDF \((.*)\)$/, '$1') || 'Growth_Intelligence_Report.pdf';
      triggerPdfDownload(fname, src.split(',')[1]);
      toast(`Downloaded ${fname}`, 'success');
      return;
    }
    toast('Report PDF is still loading or failed to render. Click Retry Generation.', 'error');
  },
  'gi.resolveConflict': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const conflictId = el.dataset.conflictId || '';
    const resolution = el.dataset.resolution || 'resolved_kept_existing';
    await apiJson('/api/knowledge-base', 'POST', {
      agencyId: a,
      role: r,
      action: 'resolve_conflict',
      conflictId,
      resolution,
    });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    toast('Knowledge Base conflict status updated.', 'success');
  },
  'gi.downloadSavedReport': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const reportId = el.dataset.reportId || '';
    const clientId = el.dataset.client || '';
    const res = await apiJson('/api/growth/report', 'POST', { agencyId: a, role: r, clientId, reportId, action: 'download' });
    triggerPdfDownload(res.filename, res.base64);
    toast(`Downloaded ${res.filename}`, 'success');
  },
  'gi.shareReportWithClient': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const reportId = el.dataset.reportId || '';
    await apiJson('/api/growth/report', 'POST', { agencyId: a, role: r, reportId, action: 'share_client' });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    invalidateClientBundle(a);
    toast('Approved Client Growth Opportunity Report published to Client Workspace.', 'success');
    closeModal();
  },
  'gi.downloadClientReport': async (el) => {
    const a = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const reportId = el.dataset.reportId || '';
    const res = await apiJson('/api/growth/report', 'POST', {
      agencyId: a,
      clientId,
      role: 'client',
      audience: 'client',
      reportId,
      action: 'download',
    });
    triggerPdfDownload(res.filename, res.base64);
    toast(`Downloaded ${res.filename}`, 'success');
  },
  'gi.openFollowUp': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const st = growthUiState(a, r);
    const clientId = el.dataset.client || '';
    const oppId = el.dataset.oppId || '';
    const opp =
      st.data?.opportunities.find((o) => o.id === oppId) ||
      st.data?.opportunities.find((o) => o.clientId === clientId) ||
      null;
    if (!opp) {
      throw new AppError('Scan White Space Opportunity first so an identified opportunity exists to assign a follow-up.');
    }
    const owners = st.data?.owners || [];
    openModal(
      () =>
        modalShell(
          `Manage Opportunity & Follow-Up · ${opp.clientName}`,
          html`<form id="gi-followup-form" data-submit="gi.saveFollowUp" data-agency="${a}" data-role="${r}" data-opp-id="${opp.id}">
            <p class="small" style="margin-top:0"><strong>${opp.opportunityName}</strong> (${opp.parentBrand} · ${opp.priority})</p>
            <div class="grid-2">
              <label class="field"><span>Opportunity Stage</span>
                <select name="stage">${OPPORTUNITY_STAGES.map((s: OpportunityStage) => html`<option value="${s}" ${opp.stage === s ? 'selected' : ''}>${s}</option>`)}</select>
              </label>
              <label class="field"><span>Assign AM / BD Owner</span>
                <select name="ownerUserId">
                  <option value="">Select owner…</option>
                  ${owners.map((o) => html`<option value="${o.user_id}" ${opp.ownerUserId === o.user_id ? 'selected' : ''}>${o.full_name} (${o.department || o.designation || 'Team'})</option>`)}
                </select>
              </label>
            </div>
            <div class="grid-2">
              ${field({ label: 'Follow-Up Deadline', name: 'deadline', type: 'date', value: opp.deadline || '' })}
              ${field({ label: 'Follow-Up Action Title (creates workflow task)', name: 'followUpAction', value: opp.followUpAction || opp.recommendedNextAction })}
            </div>
            <label class="field"><span>Internal Notes</span><textarea name="internalNotes" rows="2">${opp.internalNotes || ''}</textarea></label>
            <label class="field"><span>Add Commercial / Client Discussion Note</span><input name="discussionNote" type="text" placeholder="e.g., Client asked for 90-day pilot proposal by Friday" /></label>
            ${opp.commercialDiscussionLog?.length
              ? html`<div class="small muted" style="margin-top:8px"><strong>Discussion History:</strong>${opp.commercialDiscussionLog.slice(-3).map((d) => html`<div>• ${d.at.slice(0, 10)} (${d.by}): ${d.note}</div>`)}</div>`
              : ''}
            ${formError()}
          </form>`,
          html`<button class="btn btn-sm" type="button" data-act="modal.close">Cancel</button>
            <button class="btn btn-sm btn-primary" type="submit" form="gi-followup-form">Save &amp; Create Follow-Up Task</button>`,
        ),
      'md',
    );
  },
  'gi.openConvert': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const oppId = el.dataset.oppId || '';
    const st = growthUiState(a, r);
    const opp = st.data?.opportunities.find((o) => o.id === oppId);
    if (!opp) return;
    openModal(
      () =>
        modalShell(
          `Convert Approved Expansion · ${opp.clientName}`,
          html`<form id="gi-convert-form" data-submit="gi.confirmConvert" data-agency="${a}" data-role="${r}" data-opp-id="${opp.id}">
            <p class="small" style="margin-top:0">Confirm commercial sign-off to activate <strong>${opp.parentBrand} ${opp.recommendedService}</strong> for <strong>${opp.clientName}</strong>. This provisions the new service engagement, updates approved billing schedules for Finance &amp; Founder Reports, and notifies Operations.</p>
            ${field({
              label: 'Approved Monthly Retainer Increment (₹ before tax)',
              name: 'approvedMonthlyInr',
              type: 'number',
              required: true,
              value: String(opp.approvedMonthlyPotentialInr ?? ''),
            })}
            <label class="small" style="display:flex;align-items:center;gap:8px;margin-top:8px">
              <input type="checkbox" name="confirmConversion" value="yes" required /> I confirm this expansion scope &amp; commercial pricing are approved by the client/agency lead.
            </label>
            ${formError()}
          </form>`,
          html`<button class="btn btn-sm" type="button" data-act="modal.close">Cancel</button>
            <button class="btn btn-sm btn-primary" type="submit" form="gi-convert-form">Confirm &amp; Activate Service</button>`,
        ),
      'sm',
    );
  },
  'gi.openCatalogueModal': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const entryId = el.dataset.entryId || '';
    const defaultBrand = (el.dataset.defaultBrand || 'Zedofy') as OfferingBrand;
    const st = growthUiState(a, r);
    const existing = st.data?.serviceCatalogue.find((c) => c.id === entryId);
    openModal(
      () =>
        modalShell(
          existing ? `Edit Offering · ${existing.offeringName}` : 'Add Approved Service Offering',
          html`<form id="gi-cat-form" data-submit="gi.saveCatalogue" data-agency="${a}" data-role="${r}" data-entry-id="${existing?.id || ''}">
            <div class="grid-2">
              <label class="field"><span>Parent Brand</span>
                <select name="parentBrand">
                  ${(['Zedofy', 'O+', 'Reddify', 'SCRUB'] as OfferingBrand[]).map((b) => html`<option value="${b}" ${(existing?.parentBrand || defaultBrand) === b ? 'selected' : ''}>${b}</option>`)}
                </select>
              </label>
              ${field({ label: 'Offering Name', name: 'offeringName', required: true, value: existing?.offeringName || '' })}
            </div>
            <div class="grid-2">
              ${field({ label: 'Category', name: 'category', value: existing?.category || 'Growth Solutions' })}
              ${field({ label: 'Approved Monthly Price (₹, blank = assessment req.)', name: 'approvedMonthlyPriceInr', type: 'number', value: existing?.approvedMonthlyPriceInr != null ? String(existing.approvedMonthlyPriceInr) : '' })}
            </div>
            <label class="field"><span>Service Description</span><textarea name="description" rows="2">${existing?.description || ''}</textarea></label>
            <div class="grid-2">
              ${field({ label: 'Applicable Industries (comma separated)', name: 'applicableIndustries', value: existing?.applicableIndustries.join(', ') || 'All' })}
              ${field({ label: 'Identification Signals (comma separated)', name: 'identificationSignals', value: existing?.identificationSignals.join(', ') || '' })}
            </div>
            <div class="grid-2">
              ${field({ label: 'Business Challenges Solved', name: 'businessChallenges', value: existing?.businessChallenges.join(', ') || '' })}
              ${field({ label: 'Expected Business Outcomes', name: 'expectedOutcomes', value: existing?.expectedOutcomes.join(', ') || '' })}
            </div>
            ${field({ label: 'Required Client Inputs', name: 'requiredInputs', value: existing?.requiredInputs.join(', ') || '' })}
            ${formError()}
          </form>`,
          html`<button class="btn btn-sm" type="button" data-act="modal.close">Cancel</button>
            <button class="btn btn-sm btn-primary" type="submit" form="gi-cat-form">Save Catalogue Entry</button>`,
        ),
      'lg',
    );
  },
  'gi.toggleCatalogue': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    await apiJson('/api/growth/catalogue', 'POST', {
      agencyId: a,
      role: r,
      action: 'toggle',
      entry: { id: el.dataset.entryId, parentBrand: el.dataset.brand, offeringName: el.dataset.name },
    });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    toast('Updated service catalogue status.', 'success');
  },
};

export const growthSubmits: Record<string, (el: HTMLElement) => void> = {
  'gi.saveFollowUp': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    const oppId = form.dataset.oppId || '';
    const st = growthUiState(a, r);
    const owner = st.data?.owners.find((o) => o.user_id === v.ownerUserId);
    await apiJson('/api/growth/opportunity', 'POST', {
      agencyId: a,
      role: r,
      opportunityId: oppId,
      action: v.followUpAction ? 'create_action' : 'update_stage',
      stage: v.stage,
      ownerUserId: v.ownerUserId,
      ownerName: owner?.full_name || '',
      deadline: v.deadline,
      followUpAction: v.followUpAction,
      internalNotes: v.internalNotes,
      discussionNote: v.discussionNote,
      createTask: Boolean(v.followUpAction),
    });
    invalidateClientBundle(a);
    triggerGrowthLoadIfNeeded(a, r, '', true);
    closeModal();
    toast('Opportunity follow-up & stage saved.', 'success');
  },
  'gi.confirmConvert': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    const oppId = form.dataset.oppId || '';
    await apiJson('/api/growth/opportunity', 'POST', {
      agencyId: a,
      role: r,
      opportunityId: oppId,
      action: 'convert',
      approvedMonthlyInr: Number(v.approvedMonthlyInr || 0),
      confirmConversion: v.confirmConversion === 'yes',
    });
    invalidateClientBundle(a);
    triggerGrowthLoadIfNeeded(a, r, '', true);
    closeModal();
    toast('Approved expansion converted — Operations, Finance & Founder Reports updated.', 'success');
  },
  'gi.saveCatalogue': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    await apiJson('/api/growth/catalogue', 'POST', {
      agencyId: a,
      role: r,
      action: 'save',
      entry: {
        id: form.dataset.entryId || undefined,
        parentBrand: v.parentBrand,
        offeringName: v.offeringName,
        category: v.category,
        description: v.description,
        applicableIndustries: v.applicableIndustries,
        identificationSignals: v.identificationSignals,
        businessChallenges: v.businessChallenges,
        expectedOutcomes: v.expectedOutcomes,
        requiredInputs: v.requiredInputs,
        approvedMonthlyPriceInr: v.approvedMonthlyPriceInr === '' ? null : Number(v.approvedMonthlyPriceInr),
        active: true,
      },
    });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    closeModal();
    toast('Service catalogue entry saved.', 'success');
  },
  'gi.saveKb': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    await apiJson('/api/knowledge-base', 'POST', {
      agencyId: a,
      role: r,
      action: 'save',
      patch: {
        corePhilosophy: v.corePhilosophy,
        businessOverview: v.businessOverview,
        aiInstructions: v.aiInstructions,
        changeSummary: v.changeSummary || 'Admin updated Central Business Knowledge Base.',
      },
    });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    toast('Central Business Knowledge Base saved (new version published).', 'success');
  },
  'gi.uploadKbDoc': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    const fileInput = form.querySelector<HTMLInputElement>('input[name="kbFile"]');
    const file = fileInput?.files?.[0];
    if (!file) throw new Error('Select a PDF, DOCX, TXT, or Markdown file to index.');
    if (file.size > 4 * 1024 * 1024) throw new Error('File must be smaller than 4 MB.');
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Could not read uploaded file.'));
      reader.readAsDataURL(file);
    });
    const out = await apiJson('/api/knowledge-base/upload', 'POST', {
      agencyId: a,
      role: r,
      filename: file.name,
      fileBase64: base64,
    });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    const conflicts = Array.isArray(out.conflictsDetected) ? out.conflictsDetected.length : 0;
    toast(
      conflicts
        ? `Indexed ${file.name}. ${conflicts} classification conflict(s) flagged for Admin review.`
        : `Indexed ${file.name} into Central Business Knowledge Base.`,
      conflicts ? 'info' : 'success',
    );
  },
  'gi.addCaseStudy': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    await apiJson('/api/knowledge-base', 'POST', {
      agencyId: a,
      role: r,
      action: 'add_case_study',
      caseStudy: {
        brand: v.brand,
        industry: v.industry,
        title: v.title,
        challenge: v.challenge,
        verifiedOutcome: v.verifiedOutcome,
      },
    });
    triggerGrowthLoadIfNeeded(a, r, '', true);
    toast('Verified case study added to Knowledge Base.', 'success');
  },
};
