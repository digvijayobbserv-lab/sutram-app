// Pure TypeScript 16:9 Landscape Vector PDF Engine (4-Page Executive Brief & 8-Page Leadership Intelligence Report).
// Produces a valid binary PDF (%PDF-1.4) with 960 x 540 pt landscape slides, custom Type3 Rupee symbol + ToUnicode CMap,
// Sutram Red (#E60000), Charcoal (#101010), White (#FFFFFF), and zero external font/runtime dependencies.

import {
  classifyClientHealth,
  classifyDeliveryHealth,
  formatCompactInr,
  formatDisplayDate,
  formatFullInr,
                      
                           
} from './founderReportEngine.js';

export { classifyClientHealth, classifyDeliveryHealth, formatCompactInr, formatDisplayDate, formatFullInr };
                                                    

                                    

const BLK      = [0.063, 0.063, 0.063]; // #101010
const DRK      = [0.118, 0.118, 0.129]; // #1E1E21
const RED      = [0.902, 0.0, 0.0]; // #E60000
const CRIT      = [0.863, 0.149, 0.149]; // #DC2626
const GRY      = [0.392, 0.455, 0.545]; // #64748B
const MUTE      = [0.58, 0.639, 0.722]; // #94A3B8
const BDR      = [0.898, 0.906, 0.922]; // #E5E7EB
const BG      = [0.969, 0.969, 0.973]; // #F7F7F8
const WHT      = [1, 1, 1];
const GRN      = [0.086, 0.639, 0.29]; // #16A34A
const AMB      = [0.851, 0.467, 0.024]; // #D97706
const BG_RED      = [0.996, 0.949, 0.949];
const BG_AMB      = [1.0, 0.984, 0.922];
const BG_GRN      = [0.941, 0.992, 0.957];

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

  rect(x        , y        , w        , h        , rgb     , fill = true) {
    if (w <= 0 || h <= 0) return;
    this.ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} ${fill ? 'rg' : 'RG'}`);
    if (!fill) this.ops.push('0.75 w');
    this.ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill ? 'f' : 'S'}`);
  }

  line(x1        , y1        , x2        , y2        , rgb     , lw = 0.75) {
    this.ops.push(`${lw.toFixed(2)} w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  curve(x0        , y0        , x1        , y1        , x2        , y2        , x3        , y3        , rgb     , lw = 1.2) {
    this.ops.push(
      `${lw.toFixed(2)} w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ` +
      `${x0.toFixed(1)} ${y0.toFixed(1)} m ${x1.toFixed(1)} ${y1.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)} ${x3.toFixed(1)} ${y3.toFixed(1)} c S`,
    );
  }

  circle(cx        , cy        , r        , rgb     , fill = true, lw = 1) {
    const k = 0.55228475 * r;
    this.ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} ${fill ? 'rg' : 'RG'}`);
    if (!fill) this.ops.push(`${lw.toFixed(2)} w`);
    this.ops.push(
      `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m ` +
      `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c ` +
      `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c ` +
      `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c ` +
      `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c ${fill ? 'f' : 'S'}`,
    );
  }

  text(x        , y        , raw        , size = 11, bold = false, rgb      = BLK, align                              = 'left') {
    const clean = sanitizeAscii(raw);
    if (!clean) return;
    let drawX = x;
    const width = estimateTextWidth(clean, size, bold);
    if (align === 'right') drawX = x - width;
    else if (align === 'center') drawX = x - width / 2;

    const fontRef = bold ? '/F2' : '/F1';
    const parts = clean.split('\u20B9');
    const cStr = `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)}`;
    const segOps           = [];
    parts.forEach((seg, idx) => {
      if (idx > 0) segOps.push(`/F3 ${size.toFixed(1)} Tf (\\244) Tj`);
      if (seg.length > 0) segOps.push(`${fontRef} ${size.toFixed(1)} Tf (${escPdfSeg(seg)}) Tj`);
    });
    this.ops.push(`BT ${cStr} rg ${cStr} RG 1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm ${segOps.join(' ')} ET`);
  }

  badge(x        , y        , label        , fg     , bg     , minW = 0)         {
    const w = Math.max(minW, estimateTextWidth(label, 8.5, true) + 14);
    this.rect(x, y, w, 16, bg, true);
    this.text(x + w / 2, y + 4.8, label, 8.5, true, fg, 'center');
    return w;
  }
}

function drawSutramWordmark(c            , x        , y        , darkBg         ) {
  // Subtle geometric Sutram connecting emblem + wordmark
  c.rect(x, y, 11, 11, RED, true);
  c.line(x + 2, y + 2, x + 9, y + 9, WHT, 1.3);
  c.circle(x + 2.5, y + 8.5, 1.4, WHT, true);
  c.circle(x + 8.5, y + 2.5, 1.4, WHT, true);
  c.text(x + 16, y + 2, 'SUTRAM', 9.5, true, darkBg ? WHT : BLK);
}

function drawFooter(c            , data                , pageNum        , totalPages        , darkBg = false) {
  const lineRgb      = darkBg ? [0.22, 0.22, 0.24] : BDR;
  const txtRgb      = darkBg ? [0.68, 0.7, 0.74] : GRY;
  c.line(40, 36, 920, 36, lineRgb, 0.75);
  drawSutramWordmark(c, 40, 15, darkBg);
  c.text(108, 17, `|  ${fitString(data.agencyName, 160, 9, false)}  |  ${data.periodLabel}`, 9, false, txtRgb);
  c.text(645, 17, 'Confidential - Leadership Use Only', 9, false, txtRgb);
  c.text(920, 17, `Page ${pageNum} of ${totalPages}`, 9, true, darkBg ? WHT : BLK, 'right');
}

