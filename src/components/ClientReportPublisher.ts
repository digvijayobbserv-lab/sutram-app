import { closeModal, formValues, modalShell, openModal, rerender, toast, viewState } from '../app/core.ts';
import { html } from '../ui/html.ts';
import { badge, card, empty, formError } from '../ui/components.ts';
import { AppError } from '../data/store.ts';
import { currentSession } from '../data/authClient.ts';
import { invalidateClientBundle } from '../data/workspaceBundle.ts';

export interface ClientReportItem {
  id: string;
  reportName: string;
  clientId: string;
  clientName: string;
  projectId: string;
  projectName: string;
  reportingPeriod: string;
  periodFrom: string;
  periodTo: string;
  reportType: 'Weekly' | 'Monthly' | 'Custom';
  createdBy: string;
  status: 'Draft' | 'Published' | 'Failed';
  publishedAt?: string | null;
  publishedBy?: string | null;
  version: number;
  filename: string;
  hasValidPdf: boolean;
  errorMessage?: string | null;
  insights?: Record<string, string[]> | null;
  additionalNotes?: string;
}

interface ClientReportUiState {
  loading: boolean;
  loadedKey: string;
  statusText: string;
  statusTone: 'info' | 'success' | 'error' | '';
  reports: ClientReportItem[];
  activeDraft: (ClientReportItem & { base64?: string }) | null;
  editedInsights?: Record<string, string[]> | null;
  selectedClientId: string;
  selectedProjectId: string;
  reportType: 'Weekly' | 'Monthly' | 'Custom';
  fromDate: string;
  toDate: string;
  additionalInsights: string;
}

function defaultPeriodFor(type: 'Weekly' | 'Monthly' | 'Custom'): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (type === 'Weekly') {
    const from = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
    return { from, to };
  }
  return { from: `${to.slice(0, 7)}-01`, to };
}

export function clientReportUiState(agencyId: string, role: string): ClientReportUiState {
  const def = defaultPeriodFor('Monthly');
  return viewState<ClientReportUiState>(`creport:ui:${agencyId}:${role}`, {
    loading: false,
    loadedKey: '',
    statusText: '',
    statusTone: '',
    reports: [],
    activeDraft: null,
    editedInsights: null,
    selectedClientId: '',
    selectedProjectId: '',
    reportType: 'Monthly',
    fromDate: def.from,
    toDate: def.to,
    additionalInsights: '',
  });
}

async function crApi<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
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
  if (!res.ok) throw new AppError(data.error || 'Client Report operation failed.');
  return data as T;
}

export function triggerClientReportsLoad(agencyId: string, role: string, clientId = '', force = false): void {
  if (!agencyId) return;
  const st = clientReportUiState(agencyId, role);
  const key = `${agencyId}:${role}:${clientId}`;
  if (!force && (st.loadedKey === key || st.loading)) return;
  st.loading = true;
  st.loadedKey = key;
  void crApi<{ reports: ClientReportItem[] }>(
    `/api/reports/client/list?agencyId=${encodeURIComponent(agencyId)}&role=${encodeURIComponent(role)}${clientId ? `&clientId=${encodeURIComponent(clientId)}` : ''}`,
  )
    .then((res) => {
      st.reports = Array.isArray(res.reports) ? res.reports : [];
      st.loading = false;
      rerender();
    })
    .catch(() => {
      st.loading = false;
      rerender();
    });
}

function downloadBase64Pdf(filename: string, base64: string): void {
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bin], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'Client_Performance_Report.pdf';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function openPdfPreviewDialog(opts: {
  title: string;
  filename: string;
  base64: string;
  canPublish?: boolean;
  agencyId: string;
  role: string;
  reportId: string;
}) {
  openModal(
    () =>
      modalShell(
        `Preview Client Performance Report · ${opts.title}`,
        html`
          <div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#101010">
            <iframe title="Client Report PDF Preview" src="data:application/pdf;base64,${opts.base64}" style="width:100%;height:460px;border:none"></iframe>
          </div>
          <p class="muted small" style="margin:8px 0 0">5-page 16:9 vector presentation PDF (${opts.filename}) with clickable evidence links.</p>
        `,
        html`
          <button class="btn btn-sm" type="button" data-act="creport.downloadActive" data-filename="${opts.filename}" data-agency="${opts.agencyId}" data-role="${opts.role}" data-id="${opts.reportId}">Download PDF</button>
          ${opts.canPublish
            ? html`<button class="btn btn-sm btn-primary" type="button" data-act="creport.publish" data-agency="${opts.agencyId}" data-role="${opts.role}" data-id="${opts.reportId}">Publish to Client</button>`
            : ''}
          <button class="btn btn-sm" type="button" data-act="modal.close">Close</button>
        `,
      ),
    'xl',
  );
}

