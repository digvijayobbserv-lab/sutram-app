// Billing: invoices, payments and outstanding amounts.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, kpi, field, select, textarea, formError, alertBox } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, confirmDialog, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { projectChip, monthOptions } from './common.ts';
import { invoicesFor, invoiceView, projectName, projectsFor } from '../data/queries.ts';
import { can, isClient } from '../core/permissions.ts';
import { companyName, userName } from '../core/calc.ts';
import { fmtMoney, fmtDate, fmtMonth, today, addDays, addMonths, currentMonth, sum, daysBetween } from '../core/util.ts';
import { hbars, C } from '../ui/charts.ts';
import * as S from '../data/services.ts';
import { AppError } from '../data/store.ts';
import type { Invoice, Payment, Project, ID, DB } from '../core/types.ts';

function invoiceRows(db: DB, list: Invoice[]) {
  return list.map((i) => ({ i, v: invoiceView(db, i) }));
}
type Row = ReturnType<typeof invoiceRows>[number];

function invoiceTable(ctx: Ctx, list: Invoice[], id: string, showProject: boolean): Raw {
  const { db, me } = ctx;
  const rows = invoiceRows(db, list);
  const canCreate = can(me, 'create', 'finance') && !isClient(me);
  return dataTable<Row>({
    id, rows, rowKey: (r) => r.i.id, rowAct: 'inv.open', exportName: 'invoices', defaultSort: 'date', defaultDir: -1,
    search: (r) => `${r.i.number} ${projectName(db, r.i.projectId)} ${r.i.notes}`,
    rowClass: (r) => (r.v.displayStatus === 'Overdue' ? 'row-overdue' : ''),
    filters: [
      ...(showProject ? [{ key: 'project', label: 'Project', options: projectsFor(db, me).map((p) => [p.id, p.productName] as [string, string]), get: (r: Row) => r.i.projectId }] : []),
      { key: 'status', label: 'Status', options: ['Draft', 'Generated', 'Sent', 'Pending', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'], get: (r) => [r.v.displayStatus, r.i.status] },
      { key: 'model', label: 'Billing', options: ['Prepaid', 'Postpaid'], get: (r) => r.i.billingModel },
      { key: 'month', label: 'Month', options: Array.from(new Set(rows.map((r) => r.i.billingMonth))).sort().reverse().map((m) => [m, fmtMonth(m)] as [string, string]), get: (r) => r.i.billingMonth },
    ],
    cols: [
      { key: 'num', label: 'Invoice #', render: (r) => html`<span class="mono strong">${r.i.number}</span>`, sort: (r) => r.i.number, csv: (r) => r.i.number },
      ...(showProject ? [{ key: 'project', label: 'Project', render: (r: Row) => projectName(db, r.i.projectId), sort: (r: Row) => projectName(db, r.i.projectId) }] : []),
      { key: 'month', label: 'Billing month', render: (r) => html`${fmtMonth(r.i.billingMonth)} <span class="muted small">${r.i.billingModel}</span>`, sort: (r) => r.i.billingMonth, csv: (r) => r.i.billingMonth },
      { key: 'date', label: 'Invoice date', render: (r) => fmtDate(r.i.invoiceDate), sort: (r) => r.i.invoiceDate, hideSm: true },
      { key: 'due', label: 'Due', render: (r) => fmtDate(r.i.dueDate), sort: (r) => r.i.dueDate },
      { key: 'total', label: 'Total', align: 'right', render: (r) => fmtMoney(r.v.total), sort: (r) => r.v.total },
      { key: 'paid', label: 'Paid', align: 'right', render: (r) => fmtMoney(r.v.paid), sort: (r) => r.v.paid, hideSm: true },
      { key: 'out', label: 'Outstanding', align: 'right', render: (r) => html`<strong>${fmtMoney(r.v.outstanding)}</strong>`, sort: (r) => r.v.outstanding, csv: (r) => r.v.outstanding },
      { key: 'status', label: 'Status', render: (r) => badge(r.v.displayStatus), sort: (r) => r.v.displayStatus, csv: (r) => r.v.displayStatus },
    ],
    toolbarExtra: canCreate ? html`${showProject ? html`<button class="btn btn-sm" data-act="inv.generate">${icon('zap', 14)} Generate for month</button>` : ''}<button class="btn btn-sm btn-primary" data-act="inv.new" data-project="${showProject ? '' : list[0]?.projectId || ''}">${icon('plus', 14)} New invoice</button>` : undefined,
  });
}

function financeKpis(db: DB, list: Invoice[]): Raw {
  const rows = invoiceRows(db, list.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft'));
  const m = currentMonth();
  const paidThisMonth = sum(db.payments.filter((p) => p.date.startsWith(m) && list.some((i) => i.id === p.invoiceId)), (p) => p.amount);
  return html`<div class="kpi-grid kpi-4">
    ${kpi('Total invoiced', fmtMoney(sum(rows, (r) => r.v.total)), { icon: 'receipt', tone: 'navy', sub: `${rows.length} issued invoices` })}
    ${kpi('Outstanding', fmtMoney(sum(rows, (r) => r.v.outstanding)), { icon: 'wallet', tone: 'amber', sub: `${rows.filter((r) => r.v.outstanding > 0).length} unpaid / partially paid` })}
    ${kpi('Overdue', fmtMoney(sum(rows.filter((r) => r.v.displayStatus === 'Overdue'), (r) => r.v.outstanding)), { icon: 'warning', tone: 'red', sub: `${rows.filter((r) => r.v.displayStatus === 'Overdue').length} invoices past due` })}
    ${kpi('Collected this month', fmtMoney(paidThisMonth), { icon: 'check', tone: 'green' })}
  </div>`;
}

export function invoicesPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const list = invoicesFor(db, me);
  if (route.query.id && list.some((i) => i.id === route.query.id) && !document.querySelector('.modal')) {
    const id = route.query.id;
    setTimeout(() => openInvoice(id), 0);
    history.replaceState(null, '', '#/finance/invoices');
  }
  return html`<div class="page">${pageHeader('Invoices', 'Prepaid projects are billed in advance; postpaid projects are billed after the month is closed. Outstanding = total − payments received.')}
    ${financeKpis(db, list)}${card('', invoiceTable(ctx, list, 'inv-all', true), { pad: false })}</div>`;
}

export function paymentsPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const inv = new Map(invoicesFor(db, me).map((i) => [i.id, i]));
  const rows = db.payments.filter((p) => inv.has(p.invoiceId));
  return html`<div class="page">${pageHeader('Payments', 'Every payment received against an invoice. Payment references must be unique.', can(me, 'create', 'finance') ? html`<button class="btn btn-primary" data-act="pay.new">${icon('plus', 14)} Record payment</button>` : '')}
    ${card('', dataTable<Payment>({
      id: 'payments', rows, rowKey: (r) => r.id, exportName: 'payments', defaultSort: 'date', defaultDir: -1,
      search: (r) => `${r.reference} ${inv.get(r.invoiceId)?.number} ${projectName(db, inv.get(r.invoiceId)?.projectId)}`,
      filters: [{ key: 'method', label: 'Method', options: ['Bank Transfer', 'UPI', 'Cheque', 'Card', 'Other'], get: (r) => r.method }],
      cols: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date), sort: (r) => r.date },
        { key: 'inv', label: 'Invoice', render: (r) => html`<button class="link-btn mono" data-act="inv.open" data-id="${r.invoiceId}">${inv.get(r.invoiceId)?.number}</button>`, sort: (r) => inv.get(r.invoiceId)?.number || '', csv: (r) => inv.get(r.invoiceId)?.number || '' },
        { key: 'project', label: 'Project', render: (r) => projectName(db, inv.get(r.invoiceId)?.projectId), sort: (r) => projectName(db, inv.get(r.invoiceId)?.projectId) },
        { key: 'ref', label: 'Reference', render: (r) => html`<span class="mono">${r.reference}</span>`, sort: (r) => r.reference, csv: (r) => r.reference },
        { key: 'method', label: 'Method', render: (r) => r.method, sort: (r) => r.method },
        { key: 'amount', label: 'Amount', align: 'right', render: (r) => html`<strong>${fmtMoney(r.amount)}</strong>`, sort: (r) => r.amount, csv: (r) => r.amount },
        { key: 'by', label: 'Recorded by', render: (r) => userName(db, r.createdBy), sort: (r) => userName(db, r.createdBy), hideSm: true },
      ],
    }), { pad: false })}</div>`;
}

export function outstandingPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const t = today();
  const rows = invoiceRows(db, invoicesFor(db, me).filter((i) => i.status === 'Generated' || i.status === 'Sent')).filter((r) => r.v.outstanding > 0);
  const bucket = (r: Row) => { const d = daysBetween(r.i.dueDate, t); return d <= 0 ? 'Not yet due' : d <= 30 ? '1–30 days' : d <= 60 ? '31–60 days' : '60+ days'; };
  const buckets = ['Not yet due', '1–30 days', '31–60 days', '60+ days'];
  const byClient = new Map<string, number>();
  for (const r of rows) byClient.set(r.i.companyId, (byClient.get(r.i.companyId) || 0) + r.v.outstanding);
  return html`<div class="page">${pageHeader('Outstanding Amounts', 'Unpaid balances by client and by age. Outstanding = invoice total − payments received.')}
    <div class="grid-2">
      ${card('Ageing', hbars(buckets.map((b, i) => ({ label: b, value: Math.round(sum(rows.filter((r) => bucket(r) === b), (r) => r.v.outstanding)), color: [C.green, C.amber, C.orange, C.red][i] }))))}
      ${card('By client', rows.length ? hbars(Array.from(byClient.entries()).sort((a, b) => b[1] - a[1]).map(([cid, v]) => ({ label: db.companies.find((c) => c.id === cid)?.name || '—', value: Math.round(v), color: C.navy }))) : html`<p class="muted">Nothing outstanding.</p>`)}
    </div>
    ${card('', dataTable<Row>({
      id: 'outstanding', rows, rowKey: (r) => r.i.id, rowAct: 'inv.open', exportName: 'outstanding', defaultSort: 'due',
      filters: [{ key: 'age', label: 'Age', options: buckets, get: (r) => bucket(r) }],
      cols: [
        { key: 'num', label: 'Invoice #', render: (r) => html`<span class="mono">${r.i.number}</span>`, sort: (r) => r.i.number, csv: (r) => r.i.number },
        { key: 'client', label: 'Client', render: (r) => db.companies.find((c) => c.id === r.i.companyId)?.name || '—', sort: (r) => db.companies.find((c) => c.id === r.i.companyId)?.name || '' },
        { key: 'project', label: 'Project', render: (r) => projectName(db, r.i.projectId), sort: (r) => projectName(db, r.i.projectId) },
        { key: 'due', label: 'Due', render: (r) => fmtDate(r.i.dueDate), sort: (r) => r.i.dueDate },
        { key: 'age', label: 'Age', render: (r) => badge(bucket(r), bucket(r) === 'Not yet due' ? 'green' : bucket(r) === '1–30 days' ? 'amber' : 'red'), sort: (r) => r.i.dueDate, csv: (r) => bucket(r) },
        { key: 'total', label: 'Total', align: 'right', render: (r) => fmtMoney(r.v.total), sort: (r) => r.v.total },
        { key: 'out', label: 'Outstanding', align: 'right', render: (r) => html`<strong>${fmtMoney(r.v.outstanding)}</strong>`, sort: (r) => r.v.outstanding, csv: (r) => r.v.outstanding },
        { key: 'status', label: 'Status', render: (r) => badge(r.v.displayStatus), sort: (r) => r.v.displayStatus },
      ],
    }), { pad: false })}</div>`;
}

