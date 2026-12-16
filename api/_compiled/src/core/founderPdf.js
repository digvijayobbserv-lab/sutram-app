// Pure TypeScript Executive 16:9 Landscape PDF Generator (5-Page & 7-Page) for Sutram Founder's Report.
// Produces a valid binary PDF (%PDF-1.4) with Sutram Red (#E60000), Primary Black (#101010), and clean typography.

export function classifyClientHealth(score               )                                                                                                          {
  if (score === null) return { label: 'Insufficient Data', tone: 'gray' };
  if (score >= 80) return { label: 'On Track', tone: 'green' };
  if (score >= 65) return { label: 'Needs Attention', tone: 'amber' };
  if (score >= 50) return { label: 'Off Track', tone: 'amber' };
  return { label: 'At Risk', tone: 'red' };
}

export function classifyDeliveryHealth(verified        , expected        )                                                      {
  if (expected <= 0) return { label: 'Not Yet Due', tone: 'gray', pct: null };
  const pct = Math.round((verified / expected) * 100);
  if (pct >= 100) return { label: 'On Schedule', tone: 'green', pct };
  if (pct >= 80) return { label: 'On Track', tone: 'green', pct };
  if (pct >= 50) return { label: 'Needs Attention', tone: 'amber', pct };
  return { label: 'Off Track', tone: 'red', pct };
}

                                 
                
                     
                      
                   
                      
                 
               
                       
                       
                      
                      
                            
                     
                      
                        
                    
                     
                           
    
                  
                         
                    
                           
                     
                   
                         
                      
    
                     
            
                 
                    
               
                     
                            
                     
                      
                        
                    
                     
                               
                          
                               
                        
                   
                       
      
            
                                 
                   
                  
                   
                   
                  
                 
                
      
 

const fmtInr = (minor        ) => {
  const r = Math.round(minor / 100);
  return 'INR ' + r.toLocaleString('en-IN');
};

function escPdf(s        )         {
  return String(s || '')
    .replace(/[^\x20-\x7E]/g, (ch) => (ch === '₹' ? 'INR ' : ch === '—' || ch === '–' ? '-' : ' '))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text        , maxChars        )           {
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

class PageCanvas {
  ops           = [];
  rect(x        , y        , w        , h        , rgb                          , fill = true) {
    this.ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} ${fill ? 'rg' : 'RG'}`);
    this.ops.push(`${x} ${y} ${w} ${h} re ${fill ? 'f' : 'S'}`);
  }
  line(x1        , y1        , x2        , y2        , rgb                          , lw = 1) {
    this.ops.push(`${lw} w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ${x1} ${y1} m ${x2} ${y2} l S`);
  }
  text(x        , y        , str        , size = 10, bold = false, rgb                           = [0.09, 0.09, 0.09]) {
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg 1 0 0 1 ${x} ${y} Tm (${escPdf(str)}) Tj ET`);
  }
}

const BLK                           = [0.063, 0.063, 0.063];
const RED                           = [0.902, 0.0, 0.0];
const GRY                           = [0.4, 0.439, 0.522];
const BDR                           = [0.898, 0.906, 0.922];
const BG                           = [0.969, 0.969, 0.973];
const WHT                           = [1, 1, 1];
const GRN                           = [0.086, 0.639, 0.29];
const AMB                           = [0.851, 0.467, 0.024];

function startSlide(title        , subtitle        , data                , pageNum        , totalPages        )             {
  const c = new PageCanvas();
  c.rect(0, 0, 960, 540, WHT, true);
  c.rect(0, 488, 960, 52, BLK, true);
  c.rect(0, 485, 960, 3, RED, true);
  c.text(36, 514, `SUTRAM  |  ${data.agencyName.toUpperCase()}  |  FOUNDER'S BUSINESS INTELLIGENCE`, 9, true, [0.8, 0.8, 0.8]);
  c.text(720, 514, `As of ${data.asOfDate}  |  ${data.periodLabel}`, 9, false, [0.8, 0.8, 0.8]);
  c.text(36, 452, title, 22, true, BLK);
  c.text(36, 434, subtitle, 10, false, GRY);
  c.line(36, 424, 924, 424, BDR, 1);
  // Footer
  c.line(36, 36, 924, 36, BDR, 0.75);
  c.text(36, 20, `${data.title} · Generated by ${data.generatedBy}`, 8, false, GRY);
  c.text(865, 20, `Page ${pageNum} of ${totalPages}`, 8, true, BLK);
  return c;
}