export function renderPublishClientReportSection(opts: {
  agencyId: string;
  role?: string;
  clients: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; client_id: string; name: string; status?: string }>;
  scopedClientId?: string;
}) {
  const role = opts.role || 'account_manager';
  const st = clientReportUiState(opts.agencyId, role);
  triggerClientReportsLoad(opts.agencyId, role, opts.scopedClientId || '');

  const effectiveClientId = st.selectedClientId || opts.scopedClientId || opts.clients[0]?.id || '';
  const clientProjs = opts.projects.filter((p) => p.client_id === effectiveClientId && (!p.status || p.status === 'active'));
  const activeDraft = st.activeDraft;

  return html`
    ${card(
      'Publish Client Report · 5-Page 16:9 Executive PDF',
      html`
        <form data-submit="creport.generate" data-agency="${opts.agencyId}" data-role="${role}">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:10px">
            <label class="small">Client
              <select name="clientId" required data-change="creport.pickClient" data-agency="${opts.agencyId}" data-role="${role}">
                ${opts.clients.length
                  ? opts.clients.map((c) => html`<option value="${c.id}" ${effectiveClientId === c.id ? 'selected' : ''}>${c.name}</option>`)
                  : html`<option value="">No active clients</option>`}
              </select>
            </label>
            <label class="small">Project / Service
              <select name="projectId">
                <option value="">All Active Services (${clientProjs.length})</option>
                ${clientProjs.map((p) => html`<option value="${p.id}" ${st.selectedProjectId === p.id ? 'selected' : ''}>${p.name}</option>`)}
              </select>
            </label>
            <label class="small">Report Type
              <select name="reportType" data-change="creport.pickType" data-agency="${opts.agencyId}" data-role="${role}">
                ${(['Monthly', 'Weekly', 'Custom'] as const).map((rt) => html`<option value="${rt}" ${st.reportType === rt ? 'selected' : ''}>${rt}</option>`)}
              </select>
            </label>
            <label class="small">From Date<input type="date" name="fromDate" required value="${st.fromDate}" /></label>
            <label class="small">Through Date<input type="date" name="toDate" required value="${st.toDate}" /></label>
          </div>
          <label class="small" style="display:block;margin-bottom:10px">Additional Insights / Account Notes (optional)
            <textarea name="additionalInsights" rows="2" placeholder="Highlight key wins, campaign milestones, or next-month focus...">${st.additionalInsights}</textarea>
          </label>
          <div class="page-actions" style="flex-wrap:wrap;gap:8px;align-items:center">
            <button class="btn btn-primary btn-sm" type="submit" ${opts.clients.length ? '' : 'disabled'}>Generate Report</button>
            ${st.statusText
              ? badge(
                  st.statusText,
                  st.statusTone === 'success' ? 'green' : st.statusTone === 'error' ? 'red' : 'blue',
                )
              : ''}
            ${st.statusTone === 'error'
              ? html`<button class="btn btn-sm" type="submit">Retry</button>`
              : ''}
          </div>
        </form>

        ${activeDraft
          ? html`<div style="margin-top:14px;padding:12px 14px;border:1px solid var(--border);border-left:4px solid #E60000;border-radius:8px;background:var(--bg,#F7F7F8)">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
                <div>
                  <div class="strong small">${activeDraft.reportName}</div>
                  <div class="muted small">${activeDraft.clientName} · ${activeDraft.projectName} · Version v${activeDraft.version} · Status: ${badge(activeDraft.status, activeDraft.status === 'Published' ? 'green' : 'amber')}</div>
                </div>
                <div class="page-actions" style="flex-wrap:wrap;gap:6px">
                  <button class="btn btn-sm" type="button" data-act="creport.preview" data-id="${activeDraft.id}" data-agency="${opts.agencyId}" data-role="${role}">Preview Report</button>
                  <button class="btn btn-sm" type="button" data-act="creport.download" data-id="${activeDraft.id}" data-agency="${opts.agencyId}" data-role="${role}">Download PDF</button>
                  <button class="btn btn-sm" type="button" data-act="creport.editInsights" data-id="${activeDraft.id}" data-agency="${opts.agencyId}" data-role="${role}">Edit Insights</button>
                  <button class="btn btn-sm" type="button" data-act="creport.regenerate" data-id="${activeDraft.id}" data-agency="${opts.agencyId}" data-role="${role}">Regenerate Report</button>
                  ${activeDraft.status !== 'Published'
                    ? html`<button class="btn btn-sm btn-primary" type="button" data-act="creport.publish" data-id="${activeDraft.id}" data-agency="${opts.agencyId}" data-role="${role}">Publish to Client</button>`
                    : badge('Published to Client Portal ✓', 'green')}
                </div>
              </div>
            </div>`
          : ''}
      `,
    )}

    ${card(
      `Report History (${st.reports.length})`,
      st.reports.length
        ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Report Name</th><th>Client</th><th>Reporting Period</th><th>Type</th><th>Created By</th><th>Status</th><th>Published Date</th><th>Ver.</th><th>Actions</th></tr></thead><tbody>
          ${st.reports.map((r) => html`<tr>
            <td class="strong small">${r.reportName}</td>
            <td class="small">${r.clientName}</td>
            <td class="small" style="white-space:nowrap">${r.reportingPeriod}</td>
            <td class="small">${r.reportType}</td>
            <td class="small">${r.createdBy || 'AM'}</td>
            <td>${badge(r.status, r.status === 'Published' ? 'green' : r.status === 'Failed' ? 'red' : 'amber')}${r.errorMessage ? html`<div class="muted" style="font-size:11px">${r.errorMessage}</div>` : ''}</td>
            <td class="small muted">${r.publishedAt ? r.publishedAt.slice(0, 10) : '—'}</td>
            <td class="small">v${r.version}</td>
            <td><div class="page-actions" style="flex-wrap:wrap;gap:4px">
              ${r.hasValidPdf
                ? html`<button class="btn btn-sm" type="button" data-act="creport.preview" data-id="${r.id}" data-agency="${opts.agencyId}" data-role="${role}">Preview</button>
                    <button class="btn btn-sm" type="button" data-act="creport.download" data-id="${r.id}" data-agency="${opts.agencyId}" data-role="${role}">Download</button>
                    ${r.status !== 'Published'
                      ? html`<button class="btn btn-sm btn-primary" type="button" data-act="creport.publish" data-id="${r.id}" data-agency="${opts.agencyId}" data-role="${role}">Publish</button>`
                      : ''}`
                : html`<button class="btn btn-sm" type="button" data-act="creport.retry" data-client="${r.clientId}" data-project="${r.projectId}" data-type="${r.reportType}" data-from="${r.periodFrom}" data-to="${r.periodTo}" data-agency="${opts.agencyId}" data-role="${role}">Retry</button>`}
            </div></td>
          </tr>`)}
        </tbody></table></div>`
        : empty('No client performance reports generated yet', 'Use "Generate Report" above to create a 5-page PDF for review and client publishing.'),
    )}
  `;
}

export const clientReportActions: Record<string, (el: HTMLElement) => void> = {
  'creport.pickClient': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const st = clientReportUiState(a, r);
    st.selectedClientId = (el as HTMLSelectElement).value || '';
    st.selectedProjectId = '';
    rerender();
  },
  'creport.pickType': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const st = clientReportUiState(a, r);
    const rt = ((el as HTMLSelectElement).value || 'Monthly') as 'Weekly' | 'Monthly' | 'Custom';
    st.reportType = rt;
    if (rt !== 'Custom') {
      const d = defaultPeriodFor(rt);
      st.fromDate = d.from;
      st.toDate = d.to;
    }
    rerender();
  },
  'creport.preview': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const id = el.dataset.id || '';
    const clientId = el.dataset.client || '';
    const st = clientReportUiState(a, r);
    let b64 = st.activeDraft?.id === id ? st.activeDraft.base64 : '';
    let fname = st.activeDraft?.id === id ? st.activeDraft.filename : '';
    let status = st.activeDraft?.id === id ? st.activeDraft.status : 'Draft';
    let title = st.activeDraft?.id === id ? st.activeDraft.reportName : 'Performance Report';
    if (!b64) {
      const res = await crApi('/api/reports/client/download', 'POST', { agencyId: a, clientId, reportId: id, role: r });
      b64 = res.base64;
      fname = res.filename;
      status = res.meta?.status || status;
      title = res.meta?.clientName || title;
    }
    openPdfPreviewDialog({
      title,
      filename: fname,
      base64: b64 || '',
      canPublish: r !== 'client' && status !== 'Published',
      agencyId: a,
      role: r,
      reportId: id,
    });
  },
  'creport.download': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const id = el.dataset.id || '';
    const clientId = el.dataset.client || '';
    const st = clientReportUiState(a, r);
    if (st.activeDraft?.id === id && st.activeDraft.base64) {
      downloadBase64Pdf(st.activeDraft.filename, st.activeDraft.base64);
      toast(`Downloaded ${st.activeDraft.filename}`, 'success');
      return;
    }
    const res = await crApi('/api/reports/client/download', 'POST', { agencyId: a, clientId, reportId: id, role: r });
    downloadBase64Pdf(res.filename, res.base64);
    toast(`Downloaded ${res.filename}`, 'success');
  },
  'creport.downloadActive': (el) => {
    const frame = document.querySelector('iframe[title="Client Report PDF Preview"]') as HTMLIFrameElement | null;
    const src = frame?.getAttribute('src') || '';
    const fname = el.dataset.filename || 'Client_Performance_Report.pdf';
    if (src.startsWith('data:application/pdf;base64,')) {
      downloadBase64Pdf(fname, src.split(',')[1]);
      toast(`Downloaded ${fname}`, 'success');
    }
  },
  'creport.editInsights': (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const id = el.dataset.id || '';
    const st = clientReportUiState(a, r);
    const rep = st.activeDraft?.id === id ? st.activeDraft : st.reports.find((x) => x.id === id);
    const ins = st.editedInsights || rep?.insights || {};
    openModal(
      () =>
        modalShell(
          'Edit Report Insights Before Publishing',
          html`<form id="creport-edit-insights" data-submit="creport.saveInsights" data-agency="${a}" data-role="${r}" data-id="${id}">
            <label class="field"><span>What Is Working Well (one point per line)</span><textarea name="workingWell" rows="3">${(ins.workingWell || []).join('\n')}</textarea></label>
            <label class="field"><span>Key Observations (one point per line)</span><textarea name="observations" rows="3">${(ins.observations || []).join('\n')}</textarea></label>
            <label class="field"><span>Areas Requiring Attention (one point per line)</span><textarea name="attentionAreas" rows="3">${(ins.attentionAreas || []).join('\n')}</textarea></label>
            <label class="field"><span>Client Growth Opportunities (one point per line)</span><textarea name="growthOpportunities" rows="2">${(ins.growthOpportunities || []).join('\n')}</textarea></label>
            <label class="field"><span>Upcoming Strategic Focus (one point per line)</span><textarea name="upcomingFocus" rows="2">${(ins.upcomingFocus || []).join('\n')}</textarea></label>
            <label class="field"><span>Account Manager Note</span><input name="additionalNotes" type="text" value="${rep?.additionalNotes || st.additionalInsights || ''}" /></label>
            ${formError()}
          </form>`,
          html`<button class="btn btn-sm" type="button" data-act="modal.close">Cancel</button>
            <button class="btn btn-sm btn-primary" type="submit" form="creport-edit-insights">Apply Insights to Draft</button>`,
        ),
      'lg',
    );
  },
  'creport.regenerate': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const st = clientReportUiState(a, r);
    const ref = st.activeDraft || st.reports.find((x) => x.id === el.dataset.id);
    if (!ref) return;
    await runGenerateClientReport(a, r, {
      clientId: ref.clientId,
      projectId: '',
      reportType: ref.reportType,
      fromDate: ref.periodFrom,
      toDate: ref.periodTo,
      additionalInsights: st.additionalInsights,
    });
  },
  'creport.retry': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    await runGenerateClientReport(a, r, {
      clientId: el.dataset.client || '',
      projectId: el.dataset.project || '',
      reportType: (el.dataset.type || 'Monthly') as 'Weekly' | 'Monthly' | 'Custom',
      fromDate: el.dataset.from || defaultPeriodFor('Monthly').from,
      toDate: el.dataset.to || defaultPeriodFor('Monthly').to,
      additionalInsights: '',
    });
  },
  'creport.publish': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'account_manager';
    const id = el.dataset.id || '';
    const st = clientReportUiState(a, r);
    st.statusText = 'Publishing report to Client Workspace…';
    st.statusTone = 'info';
    rerender();
    try {
      const res = await crApi('/api/reports/client/publish', 'POST', {
        agencyId: a,
        reportId: id,
        role: r,
        ...(st.editedInsights ? { editedInsights: st.editedInsights } : {}),
      });
      st.statusText = 'Report published successfully';
      st.statusTone = 'success';
      if (st.activeDraft?.id === id) {
        st.activeDraft = { ...st.activeDraft, status: 'Published', base64: res.base64 || st.activeDraft.base64 };
      }
      st.editedInsights = null;
      invalidateClientBundle(a);
      triggerClientReportsLoad(a, r, '', true);
      closeModal();
      toast('Report published successfully to Client Workspace!', 'success');
    } catch (err) {
      st.statusText = err instanceof Error ? err.message : 'Report publication failed — Retry';
      st.statusTone = 'error';
      rerender();
      throw err;
    }
  },
};

async function runGenerateClientReport(
  agencyId: string,
  role: string,
  input: { clientId: string; projectId: string; reportType: 'Weekly' | 'Monthly' | 'Custom'; fromDate: string; toDate: string; additionalInsights: string },
) {
  const st = clientReportUiState(agencyId, role);
  st.statusText = 'Generating report… Preparing 5-page 16:9 PDF…';
  st.statusTone = 'info';
  rerender();
  try {
    const res = await crApi('/api/reports/client/generate', 'POST', {
      agencyId,
      role,
      ...input,
    });
    st.statusText = 'Report ready for review';
    st.statusTone = 'success';
    st.activeDraft = { ...res.report, base64: res.base64 };
    st.editedInsights = null;
    invalidateClientBundle(agencyId);
    triggerClientReportsLoad(agencyId, role, '', true);
    toast(`Report ready for review (${res.filename})`, 'success');
  } catch (err) {
    st.statusText = 'Report generation failed — Retry';
    st.statusTone = 'error';
    triggerClientReportsLoad(agencyId, role, '', true);
    rerender();
    throw err;
  }
}

export const clientReportSubmits: Record<string, (el: HTMLElement) => void> = {
  'creport.generate': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'account_manager';
    const st = clientReportUiState(a, r);
    st.selectedClientId = v.clientId || st.selectedClientId;
    st.selectedProjectId = v.projectId || '';
    st.reportType = (v.reportType || 'Monthly') as 'Weekly' | 'Monthly' | 'Custom';
    st.fromDate = v.fromDate;
    st.toDate = v.toDate;
    st.additionalInsights = v.additionalInsights || '';
    await runGenerateClientReport(a, r, {
      clientId: st.selectedClientId,
      projectId: st.selectedProjectId,
      reportType: st.reportType,
      fromDate: st.fromDate,
      toDate: st.toDate,
      additionalInsights: st.additionalInsights,
    });
  },
  'creport.saveInsights': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'account_manager';
    const st = clientReportUiState(a, r);
    const splitLines = (txt: string) => String(txt || '').split('\n').map((s) => s.trim()).filter(Boolean);
    st.editedInsights = {
      workingWell: splitLines(v.workingWell),
      observations: splitLines(v.observations),
      attentionAreas: splitLines(v.attentionAreas),
      growthOpportunities: splitLines(v.growthOpportunities),
      upcomingFocus: splitLines(v.upcomingFocus),
    };
    st.additionalInsights = v.additionalNotes || st.additionalInsights;
    if (st.activeDraft) {
      st.activeDraft = { ...st.activeDraft, insights: st.editedInsights, additionalNotes: st.additionalInsights };
    }
    closeModal();
    toast('Updated insights applied — click "Publish to Client" to generate & share final PDF.', 'success');
    rerender();
  },
};
