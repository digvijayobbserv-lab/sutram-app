// Reusable UI building blocks.
import { html, raw, cx, esc, attrs, Raw } from './html.ts';
import { icon } from './icons.ts';
import { ui, actions, rerender, downloadFile, toast } from '../app/core.ts';
import type { TableState } from '../app/core.ts';
import { initials, toCSV, today } from '../core/util.ts';
import type { User } from '../core/types.ts';

// ---------- Badges ----------
const TONES: Record<string, string> = {
  // generic
  Active: 'green', Approved: 'green', 'QA Approved': 'green', Completed: 'green', Resolved: 'green', Paid: 'green', Published: 'green', Cleared: 'green', 'On Track': 'green', Deployed: 'blue', Closed: 'navy',
  Draft: 'gray', 'Not Assigned': 'gray', Inactive: 'gray', Archived: 'gray', Cancelled: 'gray', Superseded: 'gray', 'Not Active': 'gray', Generated: 'blue',
  'Pending Approval': 'amber', Pending: 'amber', 'Submitted for QA': 'violet', 'In Progress': 'blue', Assigned: 'sky', Sent: 'blue', Open: 'amber', 'On Hold': 'amber',
  'Partially Paid': 'amber', 'At Risk': 'amber', 'Changes Requested': 'amber', Reopened: 'amber', 'Rework Required': 'orange', Rejected: 'red',
  Blocked: 'red', Overdue: 'red', Escalated: 'red', Critical: 'red',
  // priority / impact
  Low: 'gray', Medium: 'sky', High: 'orange', Urgent: 'red',
  Agency: 'navy', Client: 'amber', 'Third-Party Vendor': 'violet', 'Third-Party': 'violet', Shared: 'sky', SOW: 'gray', AdHoc: 'violet',
};
export function tone(v: string): string {
  return TONES[v] || 'gray';
}
export function badge(v: string, t?: string, title = ''): Raw {
  return html`<span class="badge badge-${t || tone(v)}" ${title ? attrs({ title }) : ''}>${v}</span>`;
}
export function dot(t: string): Raw {
  return html`<span class="dot dot-${t}"></span>`;
}

// ---------- Layout bits ----------
export function pageHeader(title: string, subtitle: string | Raw = '', actionsHtml: Raw | string = '', crumbs: [string, string?][] = []): Raw {
  return html`<div class="page-head">
    ${crumbs.length ? html`<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([label, href], i) => html`${i ? html`<span class="crumb-sep">${icon('chevronRight', 12)}</span>` : ''}${href ? html`<a href="${href}">${label}</a>` : html`<span aria-current="page">${label}</span>`}`)}</nav>` : ''}
    <div class="page-head-row"><div><h1 class="page-title">${title}</h1>${subtitle ? html`<p class="page-sub">${subtitle}</p>` : ''}</div><div class="page-actions">${actionsHtml}</div></div>
  </div>`;
}

export function card(title: string | Raw, body: Raw | string, opts: { actions?: Raw | string; cls?: string; sub?: string; pad?: boolean } = {}): Raw {
  return html`<section class="${cx('card', opts.cls)}">${title ? html`<div class="card-head"><div><h3 class="card-title">${title}</h3>${opts.sub ? html`<p class="muted small">${opts.sub}</p>` : ''}</div>${opts.actions ? html`<div class="card-actions">${opts.actions}</div>` : ''}</div>` : ''}<div class="${opts.pad === false ? 'card-body flush' : 'card-body'}">${body}</div></section>`;
}

export function kpi(label: string, value: string | number, opts: { icon?: string; tone?: string; sub?: string; href?: string; hint?: string } = {}): Raw {
  const inner = html`<div class="kpi-top"><span class="kpi-label">${label}</span>${opts.icon ? html`<span class="kpi-icon kpi-${opts.tone || 'navy'}">${icon(opts.icon, 16)}</span>` : ''}</div>
    <div class="kpi-value">${value}</div>${opts.sub ? html`<div class="kpi-sub">${opts.sub}</div>` : ''}`;
  return opts.href ? html`<a class="kpi" href="${opts.href}" title="${opts.hint || ''}">${inner}</a>` : html`<div class="kpi" title="${opts.hint || ''}">${inner}</div>`;
}

