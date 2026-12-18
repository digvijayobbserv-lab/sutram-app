// Pure TypeScript 5-Page 16:9 Presentation PDF Generator for Growth Intelligence Reports.
// Landscape 960 x 540 pt (1920 x 1080 logical 16:9 aspect), vector graphics, selectable text,
// custom Type3 Rupee symbol (U+20B9) + ToUnicode CMap, and Sutram #E60000 / #101010 / #FFFFFF palette.

import {
  buildClientGrowthMonogram,
  redactGrowthAnalysisForClient,
                                
                     
                               
                           
} from './growthEngine.js';

                                                         

                                   
                                     
                                 
                     
                           
                         
                                       
                       
 

                                    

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
const BG_GRY      = [0.945, 0.953, 0.965];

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

function formatInr(amount                           )         {
  const n = Math.round(Number(amount || 0));
  return `\u20B9${n.toLocaleString('en-IN')}`;
}

class PageCanvas {
  ops           = [];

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
    opts                                                                                                         = {},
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
  }

  badge(label        , x        , topY        , bg     , fg     , minWidth = 56, height = 16)         {
    const txtW = estimateTextWidth(label, 8.5, true);
    const w = Math.max(minWidth, txtW + 14);
    this.rect(x, topY, w, height, { fill: bg });
    this.text(label, x + w / 2, topY + 3.5, { size: 8.5, bold: true, color: fg, align: 'center' });
    return w;
  }

  drawSlideChrome(agencyName        , clientName        , pageNum        , kicker        , title        , audienceLabel        ) {
    this.rect(0, 0, 960, 540, { fill: WHT });
    this.rect(0, 0, 960, 4, { fill: RED });
    this.text(kicker.toUpperCase(), 44, 24, { size: 9, bold: true, color: RED });
    this.text(title, 44, 38, { size: 22, bold: true, color: BLK, maxWidth: 660 });
    this.text(audienceLabel, 916, 28, { size: 9, bold: true, color: GRY, align: 'right', maxWidth: 220 });
    this.line(44, 72, 916, 72, BDR, 0.75);

    this.line(44, 504, 916, 504, BDR, 0.6);
    this.text(`Sutram Growth Intelligence  |  ${agencyName} x ${clientName}`, 44, 514, {
      size: 8.5,
      color: GRY,
      maxWidth: 500,
    });
    this.text(`Page ${pageNum} of 5  |  Confidential`, 916, 514, { size: 8.5, color: GRY, align: 'right' });
  }
}