function startSlide(kicker        , title        , subtitle        , data                , pageNum        , totalPages        )             {
  const c = new PageCanvas();
  c.rect(0, 0, 960, 540, WHT, true);
  c.rect(0, 536, 960, 4, RED, true);

  // Subtle top bar context
  c.text(40, 514, `${fitString(data.agencyName.toUpperCase(), 260, 9, true)}  |  ${kicker.toUpperCase()}`, 9, true, GRY);
  c.text(920, 514, `Data as of ${data.dataAsOfTimestamp}  |  ${data.periodLabel}`, 9, false, GRY, 'right');
  c.line(40, 504, 920, 504, BDR, 0.6);

  // Page Title (26-28pt) & Subtitle
  c.text(40, 466, title, 26, true, BLK);
  if (subtitle) c.text(40, 444, fitString(subtitle, 870, 11.5, false), 11.5, false, GRY);
  c.line(40, 431, 920, 431, BDR, 0.75);

  drawFooter(c, data, pageNum, totalPages, false);
  return c;
}

function drawCoverPage(data                , reportType                                               , totalPages        )             {
  const c = new PageCanvas();
  c.rect(0, 0, 960, 540, BLK, true);
  c.rect(0, 535, 960, 5, RED, true);

  // Subtle Sutram connecting-thread geometric graphics on right side
  c.curve(560, 520, 690, 430, 740, 290, 960, 220, [0.22, 0.04, 0.04], 2.0);
  c.curve(620, 540, 770, 400, 810, 250, 950, 120, [0.48, 0.04, 0.04], 1.2);
  c.curve(690, 490, 820, 360, 860, 220, 960, 60, [0.16, 0.16, 0.18], 1.0);
  c.circle(782, 345, 4.5, RED, true);
  c.circle(862, 262, 3.0, [0.75, 0.12, 0.12], true);

  // Top Report Type Badge + Agency Identity
  const badgeLabel = reportType.toUpperCase();
  const badgeW = estimateTextWidth(badgeLabel, 10, true) + 38;
  c.rect(44, 472, badgeW, 22, RED, true);
  c.text(44 + badgeW / 2, 479, badgeLabel, 10, true, WHT, 'center');
  c.text(916, 479, fitString(data.agencyName.toUpperCase(), 340, 11, true), 11, true, [0.85, 0.85, 0.88], 'right');

  // Main Cover Heading (44pt)
  c.text(44, 386, "Founder's Business Intelligence", 44, true, WHT);
  c.text(44, 348, 'Revenue. Client health. Delivery. Decisions.', 17, false, [0.76, 0.78, 0.82]);
  c.line(44, 326, 210, 326, RED, 2.5);

  // Metadata Strip
  c.text(44, 294, 'AGENCY', 9, true, MUTE);
  c.text(44, 276, fitString(data.agencyName, 200, 12.5, true), 12.5, true, WHT);

  c.text(265, 294, 'REPORTING PERIOD', 9, true, MUTE);
  c.text(265, 276, `${formatDisplayDate(data.periodFrom)} - ${formatDisplayDate(data.periodTo)}`, 12.5, true, WHT);

  c.text(510, 294, 'DATA FRESHNESS & GENERATED', 9, true, MUTE);
  c.text(510, 276, `As of ${data.dataAsOfTimestamp}`, 11.5, false, [0.88, 0.9, 0.92]);
  c.text(510, 258, `Generated ${data.generatedAtTimestamp} by ${fitString(data.generatedBy, 180, 10, false)}`, 10, false, MUTE);

  // Bottom 3 Large Business Metrics
  const f = data.financials;
  const h = data.healthSummary;
  const interventionCount = h.needsAttention + h.offTrack + h.atRisk;

  const cards = [
    {
      label: 'CURRENT MONTHLY RECURRING REVENUE',
      value: formatFullInr(f.currentMrr),
      sub: f.hasHistoricalMovement ? `Net new MRR added in period: ${formatFullInr(f.netNewMrr)}` : 'Active recurring retainers (before tax)',
      accent: WHT,
    },
    {
      label: 'COLLECTIONS RECEIVED',
      value: formatFullInr(f.collected),
      sub: f.collectionEfficiencyPct !== null ? `${f.collectionEfficiencyPct}% collection efficiency vs. invoiced` : 'No issued invoices in selected period',
      accent: GRN,
    },
    {
      label: 'ACTIVE CLIENTS',
      value: String(h.totalClients),
      sub: `${h.onTrack} on track  |  ${interventionCount} requiring intervention`,
      accent: interventionCount > 0 ? AMB : GRN,
    },
  ];

  cards.forEach((item, idx) => {
    const x = 44 + idx * 296;
    c.rect(x, 78, 280, 140, DRK, true);
    c.rect(x, 215, 280, 3, idx === 0 ? RED : [0.24, 0.24, 0.26], true);
    c.text(x + 18, 190, item.label, 9, true, MUTE);
    c.text(x + 18, 140, item.value, 31, true, item.accent);
    wrapLines(item.sub, 244, 10.5, false, 2).forEach((ln, li) => {
      c.text(x + 18, 108 - li * 14, ln, 10.5, false, [0.76, 0.78, 0.82]);
    });
  });

  drawFooter(c, data, 1, totalPages, true);
  return c;
}

