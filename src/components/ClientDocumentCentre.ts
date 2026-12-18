/**
 * src/components/ClientDocumentCentre.ts
 * Functional Client Document Centre UI + interactive PDF/file preview modal.
 * Zero hardcoded docs, zero AI calls on list/download, strict tenant/client isolation,
 * lazy binary loading only on Preview or Download, and honest missing-file flagging.
 */
import { closeModal, formValues, modalShell, openModal, rerender, toast, viewState } from '../app/core.ts';
import { html, raw } from '../ui/html.ts';
import { badge, card, empty, formError } from '../ui/components.ts';
import { AppError } from '../data/store.ts';
import { currentSession } from '../data/authClient.ts';

export type ClientDocCategoryUi =
  | 'Contracts & Agreements'
  | 'Billing & Invoices'
  | 'Performance Reports'
  | 'Growth Intelligence Reports'
  | 'Strategy & Deliverables'
  | 'Meeting Documents';

export interface ClientDocUiItem {
  id: string;
  clientId: string;
  projectId: string;
  name: string;
  filename: string;
  category: ClientDocCategoryUi;
  service: string;
  period: string;
  sharedOn: string;
  sharedBy: string;
  status: string;
  mimeType: string;
  fileExt: string;
  fileId: string | null;
  storageKey: string | null;
  sourceWorkId: string | null;
  fileStatus: 'ready' | 'missing' | 'external_link';
  missingReason?: string;
  externalUrl?: string;
  amountLabel?: string;
  sortTs: number;
}

export interface ClientDocRecoveryFlag {
  documentId: string;
  recordType: string;
  recordId: string;
  projectId: string;
  name: string;
  category: ClientDocCategoryUi;
  reason: string;
}

interface DocPreviewData {
  document: ClientDocUiItem;
  base64?: string;
  externalUrl?: string;
  mimeType: string;
  filename: string;
  zoom: number;
  page: number;
  fullscreen: boolean;
}

interface ClientDocCentreState {
  loading: boolean;
  loadedKey: string;
  error: string;
  documents: ClientDocUiItem[];
  recoveryFlags: ClientDocRecoveryFlag[];
  category: string;
  search: string;
  serviceFilter: string;
  periodFilter: string;
  sortOrder: 'latest' | 'oldest';
  selectedIds: Record<string, boolean>;
  cachedBinaries: Record<string, { base64?: string; externalUrl?: string; mimeType: string; filename: string }>;
  preview: DocPreviewData | null;
}

const ALL_CATS: ClientDocCategoryUi[] = [
  'Contracts & Agreements',
  'Billing & Invoices',
  'Performance Reports',
  'Growth Intelligence Reports',
  'Strategy & Deliverables',
  'Meeting Documents',
];

function docState(agencyId: string, clientId: string): ClientDocCentreState {
  return viewState<ClientDocCentreState>(`cdoc:${agencyId}:${clientId}`, {
    loading: false,
    loadedKey: '',
    error: '',
    documents: [],
    recoveryFlags: [],
    category: 'All Documents',
    search: '',
    serviceFilter: 'all',
    periodFilter: 'all',
    sortOrder: 'latest',
    selectedIds: {},
    cachedBinaries: {},
    preview: null,
  });
}

async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = await currentSession();
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init.headers || {}),
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    throw new AppError(data?.error || `Request failed (${res.status})`, {
      status: res.status,
      code: data?.missingFile ? 'missing_file' : 'api_error',
    });
  }
  return data as T;
}

async function ensureDocumentsLoaded(agencyId: string, clientId: string, role: string, force = false): Promise<void> {
  const st = docState(agencyId, clientId);
  const key = `${agencyId}:${clientId}:${role}`;
  if (st.loading || (!force && st.loadedKey === key)) return;
  st.loading = true;
  st.error = '';
  try {
    const res = await apiJson<{
      ok: boolean;
      documents: ClientDocUiItem[];
      recoveryFlags?: ClientDocRecoveryFlag[];
    }>(`/api/client/documents?agencyId=${encodeURIComponent(agencyId)}&clientId=${encodeURIComponent(clientId)}&role=${encodeURIComponent(role)}`);
    st.documents = Array.isArray(res.documents) ? res.documents : [];
    st.recoveryFlags = Array.isArray(res.recoveryFlags) ? res.recoveryFlags : [];
    st.loadedKey = key;
  } catch (e) {
    st.error = e instanceof Error ? e.message : 'Unable to load client documents.';
    st.loadedKey = key;
  } finally {
    st.loading = false;
    rerender();
  }
}