export function buildGrowthPdfFilename(clientName        , reportDate         )         {
  const safeClient =
    String(clientName || 'Client')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Client';
  const dt = (reportDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  return `${safeClient}_Growth_Intelligence_${dt}.pdf`;
}

export function buildGrowthPdfBytes(req                  )             {
  const analysis =
    req.audience === 'client' ? redactGrowthAnalysisForClient(req.analysis) : req.analysis;
  const agencyName = req.agencyName || 'Agency';
  const reportDate = (req.generatedDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const audienceTag =
    req.audience === 'client' ? 'Client Growth Opportunity Report' : 'Internal Growth Intelligence Report';
  const monogram = buildClientGrowthMonogram(analysis.clientName);

  const slides               = [];

  // =========================================================================
  // PAGE 1: Growth Intelligence Report Cover (Charcoal #101010 + Sutram Red)
  // =========================================================================
  const p1 = new PageCanvas();
  p1.rect(0, 0, 960, 540, { fill: BLK });
  p1.rect(0, 0, 960, 5, { fill: RED });
  // Subtle geometric Sutram connecting thread lines
  p1.line(660, 0, 960, 290, [0.18, 0.05, 0.05], 1.2);
  p1.line(730, 0, 960, 210, [0.35, 0.04, 0.04], 1.0);
  p1.circle(865, 92, 34, { stroke: [0.45, 0.06, 0.06], lineWidth: 1.4 });

  // Client Monogram Badge + Agency Title
  p1.rect(48, 52, 52, 52, { fill: RED });
  p1.text(monogram, 74, 68, { size: 18, bold: true, color: WHT, align: 'center' });
  p1.text('SUTRAM  |  GROWTH INTELLIGENCE', 114, 58, { size: 10, bold: true, color: RED });
  p1.text(`Prepared by ${agencyName}`, 114, 76, { size: 11, color: MUTE });

  p1.text('Growth Intelligence &', 48, 152, { size: 38, bold: true, color: WHT, maxWidth: 820 });
  p1.text('White Space Analysis', 48, 196, { size: 38, bold: true, color: WHT, maxWidth: 820 });
  p1.text(analysis.clientName, 48, 254, { size: 22, bold: true, color: RED, maxWidth: 820 });
  p1.text(audienceTag, 48, 286, { size: 12, color: MUTE, maxWidth: 640 });

  p1.line(48, 342, 912, 342, [0.22, 0.22, 0.24], 0.8);

  const metaCols                          = [
    ['Industry', analysis.industry || 'Digital'],
    ['Website', analysis.website ? analysis.website.replace(/^https?:\/\//, '') : 'On record'],
    ['Active Engagement', analysis.existingServices.join(', ') || 'Onboarding'],
    ['Analysis Period', analysis.analysisPeriod || reportDate.slice(0, 7)],
  ];
  metaCols.forEach(([k, v], i) => {
    const x = 48 + i * 218;
    p1.text(k.toUpperCase(), x, 368, { size: 8.5, bold: true, color: MUTE });
    p1.text(v, x, 386, { size: 12, bold: true, color: WHT, maxWidth: 204 });
  });

  p1.rect(48, 444, 864, 48, { fill: DRK });
  p1.text(`Generated: ${reportDate}   |   Report v${req.reportVersion || 1}   |   Analysis v${analysis.analysisVersion || 1}   |   KB v${analysis.knowledgeBaseVersion || 1}`, 66, 461, {
    size: 10,
    color: WHT,
    maxWidth: 560,
  });
  p1.text('Evidence-Backed White Space & Expansion Strategy', 894, 461, {
    size: 10,
    bold: true,
    color: MUTE,
    align: 'right',
    maxWidth: 320,
  });
  slides.push(p1);

  // =========================================================================
  // PAGE 2: Current Coverage & White Space Analysis (Heatmap across O+, Zedofy, SCRUB)
  // =========================================================================
  const p2 = new PageCanvas();
  p2.drawSlideChrome(agencyName, analysis.clientName, 2, '01 · SERVICE COVERAGE', 'Current Coverage & White Space Analysis', audienceTag);

  // Color Legend (exact required colors: Green, Amber, Red, Grey)
  const legends                            = [
    ['Active Engagement', BG_GRN, GRN],
    ['Expansion Opportunity', BG_AMB, AMB],
    ['Qualified Untapped', BG_RED, RED],
    ['Needs Assessment / N/A', BG_GRY, GRY],
  ];
  let lx = 44;
  legends.forEach(([lbl, bg, fg]) => {
    lx += p2.badge(lbl, lx, 84, bg, fg, 95, 16) + 10;
  });

  const brands                  = ['O+', 'Reddify', 'SCRUB', 'Zedofy'];
  const colW = 209;
  const colGap = 12;
  brands.forEach((brand, bIdx) => {
    const x = 44 + bIdx * (colW + colGap);
    p2.rect(x, 112, colW, 290, { fill: WHT, stroke: BDR, lineWidth: 0.75 });
    p2.rect(x, 112, colW, 28, { fill: BLK });
    const brandTitle =
      brand === 'O+' ? 'O+ · Search & AI'
      : brand === 'Reddify' ? 'Reddify · Community'
      : brand === 'SCRUB' ? 'SCRUB · Reputation'
      : 'Zedofy · Org Offerings';
    p2.text(brandTitle, x + 8, 120, { size: 9.5, bold: true, color: WHT, maxWidth: colW - 16 });

    const cells                        = analysis.coverageHeatmap.filter((c) => c.parentBrand === brand);
    if (!cells.length) {
      p2.text('No confirmed offerings configured yet.', x + 10, 156, { size: 8.5, color: GRY, maxWidth: colW - 20 });
    } else {
      cells.slice(0, 11).forEach((cell, cIdx) => {
        const cy = 148 + cIdx * 22;
        const style =
          cell.status === 'existing_service'
            ? { bg: BG_GRN, fg: GRN, tag: 'ACTIVE' }
            : cell.status === 'expand_existing'
              ? { bg: BG_AMB, fg: AMB, tag: 'EXPAND' }
              : cell.status === 'untapped_opportunity'
                ? { bg: BG_RED, fg: RED, tag: 'UNTAPPED' }
                : { bg: BG_GRY, fg: GRY, tag: cell.status === 'needs_assessment' ? 'ASSESS' : 'N/A' };
        p2.rect(x + 6, cy, colW - 12, 18, { fill: style.bg });
        p2.text(cell.offeringName, x + 10, cy + 4, { size: 7.5, bold: true, color: BLK, maxWidth: colW - 64 });
        p2.text(style.tag, x + colW - 10, cy + 4, { size: 7, bold: true, color: style.fg, align: 'right' });
      });
    }
  });

  // Evidence Gaps Banner (strictly prevents assuming missing data = gap)
  p2.rect(44, 414, 872, 74, { fill: BG, stroke: BDR, lineWidth: 0.75 });
  p2.text('EVIDENCE BASELINE & ASSESSMENT GAPS', 58, 424, { size: 9, bold: true, color: BLK });
  const gapSummary = analysis.evidenceGaps.length
    ? analysis.evidenceGaps.slice(0, 2).join(' | ')
    : 'Primary operational, contract, and analytics signals reviewed cleanly.';
  wrapLines(gapSummary, 840, 9.5, false, 2).forEach((ln, idx) => {
    p2.text(ln, 58, 442 + idx * 14, { size: 9.5, color: GRY });
  });
  slides.push(p2);

  // =========================================================================
  // PAGE 3: Strategic Growth Opportunities (Top 3–5 relevant opportunities)
  // =========================================================================
  const p3 = new PageCanvas();
  p3.drawSlideChrome(agencyName, analysis.clientName, 3, '02 · STRATEGIC RECOMMENDATIONS', 'Strategic Growth Opportunities', audienceTag);

  const topOpps                            = analysis.opportunities.slice(0, 5);
  if (!topOpps.length) {
    p3.rect(44, 100, 872, 120, { fill: BG, stroke: BDR });
    p3.text('All applicable offerings are covered or require baseline analytics access before pitching.', 62, 145, {
      size: 13,
      bold: true,
      color: BLK,
      maxWidth: 830,
    });
  } else {
    const rowStep = topOpps.length === 5 ? 81 : 98;
    const rowH = topOpps.length === 5 ? 74 : 88;
    topOpps.forEach((opp, idx) => {
      const y = 84 + idx * rowStep;
      p3.rect(44, y, 872, rowH, { fill: WHT, stroke: BDR, lineWidth: 0.75 });
      p3.rect(44, y, 4, rowH, { fill: opp.priority === 'High Priority' ? RED : opp.priority === 'Medium Priority' ? AMB : GRY });

      const titleStr = `${idx + 1}. ${opp.opportunityName}`;
      p3.text(titleStr, 58, y + 8, { size: 11, bold: true, color: BLK, maxWidth: 450 });
      p3.badge(opp.parentBrand, 520, y + 6, BLK, WHT, 58, 15);
      const pBg = opp.priority === 'High Priority' ? BG_RED : opp.priority === 'Medium Priority' ? BG_AMB : BG_GRY;
      const pFg = opp.priority === 'High Priority' ? RED : opp.priority === 'Medium Priority' ? AMB : GRY;
      const pLabel =
        req.audience === 'internal' && opp.score.weightedTotal != null
          ? `${opp.priority} (${opp.score.weightedTotal}/100)`
          : opp.priority;
      p3.badge(pLabel, 588, y + 6, pBg, pFg, 125, 15);

      if (req.audience === 'internal' && opp.approvedMonthlyPotentialInr != null) {
        p3.text(`${formatInr(opp.approvedMonthlyPotentialInr)}/mo`, 902, y + 8, {
          size: 10.5,
          bold: true,
          color: RED,
          align: 'right',
        });
      }

      const gapY = y + 26;
      const evY = y + 40;
      const solY = y + 54;
      p3.text('Business Gap:', 58, gapY, { size: 8, bold: true, color: GRY });
      p3.text(opp.identifiedGap, 130, gapY, { size: 8.5, color: BLK, maxWidth: 772 });
      p3.text('Evidence:', 58, evY, { size: 8, bold: true, color: GRY });
      p3.text(opp.supportingEvidence, 130, evY, { size: 8.5, color: GRY, maxWidth: 772 });
      p3.text('Solution & Action:', 58, solY, { size: 8, bold: true, color: RED });
      p3.text(`${opp.recommendedService} -> ${opp.recommendedNextAction}`, 142, solY, { size: 8.5, bold: true, color: BLK, maxWidth: 758 });
    });
  }
  slides.push(p3);

  // =========================================================================
  // PAGE 4: Opportunity Prioritization (2D Impact vs Feasibility Matrix)
  // =========================================================================
  const p4 = new PageCanvas();
  p4.drawSlideChrome(agencyName, analysis.clientName, 4, '03 · PRIORITIZATION MATRIX', 'Opportunity Prioritization Matrix', audienceTag);

  const mx = 66;
  const my = 96;
  const mw = 480;
  const mh = 360;
  const halfW = mw / 2;
  const halfH = mh / 2;

  // 4 Quadrants (top-left Strategic Investments, top-right Quick Wins, bottom-left Future, bottom-right Selective)
  p4.rect(mx, my, halfW, halfH, { fill: BG_AMB, stroke: BDR });
  p4.rect(mx + halfW, my, halfW, halfH, { fill: BG_GRN, stroke: BDR });
  p4.rect(mx, my + halfH, halfW, halfH, { fill: BG_GRY, stroke: BDR });
  p4.rect(mx + halfW, my + halfH, halfW, halfH, { fill: BG, stroke: BDR });

  p4.text('STRATEGIC INVESTMENTS', mx + 12, my + 12, { size: 8.5, bold: true, color: AMB });
  p4.text('QUICK WINS (DISCUSS FIRST)', mx + halfW + 12, my + 12, { size: 8.5, bold: true, color: GRN });
  p4.text('FUTURE OPPORTUNITIES', mx + 12, my + halfH + 12, { size: 8.5, bold: true, color: GRY });
  p4.text('SELECTIVE OPPORTUNITIES', mx + halfW + 12, my + halfH + 12, { size: 8.5, bold: true, color: BLK });

  // Axis labels
  p4.text('HIGH IMPACT', mx, my - 14, { size: 8, bold: true, color: GRY });
  p4.text('IMPLEMENTATION FEASIBILITY ->', mx + mw - 170, my + mh + 10, { size: 8, bold: true, color: GRY });

  const plotted = analysis.opportunities.filter((o) => o.priority !== 'Needs Assessment').slice(0, 5);
  plotted.forEach((opp, idx) => {
    const px = mx + (Math.max(8, Math.min(95, opp.score.feasibilityScore)) / 100) * mw;
    const py = my + mh - (Math.max(8, Math.min(95, opp.score.impactScore)) / 100) * mh;
    const dotCol = opp.priority === 'High Priority' ? RED : BLK;
    p4.circle(px, py, 10, { fill: dotCol, stroke: WHT, lineWidth: 1.5 });
    p4.text(String(idx + 1), px, py - 5, { size: 9.5, bold: true, color: WHT, align: 'center' });
  });

  // Right-hand Priority Discussion Summary
  const rx = 574;
  p4.rect(rx, my, 342, mh, { fill: WHT, stroke: BDR });
  p4.rect(rx, my, 342, 30, { fill: BLK });
  p4.text('PRIORITY CLIENT DISCUSSION ORDER', rx + 12, my + 9, { size: 9.5, bold: true, color: WHT });

  if (!analysis.opportunities.length) {
    p4.text('Complete required diagnostics to rank expansion items.', rx + 14, my + 48, { size: 10, color: GRY, maxWidth: 312 });
  } else {
    analysis.opportunities.slice(0, 5).forEach((opp, idx) => {
      const sy = my + 44 + idx * 62;
      p4.text(`${idx + 1}. ${opp.recommendedService}`, rx + 14, sy, { size: 10.5, bold: true, color: BLK, maxWidth: 230 });
      p4.text(opp.quadrant, rx + 328, sy, { size: 8.5, bold: true, color: RED, align: 'right', maxWidth: 100 });
      wrapLines(opp.recommendedNextAction, 314, 8.5, false, 2).forEach((ln, li) => {
        p4.text(ln, rx + 14, sy + 16 + li * 12, { size: 8.5, color: GRY });
      });
      p4.line(rx + 14, sy + 52, rx + 328, sy + 52, BDR, 0.5);
    });
  }
  slides.push(p4);

  // =========================================================================
  // PAGE 5: 90-Day Growth Roadmap & Commercial Potential
  // =========================================================================
  const p5 = new PageCanvas();
  p5.drawSlideChrome(agencyName, analysis.clientName, 5, '04 · EXECUTION & ROADMAP', '90-Day Growth Roadmap & Next Steps', audienceTag);

  const rm = analysis.roadmap30_60_90;
  const phases                                                                         = [
    {
      phase: '0-30 Days: Identify & Validate',
      window: 'DAYS 0 - 30',
      accent: BLK,
      items: rm?.days0to30?.length
        ? rm.days0to30
        : [
            'Validate priority evidence & technical gaps',
            'Complete required diagnostics (GA4/GSC/Sentiment)',
            'Align opportunities with client business objectives',
            'Review priority 1-2 items with leadership',
          ],
    },
    {
      phase: '31-60 Days: Activate',
      window: 'DAYS 31 - 60',
      accent: RED,
      items: rm?.days31to60?.length
        ? rm.days31to60
        : [
            'Finalize approved service scope & deliverables',
            'Initiate execution and content kickoff workflows',
            'Establish KPI baselines and monthly benchmarks',
          ],
    },
    {
      phase: '61-90 Days: Scale',
      window: 'DAYS 61 - 90',
      accent: GRN,
      items: rm?.days61to90?.length
        ? rm.days61to90
        : [
            'Review verified delivery & performance outcomes',
            'Assess channel impact on visibility & trust',
            'Evaluate Phase 2 cross-brand expansion',
          ],
    },
  ];

  const pw = 280;
  phases.forEach((ph, i) => {
    const x = 44 + i * (pw + 16);
    p5.rect(x, 96, pw, 224, { fill: WHT, stroke: BDR, lineWidth: 0.75 });
    p5.rect(x, 96, pw, 36, { fill: ph.accent });
    p5.text(ph.window, x + 12, 102, { size: 8, bold: true, color: WHT });
    p5.text(ph.phase, x + 12, 114, { size: 10, bold: true, color: WHT, maxWidth: pw - 24 });

    ph.items.forEach((it, j) => {
      const iy = 148 + j * 40;
      p5.circle(x + 18, iy + 6, 3.5, { fill: ph.accent });
      wrapLines(it, pw - 40, 9.5, false, 2).forEach((ln, li) => {
        p5.text(ln, x + 28, iy + li * 13, { size: 9.5, color: BLK });
      });
    });
  });

  if (req.audience === 'internal') {
    const pricedOpps = analysis.opportunities.filter((o) => o.priority !== 'Needs Assessment' && o.approvedMonthlyPotentialInr != null);
    const qualifiedPotential = pricedOpps.reduce((s, o) => s + Number(o.approvedMonthlyPotentialInr || 0), 0);
    const combined = analysis.confirmedRetainerInr + qualifiedPotential;

    p5.rect(44, 340, 872, 146, { fill: BLK });
    p5.text('INTERNAL COMMERCIAL SUMMARY (AGENCY AUTHORIZED ONLY)', 62, 354, { size: 9.5, bold: true, color: RED });

    const commercialBlocks                          = [
      ['Existing Monthly Retainer', formatInr(analysis.confirmedRetainerInr)],
      ['Qualified Additional Potential', qualifiedPotential > 0 ? formatInr(qualifiedPotential) : 'Commercial assessment required.'],
      ['Combined Potential Retainer', qualifiedPotential > 0 ? formatInr(combined) : formatInr(analysis.confirmedRetainerInr)],
      ['Commercial Stage', req.commercialStage || 'Qualified'],
    ];
    commercialBlocks.forEach(([k, v], i) => {
      const bx = 62 + i * 212;
      p5.text(k.toUpperCase(), bx, 382, { size: 8, bold: true, color: MUTE });
      p5.text(v, bx, 400, { size: v.length > 16 ? 11 : 16, bold: true, color: WHT, maxWidth: 196 });
    });

    const svcList = pricedOpps.map((o) => o.recommendedService).slice(0, 4).join(', ') || 'Pending diagnostic assessment';
    p5.text(`Proposed Services: ${svcList}`, 62, 452, { size: 10, color: MUTE, maxWidth: 830 });
  } else {
    // Client version: Zero internal commercials, projections, scores, or sales notes!
    p5.rect(44, 340, 872, 146, { fill: BG, stroke: BDR, lineWidth: 0.75 });
    p5.text('RECOMMENDED ALIGNMENT & NEXT STEPS', 62, 356, { size: 10, bold: true, color: BLK });
    wrapLines(
      `This growth roadmap prioritizes evidence-backed initiatives tailored for ${analysis.clientName}. Review priority recommendations with your ${agencyName} Account Manager to confirm KPI targets, dependencies, and phased execution timelines.`,
      836,
      10.5,
      false,
      3,
    ).forEach((ln, idx) => {
      p5.text(ln, 62, 382 + idx * 16, { size: 10.5, color: BLK });
    });
    p5.text('Prepared exclusively for strategic alignment. Outcomes scale sustainably through verified execution quality.', 62, 452, {
      size: 9.5,
      bold: true,
      color: GRY,
      maxWidth: 830,
    });
  }
  slides.push(p5);

  return compilePdfObjects(slides);
}

function compilePdfObjects(slides              )             {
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
    const stream = s.ops.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 960 540] ` +
        `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontRupee} 0 R >> >> /Contents ${contentId} 0 R >>`,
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


//# sourceURL=src\core\growthPdf.ts