function drawRevenueRealizationPage(data                , pageNum        , totalPages        , subtitle        , bottomInsight        )             {
  const c = startSlide('Financial Position', totalPages === 4 ? 'Revenue Realization' : 'Financial Overview & Revenue Realization', subtitle, data, pageNum, totalPages);
  const f = data.financials;

  // 4 Primary KPIs (28pt values)
  const kpis = [
    { label: 'Expected Billing', value: formatFullInr(f.expectedBilling), sub: 'Period billable baseline', color: BLK },
    { label: 'Invoices Raised', value: formatFullInr(f.invoiced), sub: f.billingCoveragePct !== null ? `${f.billingCoveragePct}% billing coverage` : 'Billing coverage N/A', color: BLK },
    { label: 'Collections Received', value: formatFullInr(f.collected), sub: f.collectionEfficiencyPct !== null ? `${f.collectionEfficiencyPct}% of invoiced collected` : 'No invoices issued', color: GRN },
    { label: 'Unbilled Revenue', value: formatFullInr(f.unbilled), sub: f.unbilled > 0 ? 'Yet to be invoiced' : 'Fully invoiced', color: f.unbilled > 0 ? AMB : GRN },
  ];
  kpis.forEach((k, i) => {
    const x = 40 + i * 224;
    if (i > 0) c.line(x - 14, 342, x - 14, 412, BDR, 0.75);
    c.text(x, 398, k.label.toUpperCase(), 9.5, true, GRY);
    c.text(x, 364, k.value, 27, true, k.color);
    c.text(x, 346, k.sub, 10, false, GRY);
  });
  c.line(40, 326, 920, 326, BDR, 0.75);

  // Stacked Horizontal Revenue Distribution OR Separate Bars
  c.text(40, 304, 'Revenue Distribution (Mutually Exclusive Breakdown of Expected Billing)', 14, true, BLK);

  const segments = [
    { label: 'Collections Received', value: f.collected, color: GRN },
    { label: 'Outstanding (Not Overdue)', value: f.outstandingNotOverdue, color: AMB },
    { label: 'Overdue Receivables', value: f.overdue, color: CRIT },
    { label: 'Unbilled Revenue', value: f.unbilled, color: MUTE },
  ];

  if (f.stackedCohortReconciled && f.expectedBilling > 0) {
    const barX = 40;
    const barY = 248;
    const barW = 880;
    const barH = 34;
    let curX = barX;
    segments.forEach((seg, idx) => {
      if (seg.value <= 0) return;
      const w = idx === segments.length - 1 ? Math.max(2, barX + barW - curX) : Math.max(2, (seg.value / f.expectedBilling) * barW);
      c.rect(curX, barY, w, barH, seg.color, true);
      const pct = Math.round((seg.value / f.expectedBilling) * 100);
      if (w >= 72) {
        c.text(curX + w / 2, barY + 13, `${pct}%`, 11, true, WHT, 'center');
      }
      curX += w;
    });

    // Clean spaced legend row underneath stacked bar
    segments.forEach((seg, i) => {
      const lx = 40 + i * 224;
      const pct = f.expectedBilling > 0 ? Math.round((seg.value / f.expectedBilling) * 100) : 0;
      c.rect(lx, 219, 10, 10, seg.color, true);
      c.text(lx + 16, 220, seg.label, 10, true, BLK);
      c.text(lx + 16, 204, `${formatFullInr(seg.value)} (${pct}%)`, 10.5, false, GRY);
    });
  } else {
    // Non-reconciled cohorts rendered cleanly as individual proportional bars
    const maxVal = Math.max(1, ...segments.map((s) => s.value), f.expectedBilling);
    segments.forEach((seg, i) => {
      const y = 266 - i * 24;
      c.text(40, y + 4, seg.label, 10.5, true, BLK);
      c.rect(240, y + 2, 480, 12, BG, true);
      c.rect(240, y + 2, Math.max(0, (seg.value / maxVal) * 480), 12, seg.color, true);
      c.text(740, y + 4, formatFullInr(seg.value), 10.5, true, BLK);
    });
    c.text(40, 174, 'Note: Metrics reflect separate billing cohorts or partial adjustments; shown individually rather than stacked.', 9.5, false, GRY);
  }

  // Secondary Efficiency Strip
  c.rect(40, 118, 880, 62, BG, true);
  c.rect(40, 118, 880, 62, BDR, false);
  const effMetrics = [
    { label: 'Total Outstanding', value: formatFullInr(f.outstanding), color: f.outstanding > 0 ? AMB : BLK },
    { label: 'Overdue (Subset of Outst.)', value: formatFullInr(f.overdue), color: f.overdue > 0 ? CRIT : GRN },
    { label: 'Billing Coverage', value: f.billingCoveragePct !== null ? `${f.billingCoveragePct}%` : 'Unavailable', color: BLK },
    { label: 'Collection Efficiency', value: f.collectionEfficiencyPct !== null ? `${f.collectionEfficiencyPct}%` : 'Unavailable', color: GRN },
    { label: '% Outstanding Overdue', value: f.overdueShareOfOutstandingPct !== null ? `${f.overdueShareOfOutstandingPct}%` : '0%', color: (f.overdueShareOfOutstandingPct || 0) > 40 ? CRIT : BLK },
  ];
  effMetrics.forEach((em, idx) => {
    const x = 56 + idx * 174;
    if (idx > 0) c.line(x - 14, 128, x - 14, 170, BDR, 0.75);
    c.text(x, 158, em.label, 9.5, false, GRY);
    c.text(x, 132, em.value, 17, true, em.color);
  });

  // Founder Priority Insight Strip
  c.rect(40, 56, 880, 44, BG_RED, true);
  c.rect(40, 56, 4, 44, RED, true);
  c.text(54, 83, 'FOUNDER PRIORITY INSIGHT', 9.5, true, RED);
  wrapLines(bottomInsight, 850, 11.5, false, 2).forEach((ln, li) => {
    c.text(54, 67 - li * 13, ln, 11.5, false, BLK);
  });

  return c;
}