export function progress(pct: number, opts: { tone?: string; label?: boolean; size?: 'sm' | 'md' } = {}): Raw {
  const p = Math.max(0, Math.min(100, pct || 0));
  const t = opts.tone || (p >= 80 ? 'green' : p >= 50 ? 'blue' : p >= 25 ? 'amber' : 'red');
  return html`<div class="progress-wrap"><div class="${cx('progress', opts.size === 'md' && 'progress-md')}" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span class="progress-bar pb-${t}" style="width:${p}%"></span></div>${opts.label !== false ? html`<span class="progress-label">${Math.round(p)}%</span>` : ''}</div>`;
}

export function avatar(u: Pick<User, 'name' | 'color'> | null | undefined, size = 26): Raw {
  if (!u) return html`<span class="avatar avatar-empty" style="width:${size}px;height:${size}px">?</span>`;
  return html`<span class="avatar" title="${u.name}" style="width:${size}px;height:${size}px;background:${u.color};font-size:${Math.round(size * 0.4)}px">${initials(u.name)}</span>`;
}
export function person(u: Pick<User, 'name' | 'color'> | null | undefined, sub = ''): Raw {
  if (!u) return html`<span class="muted">Unassigned</span>`;
  return html`<span class="person">${avatar(u, 24)}<span><span class="person-name">${u.name}</span>${sub ? html`<span class="person-sub">${sub}</span>` : ''}</span></span>`;
}

export function empty(title: string, body = '', action: Raw | string = '', ic = 'inbox'): Raw {
  return html`<div class="empty"><div class="empty-icon">${icon(ic, 22)}</div><div class="empty-title">${title}</div>${body ? html`<p class="muted">${body}</p>` : ''}${action ? html`<div class="empty-action">${action}</div>` : ''}</div>`;
}

export function tabs(items: { id: string; label: string; href: string; count?: number }[], active: string): Raw {
  return html`<nav class="tabs" role="tablist">${items.map((t) => html`<a role="tab" aria-selected="${t.id === active}" class="${cx('tab', t.id === active && 'active')}" href="${t.href}">${t.label}${t.count !== undefined ? html`<span class="tab-count">${t.count}</span>` : ''}</a>`)}</nav>`;
}

export function segmented(name: string, act: string, options: [string, string, string?][], value: string): Raw {
  return html`<div class="segmented" role="group" aria-label="${name}">${options.map(([v, label, ic]) => html`<button type="button" class="${cx('seg', v === value && 'active')}" data-act="${act}" data-value="${v}" aria-pressed="${v === value}">${ic ? icon(ic, 14) : ''}${label}</button>`)}</div>`;
}

export function stat(label: string, value: string | number | Raw, cls = ''): Raw {
  return html`<div class="${cx('stat', cls)}"><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>`;
}

export function alertBox(t: 'info' | 'warning' | 'error' | 'success', body: Raw | string, title = ''): Raw {
  return html`<div class="alert alert-${t}" role="${t === 'error' ? 'alert' : 'note'}">${icon(t === 'success' ? 'check' : t === 'info' ? 'info' : 'warning', 16)}<div>${title ? html`<strong>${title}</strong> ` : ''}${body}</div></div>`;
}

export function demoBanner(label = 'LOCAL WORKSPACE'): Raw {
  return html`<span class="demo-chip" title="Local rehearsal only; never enter real client or employee data.">${label}</span>`;
}

