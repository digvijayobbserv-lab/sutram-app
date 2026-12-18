import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { badge } from '../ui/components.ts';
import { viewState, rerender } from '../app/core.ts';
import {
  COMPARISON_OPTIONS,
  DATE_PRESET_OPTIONS,
  GROUPING_OPTIONS,
  formatFreshnessTimestamp,
  resolveComparisonRange,
  resolveDateRange,
  todayInTimezone,
  type ComparisonMode,
  type DatePreset,
  type FreshnessStatus,
  type GroupingMode,
  type ResolvedDateRange,
} from '../core/dateRange.ts';
import {
  fetchWorkspaceBundle,
  getBundleFreshnessStatus,
  type IntegrationSyncInfo,
  type WorkspaceBundle,
} from '../data/workspaceBundle.ts';

export interface WorkspaceDateFilterState {
  preset: DatePreset;
  customFrom: string;
  customTo: string;
  comparison: ComparisonMode;
  grouping: GroupingMode;
  freshnessOpen: boolean;
  lastError: string | null;
}

export function getWorkspaceFilterState(wsKey: string, defaultPreset: DatePreset = 'this_month'): WorkspaceDateFilterState {
  return viewState<WorkspaceDateFilterState>(`dash:filter:${wsKey}`, {
    preset: defaultPreset,
    customFrom: '',
    customTo: '',
    comparison: 'none',
    grouping: 'week',
    freshnessOpen: false,
    lastError: null,
  });
}

export function getResolvedWorkspaceRange(
  wsKey: string,
  defaultPreset: DatePreset = 'this_month',
  timeZone = 'Asia/Kolkata',
): {
  state: WorkspaceDateFilterState;
  range: ResolvedDateRange;
  comparisonRange: { from: string; to: string; label: string } | null;
} {
  const st = getWorkspaceFilterState(wsKey, defaultPreset);
  const today = todayInTimezone(timeZone);
  const range = resolveDateRange(st.preset, st.customFrom, st.customTo, today);
  const comparisonRange = resolveComparisonRange(range, st.comparison);
  return { state: st, range, comparisonRange };
}

