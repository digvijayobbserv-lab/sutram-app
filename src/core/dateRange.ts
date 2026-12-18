export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_14_days'
  | 'last_28_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'custom';

export type ComparisonMode = 'none' | 'previous_period' | 'previous_month' | 'previous_year';
export type GroupingMode = 'day' | 'week' | 'month';
export type FreshnessStatus = 'up_to_date' | 'updating' | 'stale' | 'sync_required' | 'error';

export interface ResolvedDateRange {
  preset: DatePreset;
  label: string;
  from: string;
  to: string;
  days: number;
}

export const DATE_PRESET_OPTIONS: ReadonlyArray<[DatePreset, string]> = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['last_7_days', 'Last 7 Days'],
  ['last_14_days', 'Last 14 Days'],
  ['last_28_days', 'Last 28 Days'],
  ['last_30_days', 'Last 30 Days'],
  ['this_month', 'This Month'],
  ['last_month', 'Last Month'],
  ['this_quarter', 'This Quarter'],
  ['this_year', 'This Year'],
  ['custom', 'Custom Date Range'],
];

export const GROUPING_OPTIONS: ReadonlyArray<[GroupingMode, string]> = [
  ['day', 'By Day'],
  ['week', 'By Week'],
  ['month', 'By Month'],
];

export const COMPARISON_OPTIONS: ReadonlyArray<[ComparisonMode, string]> = [
  ['none', 'No Comparison'],
  ['previous_period', 'Previous Period'],
  ['previous_month', 'Previous Month'],
  ['previous_year', 'Previous Year'],
];

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIso(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, delta: number): string {
  const dt = parseIso(iso);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toIso(dt);
}

function diffDaysInclusive(from: string, to: string): number {
  const ms = parseIso(to).getTime() - parseIso(from).getTime();
  return Math.max(1, Math.floor(ms / 86_400_000) + 1);
}

export function todayInTimezone(timeZone = 'Asia/Kolkata'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO date when runtime lacks zone data
  }
  return new Date().toISOString().slice(0, 10);
}

export function resolveDateRange(
  preset: DatePreset,
  customFrom = '',
  customTo = '',
  todayIso = todayInTimezone('Asia/Kolkata'),
): ResolvedDateRange {
  const safeToday = ISO_RE.test(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
  const year = Number(safeToday.slice(0, 4));
  const month = Number(safeToday.slice(5, 7));

  let from = safeToday;
  let to = safeToday;
  let label = DATE_PRESET_OPTIONS.find(([k]) => k === preset)?.[1] || 'This Month';

  switch (preset) {
    case 'today':
      from = safeToday;
      to = safeToday;
      break;
    case 'yesterday':
      from = addDays(safeToday, -1);
      to = from;
      break;
    case 'last_7_days':
      from = addDays(safeToday, -6);
      to = safeToday;
      break;
    case 'last_14_days':
      from = addDays(safeToday, -13);
      to = safeToday;
      break;
    case 'last_28_days':
      from = addDays(safeToday, -27);
      to = safeToday;
      break;
    case 'last_30_days':
      from = addDays(safeToday, -29);
      to = safeToday;
      break;
    case 'this_month': {
      from = `${safeToday.slice(0, 7)}-01`;
      to = toIso(new Date(Date.UTC(year, month, 0)));
      break;
    }
    case 'last_month': {
      const start = new Date(Date.UTC(year, month - 2, 1));
      const end = new Date(Date.UTC(year, month - 1, 0));
      from = toIso(start);
      to = toIso(end);
      break;
    }
    case 'this_quarter': {
      const qStartMonth = Math.floor((month - 1) / 3) * 3;
      const start = new Date(Date.UTC(year, qStartMonth, 1));
      const end = new Date(Date.UTC(year, qStartMonth + 3, 0));
      from = toIso(start);
      to = toIso(end);
      break;
    }
    case 'this_year':
      from = `${year}-01-01`;
      to = `${year}-12-31`;
      break;
    case 'custom': {
      const validFrom = ISO_RE.test(customFrom) ? customFrom : `${safeToday.slice(0, 7)}-01`;
      const validTo = ISO_RE.test(customTo) ? customTo : safeToday;
      from = validFrom <= validTo ? validFrom : validTo;
      to = validFrom <= validTo ? validTo : validFrom;
      label = 'Custom Range';
      break;
    }
  }

  return {
    preset,
    label,
    from,
    to,
    days: diffDaysInclusive(from, to),
  };
}

export function resolveComparisonRange(
  range: ResolvedDateRange,
  mode: ComparisonMode,
): { from: string; to: string; label: string } | null {
  if (!mode || mode === 'none') return null;

  if (mode === 'previous_period') {
    const to = addDays(range.from, -1);
    const from = addDays(to, -(range.days - 1));
    return { from, to, label: 'vs. previous period' };
  }

  if (mode === 'previous_month') {
    const s = parseIso(range.from);
    const e = parseIso(range.to);
    s.setUTCMonth(s.getUTCMonth() - 1);
    e.setUTCMonth(e.getUTCMonth() - 1);
    return { from: toIso(s), to: toIso(e), label: 'vs. previous month' };
  }

  const s = parseIso(range.from);
  const e = parseIso(range.to);
  s.setUTCFullYear(s.getUTCFullYear() - 1);
  e.setUTCFullYear(e.getUTCFullYear() - 1);
  return { from: toIso(s), to: toIso(e), label: 'vs. previous year' };
}

export function computePeriodDelta(
  current: number,
  previous: number | null | undefined,
  hasHistory: boolean,
  comparisonLabel = 'vs. previous period',
): { delta: number | null; pct: number | null; direction: 'up' | 'down' | 'flat' | 'unavailable'; label: string } {
  if (!hasHistory || previous == null || !Number.isFinite(previous)) {
    return {
      delta: null,
      pct: null,
      direction: 'unavailable',
      label: `No historical comparison (${comparisonLabel})`,
    };
  }
  const delta = current - previous;
  const pct = previous === 0 ? (current === 0 ? 0 : null) : Math.round((delta / Math.abs(previous)) * 100);
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const sign = delta > 0 ? '+' : '';
  const pctText = pct == null ? '' : `${sign}${pct}% `;
  return {
    delta,
    pct,
    direction,
    label: `${pctText}${comparisonLabel}`.trim(),
  };
}

export function formatFreshnessTimestamp(iso: string, timeZone = 'Asia/Kolkata'): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Sync timestamp unavailable';
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
  const tzTag = timeZone === 'Asia/Kolkata' ? 'IST' : timeZone;
  return `${formatted} ${tzTag}`;
}