function triggerBinaryDownload(filename: string, mimeType: string, base64: string): void {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'document.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function fetchDocumentBinary(agencyId: string, clientId: string, docId: string, fallbackName = 'document.pdf', fallbackMime = 'application/pdf') {
  const st = docState(agencyId, clientId);
  if (st.cachedBinaries[docId]) return st.cachedBinaries[docId];
  const res = await apiJson<{
    ok: boolean;
    filename: string;
    mimeType: string;
    base64?: string;
    externalUrl?: string;
  }>('/api/client/documents/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agencyId, clientId, documentId: docId }),
  });
  const payload = {
    filename: res.filename || fallbackName,
    mimeType: res.mimeType || fallbackMime,
    base64: res.base64,
    externalUrl: res.externalUrl,
  };
  st.cachedBinaries[docId] = payload;
  return payload;
}

function fileTypeChip(ext: string) {
  const e = String(ext || 'pdf').toLowerCase();
  let label = 'FILE';
  let bg = '#F1F5F9';
  let fg = '#334155';
  if (e === 'pdf') { label = 'PDF'; bg = '#FEF2F2'; fg = '#E60000'; }
  else if (e === 'doc' || e === 'docx') { label = 'DOC'; bg = '#EFF6FF'; fg = '#1D4ED8'; }
  else if (e === 'xls' || e === 'xlsx' || e === 'csv') { label = 'XLS'; bg = '#ECFDF5'; fg = '#047857'; }
  else if (e === 'ppt' || e === 'pptx') { label = 'PPT'; bg = '#FFF7ED'; fg = '#C2410C'; }
  else if (['png', 'jpg', 'jpeg', 'webp'].includes(e)) { label = 'IMG'; bg = '#F5F3FF'; fg = '#6D28D9'; }
  else if (e === 'url') { label = 'URL'; bg = '#F8FAFC'; fg = '#0F172A'; }
  return raw(`<span style="display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:24px;padding:0 6px;border-radius:6px;background:${bg};color:${fg};font-weight:700;font-size:10px;letter-spacing:.04em;border:1px solid rgba(16,16,16,0.08)">${label}</span>`);
}

function statusBadge(doc: ClientDocUiItem) {
  if (doc.fileStatus === 'missing') return badge('Missing File', 'red');
  const s = doc.status;
  if (s === 'Paid' || s === 'Verified' || s === 'Active' || s === 'Published') return badge(s, 'green');
  if (s === 'Overdue') return badge(s, 'red');
  if (s === 'Revised' || s === 'Issued') return badge(s, 'blue');
  return badge(s || 'Active', 'gray');
}