function drawKpiStrip(c            , y        , items                                                                       ) {
  const w = Math.floor(888 / items.length);
  c.rect(36, y, 888, 62, BG, true);
  c.rect(36, y, 888, 62, BDR, false);
  items.forEach((it, idx) => {
    const x = 48 + idx * w;
    if (idx > 0) c.line(36 + idx * w, y + 10, 36 + idx * w, y + 52, BDR, 1);
    c.text(x, y + 42, it.label, 8, false, GRY);
    c.text(x, y + 18, it.value, 14, true, it.accent || BLK);
  });
}

function drawTable(c            , startY        , cols                                , rows            ) {
  c.rect(36, startY, 888, 24, BLK, true);
  cols.forEach((col) => c.text(col.x, startY + 8, col.label, 8, true, WHT));
  let y = startY - 22;
  rows.slice(0, 10).forEach((r, idx) => {
    if (idx % 2 === 1) c.rect(36, y, 888, 22, BG, true);
    c.line(36, y, 924, y, BDR, 0.5);
    cols.forEach((col, ci) => c.text(col.x, y + 7, (r[ci] || '').slice(0, 32), 8.5, ci === 0, BLK));
    y -= 22;
  });
}

export function buildFounderPdfBytes(data                , format            = '7')             {
  const total = format === '5' ? 5 : 7;
  const f = data.financials;
  const h = data.healthSummary;
  const slides               = [];

  // PAGE 1 — Business at a Glance
  {
    const c = startSlide('Business at a Glance', 'Executive Financial Position, Portfolio Health & Key Leadership Insights', data, 1, total);
    drawKpiStrip(c, 344, [
      { label: 'Current MRR', value: fmtInr(f.currentMrr), accent: BLK },
      { label: 'Net New MRR', value: fmtInr(f.netNewMrr), accent: f.netNewMrr >= 0 ? GRN : RED },
      { label: 'Expected Billing', value: fmtInr(f.expectedBilling) },
      { label: 'Invoices Raised', value: fmtInr(f.invoiced) },
      { label: 'Collections', value: fmtInr(f.collected), accent: GRN },
      { label: 'Outstanding', value: fmtInr(f.outstanding), accent: f.outstanding > 0 ? AMB : BLK },
    ]);
    drawKpiStrip(c, 268, [
      { label: 'Active Clients', value: String(h.totalClients) },
      { label: 'On Track', value: String(h.onTrack), accent: GRN },
      { label: 'Needs Attention', value: String(h.needsAttention), accent: AMB },
      { label: 'Off Track', value: String(h.offTrack), accent: AMB },
      { label: 'At Risk Clients', value: String(h.atRisk), accent: h.atRisk ? RED : BLK },
      { label: 'At-Risk MRR Exposure', value: fmtInr(h.atRiskMrr), accent: h.atRiskMrr ? RED : BLK },
    ]);
    c.text(36, 236, 'Executive Intelligence & Key Findings', 12, true, BLK);
    let iy = 212;
    data.insights.slice(0, 5).forEach((ins) => {
      c.rect(36, iy + 2, 4, 10, RED, true);
      wrapText(ins, 115).slice(0, 2).forEach((ln) => {
        c.text(48, iy, ln, 9.5, false, BLK);
        iy -= 14;
      });
      iy -= 4;
    });
    if (data.notes) c.text(36, 56, `Leadership Note: ${data.notes.slice(0, 120)}`, 8.5, false, GRY);
    slides.push(c);
  }

  // PAGE 2 — Revenue Growth & Retainer Movement (7-page) OR Combined Revenue & Billing (5-page)
  if (format === '7') {
    const c = startSlide('Revenue Growth & Retainer Movement', 'Recurring Revenue Waterfall, Service Contribution & Retainer Register', data, 2, total);
    drawKpiStrip(c, 344, [
      { label: 'Opening MRR', value: fmtInr(f.openingMrr) },
      { label: 'New & Expansion', value: fmtInr(Math.max(0, f.netNewMrr)), accent: GRN },
      { label: 'Contraction / Churn', value: fmtInr(Math.max(0, -f.netNewMrr)), accent: RED },
      { label: 'Closing Current MRR', value: fmtInr(f.currentMrr), accent: BLK },
      { label: 'Growth %', value: `${f.growthPct}%`, accent: f.growthPct >= 0 ? GRN : RED },
    ]);
    drawTable(c, 294, [
      { label: 'Client', x: 44 }, { label: 'Service', x: 240 }, { label: 'Retainer (Pre-Tax)', x: 430 },
      { label: 'Billing Status', x: 600 }, { label: 'Health', x: 770 },
    ], data.clients.map((cl) => [
      cl.name, cl.service, fmtInr(cl.retainer), cl.unbilled > 0 ? 'Pending Invoice' : 'Invoiced', cl.healthLabel,
    ]));
    slides.push(c);
  }

  // PAGE 3 (or 2 in 5-page) — Billing, Collections & Revenue Realization
  {
    const c = startSlide('Billing, Collections & Revenue Realization', 'Expected Billing vs Invoiced vs Collections & Client Receivables', data, slides.length + 1, total);
    drawKpiStrip(c, 344, [
      { label: 'Expected Billing', value: fmtInr(f.expectedBilling) },
      { label: 'Invoice Raised', value: fmtInr(f.invoiced) },
      { label: 'Invoice Not Raised', value: fmtInr(f.unbilled), accent: f.unbilled ? AMB : BLK },
      { label: 'Collections Received', value: fmtInr(f.collected), accent: GRN },
      { label: 'Outstanding', value: fmtInr(f.outstanding), accent: f.outstanding ? AMB : BLK },
      { label: 'Overdue (Subset)', value: fmtInr(f.overdue), accent: f.overdue ? RED : BLK },
    ]);
    drawTable(c, 294, [
      { label: 'Client', x: 44 }, { label: 'Retainer', x: 210 }, { label: 'Invoiced', x: 340 },
      { label: 'Collected', x: 470 }, { label: 'Outstanding', x: 600 }, { label: 'Overdue', x: 730 }, { label: 'Unbilled', x: 830 },
    ], data.clients.map((cl) => [
      cl.name, fmtInr(cl.retainer), fmtInr(cl.invoiced), fmtInr(cl.collected), fmtInr(cl.outstanding), fmtInr(cl.overdue), fmtInr(cl.unbilled),
    ]));
    slides.push(c);
  }

  // PAGE 4 (or 3 in 5-page) — Client Portfolio Health & Retention Risk
  {
    const c = startSlide('Client Portfolio Health & Retention Risk', 'Multidimensional Health Assessment Sorted by Leadership Intervention Priority', data, slides.length + 1, total);
    drawKpiStrip(c, 344, [
      { label: 'On Track (80-100)', value: `${h.onTrack} Clients`, accent: GRN },
      { label: 'Needs Attention (65-79)', value: `${h.needsAttention} Clients`, accent: AMB },
      { label: 'Off Track (50-64)', value: `${h.offTrack} Clients`, accent: AMB },
      { label: 'At Risk (<50)', value: `${h.atRisk} Clients`, accent: RED },
      { label: 'Insufficient Data', value: `${h.insufficient} Clients` },
    ]);
    drawTable(c, 294, [
      { label: 'Client', x: 44 }, { label: 'Service', x: 185 }, { label: 'AM', x: 315 },
      { label: 'Retainer', x: 430 }, { label: 'Delivery', x: 540 }, { label: 'Overall Health', x: 650 }, { label: 'Primary Reason', x: 770 },
    ], data.clients.map((cl) => [
      cl.name, cl.service, cl.am, fmtInr(cl.retainer), cl.deliveryLabel, cl.healthLabel, cl.reason,
    ]));
    slides.push(c);
  }

  // PAGE 5 (7-page only) — Client Performance, Impact & Delivery
  if (format === '7') {
    const c = startSlide('Client Performance, Impact & Delivery', 'Scope Delivery Attainment vs Multidimensional Client Outcomes', data, 5, total);
    drawTable(c, 376, [
      { label: 'Client', x: 44 }, { label: 'Service', x: 195 }, { label: 'Delivery Attainment', x: 345 },
      { label: 'Overall Health', x: 495 }, { label: 'Recommended Next Action', x: 640 },
    ], data.clients.map((cl) => [
      cl.name, cl.service, cl.deliveryPct !== null ? `${cl.deliveryPct}% (${cl.deliveryLabel})` : cl.deliveryLabel, cl.healthLabel, cl.nextAction,
    ]));
    slides.push(c);
  }

  // PAGE 6 (or 4 in 5-page) — Business Risks, Retention & Growth Opportunities
  {
    const c = startSlide('Business Risks, Retention & Growth Opportunities', 'At-Risk Exposure, Operational Bottlenecks & Uncontracted Expansion Pipeline', data, slides.length + 1, total);
    drawKpiStrip(c, 344, [
      { label: 'At-Risk MRR Exposure', value: fmtInr(h.atRiskMrr), accent: RED },
      { label: 'Unbilled Commitments', value: fmtInr(f.unbilled), accent: AMB },
      { label: 'Overdue Receivables', value: fmtInr(f.overdue), accent: RED },
      { label: 'Growth Pipeline (Potential)', value: fmtInr(f.growthPipeline), accent: GRN },
    ]);
    c.text(36, 308, 'Key Risks & Expansion Highlights', 11, true, BLK);
    let ry = 284;
    data.clients.filter((cl) => cl.healthLabel !== 'On Track' || cl.unbilled > 0 || cl.overdue > 0).forEach((cl) => {
      c.text(44, ry, `- ${cl.name} (${fmtInr(cl.retainer)}): ${cl.healthLabel} | ${cl.reason} | Action: ${cl.nextAction}`, 9, false, BLK);
      ry -= 18;
    });
    slides.push(c);
  }

  // PAGE 7 (or 5 in 5-page) — Leadership Priorities & Recommended Interventions
  {
    const c = startSlide('Leadership Priorities & Recommended Interventions', 'Prioritized P1 / P2 / P3 Actions with Clear Ownership & Target Dates', data, total, total);
    drawTable(c, 376, [
      { label: 'Pri', x: 44 }, { label: 'Client / Area', x: 85 }, { label: 'Issue / Opportunity', x: 225 },
      { label: 'Recommended Action', x: 455 }, { label: 'Owner', x: 705 }, { label: 'Target', x: 840 },
    ], data.actions.slice(0, 8).map((a) => [
      a.priority, a.target, a.issue, a.action, a.owner, a.due,
    ]));
    slides.push(c);
  }

  return compilePdfObjects(slides);
}

function compilePdfObjects(slides              )             {
  const objects           = [];
  const addObj = (body        ) => {
    objects.push(body);
    return objects.length;
  };
  const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pagesId = addObj(''); // placeholder
  const pageIds           = [];

  for (const s of slides) {
    const stream = s.ops.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 960 540] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  }
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets           = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

export function downloadFounderPdf(data                , format            = '7')       {
  const bytes = buildFounderPdfBytes(data, format);
  const blob = new Blob([bytes                       ], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sutram-founders-report-${data.asOfDate}-${format}p.pdf`;
  a.click();
  URL.revokeObjectURL(a.href);
}


//# sourceURL=src\core\founderPdf.ts