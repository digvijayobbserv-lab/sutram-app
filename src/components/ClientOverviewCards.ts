import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { badge, progress, empty } from '../ui/components.ts';
import { viewState, rerender } from '../app/core.ts';
import { formatStandardDate, formatStandardInr } from './DashboardHeader.ts';

export interface ClientOverviewCardData {
  id: string;
  name: string;
  website?: string;
  industry?: string;
  engagementStatus: string;
  accountManager?: string;
  services: string[];
  healthLabel: 'On Track' | 'Needs Attention' | 'At Risk' | 'Insufficient Data';
  healthTone: 'green' | 'amber' | 'red' | 'gray';
  verifiedUnits: number;
  expectedUnits: number;
  achievementPct: number | null;
  activeProjectsCount: number;
  overdueCount: number;
  pendingApprovalsCount: number;
  blockedCount: number;
  monthlyRetainerMinor: number | null;
  outstandingMinor: number | null;
  overdueMinor: number | null;
  priorityAction?: { title: string; owner: string; dueOn?: string } | null;
  viewClientHref: string;
  manageAccessHref?: string;
  scopeHref?: string;
  billingHref?: string;
}

export interface ClientDirectoryFilterState {
  health: string;
  service: string;
  status: string;
  manager: string;
  sort: 'overdue_desc' | 'progress_asc' | 'progress_desc' | 'retainer_desc' | 'outstanding_desc' | 'name_asc';
}

export function getClientDirectoryFilter(wsKey: string): ClientDirectoryFilterState {
  return viewState<ClientDirectoryFilterState>(`client:dir:${wsKey}`, {
    health: '',
    service: '',
    status: '',
    manager: '',
    sort: 'overdue_desc',
  });
}

function initials(name: string): string {
  const parts = String(name || 'CL').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || 'CL').slice(0, 2).toUpperCase();
}

