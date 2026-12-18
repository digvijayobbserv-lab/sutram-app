// Pure TypeScript 5-Page 16:9 Presentation PDF Generator for Published Client Performance Reports.
// Landscape 960 x 540 pt (16:9), selectable text, vector bar charts, clickable PDF URI annotations for proof URLs,
// custom Type3 Rupee symbol (U+20B9) + ToUnicode CMap, and Sutram #E60000 / #101010 / #FFFFFF identity.

                                                               

                                               
                      
                    
                    
                  
                   
                        
 

                                           
                
                  
              
                 
 

                                            
                        
                         
                         
                           
                                                                                                                    
                                  
                          
 

                                      
                   
                     
                   
                     
                         
                         
                                                                             
                               
                                   
                                 
                             
                                      
                  
                            
                                          
                         
                         
                       
                        
                        
                                        
                                                   
                                            
                                                                                             
                   
                         
                          
                              
                               
           
                   
                                
                           
                           
                             
                          
                                      
                            
           
                             
                                                     
                                                             
                                                               
                            
                                                                                    
                                      
                           
 

                                    

const BLK      = [0.063, 0.063, 0.063]; // #101010
const DRK      = [0.118, 0.118, 0.129]; // #1E1E21
const RED      = [0.902, 0.0, 0.0]; // #E60000
const GRY      = [0.392, 0.455, 0.545]; // #64748B
const MUTE      = [0.58, 0.639, 0.722]; // #94A3B8
const BDR      = [0.898, 0.906, 0.922]; // #E5E7EB
const BG      = [0.969, 0.969, 0.973]; // #F7F7F8
const WHT      = [1, 1, 1];
const GRN      = [0.086, 0.639, 0.29]; // #16A34A
const AMB      = [0.851, 0.467, 0.024]; // #D97706
const BG_GRN      = [0.929, 0.988, 0.949];
const BG_AMB      = [1.0, 0.976, 0.902];
const BG_RED      = [0.996, 0.937, 0.937];

