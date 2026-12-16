// Centralized AI-Powered Document Generation & Download Engine for Sutram.
// Supports A4 Portrait PDF, 16:9 Landscape PDF, valid OOXML DOCX, and CSV/Excel exports.

                                                         
                                                                                                                                                          

                                   
             
                  
               
                        
                                           
                       
                       
                               
                                          
                  
                  
 

                                       
                     
                    
                  
                
                
                    
                       
                     
                        
 

                                  
                  
                  
                                                  
                   
 

                                  
                     
                   
                                 
                    
                      
                   
                       
                    
                      
               
                                                                            
                    
                     
                 
                
                    
                              
 

                                          
             
                     
                   
                    
                      
                
                    
                   
                   
                    
                  
                      
                    
                   
                                                    
                    
 

export const DOCUMENT_TEMPLATES                     = [
  { id: 'tax_invoice', docType: 'Tax Invoice', name: 'Tax Invoice (A4 Portrait)', category: 'Financial', layout: 'a4_portrait', workspaces: ['finance', 'client', 'admin'], formats: ['pdf', 'csv'], requiresAiNarrative: false, requiresClientReleaseForPortal: false, version: '1.0', active: true },
  { id: 'client_agreement', docType: 'Client Service Agreement', name: 'Client Service Agreement (A4 Portrait)', category: 'Commercial & Legal', layout: 'a4_portrait', workspaces: ['admin', 'operations', 'am', 'client'], formats: ['pdf', 'docx'], requiresAiNarrative: true, requiresClientReleaseForPortal: true, version: '1.0', active: true },
  { id: 'statement_of_work', docType: 'Statement of Work', name: 'Statement of Work (A4 Portrait)', category: 'Commercial & Legal', layout: 'a4_portrait', workspaces: ['admin', 'operations', 'am', 'client'], formats: ['pdf', 'docx'], requiresAiNarrative: false, requiresClientReleaseForPortal: true, version: '1.0', active: true },
  { id: 'performance_report', docType: 'Client Performance Report', name: 'Monthly Client Performance Report (16:9)', category: 'Client Performance', layout: 'landscape_16_9', workspaces: ['admin', 'am', 'operations', 'execution', 'client'], formats: ['pdf', 'docx', 'csv'], requiresAiNarrative: true, requiresClientReleaseForPortal: true, version: '1.0', active: true },
  { id: 'growth_intelligence', docType: 'Growth Intelligence Report', name: 'Growth Intelligence & Expansion Report', category: 'Strategic Intelligence', layout: 'landscape_16_9', workspaces: ['admin', 'am'], formats: ['pdf', 'docx'], requiresAiNarrative: true, requiresClientReleaseForPortal: true, version: '1.0', active: true },
  { id: 'gap_analysis', docType: 'Gap Analysis Report', name: 'Gap Analysis Report', category: 'Strategic Intelligence', layout: 'landscape_16_9', workspaces: ['admin', 'am', 'execution', 'operations'], formats: ['pdf', 'docx'], requiresAiNarrative: true, requiresClientReleaseForPortal: true, version: '1.0', active: true },
  { id: 'client_health_report', docType: 'Client Health Report', name: 'Client Health & Recovery Report', category: 'Operational', layout: 'landscape_16_9', workspaces: ['admin', 'operations', 'am'], formats: ['pdf', 'csv'], requiresAiNarrative: true, requiresClientReleaseForPortal: false, version: '1.0', active: true },
  { id: 'monthly_closure_report', docType: 'Monthly Closure Report', name: 'Monthly Closure Governance Report', category: 'Operational', layout: 'a4_portrait', workspaces: ['admin', 'operations'], formats: ['pdf', 'csv'], requiresAiNarrative: false, requiresClientReleaseForPortal: false, version: '1.0', active: true },
  { id: 'meeting_summary', docType: 'Minutes of Meeting', name: 'Meeting Prep / MOM Report', category: 'Meeting', layout: 'a4_portrait', workspaces: ['admin', 'am', 'operations', 'client'], formats: ['pdf', 'docx'], requiresAiNarrative: true, requiresClientReleaseForPortal: true, version: '1.0', active: true },
  { id: 'content_brief', docType: 'Content Brief', name: 'Service Content Brief', category: 'Operational', layout: 'a4_portrait', workspaces: ['admin', 'content', 'execution'], formats: ['pdf', 'docx'], requiresAiNarrative: false, requiresClientReleaseForPortal: false, version: '1.0', active: true },
  { id: 'quality_assessment', docType: 'Quality Assessment Report', name: 'QC & Evidence Verification Report', category: 'Operational', layout: 'a4_portrait', workspaces: ['admin', 'execution', 'operations'], formats: ['pdf'], requiresAiNarrative: false, requiresClientReleaseForPortal: false, version: '1.0', active: true },
  { id: 'commercial_proposal', docType: 'Commercial Proposal', name: 'Commercial Expansion Proposal', category: 'Commercial & Legal', layout: 'landscape_16_9', workspaces: ['admin', 'am'], formats: ['pdf', 'docx'], requiresAiNarrative: true, requiresClientReleaseForPortal: true, version: '1.0', active: true },
];