/** Billing tab in a project workspace. */
export function billingSection(ctx: Ctx, p: Project): Raw {
  const { db, me } = ctx;
  const list = invoicesFor(db, me).filter((i) => i.projectId === p.id);
  const c = p.commercial;
  return html`${can(me, 'view', 'commercial') ? card('Commercial terms', html`<dl class="dl dl-tight dl-3">
      <div class="dl-row"><dt>Monthly retainer</dt><dd>${fmtMoney(c.retainer)}</dd></div><div class="dl-row"><dt>Billing</dt><dd>${c.billingModel} · ${c.billingFrequency}</dd></div><div class="dl-row"><dt>Tax rate</dt><dd>${c.taxRate}%</dd></div>
      <div class="dl-row"><dt>Agreement</dt><dd>${fmtDate(c.agreementStart)} – ${fmtDate(c.agreementEnd)}</dd></div><div class="dl-row"><dt>Additional budget</dt><dd>${fmtMoney(c.additionalBudget)}</dd></div><div class="dl-row"><dt>Client</dt><dd>${companyName(db, p)}</dd></div></dl>`) : ''}
    ${financeKpis(db, list)}${card('Invoices', invoiceTable(ctx, list, 'inv-p-' + p.id, false), { pad: false })}`;
}

// ---------------- Invoice detail ----------------
export function invoiceDocument(db: DB, inv: Invoice, forClient = false): Raw {
  const v = invoiceView(db, inv);
  const p = db.projects.find((x) => x.id === inv.projectId);
  const co = db.companies.find((x) => x.id === inv.companyId);
  const pays = db.payments.filter((x) => x.invoiceId === inv.id);
  return html`<div class="invoice-doc">
    <div class="inv-head"><div><div class="inv-brand">${db.settings.agencyName}</div><div class="muted small">Simulation only · not a real tax invoice</div></div><div class="ta-right"><div class="inv-number mono">${inv.number}</div>${badge(v.displayStatus)}</div></div>
    <div class="grid-2 small"><div><div class="muted">Billed to</div><strong>${co?.name}</strong><div>${[co?.city, co?.state, co?.country].filter(Boolean).join(", ")}</div>${co?.gstin ? html`<div>GSTIN ${co.gstin}</div>` : ''}</div>
      <div class="ta-right"><div><span class="muted">Project</span> ${p?.productName}</div><div><span class="muted">Billing month</span> ${fmtMonth(inv.billingMonth, true)} (${inv.billingModel})</div><div><span class="muted">Invoice date</span> ${fmtDate(inv.invoiceDate)}</div><div><span class="muted">Due date</span> ${fmtDate(inv.dueDate)}</div></div></div>
    <table class="table table-compact inv-lines"><tbody>
      <tr><td>Monthly retainer</td><td class="ta-right">${fmtMoney(inv.retainer)}</td></tr>
      ${inv.additional ? html`<tr><td>Additional charges</td><td class="ta-right">${fmtMoney(inv.additional)}</td></tr>` : ''}
      ${inv.discount ? html`<tr><td>Discount</td><td class="ta-right">− ${fmtMoney(inv.discount)}</td></tr>` : ''}
      <tr><td>Subtotal</td><td class="ta-right">${fmtMoney(v.subtotal)}</td></tr><tr><td>Tax (${inv.taxRate}%)</td><td class="ta-right">${fmtMoney(v.tax)}</td></tr>
      <tr class="row-total"><td>Total</td><td class="ta-right">${fmtMoney(v.total)}</td></tr>
      <tr><td>Payments received</td><td class="ta-right">− ${fmtMoney(v.paid)}</td></tr>
      <tr class="row-total"><td>Outstanding</td><td class="ta-right">${fmtMoney(v.outstanding)}</td></tr>
    </tbody></table>
    ${pays.length ? html`<h4 class="sub-title">Payments</h4><div class="list">${pays.map((x) => html`<div class="list-row small"><span>${fmtDate(x.date)}</span><span class="list-main">${x.method} · <span class="mono">${x.reference}</span></span><strong>${fmtMoney(x.amount)}</strong></div>`)}</div>` : ''}
    ${inv.notes && !forClient ? html`<p class="muted small">Note: ${inv.notes}</p>` : inv.notes ? html`<p class="muted small">${inv.notes}</p>` : ''}
  </div>`;
}

