                                                 

// ---- Clock (overridable for tests) ----
let fixedNow              = null;
export function setNow(d                      )       {
  fixedNow = d === null ? null : new Date(d);
}
export function now()       {
  return fixedNow ? new Date(fixedNow.getTime()) : new Date();
}
export function nowISO()         {
  return now().toISOString();
}
export function pad(n        )         {
  return n < 10 ? '0' + n : String(n);
}
export function toISODate(d      )          {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function today()          {
  return toISODate(now());
}
export function currentMonth()        {
  return today().slice(0, 7);
}
export function monthOf(date                           )        {
  return date ? date.slice(0, 7) : '';
}
export function addMonths(month       , delta        )        {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function addDays(date         , days        )          {
  const [y, m, d] = date.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + days));
}
export function monthEnd(month       )          {
  const [y, m] = month.split('-').map(Number);
  return toISODate(new Date(y, m, 0));
}
export function monthDay(month       , day        )          {
  const end = Number(monthEnd(month).slice(8));
  return `${month}-${pad(Math.min(Math.max(1, day), end))}`;
}
export function daysBetween(a         , b         )         {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function fmtMonth(month       , long = false)         {
  if (!month) return '—';
  const [y, m] = month.split('-').map(Number);
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`;
}
export function fmtDate(date                           )         {
  if (!date) return '—';
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
export function fmtDateTime(iso                           )         {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fmtDate(toISODate(d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function timeAgo(iso        )         {
  const s = Math.max(0, (now().getTime() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(iso);
}
export function fmtMoney(n        , currency = 'INR')         {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n || 0);
  } catch {
    return `${currency} ${Math.round(n || 0).toLocaleString()}`;
  }
}
export function round2(n        )         {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
export function pct(part        , whole        )         {
  if (!whole || whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}
export function clampNonNeg(n        )         {
  return n < 0 ? 0 : n;
}
export function uid(prefix = 'id')         {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}
export function sum   (arr     , f                  )         {
  let s = 0;
  for (const x of arr) s += f(x) || 0;
  return s;
}
export function groupBy   (arr     , key                  )                      {
  const out                      = {};
  for (const x of arr) (out[key(x)] ||= []).push(x);
  return out;
}
export function uniq   (arr     )      {
  return Array.from(new Set(arr));
}
export function initials(name        )         {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}
export function isValidEmail(s        )          {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
}
export function isValidUrl(s        )          {
  try {
    const u = new URL(s.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
export function toCSV(rows                           , columns           )         {
  const cols = columns || (rows[0] ? Object.keys(rows[0]) : []);
  const cell = (v         ) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(cell).join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
}


//# sourceURL=src\core\util.ts