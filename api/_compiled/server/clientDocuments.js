/**
 * server/clientDocuments.ts
 * Unified Client Document Centre aggregation, authorization & binary retrieval.
 * Aggregates approved client-facing files from Contracts/SOW, Finance Invoices & Receipts,
 * Published Reports, Shared Strategy & Deliverables, and Approved Meeting Documents.
 * Enforces strict tenant/client isolation, zero AI calls on list/download, and honest missing-file flags.
 */

                               
                            
                        
                         
                                 
                             
                        

export const CLIENT_DOC_CATEGORIES                      = [
  'Contracts & Agreements',
  'Billing & Invoices',
  'Performance Reports',
  'Growth Intelligence Reports',
  'Strategy & Deliverables',
  'Meeting Documents',
];

                             
            
               
             
              
          
            
             
               

                                     
             
                   
                    
               
                   
                              
                  
                 
                   
                   
                          
                   
                  
                        
                            
                              
                                                    
                         
                       
                       
                 
 

                                       
                     
                                                                                        
                   
                    
               
                              
                 
 

                                         
                
                     
                       
                                                
 

const MIME_MAP                         = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  csv: 'text/csv',
  txt: 'text/plain',
};

export function inferDocFileMeta(
  rawNameOrKey                           ,
  explicitMime                ,
  fallbackExt = 'pdf',
)                                        {
  const clean = String(rawNameOrKey || '').trim().toLowerCase();
  const match = clean.match(/\.([a-z0-9]{2,5})(?:$|\?)/);
  const ext = (match?.[1] || fallbackExt || 'pdf').toLowerCase();
  const mime =
    explicitMime && typeof explicitMime === 'string' && explicitMime.includes('/')
      ? explicitMime
      : MIME_MAP[ext] || 'application/octet-stream';
  return { fileExt: ext, mimeType: mime };
}

