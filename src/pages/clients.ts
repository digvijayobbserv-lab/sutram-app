// Client companies (a company can own several products / projects).
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, field, select, formError } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { projectChip } from './common.ts';
import { projectsFor, invoicesFor, invoiceView } from '../data/queries.ts';
import { can } from '../core/permissions.ts';
import { fmtMoney, sum } from '../core/util.ts';
import * as S from '../data/services.ts';
import { importOptionalArtoreal } from '../data/demoWorkspace.ts';
import { isDemoModeActive, isLocalDemoHost } from '../data/store.ts';
import type { Company } from '../core/types.ts';

export function clientsPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const projects = projectsFor(db, me);
  const finance = can(me, 'view', 'finance');
  const inv = invoicesFor(db, me);
  let rows = db.companies.filter((c) => (!me.agencyId || c.agencyId === me.agencyId) && (projects.some((p) => p.companyId === c.id) || can(me, 'edit', 'clients')));
  if (route.query.company) rows = rows.filter((c) => c.id === route.query.company);
  const view = rows.map((c) => {
    const ps = projects.filter((p) => p.companyId === c.id);
    const outstanding = sum(inv.filter((i) => i.companyId === c.id && (i.status === 'Generated' || i.status === 'Sent')), (i) => invoiceView(db, i).outstanding);
    const portalUsers = db.users.filter((u) => u.companyId === c.id && u.active).length;
    return { c, ps, outstanding, portalUsers };
  });
  return html`<div class="page">${pageHeader('Clients', 'Client companies and the products we run for them. Product name and company name are kept separate.', can(me, 'create', 'clients') ? html`<button class="btn btn-primary" data-act="co.new">${icon('plus', 14)} Add company</button>` : '')}
    ${isLocalDemoHost() && isDemoModeActive() && me.role === 'super_admin' && !db.companies.some((company) => company.agencyId === me.agencyId && company.name.toLowerCase() === 'artoreal') ? card('Optional additional client', html`
      <p class="muted small">Import a separate one-client pilot JSON whose brand alias is Artoreal. This adds only simulated local records and never sends invoices or external messages.</p>
      <form class="stack" data-submit="demo.artoreal"><label class="field"><span>Optional Artoreal pilot JSON</span><input name="artorealFile" type="file" accept=".json,application/json" required></label>${formError()}<button class="btn" type="submit">Import Artoreal sample client</button></form>
    `) : ''}
    ${card('', dataTable({
      id: 'companies', rows: view, rowKey: (r) => r.c.id, exportName: 'clients', defaultSort: 'name',
      search: (r) => `${r.c.name} ${r.c.industry} ${r.c.city} ${r.ps.map((p) => p.productName).join(' ')}`,
      filters: [
        { key: 'industry', label: 'Industry', options: Array.from(new Set(view.map((r) => r.c.industry).filter(Boolean))).sort(), get: (r) => r.c.industry },
        { key: 'status', label: 'Status', options: ['Active', 'Inactive'], get: (r) => r.c.status },
      ],
      cols: [
        { key: 'name', label: 'Company', render: (r) => html`<span class="strong">${r.c.name}</span>${r.c.gstin ? html`<span class="muted small block">GSTIN ${r.c.gstin}</span>` : ''}`, sort: (r) => r.c.name, csv: (r) => r.c.name },
        { key: 'industry', label: 'Industry', render: (r) => r.c.industry, sort: (r) => r.c.industry },
        { key: 'loc', label: 'Location', render: (r) => [r.c.city, r.c.state].filter(Boolean).join(', '), sort: (r) => r.c.city, hideSm: true },
        { key: 'products', label: 'Products / projects', render: (r) => (r.ps.length ? html`<div class="badges">${r.ps.map((p) => projectChip(p))}</div>` : html`<span class="muted">—</span>`), sort: (r) => r.ps.length, csv: (r) => r.ps.map((p) => p.productName).join('; ') },
        { key: 'users', label: 'Portal users', align: 'right', render: (r) => r.portalUsers, sort: (r) => r.portalUsers, hideSm: true },
        ...(finance ? [{ key: 'out', label: 'Outstanding', align: 'right' as const, render: (r: (typeof view)[number]) => (r.outstanding ? fmtMoney(r.outstanding) : '—'), sort: (r: (typeof view)[number]) => r.outstanding }] : []),
        { key: 'status', label: 'Status', render: (r) => badge(r.c.status), sort: (r) => r.c.status },
        { key: 'act', label: '', render: (r) => (can(me, 'edit', 'clients') ? html`<button class="btn btn-sm" data-act="co.edit" data-id="${r.c.id}">Edit</button>` : '') },
      ],
    }), { pad: false })}</div>`;
}

export function companyForm(c?: Company): Raw {
  return modalShell(c ? `Edit ${c.name}` : 'Add client company', html`<form id="co-form" data-submit="co.save" data-id="${c?.id || ''}" novalidate>
    ${field({ label: 'Company (legal) name', name: 'name', value: c?.name, required: true, hint: 'The product / brand name is set on each project.' })}
    <div class="form-grid">${field({ label: 'Industry', name: 'industry', value: c?.industry })}${field({ label: 'GSTIN', name: 'gstin', value: c?.gstin })}${field({ label: 'City', name: 'city', value: c?.city })}${field({ label: 'State', name: 'state', value: c?.state })}${field({ label: 'Country', name: 'country', value: c?.country || 'India' })}${c ? select({ label: 'Status', name: 'status', value: c.status, options: ['Active', 'Inactive'] }) : ''}</div>
    ${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="co-form">Save company</button>`);
}

actions({
  'demo.artoreal': async (el) => {
    const form = el as HTMLFormElement;
    const input = form.elements.namedItem('artorealFile') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) throw new Error('Choose a one-client Artoreal pilot JSON file.');
    let value: unknown;
    try {
      value = JSON.parse(await file.text());
    } catch {
      throw new Error('The selected Artoreal pilot file is not valid JSON.');
    }
    attempt(() => {
      const actor = currentUser();
      if (!actor || actor.role !== 'super_admin') throw new Error('Agency Super Admin access is required.');
      importOptionalArtoreal(actor.id, value);
    }, form, 'Optional Artoreal sample client imported.');
  },
  'co.new': () => openModal(() => companyForm(), 'md'),
  'co.edit': (el) => { const c = getDb().companies.find((x) => x.id === el.dataset.id); openModal(() => companyForm(c), 'md'); },
  'co.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.saveCompany(currentUser()!.id, { id: f.dataset.id || undefined, name: v.name, industry: v.industry, gstin: v.gstin, city: v.city, state: v.state, country: v.country, ...(v.status ? { status: v.status as Company['status'] } : {}) }); closeModal(); }, f, 'Company saved.');
  },
});