export function openInvoice(id: ID) {
  openModal(() => invoiceModal(id), 'lg');
}

function invoiceModal(id: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const inv = invoicesFor(db, me).find((x) => x.id === id);
  if (!inv) return modalShell('Invoice', alertBox('info', 'Invoice not found.'));
  const v = invoiceView(db, inv);
  const fin = can(me, 'edit', 'finance') && !isClient(me);
  return modalShell(`Invoice ${inv.number}`, invoiceDocument(db, inv, isClient(me)), html`<button class="btn" data-act="modal.close">Close</button>
    ${fin && (inv.status === 'Draft' || inv.status === 'Generated') ? html`<button class="btn" data-act="inv.edit" data-id="${inv.id}">${icon('edit', 14)} Edit</button>` : ''}
    ${fin && inv.status === 'Draft' ? html`<button class="btn" data-act="inv.status" data-id="${inv.id}" data-status="Generated">Generate</button>` : ''}
    ${fin && (inv.status === 'Draft' || inv.status === 'Generated') ? html`<button class="btn btn-primary" data-act="inv.status" data-id="${inv.id}" data-status="Sent">${icon('send', 14)} Mark as sent</button>` : ''}
    ${fin && (inv.status === 'Generated' || inv.status === 'Sent') && v.outstanding > 0 && can(me, 'create', 'finance') ? html`<button class="btn btn-success" data-act="pay.new" data-invoice="${inv.id}">${icon('wallet', 14)} Record payment</button>` : ''}
    ${can(me, 'archive', 'finance') && inv.status !== 'Cancelled' && v.paid === 0 && !isClient(me) ? html`<button class="btn btn-danger-outline" data-act="inv.cancel" data-id="${inv.id}">Cancel invoice</button>` : ''}`);
}