function sanitizeFilename(name        , ext        )         {
  const base = String(name || 'document')
    .replace(/\.([a-z0-9]{2,5})$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  return `${base || 'document'}.${ext}`;
}

function fmtInrMinor(minor         )                     {
  const num = Number(minor || 0);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return `₹${Math.round(num / 100).toLocaleString('en-IN')}`;
}

function fmtPeriodLabel(dateStr                , explicitPeriod                )         {
  if (explicitPeriod && String(explicitPeriod).trim()) return String(explicitPeriod).trim();
  if (!dateStr || !/^\d{4}-\d{2}/.test(String(dateStr))) return 'Current Period';
  const [y, m] = String(dateStr).slice(0, 7).split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${months[idx]} ${y}`;
}

function toEpoch(dateStr                )         {
  if (!dateStr) return 0;
  const ts = Date.parse(String(dateStr));
  return Number.isFinite(ts) ? ts : 0;
}

export function buildStorageObjectPath(
  agencyId        ,
  projectId        ,
  fileRow                                                                                          ,
)                {
  if (!fileRow) return null;
  const rawKey = String(fileRow.object_key || '').trim().replace(/^\/+/, '');
  // Full 4-segment storage key (<agency>/<project>/<category>/<fileId>) vs relative object_key
  if (rawKey && rawKey.split('/').length >= 4) return rawKey;
  if (fileRow.id && fileRow.category && projectId && agencyId) {
    return `${agencyId}/${projectId}/${fileRow.category}/${fileRow.id}`;
  }
  return rawKey || null;
}

export function collectClientDocuments(input   
                   
                   
                      
                  
                   
                  
                   
                   
               
 )   
                                  
                                        
                                  
  {
  const {
    agencyId,
    clientId,
    clientName = 'Client',
    projects = [],
    contracts = [],
    invoices = [],
    payments = [],
    workItems = [],
    files = [],
  } = input;

  const clientProjects = projects.filter((p) => p && p.client_id === clientId);
  const pids = new Set(clientProjects.map((p) => p.id));
  const projectById = new Map(clientProjects.map((p) => [p.id, p]));
  const fileById = new Map(files.filter((f) => f && f.id).map((f) => [f.id, f]));

  const relevantWork = workItems.filter((w) => w && pids.has(w.project_id));
  const workById = new Map(relevantWork.map((w) => [w.id, w]));
  const workByInvoiceId = new Map             ();
  const workByContractId = new Map             ();
  const workByPaymentId = new Map             ();
  const workByFileId = new Map             ();

  for (const w of relevantWork) {
    const d = w.details && typeof w.details === 'object' ? w.details : {};
    if (d.invoice_pdf_for) workByInvoiceId.set(String(d.invoice_pdf_for), w);
    if (d.contract_id) workByContractId.set(String(d.contract_id), w);
    if (d.payment_receipt_for) workByPaymentId.set(String(d.payment_receipt_for), w);
    if (w.file_id) workByFileId.set(String(w.file_id), w);
    if (d.file_id) workByFileId.set(String(d.file_id), w);
  }

  const documents                       = [];
  const recoveryFlags                         = [];
  const seenWorkIds = new Set        ();
  const today = new Date().toISOString().slice(0, 10);

  const hasWorkBytes = (w     )          =>
    Boolean(w && (typeof w.details?.pdfBase64 === 'string' && w.details.pdfBase64.length > 20 || typeof w.details?.fileBase64 === 'string' && w.details.fileBase64.length > 20));

  // 1. CONTRACTS & AGREEMENTS
  for (const c of contracts) {
    if (!c || !pids.has(c.project_id)) continue;
    const proj = projectById.get(c.project_id);
    const service = String(c.terms?.service || proj?.name || 'Retainer Engagement');
    const linkedWork = workByContractId.get(c.id) || (c.file_id ? workByFileId.get(c.file_id) : null);
    if (linkedWork) seenWorkIds.add(linkedWork.id);

    const fileId = c.file_id || c.terms?.file_id || linkedWork?.file_id || linkedWork?.details?.file_id || null;
    const fileRow = fileId ? fileById.get(fileId) : null;
    const storageKey = buildStorageObjectPath(agencyId, c.project_id, fileRow);
    const workHasBytes = hasWorkBytes(linkedWork);
    const ready = workHasBytes || Boolean(fileRow);

    const title = String(c.terms?.document_name || linkedWork?.title || `${clientName} — Service Agreement (${service})`);
    const rawKey = linkedWork?.details?.filename || fileRow?.object_key || `${title}.pdf`;
    const meta = inferDocFileMeta(rawKey, linkedWork?.details?.mimeType, 'pdf');
    const sharedOn = String(c.effective_on || linkedWork?.updated_at || linkedWork?.created_at || c.created_at || today).slice(0, 10);
    const period = c.effective_on && c.ends_on ? `${c.effective_on} to ${c.ends_on}` : fmtPeriodLabel(sharedOn);

    const doc                     = {
      id: `contract:${c.id}`,
      clientId,
      projectId: c.project_id,
      name: title,
      filename: sanitizeFilename(linkedWork?.details?.filename || title, meta.fileExt),
      category: 'Contracts & Agreements',
      service,
      period,
      sharedOn,
      sharedBy: String(linkedWork?.details?.sharedBy || 'Operations Desk'),
      status: c.ends_on && c.ends_on < today ? 'Archived' : 'Active',
      mimeType: meta.mimeType,
      fileExt: meta.fileExt,
      fileId: fileId || null,
      storageKey,
      sourceWorkId: linkedWork?.id || null,
      fileStatus: ready ? 'ready' : 'missing',
      missingReason: ready ? undefined : 'Agreement record has no attached PDF or signed document file.',
      sortTs: toEpoch(sharedOn),
    };
    documents.push(doc);
    if (!ready) {
      recoveryFlags.push({
        documentId: doc.id,
        recordType: 'contract',
        recordId: c.id,
        projectId: c.project_id,
        name: doc.name,
        category: 'Contracts & Agreements',
        reason: doc.missingReason ,
      });
    }
  }

  // Client-shared SOW / Agreement uploads stored in op_work (not tied to op_contracts directly)
  for (const w of relevantWork) {
    if (seenWorkIds.has(w.id)) continue;
    const d = w.details && typeof w.details === 'object' ? w.details : {};
    const isSharedContract =
      d.doc_category === 'Contracts & Agreements' ||
      (w.kind === 'sow' && (w.state === 'published' || w.state === 'approved' || d.client_shared === true || d.approved_for_client === true));
    if (!isSharedContract) continue;
    seenWorkIds.add(w.id);

    const proj = projectById.get(w.project_id);
    const fileId = w.file_id || d.file_id || null;
    const fileRow = fileId ? fileById.get(fileId) : null;
    const storageKey = buildStorageObjectPath(agencyId, w.project_id, fileRow);
    const ready = hasWorkBytes(w) || Boolean(fileRow);
    const meta = inferDocFileMeta(d.filename || fileRow?.object_key || w.title, d.mimeType, 'pdf');
    const sharedOn = String(d.sharedOn || w.updated_at || w.created_at || today).slice(0, 10);

    const doc                     = {
      id: `work:${w.id}`,
      clientId,
      projectId: w.project_id,
      name: String(w.title || 'Scope of Work'),
      filename: sanitizeFilename(d.filename || w.title, meta.fileExt),
      category: 'Contracts & Agreements',
      service: String(d.service || proj?.name || 'Retainer'),
      period: fmtPeriodLabel(sharedOn, d.period),
      sharedOn,
      sharedBy: String(d.sharedBy || 'Account Manager'),
      status: (d.doc_status                   ) || 'Active',
      mimeType: meta.mimeType,
      fileExt: meta.fileExt,
      fileId,
      storageKey,
      sourceWorkId: w.id,
      fileStatus: ready ? 'ready' : 'missing',
      missingReason: ready ? undefined : 'Shared agreement record is missing stored document bytes.',
      sortTs: toEpoch(sharedOn),
    };
    documents.push(doc);
    if (!ready) {
      recoveryFlags.push({
        documentId: doc.id,
        recordType: 'contract',
        recordId: w.id,
        projectId: w.project_id,
        name: doc.name,
        category: 'Contracts & Agreements',
        reason: doc.missingReason ,
      });
    }
  }

  // 2. BILLING & INVOICES (Issued invoices + verified payment receipts)
  for (const inv of invoices) {
    if (!inv || !pids.has(inv.project_id) || inv.state === 'draft') continue;
    const proj = projectById.get(inv.project_id);
    const linkedWork = workByInvoiceId.get(inv.id) || (inv.file_id ? workByFileId.get(inv.file_id) : null);
    if (linkedWork) seenWorkIds.add(linkedWork.id);

    const fileId = inv.file_id || linkedWork?.file_id || linkedWork?.details?.file_id || null;
    const fileRow = fileId ? fileById.get(fileId) : null;
    const storageKey = buildStorageObjectPath(agencyId, inv.project_id, fileRow);
    const ready = hasWorkBytes(linkedWork) || Boolean(fileRow);

    const invNo = String(inv.external_no || inv.phase || `INV-${String(inv.id).slice(0, 6).toUpperCase()}`);
    const invDate = String(inv.invoice_on || inv.created_at || today).slice(0, 10);
    const isPaid = inv.state === 'cleared' || inv.state === 'paid';
    const isOverdue = !isPaid && Boolean(inv.due_on && String(inv.due_on).slice(0, 10) < today);
    const status                  = isPaid ? 'Paid' : isOverdue ? 'Overdue' : 'Issued';
    const meta = inferDocFileMeta(fileRow?.object_key || `${invNo}.pdf`, 'application/pdf', 'pdf');

    const doc                     = {
      id: `invoice:${inv.id}`,
      clientId,
      projectId: inv.project_id,
      name: `${invNo} — Tax Invoice (${fmtPeriodLabel(invDate)})`,
      filename: sanitizeFilename(invNo, meta.fileExt),
      category: 'Billing & Invoices',
      service: String(proj?.name || 'Retainer Billing'),
      period: fmtPeriodLabel(invDate, inv.phase && inv.phase !== 'pre' ? inv.phase : undefined),
      sharedOn: invDate,
      sharedBy: 'Finance Desk',
      status,
      mimeType: meta.mimeType,
      fileExt: meta.fileExt,
      fileId,
      storageKey,
      sourceWorkId: linkedWork?.id || null,
      fileStatus: ready ? 'ready' : 'missing',
      missingReason: ready ? undefined : 'Issued invoice has no attached PDF binary in storage.',
      amountLabel: fmtInrMinor(inv.gross_minor ?? Number(inv.base_minor || 0) + Number(inv.gst_minor || 0)),
      sortTs: toEpoch(invDate),
    };
    documents.push(doc);
    if (!ready) {
      recoveryFlags.push({
        documentId: doc.id,
        recordType: 'invoice',
        recordId: inv.id,
        projectId: inv.project_id,
        name: doc.name,
        category: 'Billing & Invoices',
        reason: doc.missingReason ,
      });
    }
  }

  for (const pay of payments) {
    if (!pay || !pids.has(pay.project_id) || (!pay.verified_at && !pay.file_id)) continue;
    const proj = projectById.get(pay.project_id);
    const linkedWork = workByPaymentId.get(pay.id) || (pay.file_id ? workByFileId.get(pay.file_id) : null);
    if (linkedWork) seenWorkIds.add(linkedWork.id);

    const fileId = pay.file_id || linkedWork?.file_id || null;
    const fileRow = fileId ? fileById.get(fileId) : null;
    const storageKey = buildStorageObjectPath(agencyId, pay.project_id, fileRow);
    const ready = hasWorkBytes(linkedWork) || Boolean(fileRow);
    const paidOn = String(pay.paid_on || pay.verified_at || today).slice(0, 10);
    const ref = String(pay.reference || String(pay.id).slice(0, 8));
    const meta = inferDocFileMeta(fileRow?.object_key || `Receipt_${ref}.pdf`, 'application/pdf', 'pdf');

    const doc                     = {
      id: `payment:${pay.id}`,
      clientId,
      projectId: pay.project_id,
      name: `Payment Receipt — ${ref}`,
      filename: sanitizeFilename(`Receipt_${ref}`, meta.fileExt),
      category: 'Billing & Invoices',
      service: String(proj?.name || 'Retainer Billing'),
      period: fmtPeriodLabel(paidOn),
      sharedOn: paidOn,
      sharedBy: 'Finance Desk',
      status: 'Paid',
      mimeType: meta.mimeType,
      fileExt: meta.fileExt,
      fileId,
      storageKey,
      sourceWorkId: linkedWork?.id || null,
      fileStatus: ready ? 'ready' : 'missing',
      missingReason: ready ? undefined : 'Verified payment receipt is missing an uploaded receipt file.',
      amountLabel: fmtInrMinor(Number(pay.cash_minor || 0) + Number(pay.tds_minor || 0)),
      sortTs: toEpoch(paidOn),
    };
    documents.push(doc);
    if (!ready) {
      recoveryFlags.push({
        documentId: doc.id,
        recordType: 'payment',
        recordId: pay.id,
        projectId: pay.project_id,
        name: doc.name,
        category: 'Billing & Invoices',
        reason: doc.missingReason ,
      });
    }
  }

  // 3. PERFORMANCE REPORTS, STRATEGY & DELIVERABLES, MEETING DOCUMENTS FROM op_work
  for (const w of relevantWork) {
    if (seenWorkIds.has(w.id)) continue;
    const d = w.details && typeof w.details === 'object' ? w.details : {};
    const reportKind = String(d.report_kind || '');

    // Strict exclusions: internal scans, internal commercial reports, invoice PDFs already linked
    if (reportKind === 'growth_whitespace_scan' || reportKind === 'invoice_pdf' || reportKind === 'payment_receipt_pdf') continue;
    if (reportKind === 'growth_intelligence_pdf' && !(d.meta?.audience === 'client' && d.meta?.clientApproved)) continue;

    // A0) Growth Intelligence Reports (Approved client-facing 5-page Growth Reports only)
    if (reportKind === 'growth_intelligence_pdf') {
      seenWorkIds.add(w.id);
      const proj = projectById.get(w.project_id);
      const fileId = w.file_id || d.file_id || d.meta?.fileId || null;
      const fileRow = fileId ? fileById.get(fileId) : null;
      const storageKey = buildStorageObjectPath(agencyId, w.project_id, fileRow);
      const ready = hasWorkBytes(w) || Boolean(fileRow);
      const sharedOn = String(d.meta?.clientApprovedAt || d.meta?.generatedAt || w.created_at || today).slice(0, 10);
      const rawName = d.meta?.filename || d.filename || `${clientName}_Growth_Intelligence_${sharedOn}.pdf`;
      const meta = inferDocFileMeta(rawName, 'application/pdf', 'pdf');
      const vNum = d.meta?.version ? `v${d.meta.version}` : 'v1';

      const doc                     = {
        id: `report:${w.id}`,
        clientId,
        projectId: w.project_id,
        name: String(w.title || `${clientName} · Growth Intelligence Report (${vNum})`),
        filename: sanitizeFilename(rawName, meta.fileExt),
        category: 'Growth Intelligence Reports',
        service: String(proj?.name || 'Growth Intelligence'),
        period: `${fmtPeriodLabel(sharedOn)} (${vNum})`,
        sharedOn,
        sharedBy: String(d.meta?.clientApprovedBy || d.meta?.generatedBy || 'Account Manager'),
        status: 'Published',
        mimeType: meta.mimeType,
        fileExt: meta.fileExt,
        fileId,
        storageKey,
        sourceWorkId: w.id,
        fileStatus: ready ? 'ready' : 'missing',
        missingReason: ready ? undefined : 'Approved Growth Intelligence report has no stored PDF file.',
        sortTs: toEpoch(sharedOn),
      };
      documents.push(doc);
      if (!ready) {
        recoveryFlags.push({
          documentId: doc.id,
          recordType: 'report',
          recordId: w.id,
          projectId: w.project_id,
          name: doc.name,
          category: 'Growth Intelligence Reports',
          reason: doc.missingReason ,
        });
      }
      continue;
    }

    // A) Performance Reports
    if (w.kind === 'report' && w.state === 'published' && reportKind !== 'meeting_summary' && reportKind !== 'meeting_doc' && d.doc_category !== 'Meeting Documents' && d.doc_category !== 'Strategy & Deliverables') {
      seenWorkIds.add(w.id);
      const proj = projectById.get(w.project_id);
      const fileId = w.file_id || d.file_id || d.meta?.fileId || null;
      const fileRow = fileId ? fileById.get(fileId) : null;
      const storageKey = buildStorageObjectPath(agencyId, w.project_id, fileRow);
      const ready = hasWorkBytes(w) || Boolean(fileRow);
      const sharedOn = String(d.meta?.publishedAt || d.publishedAt || w.period_end || w.period_start || w.created_at || today).slice(0, 10);
      const period =
        d.meta?.periodFrom && d.meta?.periodTo
          ? `${d.meta.periodFrom} to ${d.meta.periodTo}`
          : w.period_start && w.period_end
            ? `${w.period_start} to ${w.period_end}`
            : fmtPeriodLabel(sharedOn);
      const rawName = d.meta?.filename || d.filename || fileRow?.object_key || `${w.title || 'Performance_Report'}.pdf`;
      const meta = inferDocFileMeta(rawName, d.mimeType, 'pdf');

      const doc                     = {
        id: `report:${w.id}`,
        clientId,
        projectId: w.project_id,
        name: String(w.title || 'Performance Report'),
        filename: sanitizeFilename(d.meta?.filename || w.title || 'Performance_Report', meta.fileExt),
        category: 'Performance Reports',
        service: String(d.meta?.projectName || d.service || proj?.name || 'Analytics & Growth'),
        period,
        sharedOn,
        sharedBy: String(d.meta?.publishedBy || d.sharedBy || 'Account Manager'),
        status: (d.meta?.status                   ) || 'Published',
        mimeType: meta.mimeType,
        fileExt: meta.fileExt,
        fileId,
        storageKey,
        sourceWorkId: w.id,
        fileStatus: ready ? 'ready' : 'missing',
        missingReason: ready ? undefined : 'Published report record has no stored PDF file.',
        sortTs: toEpoch(sharedOn),
      };
      documents.push(doc);
      if (!ready) {
        recoveryFlags.push({
          documentId: doc.id,
          recordType: 'report',
          recordId: w.id,
          projectId: w.project_id,
          name: doc.name,
          category: 'Performance Reports',
          reason: doc.missingReason ,
        });
      }
      continue;
    }

    // B) Meeting Documents (approved meeting MOM / presentations / action plans)
    const isMeetingDoc =
      d.doc_category === 'Meeting Documents' ||
      ((reportKind === 'meeting_summary' || reportKind === 'meeting_doc') && (w.state === 'published' || d.client_shared === true || d.approved_for_client === true));
    if (isMeetingDoc) {
      seenWorkIds.add(w.id);
      const proj = projectById.get(w.project_id);
      const fileId = w.file_id || d.file_id || null;
      const fileRow = fileId ? fileById.get(fileId) : null;
      const storageKey = buildStorageObjectPath(agencyId, w.project_id, fileRow);
      const ready = hasWorkBytes(w) || Boolean(fileRow);
      const sharedOn = String(d.sharedOn || d.meetingDate || w.created_at || today).slice(0, 10);
      const meta = inferDocFileMeta(d.filename || fileRow?.object_key || `${w.title}.pdf`, d.mimeType, 'pdf');

      const doc                     = {
        id: `meeting:${w.id}`,
        clientId,
        projectId: w.project_id,
        name: String(w.title || 'Client Meeting Minutes'),
        filename: sanitizeFilename(d.filename || w.title || 'Meeting_Minutes', meta.fileExt),
        category: 'Meeting Documents',
        service: String(d.service || proj?.name || 'Account Management'),
        period: fmtPeriodLabel(sharedOn, d.period),
        sharedOn,
        sharedBy: String(d.sharedBy || 'Account Manager'),
        status: 'Published',
        mimeType: meta.mimeType,
        fileExt: meta.fileExt,
        fileId,
        storageKey,
        sourceWorkId: w.id,
        fileStatus: ready ? 'ready' : 'missing',
        missingReason: ready ? undefined : 'Approved meeting record has no attached PDF or MOM file.',
        sortTs: toEpoch(sharedOn),
      };
      documents.push(doc);
      if (!ready) {
        recoveryFlags.push({
          documentId: doc.id,
          recordType: 'meeting',
          recordId: w.id,
          projectId: w.project_id,
          name: doc.name,
          category: 'Meeting Documents',
          reason: doc.missingReason ,
        });
      }
      continue;
    }

    // C) Strategy & Deliverables (explicitly client-shared strategy docs OR client-approved/verified deliverable files)
    const isClientSharedStrategy =
      d.doc_category === 'Strategy & Deliverables' && (w.state === 'published' || d.client_shared === true || d.approved_for_client === true);
    const isApprovedDeliverable =
      w.kind === 'task' && ['approved', 'released', 'verified'].includes(String(w.state || '')) &&
      Boolean(w.file_id || d.evidence_file_id || d.deliverable_file_id || hasWorkBytes(w) || d.published_url || d.proof_url);

    if (isClientSharedStrategy || isApprovedDeliverable) {
      seenWorkIds.add(w.id);
      const proj = projectById.get(w.project_id);
      const fileId = w.file_id || d.evidence_file_id || d.deliverable_file_id || d.file_id || null;
      const fileRow = fileId ? fileById.get(fileId) : null;
      const storageKey = buildStorageObjectPath(agencyId, w.project_id, fileRow);
      const externalUrl = String(d.published_url || d.proof_url || '').trim() || undefined;
      const hasFile = hasWorkBytes(w) || Boolean(fileRow);
      const fileStatus                                   = hasFile ? 'ready' : externalUrl ? 'external_link' : 'missing';
      const sharedOn = String(d.sharedOn || w.completed_on || w.verified_on || w.due_on || w.created_at || today).slice(0, 10);
      const meta = inferDocFileMeta(d.filename || fileRow?.object_key || `${w.title}.pdf`, d.mimeType, 'pdf');

      const doc                     = {
        id: `work:${w.id}`,
        clientId,
        projectId: w.project_id,
        name: String(w.title || 'Deliverable Document'),
        filename: sanitizeFilename(d.filename || w.title || 'Deliverable', meta.fileExt),
        category: 'Strategy & Deliverables',
        service: String(d.service || d.channel || proj?.name || 'Delivery'),
        period: fmtPeriodLabel(sharedOn, d.period),
        sharedOn,
        sharedBy: String(d.sharedBy || d.assignee_name || 'Delivery & Execution'),
        status: w.state === 'verified' ? 'Verified' : w.state === 'released' ? 'Published' : 'Active',
        mimeType: hasFile ? meta.mimeType : externalUrl ? 'text/uri-list' : meta.mimeType,
        fileExt: hasFile ? meta.fileExt : externalUrl ? 'url' : meta.fileExt,
        fileId,
        storageKey,
        sourceWorkId: w.id,
        fileStatus,
        externalUrl,
        missingReason: fileStatus === 'missing' ? 'Approved deliverable has no attached document or live link.' : undefined,
        sortTs: toEpoch(sharedOn),
      };
      documents.push(doc);
      if (fileStatus === 'missing') {
        recoveryFlags.push({
          documentId: doc.id,
          recordType: 'deliverable',
          recordId: w.id,
          projectId: w.project_id,
          name: doc.name,
          category: 'Strategy & Deliverables',
          reason: doc.missingReason ,
        });
      }
    }
  }

  documents.sort((a, b) => b.sortTs - a.sortTs || a.name.localeCompare(b.name));

  const byCategory                                    = {
    'Contracts & Agreements': 0,
    'Billing & Invoices': 0,
    'Performance Reports': 0,
    'Growth Intelligence Reports': 0,
    'Strategy & Deliverables': 0,
    'Meeting Documents': 0,
  };
  let readyCount = 0;
  let missingCount = 0;
  for (const doc of documents) {
    byCategory[doc.category]++;
    if (doc.fileStatus === 'missing') missingCount++;
    else readyCount++;
  }

  return {
    documents,
    recoveryFlags,
    summary: {
      total: documents.length,
      readyCount,
      missingCount,
      byCategory,
    },
  };
}


//# sourceURL=server\clientDocuments.ts