// ---------- Form fields ----------
interface FieldOpts {
  label: string;
  name: string;
  value?: string | number | null;
  type?: string;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  min?: number | string;
  minLength?: number;
  max?: number | string;
  step?: string;
  cls?: string;
  disabled?: boolean;
  autofocus?: boolean;
  list?: string;
}
export function field(o: FieldOpts): Raw {
  return html`<div class="${cx('field', o.cls)}" data-field="${o.name}"><label for="f-${o.name}">${o.label}${o.required ? html`<span class="req" aria-hidden="true">*</span>` : ''}</label>
    <input id="f-${o.name}" ${attrs({ name: o.name, type: o.type || 'text', value: o.value ?? '', required: o.required, placeholder: o.placeholder, min: o.min, max: o.max, minlength: o.minLength, step: o.step, disabled: o.disabled, autofocus: o.autofocus, list: o.list, 'aria-required': o.required ? 'true' : null })}>
    ${o.hint ? html`<div class="hint">${o.hint}</div>` : ''}</div>`;
}
export function textarea(o: FieldOpts & { rows?: number }): Raw {
  return html`<div class="${cx('field', o.cls)}" data-field="${o.name}"><label for="f-${o.name}">${o.label}${o.required ? html`<span class="req">*</span>` : ''}</label>
    <textarea id="f-${o.name}" ${attrs({ name: o.name, rows: o.rows || 3, required: o.required, placeholder: o.placeholder, disabled: o.disabled })}>${o.value ?? ''}</textarea>${o.hint ? html`<div class="hint">${o.hint}</div>` : ''}</div>`;
}
export function select(o: FieldOpts & { options: (string | [string, string])[]; empty?: string; change?: string }): Raw {
  const v = String(o.value ?? '');
  return html`<div class="${cx('field', o.cls)}" data-field="${o.name}"><label for="f-${o.name}">${o.label}${o.required ? html`<span class="req">*</span>` : ''}</label>
    <select id="f-${o.name}" ${attrs({ name: o.name, required: o.required, disabled: o.disabled, 'data-change': o.change })}>
      ${o.empty !== undefined ? html`<option value="">${o.empty}</option>` : ''}
      ${o.options.map((opt) => {
        const [val, label] = Array.isArray(opt) ? opt : [opt, opt];
        return html`<option value="${val}" ${val === v ? raw('selected') : ''}>${label}</option>`;
      })}
    </select>${o.hint ? html`<div class="hint">${o.hint}</div>` : ''}</div>`;
}
export function checkbox(name: string, label: string, isChecked: boolean, value = 'on', extra = ''): Raw {
  return html`<label class="check"><input type="checkbox" name="${name}" value="${value}" ${isChecked ? raw('checked') : ''} ${raw(extra)}><span>${label}</span></label>`;
}
export function formError(): Raw {
  return html`<div class="form-error" role="alert" hidden></div>`;
}

// ---------- Data table ----------
export interface Col<T> {
  key: string;
  label: string;
  render?: (r: T) => Raw | string | number;
  sort?: (r: T) => string | number;
  csv?: (r: T) => string | number;
  align?: 'right' | 'center';
  width?: string;
  hideSm?: boolean;
}
export interface FilterDef<T> {
  key: string;
  label: string;
  options: (string | [string, string])[];
  get: (r: T) => string | string[];
}
export interface TableOpts<T> {
  id: string;
  rows: T[];
  cols: Col<T>[];
  rowKey: (r: T) => string;
  search?: (r: T) => string;
  searchPlaceholder?: string;
  filters?: FilterDef<T>[];
  rowAct?: string;
  rowHref?: (r: T) => string;
  empty?: Raw;
  exportName?: string;
  pageSize?: number;
  toolbarExtra?: Raw;
  defaultSort?: string;
  defaultDir?: 1 | -1;
  rowClass?: (r: T) => string;
  compact?: boolean;
}

const tableRegistry: Record<string, { cols: Col<unknown>[]; rows: unknown[]; name: string }> = {};

export function tableState(id: string, defaults: Partial<TableState> = {}): TableState {
  return (ui.tables[id] ||= { q: '', sort: defaults.sort || '', dir: defaults.dir || 1, filters: defaults.filters || {}, page: 0 });
}