const docHistory                            = [];
const agencyBrandings = new Map                              ();

export function getAgencyBranding(agencyId        , agencyName = 'Opositive')                       {
  return agencyBrandings.get(agencyId) || {
    agencyName,
    legalName: agencyName,
    address: 'Configured in Agency Settings',
    gstin: 'Not configured',
    email: 'billing@agency.invalid',
    signatory: 'Authorized Signatory',
    paymentTerms: 'Net 15 Days',
    footerNote: 'Powered by Sutram · Agency Operating System',
    invoicePrefix: 'INV',
  };
}

export function setAgencyBranding(agencyId        , cfg                      )       {
  agencyBrandings.set(agencyId, cfg);
}

export function listGeneratedDocuments(agencyId        , clientId         )                            {
  return docHistory.filter((d) => d.agencyId === agencyId && (!clientId || d.clientId === clientId));
}

export function canAccessDocument(opts                                                                             )          {
  const isClient = opts.role === 'client_admin' || opts.role === 'client_viewer';
  if (isClient) {
    if (opts.audience !== 'client') return false;
    if (opts.clientId && opts.docClientId && opts.clientId !== opts.docClientId) return false;
  }
  return true;
}

function escPdf(s        )         {
  return String(s || '')
    .replace(/[^\x20-\x7E]/g, (ch) => (ch === '₹' ? 'INR ' : ch === '—' || ch === '–' ? '-' : ' '))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrap(text        , maxChars        )           {
  const words = String(text || '').split(/\s+/);
  const lines           = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = cur ? cur + ' ' + w : w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function renderPdf(req                 , layout                                  )             {
  const W = layout === 'a4_portrait' ? 595 : 960;
  const H = layout === 'a4_portrait' ? 842 : 540;
  const maxWrap = layout === 'a4_portrait' ? 82 : 120;
  const pages             = [];
  let ops           = [];
  let y = H - 130;

  const newPage = (pageNum        ) => {
    ops = [];
    ops.push(`1 1 1 rg 0 0 ${W} ${H} re f`);
    ops.push(`0.063 0.063 0.063 rg 0 ${H - 54} ${W} 54 re f`);
    ops.push(`0.902 0 0 rg 0 ${H - 57} ${W} 3 re f`);
    ops.push(`BT /F2 9 Tf 0.88 0.88 0.88 rg 1 0 0 1 36 ${H - 32} Tm (${escPdf(req.branding.agencyName.toUpperCase() + (req.isSample ? '  |  SAMPLE RECORD' : ''))}) Tj ET`);
    ops.push(`BT /F1 8.5 Tf 0.78 0.78 0.78 rg 1 0 0 1 ${W - 190} ${H - 32} Tm (${escPdf((req.refNo || 'DOC') + '  |  ' + (req.asOfDate || new Date().toISOString().slice(0, 10)))}) Tj ET`);
    ops.push(`BT /F2 17 Tf 0.063 0.063 0.063 rg 1 0 0 1 36 ${H - 86} Tm (${escPdf(req.title)}) Tj ET`);
    if (req.subtitle) {
      ops.push(`BT /F1 9.5 Tf 0.4 0.44 0.52 rg 1 0 0 1 36 ${H - 103} Tm (${escPdf(req.subtitle)}) Tj ET`);
    }
    ops.push(`0.9 0.91 0.92 RG 1 w 36 ${H - 114} m ${W - 36} ${H - 114} l S`);
    // Footer
    ops.push(`0.9 0.91 0.92 RG 0.75 w 36 36 m ${W - 36} 36 l S`);
    ops.push(`BT /F1 8 Tf 0.4 0.44 0.52 rg 1 0 0 1 36 22 Tm (${escPdf(req.branding.footerNote + ' · Generated by ' + req.generatedBy)}) Tj ET`);
    ops.push(`BT /F2 8 Tf 0.063 0.063 0.063 rg 1 0 0 1 ${W - 85} 22 Tm (Page ${pageNum}) Tj ET`);
    pages.push(ops);
    y = H - 134;
  };

  newPage(1);

  for (const sec of req.sections) {
    if (y < 95) newPage(pages.length + 1);
    ops.push(`0.902 0 0 rg 36 ${y - 2} 3 12 re f`);
    ops.push(`BT /F2 11.5 Tf 0.063 0.063 0.063 rg 1 0 0 1 46 ${y} Tm (${escPdf(sec.heading)}) Tj ET`);
    y -= 18;

    for (const para of sec.body || []) {
      for (const ln of wrap(para, maxWrap)) {
        if (y < 58) newPage(pages.length + 1);
        ops.push(`BT /F1 9.5 Tf 0.12 0.12 0.12 rg 1 0 0 1 36 ${y} Tm (${escPdf(ln)}) Tj ET`);
        y -= 14;
      }
      y -= 3;
    }

    if (sec.table && sec.table.rows.length) {
      if (y < 90) newPage(pages.length + 1);
      const colW = Math.floor((W - 72) / Math.max(1, sec.table.headers.length));
      ops.push(`0.063 0.063 0.063 rg 36 ${y - 6} ${W - 72} 20 re f`);
      sec.table.headers.forEach((h, i) => {
        ops.push(`BT /F2 8 Tf 1 1 1 rg 1 0 0 1 ${42 + i * colW} ${y} Tm (${escPdf(h.slice(0, 26))}) Tj ET`);
      });
      y -= 22;
      for (const r of sec.table.rows) {
        if (y < 58) newPage(pages.length + 1);
        ops.push(`0.9 0.91 0.92 RG 0.5 w 36 ${y - 4} m ${W - 36} ${y - 4} l S`);
        r.forEach((cell, i) => {
          ops.push(`BT /F1 8.5 Tf 0.1 0.1 0.1 rg 1 0 0 1 ${42 + i * colW} ${y + 2} Tm (${escPdf(String(cell || '').slice(0, 28))}) Tj ET`);
        });
        y -= 18;
      }
      y -= 8;
    }
    y -= 6;
  }

  const objs           = [];
  const add = (b        ) => { objs.push(b); return objs.length; };
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pParent = add('');
  const pIds           = [];
  for (const pOps of pages) {
    const stream = pOps.join('\n');
    const cId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pIds.push(add(`<< /Type /Page /Parent ${pParent} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cId} 0 R >>`));
  }
  objs[pParent - 1] = `<< /Type /Pages /Kids [${pIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pIds.length} >>`;
  const cat = add(`<< /Type /Catalog /Pages ${pParent} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objs.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

// Minimal valid ZIP (store method, CRC32) for real OOXML .docx generation
function crc32(bytes            )         {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries                                      )             {
  const enc = new TextEncoder();
  const locals               = [];
  const centrals               = [];
  let offset = 0;
  for (const e of entries) {
    const nameB = enc.encode(e.name);
    const crc = crc32(e.data);
    const lh = new Uint8Array(30 + nameB.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true); lv.setUint32(22, e.data.length, true); lv.setUint16(26, nameB.length, true);
    lh.set(nameB, 30);
    locals.push(lh, e.data);

    const ch = new Uint8Array(46 + nameB.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, e.data.length, true); cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, nameB.length, true); cv.setUint32(42, offset, true);
    ch.set(nameB, 46);
    centrals.push(ch);
    offset += lh.length + e.data.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const b of locals) { out.set(b, pos); pos += b.length; }
  for (const b of centrals) { out.set(b, pos); pos += b.length; }
  out.set(eocd, pos);
  return out;
}

function renderDocx(req                 )             {
  const escXml = (s        ) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const p = (txt        , bold = false) =>
    `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${escXml(txt)}</w:t></w:r></w:p>`;
  const bodyParts           = [p(`${req.branding.agencyName} — ${req.title}`, true)];
  if (req.subtitle) bodyParts.push(p(req.subtitle));
  for (const s of req.sections) {
    bodyParts.push(p(s.heading, true));
    for (const ln of s.body || []) bodyParts.push(p(ln));
    if (s.table) {
      bodyParts.push(p(s.table.headers.join(' | '), true));
      for (const r of s.table.rows) bodyParts.push(p(r.join(' | ')));
    }
  }
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyParts.join('')}</w:body></w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const enc = new TextEncoder();
  return buildZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(docXml) },
  ]);
}

function renderSpreadsheet(req                 , sep        )             {
  const rows             = [[req.title, req.clientName || req.branding.agencyName, req.asOfDate || '']];
  for (const s of req.sections) {
    rows.push([s.heading]);
    if (s.table) {
      rows.push(s.table.headers);
      rows.push(...s.table.rows);
    } else {
      for (const b of s.body || []) rows.push([b]);
    }
  }
  const body = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(sep)).join('\n');
  return new TextEncoder().encode(body);
}

export function generateDocument(req                 )                          {
  if (!canAccessDocument({ role: req.role, audience: req.audience, clientId: req.clientId, docClientId: req.clientId })) {
    throw new Error('Unauthorized document generation request.');
  }
  const tpl = DOCUMENT_TEMPLATES.find((t) => t.id === req.templateId) || DOCUMENT_TEMPLATES[0];
  const safeAgency = req.branding.agencyName.replace(/[^a-zA-Z0-9_-]+/g, '');
  const safeClient = (req.clientName || 'Agency').replace(/[^a-zA-Z0-9_-]+/g, '');
  const safeType = tpl.docType.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const dateTag = (req.asOfDate || new Date().toISOString().slice(0, 10));

  let bytes            ;
  let mimeType        ;
  let ext        ;

  if (req.format === 'docx') {
    bytes = renderDocx(req);
    mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    ext = 'docx';
  } else if (req.format === 'csv' || req.format === 'excel') {
    bytes = renderSpreadsheet(req, req.format === 'csv' ? ',' : '\t');
    mimeType = req.format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/vnd.ms-excel;charset=utf-8;';
    ext = req.format === 'csv' ? 'csv' : 'xls';
  } else {
    bytes = renderPdf(req, tpl.layout);
    mimeType = 'application/pdf';
    ext = 'pdf';
  }

  const prevVersions = docHistory.filter((d) => d.agencyId === req.agencyId && d.templateId === req.templateId && d.clientId === req.clientId).length;
  const rec                          = {
    id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    templateId: req.templateId,
    agencyId: req.agencyId,
    clientId: req.clientId,
    clientName: req.clientName,
    title: req.title,
    format: req.format,
    mimeType,
    filename: `${safeAgency}_${safeClient}_${safeType}_${req.refNo ? req.refNo + '_' : ''}${dateTag}.${ext}`,
    sizeBytes: bytes.length,
    version: prevVersions + 1,
    generatedBy: req.generatedBy,
    createdAt: new Date().toISOString(),
    audience: req.audience,
    approvalStatus: tpl.requiresClientReleaseForPortal && req.audience === 'client' ? 'Released' : 'Approved',
    bytes,
  };
  docHistory.unshift(rec);
  if (docHistory.length > 200) docHistory.length = 200;
  return rec;
}

export function triggerDocumentDownload(rec                         )       {
  const blob = new Blob([rec.bytes                       ], { type: rec.mimeType });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = rec.filename;
  a.click();
  URL.revokeObjectURL(a.href);
}


//# sourceURL=src\core\documentEngine.ts