function buildExecutiveBrief4Pages(data                )               {
  const pages               = [];

  // PAGE 1 — Cover
  pages.push(drawCoverPage(data, 'Executive Brief', 4));

  // PAGE 2 — Revenue Realization
  pages.push(drawRevenueRealizationPage(
    data,
    2,
    4,
    'Expected billing vs. invoiced vs. collected vs. unbilled distribution (before tax INR)',
    data.aiInsights.revenueGapInsight,
  ));

  // PAGE 3 — Client Health & Delivery
  {
    const c = startSlide(
      'Portfolio Health',
      'Client Health & Delivery',
      'Accounts sorted by leadership intervention priority against contractual delivery commitments due to date',
      data,
      3,
      4,
    );
    const h = data.healthSummary;
    const cats = [
      { label: 'ON TRACK', count: h.onTrack, color: GRN },
      { label: 'NEEDS ATTENTION', count: h.needsAttention, color: AMB },
      { label: 'OFF TRACK', count: h.offTrack, color: AMB },
      { label: 'AT RISK', count: h.atRisk, color: CRIT },
      { label: 'INSUFFICIENT DATA', count: h.insufficient, color: GRY },
    ];
    cats.forEach((cat, i) => {
      const x = 40 + i * 176;
      c.rect(x, 366, 164, 48, BG, true);
      c.rect(x, 411, 164, 3, cat.color, true);
      c.text(x + 12, 396, cat.label, 8.5, true, GRY);
      c.text(x + 12, 375, String(cat.count), 20, true, cat.color);
    });

    // Horizontal delivery progress bars (top 6 or 5 + aggregated remaining for scalability)
    c.text(40, 340, 'Prioritized Client Delivery & Retainer Exposure', 14.5, true, BLK);
    c.text(280, 320, 'DELIVERY ATTAINMENT TO DATE', 9, true, GRY);
    c.text(650, 320, 'CLIENT HEALTH', 9, true, GRY);
    c.text(920, 320, 'RETAINER', 9, true, GRY, 'right');

    const maxBars = 6;
    const showList = data.clients.length > maxBars ? data.clients.slice(0, maxBars - 1) : data.clients;
    const remaining = data.clients.length > maxBars ? data.clients.slice(maxBars - 1) : [];

    showList.forEach((cl, idx) => {
      const y = 288 - idx * 34;
      const toneColor = cl.healthLabel === 'At Risk' ? CRIT : cl.healthLabel === 'Needs Attention' || cl.healthLabel === 'Off Track' ? AMB : cl.healthLabel === 'On Track' ? GRN : GRY;
      const pillBg = cl.healthLabel === 'At Risk' ? BG_RED : cl.healthLabel === 'Needs Attention' || cl.healthLabel === 'Off Track' ? BG_AMB : cl.healthLabel === 'On Track' ? BG_GRN : BG;

      c.text(40, y + 6, fitString(cl.name, 210, 11.5, true), 11.5, true, BLK);
      c.text(40, y - 9, fitString(cl.service, 220, 9.5, false), 9.5, false, GRY);

      const pct = cl.deliveryPct ?? 0;
      c.rect(280, y + 2, 260, 10, BG, true);
      c.rect(280, y + 2, Math.min(260, Math.max(0, (pct / 100) * 260)), 10, toneColor, true);
      c.text(550, y + 2, cl.deliveryPct !== null ? `${cl.deliveryPct}% (${cl.verifiedUnits}/${cl.expectedUnits})` : cl.deliveryLabel, 10.5, true, BLK);

      c.badge(650, y - 2, cl.healthLabel, toneColor, pillBg, 106);
      c.text(920, y + 2, formatCompactInr(cl.retainer), 11.5, true, BLK, 'right');
      c.line(40, y - 16, 920, y - 16, BDR, 0.5);
    });

    if (remaining.length > 0) {
      const y = 288 - (maxBars - 1) * 34;
      const remRetainer = remaining.reduce((s, r) => s + r.retainer, 0);
      c.text(40, y + 2, `Remaining ${remaining.length} Clients (Aggregated)`, 11, true, GRY);
      c.text(920, y + 2, formatCompactInr(remRetainer), 11, true, GRY, 'right');
    }

    const exposureMrr = h.offTrackMrr + h.atRiskMrr;
    const exposureNames = data.clients.filter((cl) => cl.healthLabel === 'At Risk' || cl.healthLabel === 'Off Track').map((cl) => cl.name);
    const extraAi = data.aiInsights.source === 'ai' ? ` ${data.aiInsights.clientHealthInsight}` : '';
    const expText = exposureMrr > 0
      ? `Off-Track & At-Risk MRR Exposure: ${formatFullInr(exposureMrr)} across ${exposureNames.join(', ')} (contracted exposure requiring delivery recovery, not confirmed churn loss).${extraAi}`
      : `Zero MRR in Off-Track or At-Risk tiers. ${data.aiInsights.clientHealthInsight}`;

    c.rect(40, 56, 880, 46, exposureMrr > 0 ? BG_AMB : BG_GRN, true);
    c.rect(40, 56, 4, 46, exposureMrr > 0 ? AMB : GRN, true);
    c.text(54, 85, 'RETENTION & REVENUE EXPOSURE SUMMARY', 9.5, true, exposureMrr > 0 ? AMB : GRN);
    wrapLines(expText, 850, 11, false, 2).forEach((ln, li) => {
      c.text(54, 69 - li * 13, ln, 11, false, BLK);
    });
    pages.push(c);
  }

  // PAGE 4 — Leadership Decision & Action Plan
  {
    const c = startSlide(
      'Decision Plan',
      'Leadership Decision & Action Plan',
      'Maximum 5 prioritized interventions with verified metrics, ownership, and source distinction',
      data,
      4,
      4,
    );

    const headers = [
      { label: 'PRI', x: 48 },
      { label: 'CLIENT / AREA', x: 96 },
      { label: 'IDENTIFIED ISSUE & RECOMMENDED ACTION', x: 238 },
      { label: 'SUPPORTING DATA', x: 560 },
      { label: 'OWNER & SOURCE', x: 716 },
      { label: 'TARGET', x: 906, align: 'right'          },
    ];
    c.rect(40, 386, 880, 26, BLK, true);
    headers.forEach((hd) => c.text(hd.x, 395, hd.label, 9, true, WHT, hd.align || 'left'));

    const actionRows = data.actions.slice(0, 5);
    if (actionRows.length === 0) {
      c.text(48, 340, 'No urgent P1/P2 interventions triggered for this reporting window.', 12, false, GRY);
    } else {
      actionRows.forEach((a, idx) => {
        const yTop = 380 - idx * 62;
        if (idx % 2 === 1) c.rect(40, yTop - 54, 880, 58, BG, true);
        const priFg = a.priority === 'P1' ? CRIT : a.priority === 'P2' ? AMB : BLK;
        const priBg = a.priority === 'P1' ? BG_RED : a.priority === 'P2' ? BG_AMB : BG;
        c.badge(46, yTop - 22, a.priority, priFg, priBg, 34);
        c.text(96, yTop - 16, fitString(a.target, 132, 11, true), 11, true, BLK);

        wrapLines(`${a.issue} -> ${a.action}`, 310, 10, false, 3).forEach((ln, li) => {
          c.text(238, yTop - 13 - li * 13, ln, 10, false, BLK);
        });
        c.text(560, yTop - 16, fitString(a.impact, 145, 10.5, true), 10.5, true, priFg);
        c.text(716, yTop - 15, fitString(a.owner, 125, 10.5, true), 10.5, true, BLK);
        c.text(716, yTop - 31, `[${a.origin}]`, 9, false, GRY);
        c.text(906, yTop - 16, fitString(a.due || 'Set Target Date', 90, 10, a.due === 'Set Target Date'), 10, a.due === 'Set Target Date', a.due === 'Set Target Date' ? AMB : BLK, 'right');
        c.line(40, yTop - 54, 920, yTop - 54, BDR, 0.5);
      });
    }

    c.text(40, 56, 'Note: AI Recommended actions require explicit leadership conversion inside Sutram before creating operational tasks.', 9.5, false, GRY);
    pages.push(c);
  }

  return pages;
}