export function applyTable<T>(o: TableOpts<T>): T[] {
  const st = tableState(o.id, { sort: o.defaultSort, dir: o.defaultDir });
  let rows = o.rows;
  if (st.q && o.search) {
    const q = st.q.toLowerCase();
    rows = rows.filter((r) => o.search!(r).toLowerCase().includes(q));
  }
  for (const f of o.filters || []) {
    const v = st.filters[f.key];
    if (!v) continue;
    rows = rows.filter((r) => {
      const got = f.get(r);
      return Array.isArray(got) ? got.includes(v) : got === v;
    });
  }
  const col = o.cols.find((c) => c.key === st.sort);
  if (col) {
    const key = col.sort || ((r: T) => String(col.render ? stripTags(String(col.render(r))) : ''));
    rows = [...rows].sort((a, b) => {
      const x = key(a);
      const y = key(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * st.dir;
    });
  }
  return rows;
}

function stripTags(s: string) {
  return s.replace(/<[^>]*>/g, '');
}

export function dataTable<T>(o: TableOpts<T>): Raw {
  const st = tableState(o.id, { sort: o.defaultSort, dir: o.defaultDir });
  const rows = applyTable(o);
  tableRegistry[o.id] = { cols: o.cols as Col<unknown>[], rows: rows as unknown[], name: o.exportName || o.id };
  const size = o.pageSize || 25;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  if (st.page >= pages) st.page = pages - 1;
  const pageRows = rows.slice(st.page * size, st.page * size + size);
  return html`<div class="table-block">
    ${tableToolbar(o, st)}
    <div class="table-scroll"><table class="${cx('table', o.compact && 'table-compact')}">
      <thead><tr>${o.cols.map((c) => html`<th class="${cx(c.align && 'ta-' + c.align, c.hideSm && 'hide-sm')}" ${c.width ? attrs({ style: 'width:' + c.width }) : ''} aria-sort="${st.sort === c.key ? (st.dir === 1 ? 'ascending' : 'descending') : 'none'}">
        <button class="th-btn" data-act="tbl.sort" data-tbl="${o.id}" data-key="${c.key}">${c.label}${st.sort === c.key ? icon('chevronDown', 12, st.dir === 1 ? '' : 'flip') : ''}</button></th>`)}</tr></thead>
      <tbody>${pageRows.length
        ? pageRows.map((r) => {
            const k = o.rowKey(r);
            const clickable = o.rowAct || o.rowHref;
            return html`<tr class="${cx(clickable && 'row-link', o.rowClass?.(r))}" ${o.rowAct ? attrs({ 'data-act': o.rowAct, 'data-id': k, tabindex: 0 }) : ''} ${o.rowHref ? attrs({ 'data-act': 'nav.go', 'data-href': o.rowHref(r), tabindex: 0 }) : ''}>${o.cols.map((c) => html`<td class="${cx(c.align && 'ta-' + c.align, c.hideSm && 'hide-sm')}">${c.render ? renderCell(c.render(r)) : esc((r as Record<string, unknown>)[c.key])}</td>`)}</tr>`;
          })
        : html`<tr><td colspan="${o.cols.length}" class="td-empty">${o.empty || empty(activeCount(st) ? 'No matching records' : 'Nothing here yet', activeCount(st) ? 'Try clearing the filters.' : '')}</td></tr>`}</tbody>
    </table></div>
    ${pages > 1 ? html`<div class="pager"><span class="muted small">${st.page * size + 1}–${Math.min(rows.length, st.page * size + size)} of ${rows.length}</span>
      <button class="btn btn-sm" data-act="tbl.page" data-tbl="${o.id}" data-delta="-1" ${st.page === 0 ? raw('disabled') : ''} aria-label="Previous page">${icon('chevronLeft', 14)}</button>
      <button class="btn btn-sm" data-act="tbl.page" data-tbl="${o.id}" data-delta="1" ${st.page >= pages - 1 ? raw('disabled') : ''} aria-label="Next page">${icon('chevronRight', 14)}</button></div>` : html`<div class="pager"><span class="muted small">${rows.length} record${rows.length === 1 ? '' : 's'}</span></div>`}
  </div>`;
}

function activeCount(st: TableState): number {
  return Object.values(st.filters).filter(Boolean).length + (st.q ? 1 : 0);
}

/** Search / filter / export toolbar. Reused by kanban and calendar views of the same data. */
export function tableToolbar<T>(o: TableOpts<T>, st0?: TableState): Raw {
  const st = st0 || tableState(o.id, { sort: o.defaultSort, dir: o.defaultDir });
  if (!st0 && o.exportName) tableRegistry[o.id] = { cols: o.cols as Col<unknown>[], rows: applyTable(o) as unknown[], name: o.exportName };
  const activeFilters = activeCount(st);
  return html`${o.search || o.filters?.length || o.exportName || o.toolbarExtra ? html`<div class="toolbar">
      ${o.search ? html`<div class="search-input">${icon('search', 14)}<input id="tblq-${o.id}" type="search" placeholder="${o.searchPlaceholder || 'Search…'}" value="${st.q}" data-input="tbl.q" data-tbl="${o.id}" aria-label="Search table"></div>` : ''}
      ${(o.filters || []).map((f) => html`<select class="filter" data-change="tbl.filter" data-tbl="${o.id}" data-key="${f.key}" aria-label="${f.label}">
        <option value="">${f.label}: All</option>
        ${f.options.map((opt) => {
          const [v, l] = Array.isArray(opt) ? opt : [opt, opt];
          return html`<option value="${v}" ${st.filters[f.key] === v ? raw('selected') : ''}>${l}</option>`;
        })}</select>`)}
      ${activeFilters ? html`<button class="btn btn-ghost btn-sm" data-act="tbl.clear" data-tbl="${o.id}">${icon('x', 14)} Clear</button>` : ''}
      <span class="toolbar-spacer"></span>
      ${o.toolbarExtra || ''}
      ${o.exportName ? html`<button class="btn btn-sm" data-act="tbl.export" data-tbl="${o.id}" title="Export the filtered rows as CSV">${icon('download', 14)} CSV</button>` : ''}
    </div>` : ''}`;
}

function renderCell(v: Raw | string | number): Raw | string {
  return v instanceof Raw ? v : esc(v);
}

actions({
  'tbl.q': (el) => {
    const st = ui.tables[el.dataset.tbl!];
    st.q = (el as HTMLInputElement).value;
    st.page = 0;
    rerender();
  },
  'tbl.filter': (el) => {
    const st = ui.tables[el.dataset.tbl!];
    st.filters[el.dataset.key!] = (el as HTMLSelectElement).value;
    st.page = 0;
    rerender();
  },
  'tbl.clear': (el) => {
    const st = ui.tables[el.dataset.tbl!];
    st.q = '';
    st.filters = {};
    st.page = 0;
    rerender();
  },
  'tbl.sort': (el) => {
    const st = ui.tables[el.dataset.tbl!];
    if (st.sort === el.dataset.key) st.dir = st.dir === 1 ? -1 : 1;
    else {
      st.sort = el.dataset.key!;
      st.dir = 1;
    }
    rerender();
  },
  'tbl.page': (el) => {
    const st = ui.tables[el.dataset.tbl!];
    st.page = Math.max(0, st.page + Number(el.dataset.delta));
    rerender();
  },
  'tbl.export': (el) => {
    const reg = tableRegistry[el.dataset.tbl!];
    if (!reg) return;
    const cols = reg.cols.filter((c) => c.csv || c.sort || !c.render);
    const rows = reg.rows.map((r) => {
      const o: Record<string, unknown> = {};
      for (const c of cols) o[c.label] = c.csv ? c.csv(r) : c.sort ? c.sort(r) : (r as Record<string, unknown>)[c.key];
      return o;
    });
    downloadFile(`${reg.name}-${today()}.csv`, toCSV(rows, cols.map((c) => c.label)));
    toast(`Exported ${rows.length} rows`, 'success');
  },
  'nav.go': (el) => {
    location.hash = el.dataset.href!;
  },
});