function invoiceForm(inv?: Invoice, projectId?: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const projects = projectsFor(db, me).filter((p) => p.status !== 'Draft' && p.status !== 'Pending Approval');
  const p = projects.find((x) => x.id === (inv?.projectId || projectId));
  const date = inv?.invoiceDate || today();
  return modalShell(inv ? `Edit ${inv.number}` : 'New invoice', html`<form id="inv-form" data-submit="inv.save" data-id="${inv?.id || ''}" novalidate>
    <div class="form-grid">
      ${inv ? html`<input type="hidden" name="projectId" value="${inv.projectId}"><div class="field"><label>Project</label>${projectChip(p)}</div>` : select({ label: 'Project', name: 'projectId', value: p?.id || '', options: projects.map((x) => [x.id, `${x.productName} (${x.commercial.billingModel})`]), empty: 'Select project…', required: true })}
      ${field({ label: 'Invoice number', name: 'number', value: inv?.number || '', placeholder: `Auto: ${db.settings.invoicePrefix}-YYYYMM-NNN`, hint: 'Leave blank to auto-number. Numbers must be unique.' })}
      ${select({ label: 'Billing month', name: 'billingMonth', value: inv?.billingMonth || currentMonth(), options: monthOptions(6, 2), required: true })}
      ${field({ label: 'Invoice date', name: 'invoiceDate', type: 'date', value: date, required: true })}
      ${field({ label: 'Due date', name: 'dueDate', type: 'date', value: inv?.dueDate || addDays(date, 15), required: true })}
      ${field({ label: 'Retainer amount', name: 'retainer', type: 'number', min: 0, step: '0.01', value: inv?.retainer ?? p?.commercial.retainer ?? 0, required: true })}
      ${field({ label: 'Additional charges', name: 'additional', type: 'number', min: 0, step: '0.01', value: inv?.additional ?? 0 })}
      ${field({ label: 'Discount', name: 'discount', type: 'number', min: 0, step: '0.01', value: inv?.discount ?? 0 })}
      ${field({ label: 'Tax rate (%)', name: 'taxRate', type: 'number', min: 0, step: '0.01', value: inv?.taxRate ?? p?.commercial.taxRate ?? db.settings.defaultTaxRate })}
    </div>${textarea({ label: 'Notes', name: 'notes', value: inv?.notes, rows: 2 })}${formError()}</form>`,
    html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="inv-form">${inv ? 'Save changes' : 'Save as draft'}</button>`);
}

function paymentForm(invoiceId?: ID): Raw {
  const db = getDb();
  const me = currentUser()!;
  const open = invoiceRows(db, invoicesFor(db, me).filter((i) => i.status === 'Generated' || i.status === 'Sent')).filter((r) => r.v.outstanding > 0);
  const sel = open.find((r) => r.i.id === invoiceId);
  return modalShell('Record payment', html`<form id="pay-form" data-submit="pay.save" novalidate>
    ${select({ label: 'Invoice', name: 'invoiceId', value: invoiceId || '', options: open.map((r) => [r.i.id, `${r.i.number} · ${projectName(db, r.i.projectId)} · outstanding ${fmtMoney(r.v.outstanding)}`]), empty: 'Select invoice…', required: true })}
    <div class="form-grid">
      ${field({ label: 'Amount', name: 'amount', type: 'number', min: 0.01, step: '0.01', value: sel ? sel.v.outstanding : '', required: true })}
      ${field({ label: 'Payment date', name: 'date', type: 'date', value: today(), required: true })}
      ${field({ label: 'Reference / UTR', name: 'reference', required: true, placeholder: 'Unique bank reference' })}
      ${select({ label: 'Method', name: 'method', value: 'Bank Transfer', options: ['Bank Transfer', 'UPI', 'Cheque', 'Card', 'Other'] })}
    </div>${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="pay-form">Record payment</button>`);
}

actions({
  'inv.open': (el) => openInvoice(el.dataset.id!),
  'inv.new': (el) => openModal(() => invoiceForm(undefined, el.dataset.project || undefined), 'lg'),
  'inv.edit': (el) => { const inv = getDb().invoices.find((x) => x.id === el.dataset.id)!; openModal(() => invoiceForm(inv), 'lg'); },
  'inv.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => {
      if (!v.projectId) throw new AppError('Select a project.', 'validation', 'projectId');
      const inv = S.saveInvoice(currentUser()!.id, { id: f.dataset.id || undefined, number: v.number, projectId: v.projectId, billingMonth: v.billingMonth, invoiceDate: v.invoiceDate, dueDate: v.dueDate, retainer: Number(v.retainer), additional: Number(v.additional || 0), discount: Number(v.discount || 0), taxRate: Number(v.taxRate || 0), notes: v.notes });
      closeModal();
      toast(`Invoice ${inv.number} saved.`, 'success');
    }, f);
  },
  'inv.status': (el) => {
    const status = el.dataset.status as 'Generated' | 'Sent';
    attempt(() => S.setInvoiceStatus(currentUser()!.id, el.dataset.id!, status), el, status === 'Sent' ? 'Invoice marked as sent; the client can now see it.' : 'Invoice generated.');
  },
  'inv.cancel': (el) => confirmDialog({ title: 'Cancel invoice?', body: 'The invoice stays on record as Cancelled and its number cannot be reused.', confirmLabel: 'Cancel invoice', tone: 'danger', reason: 'Cancellation reason', onConfirm: (r) => { S.setInvoiceStatus(currentUser()!.id, el.dataset.id!, 'Cancelled', r); toast('Invoice cancelled.', 'info'); } }),
  'inv.generate': () => {
    const m = addMonths(currentMonth(), 1);
    confirmDialog({ title: 'Generate monthly invoices', body: `Creates invoices for ${fmtMonth(m)} for every active prepaid project, and for postpaid projects whose month is already closed. Projects that already have an invoice for the month are skipped — no duplicates.`, confirmLabel: `Generate for ${fmtMonth(m)}`, tone: 'primary', onConfirm: () => {
      const r = S.generateInvoices(currentUser()!.id, m);
      toast(`${r.created.length} invoice(s) generated${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.`, 'success');
    } });
  },
  'pay.new': (el) => openModal(() => paymentForm(el.dataset.invoice || undefined), 'md'),
  'pay.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => {
      if (!v.invoiceId) throw new AppError('Select the invoice being paid.', 'validation', 'invoiceId');
      S.recordPayment(currentUser()!.id, { invoiceId: v.invoiceId, amount: Number(v.amount), date: v.date, reference: v.reference, method: v.method as Payment['method'] });
      closeModal();
      toast('Payment recorded.', 'success');
    }, f);
  },
});