function sanitizeAscii(s        )         {
  return String(s || '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022|\u00B7/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E\u20B9]/g, ' ');
}

function escPdfSeg(s        )         {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function estimateTextWidth(s        , size        , bold         )         {
  const clean = sanitizeAscii(s);
  const factor = bold ? 0.56 : 0.52;
  let w = 0;
  for (const ch of clean) {
    if (ch === '\u20B9') w += size * 0.62;
    else if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '!' || ch === '.' || ch === ',') w += size * 0.28;
    else if (ch === 'W' || ch === 'M') w += size * 0.82;
    else w += size * factor;
  }
  return w;
}

function fitString(s        , maxWidth        , size        , bold = false)         {
  const clean = sanitizeAscii(s);
  if (estimateTextWidth(clean, size, bold) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 3 && estimateTextWidth(out + '...', size, bold) > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.trimEnd() + '...';
}

function wrapLines(text        , maxWidth        , size        , bold = false, maxLines = 4)           {
  const clean = sanitizeAscii(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines           = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (estimateTextWidth(candidate, size, bold) <= maxWidth) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.length > 0) {
    lines[maxLines - 1] = fitString(lines[maxLines - 1], maxWidth, size, bold);
  }
  return lines;
}

                    
                                                                           
              
 

class PageCanvas {
  ops           = [];
  annots             = [];

          rgbStr(c     )         {
    return `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`;
  }

          py(topY        )         {
    return 540 - topY;
  }

  rect(x        , topY        , w        , h        , opts                                                   = {}) {
    const yBottom = 540 - topY - h;
    if (opts.fill) this.ops.push(`${this.rgbStr(opts.fill)} rg`);
    if (opts.stroke) {
      this.ops.push(`${this.rgbStr(opts.stroke)} RG`);
      this.ops.push(`${(opts.lineWidth ?? 0.75).toFixed(2)} w`);
    }
    this.ops.push(`${x.toFixed(1)} ${yBottom.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`);
    if (opts.fill && opts.stroke) this.ops.push('B');
    else if (opts.fill) this.ops.push('f');
    else this.ops.push('S');
  }

  line(x1        , topY1        , x2        , topY2        , color     , width = 0.75) {
    this.ops.push(`${this.rgbStr(color)} RG`);
    this.ops.push(`${width.toFixed(2)} w`);
    this.ops.push(`${x1.toFixed(1)} ${this.py(topY1).toFixed(1)} m ${x2.toFixed(1)} ${this.py(topY2).toFixed(1)} l S`);
  }

  circle(cx        , topCy        , r        , opts                                                  ) {
    const cy = this.py(topCy);
    const k = 0.5522847498 * r;
    if (opts.fill) this.ops.push(`${this.rgbStr(opts.fill)} rg`);
    if (opts.stroke) {
      this.ops.push(`${this.rgbStr(opts.stroke)} RG`);
      this.ops.push(`${(opts.lineWidth ?? 1).toFixed(2)} w`);
    }
    this.ops.push(
      `${(cx + r).toFixed(1)} ${cy.toFixed(1)} m ` +
        `${(cx + r).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx + k).toFixed(1)} ${(cy + r).toFixed(1)} ${cx.toFixed(1)} ${(cy + r).toFixed(1)} c ` +
        `${(cx - k).toFixed(1)} ${(cy + r).toFixed(1)} ${(cx - r).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx - r).toFixed(1)} ${cy.toFixed(1)} c ` +
        `${(cx - r).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx - k).toFixed(1)} ${(cy - r).toFixed(1)} ${cx.toFixed(1)} ${(cy - r).toFixed(1)} c ` +
        `${(cx + k).toFixed(1)} ${(cy - r).toFixed(1)} ${(cx + r).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx + r).toFixed(1)} ${cy.toFixed(1)} c h`,
    );
    if (opts.fill && opts.stroke) this.ops.push('B');
    else if (opts.fill) this.ops.push('f');
    else this.ops.push('S');
  }

  text(
    str        ,
    x        ,
    topY        ,
    opts                                                                                                                           = {},
  ) {
    const size = opts.size ?? 12;
    const bold = Boolean(opts.bold);
    const color = opts.color ?? BLK;
    let clean = sanitizeAscii(str);
    if (opts.maxWidth) clean = fitString(clean, opts.maxWidth, size, bold);
    const width = estimateTextWidth(clean, size, bold);
    let drawX = x;
    if (opts.align === 'right') drawX = x - width;
    else if (opts.align === 'center') drawX = x - width / 2;
    const baselineY = this.py(topY) - size * 0.78;
    const baseFont = bold ? '/F2' : '/F1';

    this.ops.push('BT');
    this.ops.push(`${this.rgbStr(color)} rg`);
    this.ops.push(`1 0 0 1 ${drawX.toFixed(1)} ${baselineY.toFixed(1)} Tm`);

    if (!clean.includes('\u20B9')) {
      this.ops.push(`${baseFont} ${size.toFixed(1)} Tf (${escPdfSeg(clean)}) Tj`);
    } else {
      const parts = clean.split('\u20B9');
      parts.forEach((p, idx) => {
        if (p) this.ops.push(`${baseFont} ${size.toFixed(1)} Tf (${escPdfSeg(p)}) Tj`);
        if (idx < parts.length - 1) this.ops.push(`/F3 ${size.toFixed(1)} Tf (\\244) Tj`);
      });
    }
    this.ops.push('ET');

    if (opts.linkUrl && /^https?:\/\//i.test(opts.linkUrl)) {
      this.annots.push({
        rect: [drawX, baselineY - 2, drawX + Math.max(40, width), baselineY + size + 2],
        url: opts.linkUrl,
      });
    }
  }

  badge(label        , x        , topY        , bg     , fg     , minWidth = 56, height = 16)         {
    const txtW = estimateTextWidth(label, 8.5, true);
    const w = Math.max(minWidth, txtW + 14);
    this.rect(x, topY, w, height, { fill: bg });
    this.text(label, x + w / 2, topY + 3.5, { size: 8.5, bold: true, color: fg, align: 'center' });
    return w;
  }

  drawChrome(data                     , pageNum        , kicker        , heading        ) {
    this.rect(0, 0, 960, 540, { fill: WHT });
    this.rect(0, 0, 960, 4, { fill: RED });
    this.text(kicker.toUpperCase(), 44, 24, { size: 9, bold: true, color: RED });
    this.text(heading, 44, 38, { size: 22, bold: true, color: BLK, maxWidth: 660 });
    this.text(`${data.clientName}  |  ${data.reportType} Report`, 916, 28, { size: 9, bold: true, color: GRY, align: 'right', maxWidth: 230 });
    this.line(44, 72, 916, 72, BDR, 0.75);

    this.line(44, 504, 916, 504, BDR, 0.6);
    this.text(`Sutram Client Performance Report  |  ${data.agencyName} x ${data.clientName}  |  Period: ${data.periodFrom} to ${data.periodTo}`, 44, 514, {
      size: 8.5,
      color: GRY,
      maxWidth: 640,
    });
    this.text(`Page ${pageNum} of 5  |  v${data.version}`, 916, 514, { size: 8.5, color: GRY, align: 'right' });
  }
}

function monogramFor(name        )         {
  const words = String(name || 'CL').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return String(words[0] || 'CL').slice(0, 2).toUpperCase();
}

export function buildClientReportFilename(clientName        , reportDate         )         {
  const safeClient =
    String(clientName || 'Client')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Client';
  const dt = (reportDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  return `${safeClient}_Performance_Report_${dt}.pdf`;
}

export function buildClientPerformancePdfBytes(data                     )             {
  const slides               = [];
  const monogram = monogramFor(data.clientName);

  // =========================================================================
  // PAGE 1: Client Performance Report Cover
  // =========================================================================
  const p1 = new PageCanvas();
  p1.rect(0, 0, 960, 540, { fill: BLK });
  p1.rect(0, 0, 960, 5, { fill: RED });
  p1.line(680, 0, 960, 260, [0.22, 0.04, 0.04], 1.2);
  p1.circle(864, 96, 36, { stroke: [0.45, 0.06, 0.06], lineWidth: 1.4 });

  p1.rect(48, 52, 54, 54, { fill: RED });
  p1.text(monogram, 75, 69, { size: 19, bold: true, color: WHT, align: 'center' });
  p1.text(`SUTRAM  |  ${data.agencyName.toUpperCase()}`, 116, 58, { size: 10, bold: true, color: RED });
  p1.text('Client Performance & Impact Report', 116, 76, { size: 11, color: MUTE });

  p1.text('Client Performance', 48, 150, { size: 40, bold: true, color: WHT, maxWidth: 840 });
  p1.text('Report.', 48, 196, { size: 40, bold: true, color: RED, maxWidth: 400 });
  p1.text(data.clientName, 48, 258, { size: 22, bold: true, color: WHT, maxWidth: 820 });
  p1.text(`${data.projectName}  |  ${data.clientIndustry}`, 48, 288, { size: 12, color: MUTE, maxWidth: 740 });

  p1.line(48, 344, 912, 344, [0.22, 0.22, 0.24], 0.8);
  const coverMeta                          = [
    ['Report Period', `${data.periodFrom} to ${data.periodTo}`],
    ['Report Type', `${data.reportType} Review`],
    ['Engaged Services', data.engagedServices.join(', ') || data.projectName],
    ['Account Manager', data.accountManagerName || data.agencyName],
  ];
  coverMeta.forEach(([k, v], i) => {
    const x = 48 + i * 216;
    p1.text(k.toUpperCase(), x, 370, { size: 8.5, bold: true, color: MUTE });
    p1.text(v, x, 388, { size: 12, bold: true, color: WHT, maxWidth: 202 });
  });

  p1.rect(48, 444, 864, 48, { fill: DRK });
  p1.text(`Generated: ${data.generatedDate}   |   Report Version: v${data.version}`, 66, 461, { size: 10, color: WHT, maxWidth: 460 });
  p1.text(`Powered by Sutram Agency OS`, 894, 461, { size: 10, bold: true, color: MUTE, align: 'right' });
  slides.push(p1);

  // =========================================================================
  // PAGE 2: Executive Performance Summary (KPIs + Channel Metrics + Bar Chart)
  // =========================================================================
  const p2 = new PageCanvas();
  p2.drawChrome(data, 2, '01 · EXECUTIVE SUMMARY', 'Executive Performance Summary');

  const kpis                                       = [
    ['Delivery Completion', `${data.completionPct}%`, data.previousCompletionPct != null ? `Prev period: ${data.previousCompletionPct}%` : `${data.approvedCount}/${data.committedCount} approved`, data.completionPct >= 80 ? GRN : data.completionPct >= 55 ? AMB : RED],
    ['Completed Work', String(data.completedCount), `Out of ${data.committedCount} committed`, BLK],
    ['Pending Execution', String(data.pendingCount), 'In progress / scheduled', data.pendingCount ? AMB : GRN],
    ['Delivery Status', data.completionPct >= 80 ? 'On Track' : data.completionPct >= 50 ? 'Attention' : 'Recovery Focus', `${data.engagedServices.length} active stream(s)`, data.completionPct >= 80 ? GRN : AMB],
  ];

  kpis.forEach(([lbl, val, sub, accent], i) => {
    const x = 44 + i * 222;
    p2.rect(x, 88, 206, 86, { fill: WHT, stroke: BDR, lineWidth: 0.75 });
    p2.rect(x, 88, 4, 86, { fill: accent });
    p2.text(lbl.toUpperCase(), x + 14, 98, { size: 8.5, bold: true, color: GRY });
    p2.text(val, x + 14, 116, { size: 22, bold: true, color: accent, maxWidth: 180 });
    p2.text(sub, x + 14, 148, { size: 9, color: GRY, maxWidth: 180 });
  });

  // Left Visual: Progress Bars by Metric / Service
  p2.rect(44, 190, 426, 232, { fill: WHT, stroke: BDR });
  p2.text('SERVICE COMPLETION PROGRESS', 58, 204, { size: 9.5, bold: true, color: BLK });
  const bars = data.serviceBreakdown.slice(0, 5);
  bars.forEach((sb, idx) => {
    const y = 232 + idx * 36;
    p2.text(sb.serviceName, 58, y, { size: 9.5, bold: true, color: BLK, maxWidth: 230 });
    p2.text(`${sb.approved}/${sb.committed} (${sb.completionPct}%)`, 454, y, { size: 9, bold: true, color: GRY, align: 'right' });
    p2.rect(58, y + 15, 396, 8, { fill: BG });
    const barW = Math.max(4, Math.round((Math.min(100, sb.completionPct) / 100) * 396));
    p2.rect(58, y + 15, barW, 8, { fill: sb.completionPct >= 80 ? GRN : sb.completionPct >= 50 ? AMB : RED });
  });

  // Right Visual: Channel-Specific Metrics (Reddit + SEO/GEO/GSC/GA4 — never hardcoded!)
  p2.rect(486, 190, 430, 232, { fill: WHT, stroke: BDR });
  p2.text('CHANNEL OUTCOME & VISIBILITY METRICS', 502, 204, { size: 9.5, bold: true, color: BLK });

  let cy = 232;
  if (data.redditMetrics) {
    p2.rect(502, cy, 398, 72, { fill: BG });
    p2.text('REDDIT MARKETING TELEMETRY', 514, cy + 8, { size: 8.5, bold: true, color: RED });
    p2.text(`Threads Submitted: ${data.redditMetrics.threadsCount}   |   Comments: ${data.redditMetrics.commentsCount}   |   Live Verified URLs: ${data.redditMetrics.verifiedLiveLinks}`, 514, cy + 26, { size: 9.5, bold: true, color: BLK, maxWidth: 374 });
    p2.text(data.redditMetrics.engagementSummary || 'Live karma & traffic attribution requires external Reddit insights sync.', 514, cy + 44, { size: 8.5, color: GRY, maxWidth: 374 });
    cy += 84;
  }
  if (data.seoGeoMetrics) {
    const sg = data.seoGeoMetrics;
    p2.rect(502, cy, 398, 86, { fill: BG });
    p2.text('SEO / GEO & SEARCH VISIBILITY', 514, cy + 8, { size: 8.5, bold: true, color: BLK });
    const gscText =
      sg.impressions != null || sg.clicks != null
        ? `GSC Impressions: ${(sg.impressions ?? 0).toLocaleString('en-IN')}   |   Clicks: ${(sg.clicks ?? 0).toLocaleString('en-IN')}   |   GA4 Sessions: ${(sg.sessions ?? 0).toLocaleString('en-IN')}`
        : 'GSC & GA4 analytics metrics not yet connected to this workspace.';
    p2.text(gscText, 514, cy + 26, { size: 9.5, bold: true, color: BLK, maxWidth: 374 });
    p2.text(`AI Visibility / GEO Deliverables: ${sg.aiVisibilityItems ?? 0}   |   ${sg.rankingSummary || 'Verified URLs tracked in Deliverable Proof'}`, 514, cy + 46, { size: 8.5, color: GRY, maxWidth: 374 });
  } else if (!data.redditMetrics) {
    p2.text('Delivery outputs recorded cleanly. Connect GA4 or Google Search Console in Integrations to display traffic & search metrics.', 502, cy + 12, { size: 9.5, color: GRY, maxWidth: 396 });
  }

  // Missing Information / Highlights strip
  p2.rect(44, 434, 872, 56, { fill: BG_AMB, stroke: BDR });
  p2.text('DATA COMPLETENESS & HIGHLIGHTS', 58, 443, { size: 8.5, bold: true, color: AMB });
  const noticeLine = data.missingDataFlags.length
    ? `Unavailable telemetry noted transparently: ${data.missingDataFlags.slice(0, 2).join(' | ')}`
    : data.insights.workingWell[0] || `Verified deliverables completed smoothly across ${data.periodFrom} to ${data.periodTo}.`;
  wrapLines(noticeLine, 840, 9.5, false, 2).forEach((ln, idx) => p2.text(ln, 58, 459 + idx * 13, { size: 9.5, color: BLK }));
  slides.push(p2);

  // =========================================================================
  // PAGE 3: Deliverable Performance & Approved Evidence Links
  // =========================================================================
  const p3 = new PageCanvas();
  p3.drawChrome(data, 3, '02 · DELIVERABLE EXECUTION', 'Deliverable Performance & Proof of Work');

  // Visual 4-bar Aggregate Comparison (Committed vs Completed vs Pending vs Approved)
  p3.rect(44, 88, 410, 148, { fill: WHT, stroke: BDR });
  p3.text('EXECUTION SUMMARY (UNITS)', 58, 100, { size: 9.5, bold: true, color: BLK });
  const maxUnit = Math.max(1, data.committedCount, data.completedCount, data.pendingCount, data.approvedCount);
  const aggBars                               = [
    ['Committed', data.committedCount, BLK],
    ['Completed', data.completedCount, GRN],
    ['Approved', data.approvedCount, GRN],
    ['Pending', data.pendingCount, AMB],
  ];
  aggBars.forEach(([lbl, val, col], idx) => {
    const bx = 66 + idx * 92;
    const h = Math.max(6, Math.round((val / maxUnit) * 80));
    p3.rect(bx, 200 - h, 46, h, { fill: col });
    p3.text(String(val), bx + 23, 184 - h, { size: 10, bold: true, color: col, align: 'center' });
    p3.text(lbl, bx + 23, 210, { size: 8.5, bold: true, color: GRY, align: 'center' });
  });

  // Service-Wise Breakdown Table (Right of chart)
  p3.rect(470, 88, 446, 148, { fill: WHT, stroke: BDR });
  p3.text('SERVICE-WISE COMMITMENT VS DELIVERY', 484, 100, { size: 9.5, bold: true, color: BLK });
  p3.line(484, 118, 902, 118, BDR);
  p3.text('Service', 484, 122, { size: 8.5, bold: true, color: GRY });
  p3.text('Comm.', 686, 122, { size: 8.5, bold: true, color: GRY, align: 'right' });
  p3.text('Comp.', 746, 122, { size: 8.5, bold: true, color: GRY, align: 'right' });
  p3.text('Pend.', 806, 122, { size: 8.5, bold: true, color: GRY, align: 'right' });
  p3.text('Rate', 894, 122, { size: 8.5, bold: true, color: GRY, align: 'right' });

  data.serviceBreakdown.slice(0, 4).forEach((sb, idx) => {
    const sy = 140 + idx * 22;
    p3.text(sb.serviceName, 484, sy, { size: 9, bold: true, color: BLK, maxWidth: 165 });
    p3.text(String(sb.committed), 686, sy, { size: 9, color: BLK, align: 'right' });
    p3.text(String(sb.completed), 746, sy, { size: 9, bold: true, color: GRN, align: 'right' });
    p3.text(String(sb.pending), 806, sy, { size: 9, color: sb.pending ? AMB : GRY, align: 'right' });
    p3.text(`${sb.completionPct}%`, 894, sy, { size: 9, bold: true, color: RED, align: 'right' });
  });

  // Clickable Approved Evidence & Proof of Work Links
  p3.rect(44, 250, 872, 238, { fill: WHT, stroke: BDR });
  p3.text('APPROVED EXECUTION SUBMISSIONS & CLICKABLE PROOF LINKS', 58, 262, { size: 9.5, bold: true, color: BLK });
  p3.text('Completed deliverables listed separately from channel performance outcomes.', 902, 262, { size: 8.5, color: GRY, align: 'right' });
  p3.line(58, 282, 902, 282, BDR);

  if (!data.evidenceLinks.length) {
    p3.text('Approved deliverables recorded for this period. Publication URLs will populate here once live proof verification runs.', 58, 304, {
      size: 10,
      color: GRY,
      maxWidth: 830,
    });
  } else {
    data.evidenceLinks.slice(0, 6).forEach((ev, idx) => {
      const ey = 294 + idx * 30;
      p3.text(ev.title, 58, ey, { size: 9.5, bold: true, color: BLK, maxWidth: 310 });
      p3.badge(ev.service, 382, ey - 2, BG, BLK, 84, 15);
      p3.text(ev.url, 480, ey, { size: 8.5, bold: true, color: RED, maxWidth: 330, linkUrl: ev.url });
      p3.badge(ev.status || 'Verified', 822, ey - 2, BG_GRN, GRN, 76, 15);
    });
  }
  slides.push(p3);

  // =========================================================================
  // PAGE 4: Key Insights & Client Growth Opportunities (Zero Internal Commercials!)
  // =========================================================================
  const p4 = new PageCanvas();
  p4.drawChrome(data, 4, '03 · INSIGHTS & OPPORTUNITIES', 'Key Insights & Strategic Growth Opportunities');

  const insCols                                                                                                     = [
    {
      title: 'WHAT IS WORKING WELL & IMPROVEMENTS',
      items: [...data.insights.workingWell, ...data.insights.improvements].slice(0, 4),
      x: 44,
      y: 88,
      w: 426,
      h: 190,
      accent: GRN,
    },
    {
      title: 'KEY OBSERVATIONS & AREAS FOR ATTENTION',
      items: [...data.insights.observations, ...data.insights.attentionAreas].slice(0, 4),
      x: 490,
      y: 88,
      w: 426,
      h: 190,
      accent: AMB,
    },
    {
      title: 'RELEVANT GROWTH OPPORTUNITIES',
      items: data.insights.growthOpportunities.slice(0, 4),
      x: 44,
      y: 294,
      w: 426,
      h: 196,
      accent: RED,
    },
    {
      title: 'RECOMMENDED STRATEGIC IMPROVEMENTS',
      items: [...data.insights.strategicImprovements, ...(data.additionalNotes ? [`AM Note: ${data.additionalNotes}`] : [])].slice(0, 4),
      x: 490,
      y: 294,
      w: 426,
      h: 196,
      accent: BLK,
    },
  ];

  insCols.forEach((col) => {
    p4.rect(col.x, col.y, col.w, col.h, { fill: WHT, stroke: BDR });
    p4.rect(col.x, col.y, col.w, 26, { fill: col.accent === BLK ? BLK : BG });
    p4.text(col.title, col.x + 12, col.y + 8, { size: 9, bold: true, color: col.accent === BLK ? WHT : col.accent });
    if (!col.items.length) {
      p4.text('No critical items flagged for this period.', col.x + 14, col.y + 42, { size: 9.5, color: GRY });
    } else {
      col.items.forEach((item, idx) => {
        const iy = col.y + 38 + idx * 36;
        p4.circle(col.x + 18, iy + 5, 3, { fill: col.accent });
        wrapLines(item, col.w - 42, 9, false, 2).forEach((ln, li) => {
          p4.text(ln, col.x + 28, iy + li * 12, { size: 9, color: BLK });
        });
      });
    }
  });
  slides.push(p4);

  // =========================================================================
  // PAGE 5: Upcoming Action Plan (Visual 3-Column Execution Roadmap)
  // =========================================================================
  const p5 = new PageCanvas();
  p5.drawChrome(data, 5, '04 · NEXT PERIOD ROADMAP', 'Upcoming Action Plan & Priorities');

  const roadCols                                                                        = [
    {
      title: 'Next Planned Deliverables',
      tag: 'EXECUTION & DELIVERY',
      accent: BLK,
      bullets: data.upcomingDeliverables.length
        ? data.upcomingDeliverables.slice(0, 5).map((u) => `${u.title} (${u.service} · ${u.timeline})`)
        : ['Maintain scheduled monthly content, execution, and verification cadence.'],
    },
    {
      title: 'Client Inputs & Approvals Needed',
      tag: 'CLIENT ALIGNMENT',
      accent: RED,
      bullets: [
        ...data.pendingApprovals.slice(0, 3).map((a) => `Approval Pending: ${a.title}${a.dueOn ? ` (Due ${a.dueOn})` : ''}`),
        ...data.clientDependencies.slice(0, 2).map((d) => `Input Required: ${d.title}${d.dueOn ? ` (Due ${d.dueOn})` : ''}`),
        ...(data.pendingApprovals.length === 0 && data.clientDependencies.length === 0
          ? ['All approvals & client dependencies are currently clear.']
          : []),
      ],
    },
    {
      title: 'Strategic Focus & Key Priorities',
      tag: 'UPCOMING PERIOD FOCUS',
      accent: GRN,
      bullets: [
        ...data.insights.upcomingFocus.slice(0, 3),
        ...data.meetingOutcomes.slice(0, 2).map((m) => `Meeting Outcome: ${m}`),
      ],
    },
  ];

  const colW = 280;
  roadCols.forEach((rc, i) => {
    const x = 44 + i * (colW + 16);
    p5.rect(x, 92, colW, 314, { fill: WHT, stroke: BDR });
    p5.rect(x, 92, colW, 40, { fill: rc.accent });
    p5.text(rc.tag, x + 12, 99, { size: 8, bold: true, color: WHT });
    p5.text(rc.title, x + 12, 113, { size: 11, bold: true, color: WHT, maxWidth: colW - 24 });

    rc.bullets.slice(0, 5).forEach((b, j) => {
      const by = 148 + j * 48;
      p5.circle(x + 18, by + 6, 3.5, { fill: rc.accent });
      wrapLines(b, colW - 40, 9.5, false, 3).forEach((ln, li) => {
        p5.text(ln, x + 28, by + li * 13, { size: 9.5, color: BLK });
      });
    });
  });

  // Footer alignment strip
  p5.rect(44, 422, 872, 66, { fill: BG, stroke: BDR });
  p5.text('NEXT STEPS & ACCOUNT SIGN-OFF', 60, 434, { size: 9, bold: true, color: RED });
  p5.text(
    `Prepared by ${data.accountManagerName} (${data.agencyName}). Review pending approvals in your Sutram Client Portal to keep upcoming deliverables on schedule.`,
    60,
    452,
    { size: 10, color: BLK, maxWidth: 836 },
  );
  slides.push(p5);

  return compilePdfWithAnnotations(slides);
}

function compilePdfWithAnnotations(slides              )             {
  const objects           = [];
  const addObj = (body        ) => {
    objects.push(body);
    return objects.length;
  };

  const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const rupeeGlyphStream = [
    '600 0 d0',
    '95 655 410 58 re f',
    '95 495 360 58 re f',
    '265 655 m 385 655 l 415 585 l 415 495 l 385 410 l 275 385 l 115 385 l 115 442 l 260 442 l 335 455 l 348 510 l 348 575 l 325 632 l 265 655 l h f',
    '115 385 m 205 385 l 420 0 l 325 0 l h f',
  ].join('\n');
  const rupeeProcId = addObj(`<< /Length ${rupeeGlyphStream.length} >>\nstream\n${rupeeGlyphStream}\nendstream`);
  const charProcsId = addObj(`<< /rupee ${rupeeProcId} 0 R >>`);
  const toUnicodeCmap = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Sutram) /Ordering (INR) /Supplement 0 >> def',
    '/CMapName /Sutram-Rupee-UTF16 def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<A4> <A4>',
    'endcodespacerange',
    '1 beginbfchar',
    '<A4> <20B9>',
    'endbfchar',
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
  const toUnicodeId = addObj(`<< /Length ${toUnicodeCmap.length} >>\nstream\n${toUnicodeCmap}\nendstream`);
  const fontRupee = addObj(
    `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 600 760] /FontMatrix [0.001 0 0 0.001 0 0] ` +
      `/CharProcs ${charProcsId} 0 R /Encoding << /Type /Encoding /Differences [164 /rupee] >> ` +
      `/FirstChar 164 /LastChar 164 /Widths [600] /ToUnicode ${toUnicodeId} 0 R >>`,
  );

  const pagesId = addObj('');
  const pageIds           = [];

  for (const s of slides) {
    const annotIds           = [];
    for (const an of s.annots) {
      const aId = addObj(
        `<< /Type /Annot /Subtype /Link /Rect [${an.rect.map((n) => n.toFixed(1)).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${escPdfSeg(an.url)}) >> >>`,
      );
      annotIds.push(aId);
    }
    const stream = s.ops.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const annotsEntry = annotIds.length ? ` /Annots [${annotIds.map((id) => `${id} 0 R`).join(' ')}]` : '';
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 960 540] ` +
        `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontRupee} 0 R >> >>${annotsEntry} /Contents ${contentId} 0 R >>`,
    );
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


//# sourceURL=src\core\clientReportPdf.ts