function buildLeadershipReport8Pages(data                )               {
  const pages               = [];
  const f = data.financials;
  const h = data.healthSummary;

  // PAGE 1 — Cover
  pages.push(drawCoverPage(data, 'Leadership Intelligence', 8));

  // PAGE 2 — Financial Overview & Revenue Realization
  pages.push(drawRevenueRealizationPage(
    data,
    2,
    8,
    'Expected billing vs. invoiced vs. collected vs. unrealized revenue (before tax INR)',
    data.aiInsights.revenueGapInsight,
  ));

  // PAGE 3 — Retainer Movement & Revenue Concentration
  {
    const c = startSlide(
      'MRR & Concentration',
      'Retainer Movement & Revenue Concentration',
      'Confirmed monthly recurring base waterfall and client share of total agency MRR',
      data,
      3,
      8,
    );

    const mvCards = [
      { label: 'OPENING MRR', value: f.openingMrr !== null ? formatFullInr(f.openingMrr) : 'Baseline N/A', color: GRY },
      { label: 'NEW & EXPANSION MRR', value: formatFullInr(f.newMrr + f.expansionMrr), color: GRN },
      { label: 'CONTRACTION & CHURN', value: formatFullInr(f.contractionMrr + f.churnMrr), color: (f.contractionMrr + f.churnMrr) > 0 ? CRIT : BLK },
      { label: 'CLOSING MRR', value: formatFullInr(f.currentMrr), color: BLK },
      { label: 'NET MRR GROWTH %', value: f.growthPct !== null ? `${f.growthPct}%` : 'Insufficient Hist.', color: (f.growthPct || 0) >= 0 ? GRN : CRIT },
    ];
    mvCards.forEach((m, i) => {
      const x = 40 + i * 176;
      c.rect(x, 356, 166, 58, BG, true);
      c.rect(x, 356, 166, 58, BDR, false);
      c.text(x + 12, 398, m.label, 8.5, true, GRY);
      c.text(x + 12, 370, m.value, 17, true, m.color);
    });

    c.text(40, 326, 'Client Contribution to Agency MRR (Sorted by Retainer Share)', 14.5, true, BLK);
    const byMrr = [...data.clients].sort((a, b) => b.retainer - a.retainer);
    const maxRet = Math.max(1, byMrr[0]?.retainer || 1);
    const topBars = byMrr.length > 6 ? byMrr.slice(0, 5) : byMrr;
    const remBars = byMrr.length > 6 ? byMrr.slice(5) : [];

    topBars.forEach((cl, idx) => {
      const y = 292 - idx * 32;
      c.text(40, y + 4, fitString(cl.name, 200, 11.5, true), 11.5, true, BLK);
      c.rect(250, y + 2, 460, 14, BG, true);
      c.rect(250, y + 2, Math.max(4, (cl.retainer / maxRet) * 460), 14, idx < 2 ? BLK : [0.28, 0.33, 0.41], true);
      c.text(728, y + 4, formatFullInr(cl.retainer), 11, true, BLK);
      c.text(920, y + 4, `${cl.shareOfMrrPct}% of MRR`, 11, true, cl.shareOfMrrPct >= 30 ? RED : GRY, 'right');
    });

    if (remBars.length > 0) {
      const y = 292 - 5 * 32;
      const remMrr = remBars.reduce((s, r) => s + r.retainer, 0);
      const remPct = f.currentMrr > 0 ? Math.round((remMrr / f.currentMrr) * 100) : 0;
      c.text(40, y + 4, `Remaining ${remBars.length} Clients`, 11, true, GRY);
      c.rect(250, y + 2, 460, 14, BG, true);
      c.rect(250, y + 2, Math.max(4, (remMrr / maxRet) * 460), 14, MUTE, true);
      c.text(728, y + 4, formatFullInr(remMrr), 11, true, GRY);
      c.text(920, y + 4, `${remPct}% of MRR`, 11, true, GRY, 'right');
    }

    c.rect(40, 56, 880, 46, BG, true);
    c.rect(40, 56, 4, 46, BLK, true);
    c.text(54, 85, 'CONCENTRATION & MOVEMENT INSIGHT', 9.5, true, RED);
    wrapLines(data.aiInsights.retainerMovementInsight, 850, 11, false, 2).forEach((ln, li) => {
      c.text(54, 69 - li * 13, ln, 11, false, BLK);
    });
    pages.push(c);
  }

  // PAGE 4 — Client-wise Billing & Collections
  {
    const c = startSlide(
      'Billing & Receivables',
      'Client-wise Billing & Collections',
      'Before-tax INR contract values unless GST/gross is explicitly noted. Sorted by financial intervention priority.',
      data,
      4,
      8,
    );

    const cols = [
      { label: 'CLIENT', x: 48, align: 'left'          },
      { label: 'RETAINER', x: 315, align: 'right'          },
      { label: 'INVOICED', x: 432, align: 'right'          },
      { label: 'COLLECTED', x: 552, align: 'right'          },
      { label: 'OUTSTANDING', x: 675, align: 'right'          },
      { label: 'OVERDUE', x: 792, align: 'right'          },
      { label: 'UNBILLED', x: 904, align: 'right'          },
    ];
    c.rect(40, 388, 880, 26, BLK, true);
    cols.forEach((col) => c.text(col.x, 397, col.label, 9, true, WHT, col.align));

    const byFin = [...data.clients].sort((a, b) => (b.overdue - a.overdue) || (b.unbilled - a.unbilled) || (b.outstanding - a.outstanding));
    const maxRows = 7;
    const showFin = byFin.length > maxRows ? byFin.slice(0, maxRows - 1) : byFin;
    const remFin = byFin.length > maxRows ? byFin.slice(maxRows - 1) : [];

    showFin.forEach((cl, idx) => {
      const y = 360 - idx * 34;
      if (idx % 2 === 1) c.rect(40, y - 10, 880, 32, BG, true);
      c.text(48, y + 2, fitString(cl.name, 195, 11.5, true), 11.5, true, BLK);
      c.text(48, y - 9, fitString(cl.service, 195, 8.5, false), 8.5, false, GRY);
      c.text(315, y, formatCompactInr(cl.retainer), 11.5, false, BLK, 'right');
      c.text(432, y, formatCompactInr(cl.invoiced), 11.5, false, BLK, 'right');
      c.text(552, y, formatCompactInr(cl.collected), 11.5, true, cl.collected > 0 ? GRN : GRY, 'right');
      c.text(675, y, formatCompactInr(cl.outstanding), 11.5, false, cl.outstanding > 0 ? AMB : GRY, 'right');
      c.text(792, y, formatCompactInr(cl.overdue), 11.5, cl.overdue > 0, cl.overdue > 0 ? CRIT : GRY, 'right');
      c.text(904, y, formatCompactInr(cl.unbilled), 11.5, cl.unbilled > 0, cl.unbilled >= 10_000_000 ? CRIT : cl.unbilled > 0 ? AMB : GRY, 'right');
      c.line(40, y - 11, 920, y - 11, BDR, 0.5);
    });

    if (remFin.length > 0) {
      const y = 360 - (maxRows - 1) * 34;
      const sum = (fn                                     ) => remFin.reduce((s, r) => s + fn(r), 0);
      c.text(48, y, `Others (${remFin.length} clients aggregated)`, 11, true, GRY);
      c.text(315, y, formatCompactInr(sum((r) => r.retainer)), 11, false, GRY, 'right');
      c.text(432, y, formatCompactInr(sum((r) => r.invoiced)), 11, false, GRY, 'right');
      c.text(552, y, formatCompactInr(sum((r) => r.collected)), 11, false, GRY, 'right');
      c.text(675, y, formatCompactInr(sum((r) => r.outstanding)), 11, false, GRY, 'right');
      c.text(792, y, formatCompactInr(sum((r) => r.overdue)), 11, false, sum((r) => r.overdue) > 0 ? CRIT : GRY, 'right');
      c.text(904, y, formatCompactInr(sum((r) => r.unbilled)), 11, false, GRY, 'right');
    }

    // Total Reconciliation Row
    c.rect(40, 82, 880, 32, BG, true);
    c.line(40, 114, 920, 114, BLK, 1.5);
    c.text(48, 94, `TOTAL PORTFOLIO (${data.clients.length} CLIENTS)`, 11, true, BLK);
    c.text(315, 94, formatCompactInr(f.currentMrr), 11.5, true, BLK, 'right');
    c.text(432, 94, formatCompactInr(f.invoiced), 11.5, true, BLK, 'right');
    c.text(552, 94, formatCompactInr(f.collected), 11.5, true, GRN, 'right');
    c.text(675, 94, formatCompactInr(f.outstanding), 11.5, true, AMB, 'right');
    c.text(792, 94, formatCompactInr(f.overdue), 11.5, true, f.overdue > 0 ? CRIT : GRN, 'right');
    c.text(904, 94, formatCompactInr(f.unbilled), 11.5, true, f.unbilled > 0 ? AMB : GRN, 'right');
    c.text(40, 62, 'Reconciliation check: Outstanding includes Overdue as a strict subset. Unbilled reflects active commitments not yet invoiced.', 9.5, false, GRY);
    pages.push(c);
  }

  // PAGE 5 — Client Health & Retention Risk
  {
    const c = startSlide(
      'Retention Risk',
      'Client Health & Retention Risk',
      'MRR distribution by overall multidimensional client health and Leadership Intervention Watchlist',
      data,
      5,
      8,
    );

    const hCats = [
      { label: 'On Track', count: h.onTrack, mrr: h.onTrackMrr, color: GRN },
      { label: 'Needs Attention', count: h.needsAttention, mrr: h.needsAttentionMrr, color: AMB },
      { label: 'Off Track', count: h.offTrack, mrr: h.offTrackMrr, color: [0.918, 0.345, 0.047]        },
      { label: 'At Risk', count: h.atRisk, mrr: h.atRiskMrr, color: CRIT },
    ];
    const measuredMrr = Math.max(1, hCats.reduce((s, x) => s + x.mrr, 0));

    c.text(40, 404, 'Recurring Revenue Distribution Across Measured Health Tiers', 13, true, BLK);
    let bx = 40;
    const bw = 880;
    hCats.forEach((hc) => {
      if (hc.mrr <= 0) return;
      const w = Math.max(6, (hc.mrr / measuredMrr) * bw);
      c.rect(bx, 370, w, 24, hc.color, true);
      if (w > 90) c.text(bx + w / 2, 378, `${hc.label} (${formatCompactInr(hc.mrr)})`, 9.5, true, WHT, 'center');
      bx += w;
    });

    hCats.forEach((hc, idx) => {
      const lx = 40 + idx * 185;
      c.rect(lx, 344, 9, 9, hc.color, true);
      c.text(lx + 14, 344, `${hc.label}: ${hc.count} (${formatCompactInr(hc.mrr)})`, 10, true, BLK);
    });
    if (h.insufficient > 0) {
      c.text(790, 344, `Insufficient Data: ${h.insufficient}`, 10, false, GRY);
    }

    // Leadership Intervention Watchlist
    c.text(40, 314, 'Leadership Intervention Watchlist', 14.5, true, BLK);
    c.rect(40, 282, 880, 24, BLK, true);
    c.text(48, 290, 'CLIENT', 9, true, WHT);
    c.text(220, 290, 'HEALTH', 9, true, WHT);
    c.text(355, 290, 'RETAINER', 9, true, WHT, 'right');
    c.text(380, 290, 'PRIMARY RISK REASON', 9, true, WHT);
    c.text(650, 290, 'RECOMMENDED INTERVENTION', 9, true, WHT);

    const watchlist = data.clients.filter((cl) => cl.healthLabel !== 'On Track' || cl.overdue > 0).slice(0, 5);
    if (!watchlist.length) {
      c.text(48, 248, 'All active clients are currently On Track with zero overdue billing risks.', 11.5, false, GRN);
    } else {
      watchlist.forEach((cl, idx) => {
        const y = 252 - idx * 38;
        if (idx % 2 === 1) c.rect(40, y - 12, 880, 36, BG, true);
        const fg = cl.healthLabel === 'At Risk' ? CRIT : cl.healthLabel === 'On Track' ? GRN : AMB;
        const bg = cl.healthLabel === 'At Risk' ? BG_RED : cl.healthLabel === 'On Track' ? BG_GRN : BG_AMB;
        c.text(48, y + 2, fitString(cl.name, 160, 11, true), 11, true, BLK);
        c.badge(220, y - 2, cl.healthLabel, fg, bg, 96);
        c.text(355, y + 2, formatCompactInr(cl.retainer), 11, true, BLK, 'right');
        wrapLines(cl.reason, 255, 9.5, false, 2).forEach((ln, li) => c.text(380, y + 6 - li * 12, ln, 9.5, false, BLK));
        wrapLines(cl.nextAction, 260, 9.5, false, 2).forEach((ln, li) => c.text(650, y + 6 - li * 12, ln, 9.5, false, BLK));
        c.line(40, y - 12, 920, y - 12, BDR, 0.5);
      });
    }
    c.text(40, 56, `Insight: ${fitString(data.aiInsights.retentionRiskInsight, 860, 10.5, false)}`, 10.5, false, BLK);
    pages.push(c);
  }

  // PAGE 6 — Client Delivery Performance
  {
    const c = startSlide(
      'Delivery Execution',
      'Client Delivery Performance',
      'Verified contractual delivery attainment vs. expected commitments to date (business outcomes kept strictly separate)',
      data,
      6,
      8,
    );
    const ds = data.deliverySummary;
    const hiSub = ds.highestPct !== null ? `${ds.highestPct}% verified attainment` : 'No due deliverables';
    const loSub = ds.lowestPct !== null ? `${ds.lowestPct}% verified attainment` : 'No due deliverables';
    const delKpis = [
      { label: 'HIGHEST DELIVERY ACHIEVEMENT', value: fitString(ds.highestClient, 240, 18, true), sub: hiSub, color: GRN },
      { label: 'LOWEST DELIVERY ACHIEVEMENT', value: fitString(ds.lowestClient, 240, 18, true), sub: loSub, color: (ds.lowestPct ?? 100) < 60 ? CRIT : AMB },
      { label: 'TOTAL OVERDUE DELIVERABLES', value: String(ds.totalOverdue), sub: `${ds.totalVerified} / ${ds.totalExpected} due units verified`, color: ds.totalOverdue > 0 ? CRIT : GRN },
    ];
    delKpis.forEach((dk, i) => {
      const x = 40 + i * 300;
      c.rect(x, 356, 280, 60, BG, true);
      c.rect(x, 356, 280, 60, BDR, false);
      c.text(x + 14, 400, dk.label, 8.5, true, GRY);
      c.text(x + 14, 378, dk.value, 18, true, dk.color);
      c.text(x + 14, 362, dk.sub, 9.5, false, GRY);
    });

    c.text(40, 328, 'Verified Delivery Attainment & Business Outcome Separation', 14, true, BLK);
    const showDel = data.clients.slice(0, 6);
    showDel.forEach((cl, idx) => {
      const y = 294 - idx * 34;
      const pct = cl.deliveryPct ?? 0;
      const barCol = cl.deliveryTone === 'red' ? CRIT : cl.deliveryTone === 'amber' ? AMB : cl.deliveryTone === 'green' ? GRN : GRY;
      c.text(40, y + 6, fitString(cl.name, 195, 11, true), 11, true, BLK);
      c.text(40, y - 8, `${cl.overdueUnits} overdue  |  ${cl.outcomesNote}`, 8.5, false, cl.overdueUnits > 0 ? CRIT : GRY);
      c.rect(280, y + 2, 320, 12, BG, true);
      c.rect(280, y + 2, Math.min(320, Math.max(0, (pct / 100) * 320)), 12, barCol, true);
      c.text(612, y + 3, cl.deliveryPct !== null ? `${cl.deliveryPct}% (${cl.verifiedUnits}/${cl.expectedUnits})` : cl.deliveryLabel, 10.5, true, BLK);
      c.badge(780, y - 1, cl.healthLabel, barCol, cl.healthLabel === 'At Risk' ? BG_RED : cl.healthLabel === 'On Track' ? BG_GRN : BG_AMB, 104);
      c.line(40, y - 14, 920, y - 14, BDR, 0.5);
    });
    c.text(40, 56, 'Policy: Submitted but unverified tasks are excluded from verified completion counts; traffic/leads outcomes show only where verified reports exist.', 9.5, false, GRY);
    pages.push(c);
  }

  // PAGE 7 — Business Risk & Growth Intelligence
  {
    const c = startSlide(
      'Risk & Expansion',
      'Business Risk & Growth Intelligence',
      'Separation of contracted MRR exposure, unbilled risk, and uncontracted potential growth pipeline',
      data,
      7,
      8,
    );

    // Left Column: Revenue Protection
    c.rect(40, 108, 424, 308, BG, true);
    c.rect(40, 412, 424, 4, CRIT, true);
    c.text(58, 388, 'REVENUE PROTECTION (CONFIRMED BASE)', 12, true, CRIT);

    const protItems = [
      ['At-Risk MRR Exposure', formatFullInr(h.atRiskMrr), h.atRiskMrr > 0 ? CRIT : GRN],
      ['Off-Track MRR Exposure', formatFullInr(h.offTrackMrr), h.offTrackMrr > 0 ? AMB : GRN],
      ['Outstanding Receivables', formatFullInr(f.outstanding), f.outstanding > 0 ? AMB : BLK],
      ['Overdue Receivables (Subset)', formatFullInr(f.overdue), f.overdue > 0 ? CRIT : GRN],
      ['Unbilled Commitments', formatFullInr(f.unbilled), f.unbilled > 0 ? AMB : GRN],
    ]         ;
    protItems.forEach(([lbl, val, col], idx) => {
      const y = 348 - idx * 36;
      c.text(58, y, lbl, 11.5, false, BLK);
      c.text(444, y, val, 14, true, col, 'right');
      c.line(58, y - 10, 444, y - 10, BDR, 0.5);
    });
    wrapLines(`Retention Risks: ${data.aiInsights.retentionRiskInsight}`, 386, 10, false, 3).forEach((ln, li) => {
      c.text(58, 152 - li * 13, ln, 10, false, GRY);
    });

    // Right Column: Growth Readiness
    c.rect(496, 108, 424, 308, BG, true);
    c.rect(496, 412, 424, 4, GRN, true);
    c.text(514, 388, 'GROWTH READINESS (POTENTIAL PIPELINE)', 12, true, GRN);
    c.text(514, 362, 'Potential Expansion Value (Separate from MRR)', 9.5, false, GRY);
    c.text(514, 336, f.growthPipeline > 0 ? `+${formatFullInr(f.growthPipeline)}/mo` : `${data.growthOpportunities.length} Opportunity(ies)`, 22, true, GRN);

    if (data.growthOpportunities.length === 0) {
      wrapLines('No recorded cross-sell/upsell pipeline opportunities yet. Stabilize Needs Attention accounts and capture verified performance proof before pitching scope expansion.', 386, 10.5, false, 4).forEach((ln, li) => {
        c.text(514, 290 - li * 15, ln, 10.5, false, GRY);
      });
    } else {
      data.growthOpportunities.slice(0, 3).forEach((g, idx) => {
        const y = 294 - idx * 54;
        c.text(514, y, `${g.clientName} -> ${g.targetService}`, 11, true, BLK);
        c.text(902, y, g.potentialMonthlyMinor ? `+${formatCompactInr(g.potentialMonthlyMinor)}` : g.stage, 10.5, true, GRN, 'right');
        wrapLines(`${g.evidence} | Next: ${g.nextAction}`, 386, 9.5, false, 2).forEach((ln, li) => {
          c.text(514, y - 14 - li * 12, ln, 9.5, false, GRY);
        });
      });
    }

    c.text(40, 62, 'Disclosure: Potential expansion revenue is never added to confirmed MRR until contracts are signed and approved.', 9.5, false, GRY);
    pages.push(c);
  }

  // PAGE 8 — Leadership Priorities & Strategic Action Plan
  {
    const c = startSlide(
      'Strategic Action Plan',
      'Leadership Priorities & Strategic Action Plan',
      'Prioritized P1 / P2 / P3 decisions with verifiable supporting evidence and explicit task conversion tracking',
      data,
      8,
      8,
    );

    const headers = [
      { label: 'PRI', x: 48 },
      { label: 'CLIENT / AREA', x: 96 },
      { label: 'RECOMMENDED ACTION', x: 244 },
      { label: 'SUPPORTING DATA', x: 540 },
      { label: 'OWNER & SOURCE', x: 704 },
      { label: 'TARGET', x: 906, align: 'right'          },
    ];
    c.rect(40, 388, 880, 26, BLK, true);
    headers.forEach((hd) => c.text(hd.x, 397, hd.label, 9, true, WHT, hd.align || 'left'));

    const actionRows = data.actions.slice(0, 6);
    if (!actionRows.length) {
      c.text(48, 340, 'No urgent P1/P2 interventions triggered for the selected reporting period.', 12, false, GRY);
    } else {
      actionRows.forEach((a, idx) => {
        const yTop = 382 - idx * 52;
        if (idx % 2 === 1) c.rect(40, yTop - 46, 880, 50, BG, true);
        const priFg = a.priority === 'P1' ? CRIT : a.priority === 'P2' ? AMB : BLK;
        const priBg = a.priority === 'P1' ? BG_RED : a.priority === 'P2' ? BG_AMB : BG;
        c.badge(46, yTop - 20, a.priority, priFg, priBg, 34);
        c.text(96, yTop - 15, fitString(a.target, 138, 10.5, true), 10.5, true, BLK);
        wrapLines(`${a.issue} -> ${a.action}`, 285, 9.5, false, 3).forEach((ln, li) => {
          c.text(244, yTop - 11 - li * 12, ln, 9.5, false, BLK);
        });
        c.text(540, yTop - 15, fitString(a.impact, 152, 10, true), 10, true, priFg);
        c.text(704, yTop - 14, fitString(a.owner, 125, 10, true), 10, true, BLK);
        c.text(704, yTop - 29, `[${a.origin}]`, 8.5, false, GRY);
        c.text(906, yTop - 15, fitString(a.due || 'Set Target Date', 88, 9.5, a.due === 'Set Target Date'), 9.5, a.due === 'Set Target Date', a.due === 'Set Target Date' ? AMB : BLK, 'right');
        c.line(40, yTop - 46, 920, yTop - 46, BDR, 0.5);
      });
    }

    c.text(40, 56, 'Governance: Recommendations are converted to tracked project tasks only via explicit leadership confirmation in Sutram.', 9.5, false, GRY);
    pages.push(c);
  }

  return pages;
}

export function buildFounderPdfBytes(data                , format                      = '8')             {
  const slides = format === '4' ? buildExecutiveBrief4Pages(data) : buildLeadershipReport8Pages(data);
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

  // Vector Rupee Glyph Type3 font (/F3, char code 164 = \244) with ToUnicode CMap -> U+20B9 (₹)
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

  const pagesId = addObj(''); // placeholder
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

export function buildFounderPdfFilename(data                , format                     )         {
  const safeAgency = String(data.agencyName || 'Agency')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Agency';
  const label = format === '4' ? 'Executive_Brief' : 'Leadership_Report';
  return `Sutram_${safeAgency}_${label}_${data.periodFrom}_to_${data.periodTo}.pdf`;
}

export function downloadFounderPdf(data                , format                      = '8')       {
  const bytes = buildFounderPdfBytes(data, format);
  const blob = new Blob([bytes                       ], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = buildFounderPdfFilename(data, format);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}


//# sourceURL=src\core\founderPdf.ts