export function ClientOverviewDirectory(opts: {
  workspaceKey: string;
  agencyId: string;
  clients: ClientOverviewCardData[];
  canViewFinance: boolean;
}): Raw {
  const st = getClientDirectoryFilter(opts.workspaceKey);
  const allServices = Array.from(new Set(opts.clients.flatMap((c) => c.services).filter(Boolean))).sort();
  const allManagers = Array.from(new Set(opts.clients.map((c) => c.accountManager).filter(Boolean) as string[])).sort();
  const allStatuses = Array.from(new Set(opts.clients.map((c) => c.engagementStatus).filter(Boolean))).sort();

  const filtered = opts.clients
    .filter((c) => !st.health || c.healthLabel === st.health)
    .filter((c) => !st.service || c.services.includes(st.service))
    .filter((c) => !st.status || c.engagementStatus === st.status)
    .filter((c) => !st.manager || c.accountManager === st.manager)
    .sort((a, b) => {
      switch (st.sort) {
        case 'progress_asc':
          return (a.achievementPct ?? -1) - (b.achievementPct ?? -1);
        case 'progress_desc':
          return (b.achievementPct ?? -1) - (a.achievementPct ?? -1);
        case 'retainer_desc':
          return (b.monthlyRetainerMinor ?? -1) - (a.monthlyRetainerMinor ?? -1);
        case 'outstanding_desc':
          return (b.outstandingMinor ?? -1) - (a.outstandingMinor ?? -1);
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'overdue_desc':
        default:
          return b.overdueCount - a.overdueCount || (a.achievementPct ?? 100) - (b.achievementPct ?? 100);
      }
    });

  return html`<section aria-label="Client overview directory">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:12px">
      <label class="dh-select-wrap"><span class="dh-lbl">Client Health</span>
        <select data-change="cdir.health" data-ws="${opts.workspaceKey}">
          <option value="">All Health</option>
          ${['On Track', 'Needs Attention', 'At Risk', 'Insufficient Data'].map((h) => html`<option value="${h}" ${st.health === h ? 'selected' : ''}>${h}</option>`)}
        </select>
      </label>
      <label class="dh-select-wrap"><span class="dh-lbl">Service</span>
        <select data-change="cdir.service" data-ws="${opts.workspaceKey}">
          <option value="">All Services</option>
          ${allServices.map((s) => html`<option value="${s}" ${st.service === s ? 'selected' : ''}>${s}</option>`)}
        </select>
      </label>
      ${allManagers.length ? html`<label class="dh-select-wrap"><span class="dh-lbl">Account Manager</span>
        <select data-change="cdir.manager" data-ws="${opts.workspaceKey}">
          <option value="">All Managers</option>
          ${allManagers.map((m) => html`<option value="${m}" ${st.manager === m ? 'selected' : ''}>${m}</option>`)}
        </select>
      </label>` : ''}
      <label class="dh-select-wrap"><span class="dh-lbl">Engagement</span>
        <select data-change="cdir.status" data-ws="${opts.workspaceKey}">
          <option value="">All Statuses</option>
          ${allStatuses.map((s) => html`<option value="${s}" ${st.status === s ? 'selected' : ''}>${s}</option>`)}
        </select>
      </label>
      <label class="dh-select-wrap"><span class="dh-lbl">Sort By</span>
        <select data-change="cdir.sort" data-ws="${opts.workspaceKey}">
          <option value="overdue_desc" ${st.sort === 'overdue_desc' ? 'selected' : ''}>Overdue Work (High → Low)</option>
          <option value="progress_asc" ${st.sort === 'progress_asc' ? 'selected' : ''}>Delivery Progress (Low → High)</option>
          <option value="progress_desc" ${st.sort === 'progress_desc' ? 'selected' : ''}>Delivery Progress (High → Low)</option>
          ${opts.canViewFinance ? html`<option value="retainer_desc" ${st.sort === 'retainer_desc' ? 'selected' : ''}>Monthly Retainer (High → Low)</option>` : ''}
          ${opts.canViewFinance ? html`<option value="outstanding_desc" ${st.sort === 'outstanding_desc' ? 'selected' : ''}>Outstanding Amount (High → Low)</option>` : ''}
          <option value="name_asc" ${st.sort === 'name_asc' ? 'selected' : ''}>Name (A → Z)</option>
        </select>
      </label>
      ${(st.health || st.service || st.status || st.manager) ? html`<button type="button" class="btn btn-sm" data-act="cdir.reset" data-ws="${opts.workspaceKey}">Clear filters</button>` : ''}
    </div>

    ${filtered.length ? html`<div class="client-pro-grid">${filtered.map((c) => {
      const pct = c.achievementPct ?? 0;
      const barTone = c.healthLabel === 'On Track' ? 'green' : c.healthLabel === 'Needs Attention' ? 'amber' : c.healthLabel === 'At Risk' ? 'red' : 'blue';
      return html`<article class="client-pro-card">
        <div class="client-pro-head">
          <div class="client-pro-id">
            <span class="client-monogram" aria-hidden="true">${initials(c.name)}</span>
            <div style="min-width:0">
              <strong style="display:block;font-size:0.98rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.name}</strong>
              <span class="muted small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.website ? c.website.replace(/^https?:\/\//, '') : (c.industry || 'Client account')}</span>
            </div>
          </div>
          <div class="client-pro-badges">
            ${badge(c.engagementStatus, c.engagementStatus === 'Active' ? 'blue' : 'gray')}
            ${badge(c.healthLabel, c.healthTone)}
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:5px">
          ${c.services.length ? c.services.map((s) => badge(s, 'gray')) : badge('Services Pending Config', 'gray')}
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:5px">
            <span class="muted">Delivery Performance</span>
            <strong>${c.verifiedUnits} / ${c.expectedUnits} (${c.achievementPct == null ? 'Not Yet Due' : `${pct}%`})</strong>
          </div>
          ${progress(c.achievementPct == null ? 0 : Math.min(100, pct), { tone: barTone, size: 'sm' })}
        </div>

        <div class="client-pro-metrics">
          <div><small>Projects</small><strong>${c.activeProjectsCount}</strong></div>
          <div><small>Overdue</small><strong style="color:${c.overdueCount ? 'var(--red)' : 'inherit'}">${c.overdueCount}</strong></div>
          <div><small>Approvals</small><strong>${c.pendingApprovalsCount}</strong></div>
          <div><small>Blocked</small><strong style="color:${c.blockedCount ? '#d97706' : 'inherit'}">${c.blockedCount}</strong></div>
        </div>

        ${opts.canViewFinance ? html`<div class="client-pro-fin">
          <div><small>Monthly Retainer</small><strong>${formatStandardInr(c.monthlyRetainerMinor)}</strong></div>
          <div><small>Outstanding</small><strong>${c.outstandingMinor == null ? 'Unavailable' : formatStandardInr(c.outstandingMinor)}</strong></div>
          <div><small>Overdue</small><strong style="color:${(c.overdueMinor || 0) > 0 ? 'var(--red)' : 'inherit'}">${c.overdueMinor == null ? 'Unavailable' : formatStandardInr(c.overdueMinor)}</strong></div>
        </div>` : ''}

        ${c.priorityAction ? html`<div class="client-pro-priority">
          <div style="min-width:0"><strong class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Priority: ${c.priorityAction.title}</strong><span class="muted" style="font-size:11px">Owner: ${c.priorityAction.owner}</span></div>
          ${c.priorityAction.dueOn ? badge(formatStandardDate(c.priorityAction.dueOn), 'amber') : ''}
        </div>` : html`<div class="client-pro-priority"><span class="muted small">No urgent pending actions</span>${badge('Clear', 'green')}</div>`}

        <div class="client-pro-foot">
          <div class="page-actions" style="margin:0">
            <a class="btn btn-sm btn-primary" href="${c.viewClientHref}">View Client</a>
            ${c.manageAccessHref ? html`<button type="button" class="btn btn-sm" data-act="acct.openPreview" data-agency="${opts.agencyId}" data-ws="portal" data-client="${c.id}" data-cname="${c.name}">Manage Client Access</button>` : ''}
          </div>
          ${(c.scopeHref || c.billingHref) ? html`<details class="client-pro-menu">
            <summary class="btn btn-sm" aria-label="More client actions">•••</summary>
            <div class="client-pro-dropdown">
              ${c.scopeHref ? html`<a class="btn btn-sm" href="${c.scopeHref}">Scope &amp; Reports</a>` : ''}
              ${c.billingHref && opts.canViewFinance ? html`<a class="btn btn-sm" href="${c.billingHref}">Billing &amp; Invoices</a>` : ''}
            </div>
          </details>` : ''}
        </div>
      </article>`;
    })}</div>` : empty('No clients match your filters', 'Adjust the Client Health, Service, Manager, or Engagement filters above.')}
  </section>`;
}

export const clientDirActions: Record<string, (el: HTMLElement) => void> = {
  'cdir.health': (el) => { getClientDirectoryFilter(el.dataset.ws || '').health = (el as HTMLSelectElement).value; rerender(); },
  'cdir.service': (el) => { getClientDirectoryFilter(el.dataset.ws || '').service = (el as HTMLSelectElement).value; rerender(); },
  'cdir.manager': (el) => { getClientDirectoryFilter(el.dataset.ws || '').manager = (el as HTMLSelectElement).value; rerender(); },
  'cdir.status': (el) => { getClientDirectoryFilter(el.dataset.ws || '').status = (el as HTMLSelectElement).value; rerender(); },
  'cdir.sort': (el) => { getClientDirectoryFilter(el.dataset.ws || '').sort = ((el as HTMLSelectElement).value || 'overdue_desc') as any; rerender(); },
  'cdir.reset': (el) => {
    const st = getClientDirectoryFilter(el.dataset.ws || '');
    st.health = ''; st.service = ''; st.status = ''; st.manager = ''; st.sort = 'overdue_desc';
    rerender();
  },
};