function fmtShortDate(s: string): string {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return s || '—';
  const d = new Date(s.slice(0, 10) + 'T00:00:00');
  if (!Number.isFinite(d.getTime())) return s.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function filterDocuments(st: ClientDocCentreState, isCommercial: boolean): ClientDocUiItem[] {
  const q = st.search.trim().toLowerCase();
  const list = st.documents.filter((d) => {
    if (!isCommercial && d.category === 'Billing & Invoices') return false;
    if (st.category !== 'All Documents' && d.category !== st.category) return false;
    if (st.serviceFilter !== 'all' && d.service !== st.serviceFilter) return false;
    if (st.periodFilter !== 'all' && d.period !== st.periodFilter) return false;
    if (q) {
      const hay = `${d.name} ${d.filename} ${d.category} ${d.service} ${d.period} ${d.sharedBy} ${d.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return [...list].sort((a, b) =>
    st.sortOrder === 'oldest'
      ? a.sortTs - b.sortTs || a.name.localeCompare(b.name)
      : b.sortTs - a.sortTs || a.name.localeCompare(b.name),
  );
}

function renderPreviewModal(agencyId: string, clientId: string, preview: DocPreviewData) {
  const { document: doc, base64, externalUrl, mimeType, filename, zoom, page, fullscreen } = preview;
  const isPdf = mimeType.includes('pdf') || doc.fileExt === 'pdf';
  const isImg = mimeType.startsWith('image/');
  const isText = mimeType.startsWith('text/') && !mimeType.includes('uri-list');
  const maxWidth = fullscreen ? 'min(98vw, 1320px)' : 'min(92vw, 960px)';
  const viewerHeight = fullscreen ? '78vh' : '64vh';

  let decodedText = '';
  if (isText && base64) {
    try { decodedText = atob(base64); } catch { decodedText = 'Unable to decode text preview.'; }
  }

  return modalShell(
    `${doc.name}`,
    `${doc.category} · ${doc.service} · ${doc.period} · ${filename}`,
    html`
      <div style="width:${maxWidth};max-width:100%">
        <div class="row-between" style="flex-wrap:wrap;gap:8px;padding:8px 12px;margin-bottom:10px;background:#F7F7F8;border:1px solid #E5E7EB;border-radius:8px">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            ${fileTypeChip(doc.fileExt)}
            <span class="muted small">Shared ${fmtShortDate(doc.sharedOn)} by ${doc.sharedBy}</span>
            ${doc.amountLabel ? badge(doc.amountLabel, 'gray') : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            ${isPdf && base64 ? html`
              <button class="btn btn-sm" type="button" data-act="cdoc.previewPage" data-delta="-1" data-agency="${agencyId}" data-client="${clientId}">Prev Page</button>
              <span class="small strong" style="min-width:56px;text-align:center">Page ${page}</span>
              <button class="btn btn-sm" type="button" data-act="cdoc.previewPage" data-delta="1" data-agency="${agencyId}" data-client="${clientId}">Next Page</button>
              <button class="btn btn-sm" type="button" data-act="cdoc.previewZoom" data-delta="-20" data-agency="${agencyId}" data-client="${clientId}">-</button>
              <span class="small" style="min-width:42px;text-align:center">${zoom}%</span>
              <button class="btn btn-sm" type="button" data-act="cdoc.previewZoom" data-delta="20" data-agency="${agencyId}" data-client="${clientId}">+</button>
            ` : isImg ? html`
              <button class="btn btn-sm" type="button" data-act="cdoc.previewZoom" data-delta="-20" data-agency="${agencyId}" data-client="${clientId}">Zoom -</button>
              <span class="small">${zoom}%</span>
              <button class="btn btn-sm" type="button" data-act="cdoc.previewZoom" data-delta="20" data-agency="${agencyId}" data-client="${clientId}">Zoom +</button>
            ` : ''}
            <button class="btn btn-sm" type="button" data-act="cdoc.toggleFullscreen" data-agency="${agencyId}" data-client="${clientId}">
              ${fullscreen ? 'Exit Full Screen' : 'Full Screen'}
            </button>
            ${base64 ? html`
              <button class="btn btn-sm btn-primary" type="button" data-act="cdoc.download" data-id="${doc.id}" data-agency="${agencyId}" data-client="${clientId}">
                Download ${doc.fileExt.toUpperCase()}
              </button>
            ` : ''}
          </div>
        </div>
        ${isPdf && base64 ? html`
          <iframe
            title="${filename}"
            src="data:application/pdf;base64,${base64}#page=${page}&zoom=${zoom}"
            style="width:100%;height:${viewerHeight};border:1px solid #E5E7EB;border-radius:8px;background:#fff"
          ></iframe>
        ` : isImg && base64 ? html`
          <div style="width:100%;height:${viewerHeight};overflow:auto;display:flex;align-items:flex-start;justify-content:center;padding:16px;border:1px solid #E5E7EB;border-radius:8px;background:#F7F7F8">
            <img alt="${filename}" src="data:${mimeType};base64,${base64}" style="width:${zoom}%;max-width:none;border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,0.08)" />
          </div>
        ` : isText && base64 ? html`
          <pre style="width:100%;height:${viewerHeight};overflow:auto;margin:0;padding:16px;border:1px solid #E5E7EB;border-radius:8px;background:#FAFAFA;font-size:12px;line-height:1.5;white-space:pre-wrap">${decodedText}</pre>
        ` : externalUrl ? html`
          <div style="padding:24px;border:1px solid #E5E7EB;border-radius:8px;background:#FAFAFA;text-align:center">
            <p class="strong" style="margin:0 0 6px">Verified Deliverable Link</p>
            <p class="muted small" style="margin:0 0 14px;word-break:break-all">${externalUrl}</p>
            <a class="btn btn-primary btn-sm" href="${externalUrl}" target="_blank" rel="noopener noreferrer">Open Live Proof URL</a>
          </div>
        ` : base64 ? html`
          <div style="padding:28px;border:1px solid #E5E7EB;border-radius:8px;background:#FAFAFA;text-align:center">
            <div style="margin-bottom:10px">${fileTypeChip(doc.fileExt)}</div>
            <p class="strong" style="margin:0 0 4px">${filename}</p>
            <p class="muted small" style="margin:0 0 16px">Inline browser rendering is unavailable for .${doc.fileExt} files. Download to open cleanly on your device.</p>
            <button class="btn btn-primary btn-sm" type="button" data-act="cdoc.download" data-id="${doc.id}" data-agency="${agencyId}" data-client="${clientId}">Download ${filename}</button>
          </div>
        ` : html`<div class="alert alert-error">Document content could not be loaded.</div>`}
      </div>
    `,
    null,
  );
}

export function renderClientDocumentCentre(opts: {
  agencyId: string;
  clientId: string;
  clientName: string;
  role: string;
  isCommercial: boolean;
  projects: { id: string; name: string }[];
  fallbackDocsCount?: number;
}) {
  const { agencyId, clientId, role, isCommercial, projects } = opts;
  const st = docState(agencyId, clientId);
  const canShareOrRecover = !['client_admin', 'client_viewer', 'client'].includes(role);

  void ensureDocumentsLoaded(agencyId, clientId, role);

  const allowedCats = isCommercial ? ALL_CATS : ALL_CATS.filter((c) => c !== 'Billing & Invoices');
  const services = Array.from(new Set(st.documents.map((d) => d.service).filter(Boolean))).sort();
  const periods = Array.from(new Set(st.documents.map((d) => d.period).filter(Boolean)));
  const filtered = filterDocuments(st, isCommercial);
  const selectedCount = filtered.filter((d) => st.selectedIds[d.id]).length;
  const allVisibleSelected = filtered.length > 0 && selectedCount === filtered.length;

  const categoryCounts: Record<string, number> = { 'All Documents': 0 };
  for (const c of allowedCats) categoryCounts[c] = 0;
  for (const d of st.documents) {
    if (!isCommercial && d.category === 'Billing & Invoices') continue;
    categoryCounts['All Documents']++;
    if (typeof categoryCounts[d.category] === 'number') categoryCounts[d.category]++;
  }

  return html`<div class="page">
    <div class="page-head">
      <div>
        <h1 style="margin:0">Documents</h1>
        <p class="muted">Access your agreements, invoices, performance reports and project documents in one place.</p>
      </div>
      <div class="page-actions" style="gap:8px;flex-wrap:wrap">
        <button class="btn btn-sm" type="button" data-act="cdoc.refresh" data-agency="${agencyId}" data-client="${clientId}" data-role="${role}">
          ${st.loading ? 'Syncing...' : 'Refresh'}
        </button>
        ${selectedCount > 0 ? html`
          <button class="btn btn-primary btn-sm" type="button" data-act="cdoc.downloadSelected" data-agency="${agencyId}" data-client="${clientId}">
            Download Selected (${selectedCount})
          </button>
        ` : ''}
        ${canShareOrRecover ? html`
          <button class="btn btn-sm btn-primary" type="button" data-act="cdoc.openShareModal" data-agency="${agencyId}" data-client="${clientId}">
            + Share Document
          </button>
        ` : ''}
      </div>
    </div>

    ${st.error ? html`<div class="alert alert-error" style="margin-bottom:12px">${st.error}</div>` : ''}

    ${canShareOrRecover && st.recoveryFlags.length ? html`
      <div style="margin-bottom:12px;padding:12px 14px;border:1px solid #FECACA;background:#FEF2F2;border-radius:10px">
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div>
            <strong style="color:#991B1B;font-size:13px">${st.recoveryFlags.length} Record${st.recoveryFlags.length > 1 ? 's' : ''} Missing Attached Document Files</strong>
            <div class="muted small">Upload missing source files directly so clients can preview and download them cleanly without errors.</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${st.recoveryFlags.slice(0, 3).map((flag) => html`
              <button
                class="btn btn-sm"
                type="button"
                data-act="cdoc.openShareModal"
                data-agency="${agencyId}"
                data-client="${clientId}"
                data-project-id="${flag.projectId}"
                data-category="${flag.category}"
                data-title="${flag.name}"
                data-recovery-type="${flag.recordType}"
                data-recovery-id="${flag.recordId}"
              >Attach: ${flag.name.slice(0, 26)}${flag.name.length > 26 ? '…' : ''}</button>
            `)}
          </div>
        </div>
      </div>
    ` : ''}

    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
      ${['All Documents', ...allowedCats].map((cat) => html`
        <button
          class="btn btn-sm ${st.category === cat ? 'btn-primary' : ''}"
          type="button"
          data-act="cdoc.category"
          data-category="${cat}"
          data-agency="${agencyId}"
          data-client="${clientId}"
        >
          ${cat} (${categoryCounts[cat] ?? 0})
        </button>
      `)}
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;padding:10px 12px;background:#F7F7F8;border:1px solid #E5E7EB;border-radius:10px">
      <input
        type="search"
        value="${st.search}"
        placeholder="Search document name, filename, shared by..."
        data-input="cdoc.search"
        data-agency="${agencyId}"
        data-client="${clientId}"
        style="flex:1 1 220px;min-width:180px;height:34px;padding:0 10px;border:1px solid #D1D5DB;border-radius:7px;background:#fff;font-size:13px"
      />
      <select data-change="cdoc.filterService" data-agency="${agencyId}" data-client="${clientId}" style="height:34px;padding:0 10px;border:1px solid #D1D5DB;border-radius:7px;background:#fff;font-size:13px">
        <option value="all" ?selected=${st.serviceFilter === 'all'}>All Projects / Services</option>
        ${services.map((s) => html`<option value="${s}" ?selected=${st.serviceFilter === s}>${s}</option>`)}
      </select>
      <select data-change="cdoc.filterPeriod" data-agency="${agencyId}" data-client="${clientId}" style="height:34px;padding:0 10px;border:1px solid #D1D5DB;border-radius:7px;background:#fff;font-size:13px">
        <option value="all" ?selected=${st.periodFilter === 'all'}>All Periods</option>
        ${periods.map((p) => html`<option value="${p}" ?selected=${st.periodFilter === p}>${p}</option>`)}
      </select>
      <select data-change="cdoc.sort" data-agency="${agencyId}" data-client="${clientId}" style="height:34px;padding:0 10px;border:1px solid #D1D5DB;border-radius:7px;background:#fff;font-size:13px">
        <option value="latest" ?selected=${st.sortOrder === 'latest'}>Sort: Latest First</option>
        <option value="oldest" ?selected=${st.sortOrder === 'oldest'}>Sort: Oldest First</option>
      </select>
    </div>

    ${card(
      `Document Repository (${filtered.length})`,
      st.loading && !st.documents.length
        ? html`<div style="padding:20px 0"><p class="muted">Loading authorized client documents…</p></div>`
        : filtered.length
          ? html`<div class="table-wrap"><table class="data-table">
              <thead>
                <tr>
                  <th style="width:32px">
                    <input
                      type="checkbox"
                      aria-label="Select all documents"
                      ?checked=${allVisibleSelected}
                      data-change="cdoc.toggleAll"
                      data-agency="${agencyId}"
                      data-client="${clientId}"
                      data-ids="${filtered.map((d) => d.id).join(',')}"
                    />
                  </th>
                  <th>Document Name</th>
                  <th>Category</th>
                  <th>Service</th>
                  <th>Period</th>
                  <th>Shared On</th>
                  <th>Shared By</th>
                  <th>Status</th>
                  <th style="text-align:right">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((doc) => html`
                  <tr>
                    <td>
                      <input
                        type="checkbox"
                        aria-label="Select ${doc.name}"
                        ?checked=${Boolean(st.selectedIds[doc.id])}
                        data-change="cdoc.toggleRow"
                        data-id="${doc.id}"
                        data-agency="${agencyId}"
                        data-client="${clientId}"
                      />
                    </td>
                    <td>
                      <div style="display:flex;align-items:center;gap:10px">
                        ${fileTypeChip(doc.fileExt)}
                        <div>
                          <div class="strong" style="line-height:1.3">${doc.name}</div>
                          <div class="muted small">${doc.filename}${doc.amountLabel ? ` · ${doc.amountLabel}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td>${badge(doc.category, doc.category === 'Billing & Invoices' ? 'blue' : doc.category === 'Performance Reports' ? 'green' : 'gray')}</td>
                    <td>${doc.service}</td>
                    <td class="small">${doc.period}</td>
                    <td class="small">${fmtShortDate(doc.sharedOn)}</td>
                    <td class="small">${doc.sharedBy}</td>
                    <td>${statusBadge(doc)}</td>
                    <td style="text-align:right">
                      <div style="display:inline-flex;gap:6px;align-items:center">
                        ${doc.fileStatus === 'missing' ? html`
                          ${canShareOrRecover ? html`
                            <button
                              class="btn btn-sm"
                              type="button"
                              data-act="cdoc.openShareModal"
                              data-agency="${agencyId}"
                              data-client="${clientId}"
                              data-project-id="${doc.projectId}"
                              data-category="${doc.category}"
                              data-title="${doc.name}"
                              data-recovery-id="${doc.id.split(':')[1] || ''}"
                              data-recovery-type="${doc.id.split(':')[0] || ''}"
                            >Attach File</button>
                          ` : html`<span class="muted small">File Pending</span>`}
                        ` : html`
                          <button
                            class="btn btn-sm"
                            type="button"
                            data-act="cdoc.preview"
                            data-id="${doc.id}"
                            data-agency="${agencyId}"
                            data-client="${clientId}"
                          >Preview</button>
                          <button
                            class="btn btn-sm btn-primary"
                            type="button"
                            data-act="cdoc.download"
                            data-id="${doc.id}"
                            data-agency="${agencyId}"
                            data-client="${clientId}"
                          >${doc.fileStatus === 'external_link' ? 'Open Link' : 'Download'}</button>
                        `}
                      </div>
                    </td>
                  </tr>
                `)}
              </tbody>
            </table></div>`
          : empty(
              st.search || st.category !== 'All Documents' || st.serviceFilter !== 'all' || st.periodFilter !== 'all'
                ? 'No documents match your active filters'
                : 'No shared documents yet',
              'Approved agreements, issued invoices, performance reports, deliverables and meeting documents will appear here automatically.',
            ),
    )}

    ${projects.length ? html`<div style="display:none" data-cdoc-projects="${projects.map((p) => `${p.id}:${p.name}`).join('|')}"></div>` : ''}
  </div>`;
}

export const clientDocActions: Record<string, (el: HTMLElement, ev?: Event) => any> = {
  'cdoc.refresh': async (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const role = el.dataset.role || 'client_admin';
    if (!agencyId || !clientId) return;
    await ensureDocumentsLoaded(agencyId, clientId, role, true);
    toast('Documents synchronized.', 'info');
  },
  'cdoc.category': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    st.category = el.dataset.category || 'All Documents';
    rerender();
  },
  'cdoc.search': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    st.search = (el as HTMLInputElement).value || '';
    rerender();
  },
  'cdoc.filterService': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    st.serviceFilter = (el as HTMLSelectElement).value || 'all';
    rerender();
  },
  'cdoc.filterPeriod': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    st.periodFilter = (el as HTMLSelectElement).value || 'all';
    rerender();
  },
  'cdoc.sort': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    st.sortOrder = ((el as HTMLSelectElement).value === 'oldest' ? 'oldest' : 'latest');
    rerender();
  },
  'cdoc.toggleRow': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    const id = el.dataset.id || '';
    if (!id) return;
    st.selectedIds[id] = (el as HTMLInputElement).checked;
    rerender();
  },
  'cdoc.toggleAll': (el) => {
    const st = docState(el.dataset.agency || '', el.dataset.client || '');
    const checked = (el as HTMLInputElement).checked;
    const ids = (el.dataset.ids || '').split(',').filter(Boolean);
    for (const id of ids) st.selectedIds[id] = checked;
    rerender();
  },
  'cdoc.preview': async (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const docId = el.dataset.id || '';
    const st = docState(agencyId, clientId);
    const doc = st.documents.find((d) => d.id === docId);
    if (!doc) return;
    try {
      const bin = await fetchDocumentBinary(agencyId, clientId, doc.id, doc.filename, doc.mimeType);
      st.preview = {
        document: doc,
        base64: bin.base64,
        externalUrl: bin.externalUrl,
        mimeType: bin.mimeType,
        filename: bin.filename,
        zoom: 100,
        page: 1,
        fullscreen: false,
      };
      openModal(renderPreviewModal(agencyId, clientId, st.preview));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Unable to preview document.', 'error');
    }
  },
  'cdoc.previewZoom': (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const st = docState(agencyId, clientId);
    if (!st.preview) return;
    const delta = Number(el.dataset.delta || 0);
    st.preview.zoom = Math.max(60, Math.min(200, st.preview.zoom + delta));
    openModal(renderPreviewModal(agencyId, clientId, st.preview));
  },
  'cdoc.previewPage': (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const st = docState(agencyId, clientId);
    if (!st.preview) return;
    const delta = Number(el.dataset.delta || 0);
    st.preview.page = Math.max(1, st.preview.page + delta);
    openModal(renderPreviewModal(agencyId, clientId, st.preview));
  },
  'cdoc.toggleFullscreen': (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const st = docState(agencyId, clientId);
    if (!st.preview) return;
    st.preview.fullscreen = !st.preview.fullscreen;
    openModal(renderPreviewModal(agencyId, clientId, st.preview));
  },
  'cdoc.download': async (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const docId = el.dataset.id || '';
    if (!agencyId || !clientId || !docId) return;
    const st = docState(agencyId, clientId);
    const doc = st.documents.find((d) => d.id === docId);
    try {
      const bin = await fetchDocumentBinary(agencyId, clientId, docId, doc?.filename || 'document.pdf', doc?.mimeType || 'application/pdf');
      if (bin.externalUrl) {
        window.open(bin.externalUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      if (!bin.base64) throw new Error('Document file contains no binary data.');
      triggerBinaryDownload(bin.filename, bin.mimeType, bin.base64);
      toast(`Downloaded ${bin.filename}`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Download failed.', 'error');
    }
  },
  'cdoc.downloadSelected': async (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const st = docState(agencyId, clientId);
    const docs = st.documents.filter((d) => st.selectedIds[d.id] && d.fileStatus !== 'missing');
    if (!docs.length) {
      toast('Select at least one available document to download.', 'info');
      return;
    }
    let count = 0;
    let failed = 0;
    for (const d of docs) {
      try {
        const bin = await fetchDocumentBinary(agencyId, clientId, d.id, d.filename, d.mimeType);
        if (bin.base64) {
          triggerBinaryDownload(bin.filename, bin.mimeType, bin.base64);
          count++;
        } else if (bin.externalUrl) {
          window.open(bin.externalUrl, '_blank', 'noopener,noreferrer');
          count++;
        }
      } catch {
        failed++;
      }
    }
    if (count) toast(`Downloaded ${count} document${count > 1 ? 's' : ''}${failed ? ` (${failed} failed)` : ''}.`, failed ? 'info' : 'success');
    else toast('Selected documents have missing files. Contact Admin to attach files.', 'error');
  },
  'cdoc.openShareModal': (el) => {
    const agencyId = el.dataset.agency || '';
    const clientId = el.dataset.client || '';
    const presetCat = el.dataset.category || 'Strategy & Deliverables';
    const presetTitle = el.dataset.title || '';
    const presetProject = el.dataset.projectId || '';
    const recType = el.dataset.recoveryType || '';
    const recId = el.dataset.recoveryId || '';

    openModal(
      modalShell(
        recId ? 'Attach Missing Client Document' : 'Share Approved Client Document',
        'Upload an approved PDF, Word, Excel, PowerPoint, or image file directly to this client\'s Document Centre.',
        html`<form data-submit="cdoc.shareSubmit" data-agency="${agencyId}" data-client="${clientId}" data-project-id="${presetProject}" data-recovery-type="${recType}" data-recovery-id="${recId}" class="stack">
          <div class="field-group">
            <label>Document Category</label>
            <select name="category" required>
              ${ALL_CATS.map((c) => html`<option value="${c}" ?selected=${c === presetCat}>${c}</option>`)}
            </select>
          </div>
          <div class="field-group">
            <label>Document Name</label>
            <input type="text" name="title" value="${presetTitle}" placeholder="e.g., Q4 SEO Strategy & Content Roadmap" required />
          </div>
          <div class="grid-2" style="gap:10px">
            <div class="field-group">
              <label>Service / Stream</label>
              <input type="text" name="service" placeholder="e.g., SEO/GEO, Reddit" />
            </div>
            <div class="field-group">
              <label>Period</label>
              <input type="text" name="period" value="Dec 2026" placeholder="e.g., Dec 2026" />
            </div>
          </div>
          <div class="field-group">
            <label>Select File (PDF, DOCX, XLSX, PPTX, PNG/JPG up to 4 MB)</label>
            <input type="file" name="docFile" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.csv,.txt" required />
          </div>
          ${formError('')}
          <div class="modal-actions">
            <button class="btn" type="button" data-act="modal.close">Cancel</button>
            <button class="btn btn-primary" type="submit">Upload &amp; Publish to Client</button>
          </div>
        </form>`,
        null,
      ),
    );
  },
};

export const clientDocSubmits: Record<string, (form: HTMLFormElement) => Promise<any>> = {
  'cdoc.shareSubmit': async (form) => {
    const agencyId = form.dataset.agency || '';
    const clientId = form.dataset.client || '';
    const projectId = form.dataset.projectId || '';
    const recoveryType = form.dataset.recoveryType || '';
    const recoveryId = form.dataset.recoveryId || '';
    const vals = formValues(form);
    const fileInput = form.querySelector<HTMLInputElement>('input[name="docFile"]');
    const file = fileInput?.files?.[0];
    if (!file) throw new Error('Select a file to upload.');
    if (file.size > 4 * 1024 * 1024) throw new Error('Choose a file smaller than 4 MB.');

    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });

    await apiJson('/api/client/documents/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agencyId,
        clientId,
        projectId: projectId || undefined,
        category: vals.category,
        title: vals.title,
        service: vals.service,
        period: vals.period,
        filename: file.name,
        mimeType: file.type,
        fileBase64: base64,
        recoveryInvoiceId: recoveryType === 'invoice' ? recoveryId : undefined,
        recoveryContractId: recoveryType === 'contract' ? recoveryId : undefined,
      }),
    });
    closeModal();
    toast('Document uploaded and published to Client Document Centre.', 'success');
    await ensureDocumentsLoaded(agencyId, clientId, 'agency_admin', true);
  },
};