export function formatStandardDate(d?: string | null): string {
  if (!d) return '—';
  const m = String(d).match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return String(d);
  const dt = new Date(m[1] + 'T00:00:00Z');
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatStandardInr(minor: unknown, withDecimals = false): string {
  if (minor == null) return 'Unavailable';
  const num = Number(minor);
  if (!Number.isFinite(num)) return 'Unavailable';
  const rupees = num / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? '-' : '';
  const hasFrac = withDecimals && Math.round(abs * 100) % 100 !== 0;
  return `${sign}₹${abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasFrac ? 2 : 0,
    maximumFractionDigits: withDecimals ? 2 : 0,
  })}`;
}

function freshnessMeta(status: FreshnessStatus): { label: string; dotClass: string; tone: 'green' | 'blue' | 'amber' | 'red' } {
  switch (status) {
    case 'updating':
      return { label: 'Updating…', dotClass: 'is-updating', tone: 'blue' };
    case 'stale':
      return { label: 'Stale data', dotClass: 'is-stale', tone: 'amber' };
    case 'sync_required':
      return { label: 'Sync required', dotClass: 'is-sync', tone: 'amber' };
    case 'error':
      return { label: 'Unable to refresh', dotClass: 'is-error', tone: 'red' };
    case 'up_to_date':
    default:
      return { label: 'Up to date', dotClass: 'is-ok', tone: 'green' };
  }
}

export interface DashboardHeaderProps {
  workspaceKey: string;
  agencyId: string;
  role: string;
  clientId?: string;
  title: string;
  subtitle?: string;
  askHref?: string;
  bundle?: WorkspaceBundle | null;
  defaultPreset?: DatePreset;
  showDateFilter?: boolean;
  showComparison?: boolean;
  onRefreshTrigger?: () => void;
  extraActions?: Raw | string;
}

const refreshHooks = new Map<string, () => void>();
const headerRoleScope = new Map<string, { agencyId: string; role: string; clientId: string }>();

export function DashboardHeader(props: DashboardHeaderProps): Raw {
  headerRoleScope.set(props.workspaceKey, {
    agencyId: props.agencyId,
    role: props.role,
    clientId: props.clientId || '',
  });
  if (props.onRefreshTrigger) refreshHooks.set(props.workspaceKey, props.onRefreshTrigger);

  const tz = props.bundle?.timeZone || 'Asia/Kolkata';
  const { state: st, range } = getResolvedWorkspaceRange(props.workspaceKey, props.defaultPreset || 'this_month', tz);
  const status = getBundleFreshnessStatus(props.bundle, props.role, props.clientId || '', Boolean(st.lastError));
  const fMeta = freshnessMeta(status);
  const dataAsOf = props.bundle?.fetchedAt
    ? `Data as of ${formatFreshnessTimestamp(props.bundle.fetchedAt, tz)}`
    : 'Syncing live workspace data…';

  const syncRows: IntegrationSyncInfo[] = props.bundle?.integrationSyncs?.length
    ? props.bundle.integrationSyncs
    : [{ source: 'Sutram Live Database', status: 'connected', syncedAt: props.bundle?.fetchedAt || null }];

  return html`<header class="dh-bar" data-dashboard-header="${props.workspaceKey}">
    <div class="dh-left">
      <div class="dh-title-row">
        <h1>${props.title}</h1>
        <div class="dh-freshness-wrap">
          <button
            type="button"
            class="dh-freshness-pill"
            data-act="dash.toggleFreshness"
            data-ws="${props.workspaceKey}"
            aria-expanded="${st.freshnessOpen ? 'true' : 'false'}"
            title="Inspect connected data sources and last successful sync timestamps"
          >
            <span class="dh-dot ${fMeta.dotClass}" aria-hidden="true"></span>
            <span>${dataAsOf}</span>
            <span class="dh-state-tag">${fMeta.label}</span>
          </button>
          ${st.freshnessOpen ? html`<div class="dh-popover" role="dialog" aria-label="Data Freshness & Source Sync Status">
            <div class="dh-pop-head">
              <strong>Data Sources &amp; Sync Timestamps</strong>
              <button type="button" class="btn btn-sm" data-act="dash.toggleFreshness" data-ws="${props.workspaceKey}">Close</button>
            </div>
            <div class="dh-pop-list">
              ${syncRows.map((s) => html`<div class="dh-pop-row">
                <div>
                  <div class="strong small">${s.source}</div>
                  <div class="muted" style="font-size:11px">${s.syncedAt ? formatFreshnessTimestamp(s.syncedAt, tz) : 'No sync timestamp recorded'}</div>
                </div>
                ${badge(s.status === 'connected' ? 'Synced' : s.status === 'sync_required' ? 'Sync required' : 'Not connected', s.status === 'connected' ? 'green' : s.status === 'sync_required' ? 'amber' : 'gray')}
              </div>`)}
            </div>
          </div>` : ''}
        </div>
      </div>
      ${props.subtitle ? html`<p class="dh-sub">${props.subtitle}</p>` : ''}
    </div>

    <div class="dh-right">
      ${props.showDateFilter !== false ? html`<div class="dh-filter-group">
        <label class="dh-select-wrap">
          <span class="dh-lbl">Date Range</span>
          <select data-change="dash.preset" data-ws="${props.workspaceKey}" aria-label="Global date range">
            ${DATE_PRESET_OPTIONS.map(([val, lbl]) => html`<option value="${val}" ${st.preset === val ? 'selected' : ''}>${lbl}</option>`)}
          </select>
        </label>
        ${st.preset === 'custom' ? html`<div class="dh-custom-range">
          <input type="date" value="${st.customFrom || range.from}" data-change="dash.customFrom" data-ws="${props.workspaceKey}" aria-label="Start date" />
          <span class="muted small">to</span>
          <input type="date" value="${st.customTo || range.to}" data-change="dash.customTo" data-ws="${props.workspaceKey}" aria-label="End date" />
        </div>` : ''}
      </div>` : ''}

      ${props.showComparison ? html`<div class="dh-filter-group">
        <label class="dh-select-wrap">
          <span class="dh-lbl">Group</span>
          <select data-change="dash.grouping" data-ws="${props.workspaceKey}" aria-label="Data grouping">
            ${GROUPING_OPTIONS.map(([val, lbl]) => html`<option value="${val}" ${st.grouping === val ? 'selected' : ''}>${lbl}</option>`)}
          </select>
        </label>
        <label class="dh-select-wrap">
          <span class="dh-lbl">Compare</span>
          <select data-change="dash.comparison" data-ws="${props.workspaceKey}" aria-label="Period comparison">
            ${COMPARISON_OPTIONS.map(([val, lbl]) => html`<option value="${val}" ${st.comparison === val ? 'selected' : ''}>${lbl}</option>`)}
          </select>
        </label>
      </div>` : ''}

      <div class="dh-actions">
        <button type="button" class="btn btn-sm" data-act="dash.refresh" data-ws="${props.workspaceKey}" title="Refresh workspace data in background">
          ${icon('refresh', 14)} Refresh
        </button>
        ${props.askHref ? html`<a class="btn btn-sm" href="${props.askHref}">${icon('sparkles', 14)} Ask Sutram</a>` : ''}
        ${props.extraActions || ''}
      </div>
    </div>
  </header>`;
}

export function dashboardSkeleton(heading = 'Loading workspace…'): Raw {
  return html`<div class="page" aria-busy="true" aria-label="${heading}">
    <div class="dh-bar"><div class="dh-left"><h1>${heading}</h1><p class="dh-sub">Fetching verified workspace records…</p></div></div>
    <div class="skel-strip">
      <div class="skel-box"></div><div class="skel-box"></div><div class="skel-box"></div><div class="skel-box"></div>
    </div>
    <div class="skel-grid">
      <div class="skel-card"></div><div class="skel-card"></div>
    </div>
  </div>`;
}

export const dashHeaderActions: Record<string, (el: HTMLElement) => void> = {
  'dash.toggleFreshness': (el) => {
    const ws = el.dataset.ws || '';
    const st = getWorkspaceFilterState(ws);
    st.freshnessOpen = !st.freshnessOpen;
    rerender();
  },
  'dash.preset': (el) => {
    const ws = el.dataset.ws || '';
    const sel = el as HTMLSelectElement;
    const st = getWorkspaceFilterState(ws);
    st.preset = (sel.value || 'this_month') as DatePreset;
    if (st.preset === 'custom' && (!st.customFrom || !st.customTo)) {
      const r = resolveDateRange('this_month');
      st.customFrom = r.from;
      st.customTo = r.to;
    }
    rerender();
  },
  'dash.customFrom': (el) => {
    const ws = el.dataset.ws || '';
    const inp = el as HTMLInputElement;
    const st = getWorkspaceFilterState(ws);
    st.preset = 'custom';
    st.customFrom = inp.value;
    rerender();
  },
  'dash.customTo': (el) => {
    const ws = el.dataset.ws || '';
    const inp = el as HTMLInputElement;
    const st = getWorkspaceFilterState(ws);
    st.preset = 'custom';
    st.customTo = inp.value;
    rerender();
  },
  'dash.comparison': (el) => {
    const ws = el.dataset.ws || '';
    const sel = el as HTMLSelectElement;
    getWorkspaceFilterState(ws).comparison = (sel.value || 'none') as ComparisonMode;
    rerender();
  },
  'dash.grouping': (el) => {
    const ws = el.dataset.ws || '';
    const sel = el as HTMLSelectElement;
    getWorkspaceFilterState(ws).grouping = (sel.value || 'week') as GroupingMode;
    rerender();
  },
  'dash.refresh': async (el) => {
    const ws = el.dataset.ws || '';
    const st = getWorkspaceFilterState(ws);
    const scope = headerRoleScope.get(ws);
    const hook = refreshHooks.get(ws);
    st.lastError = null;
    rerender();
    if (scope?.agencyId) {
      try {
        await fetchWorkspaceBundle(scope.agencyId, {
          role: scope.role,
          clientId: scope.clientId,
          forceFresh: true,
        });
      } catch (e) {
        st.lastError = e instanceof Error ? e.message : 'Unable to refresh';
      }
    }
    if (hook) hook();
    rerender();
  },
};
