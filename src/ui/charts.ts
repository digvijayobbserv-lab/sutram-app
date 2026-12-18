// Dependency-free SVG charts. Values always come from computed application data.
import { html, raw, esc } from './html.ts';
import type { Raw } from './html.ts';

export const C = { navy: '#151C28', red: '#E10600', blue: '#2563EB', green: '#16A34A', amber: '#F59E0B', violet: '#7C3AED', sky: '#0EA5E9', gray: '#9CA3AF', orange: '#EA580C', teal: '#0D9488' };

export interface Series {
  name: string;
  color: string;
  values: number[];
}

function niceMax(v: number): number {
  if (v <= 0) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * p;
}
function fmt(n: number): string {
  if (Math.abs(n) >= 100000) return (n / 100000).toFixed(1).replace(/\.0$/, '') + 'L';
  if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n * 10) / 10);
}

export function legend(series: { name: string; color: string }[]): Raw {
  return html`<div class="legend">${series.map((s) => html`<span class="legend-item"><span class="legend-swatch" style="background:${s.color}"></span>${s.name}</span>`)}</div>`;
}

export function barChart(o: { labels: string[]; series: Series[]; height?: number; stacked?: boolean; suffix?: string; ariaLabel: string }): Raw {
  const n = o.labels.length || 1;
  const W = n <= 5 ? 420 : 480;
  const H = o.height || 220;
  const pad = { l: 38, r: 24, t: 18, b: 36 };
  const totals = o.labels.map((_, i) => (o.stacked ? o.series.reduce((s, x) => s + (x.values[i] || 0), 0) : Math.max(0, ...o.series.map((x) => x.values[i] || 0))));
  const max = niceMax(Math.max(0, ...totals));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const band = iw / n;
  const gw = Math.min(band * 0.72, 54);
  const bw = o.stacked ? gw : gw / Math.max(1, o.series.length);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = (max / 4) * k;
    g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" class="axis" font-size="11">${fmt(v)}</text>`;
  }
  o.labels.forEach((label, i) => {
    const x0 = pad.l + band * i + (band - gw) / 2;
    let acc = 0;
    o.series.forEach((s, si) => {
      const v = s.values[i] || 0;
      if (o.stacked) {
        const top = y(acc + v);
        const h = y(acc) - top;
        if (h > 0) g += `<rect x="${x0}" y="${top}" width="${bw}" height="${h}" fill="${s.color}" rx="2"><title>${esc(label)} · ${esc(s.name)}: ${v}${o.suffix || ''}</title></rect>`;
        acc += v;
      } else {
        const top = y(v);
        const h = Math.max(0, pad.t + ih - top);
        const bx = x0 + si * bw + 1;
        const barW = Math.max(2, bw - 2);
        if (h > 0) {
          g += `<rect x="${bx}" y="${top}" width="${barW}" height="${h}" fill="${s.color}" rx="2"><title>${esc(label)} · ${esc(s.name)}: ${v}${o.suffix || ''}</title></rect>`;
          if (v > 0 && n <= 6) {
            g += `<text x="${bx + barW / 2}" y="${Math.max(11, top - 3)}" text-anchor="middle" class="axis" font-size="10">${fmt(v)}</text>`;
          }
        }
      }
    });
    const short = label.length > 11 ? label.slice(0, 10) + '…' : label;
    g += `<text x="${pad.l + band * i + band / 2}" y="${H - 10}" text-anchor="middle" class="axis" font-size="11"><title>${esc(label)}</title>${esc(short)}</text>`;
  });
  return html`<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.ariaLabel}" preserveAspectRatio="xMidYMid meet">${raw(g)}</svg>${o.series.length > 1 ? legend(o.series) : ''}</figure>`;
}

export function lineChart(o: { labels: string[]; series: Series[]; height?: number; max?: number; suffix?: string; ariaLabel: string }): Raw {
  const W = 640;
  const H = o.height || 220;
  const pad = { l: 40, r: 14, t: 14, b: 30 };
  const max = o.max || niceMax(Math.max(1, ...o.series.flatMap((s) => s.values)));
  const n = Math.max(1, o.labels.length - 1);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (iw * i) / n;
  const y = (v: number) => pad.t + ih - (Math.min(v, max) / max) * ih;
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = (max / 4) * k;
    g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" class="axis">${fmt(v)}${o.suffix === '%' ? '%' : ''}</text>`;
  }
  o.labels.forEach((l, i) => (g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="axis">${esc(l)}</text>`));
  for (const s of o.series) {
    const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    g += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    s.values.forEach((v, i) => (g += `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="#fff" stroke="${s.color}" stroke-width="2"><title>${esc(o.labels[i])} · ${esc(s.name)}: ${v}${o.suffix || ''}</title></circle>`));
  }
  return html`<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.ariaLabel}">${raw(g)}</svg>${o.series.length > 1 ? legend(o.series) : ''}</figure>`;
}

export function donut(o: { segments: { label: string; value: number; color: string }[]; center?: string; sub?: string; ariaLabel: string; size?: number }): Raw {
  const size = o.size || 170;
  const r = size / 2 - 14;
  const c = 2 * Math.PI * r;
  const total = o.segments.reduce((s, x) => s + x.value, 0);
  let off = 0;
  let g = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EEF1F5" stroke-width="18"/>`;
  if (total > 0) {
    for (const s of o.segments) {
      if (!s.value) continue;
      const len = (s.value / total) * c;
      g += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${s.color}" stroke-width="18" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(s.label)}: ${s.value}</title></circle>`;
      off += len;
    }
  }
  g += `<text x="50%" y="${size / 2 + 2}" text-anchor="middle" class="donut-center">${esc(o.center ?? String(total))}</text>`;
  if (o.sub) g += `<text x="50%" y="${size / 2 + 20}" text-anchor="middle" class="axis">${esc(o.sub)}</text>`;
  return html`<figure class="chart donut-wrap"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${o.ariaLabel}">${raw(g)}</svg>
    <div class="donut-legend">${o.segments.map((s) => html`<div class="donut-row"><span class="legend-swatch" style="background:${s.color}"></span><span>${s.label}</span><strong>${s.value}</strong></div>`)}</div></figure>`;
}

export function hbars(rows: { label: string | Raw; value: number; max?: number; color?: string; suffix?: string; sub?: string }[]): Raw {
  const max = Math.max(1, ...rows.map((r) => r.max ?? r.value));
  return html`<div class="hbars">${rows.map((r) => html`<div class="hbar-row"><div class="hbar-label">${r.label}${r.sub ? html`<span class="muted small"> ${r.sub}</span>` : ''}</div><div class="hbar-track"><span style="width:${Math.min(100, (r.value / (r.max ?? max)) * 100)}%;background:${r.color || C.navy}"></span></div><div class="hbar-val">${r.value}${r.suffix || ''}</div></div>`)}</div>`;
}
