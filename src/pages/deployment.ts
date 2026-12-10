// Monthly deployment: Section A (current month from SOW), B (previous backlog), C (ad hoc).
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, progress, empty, alertBox, field, select, textarea, formError, kpi } from '../ui/components.ts';
import { actions, setQuery, openModal, closeModal, modalShell, formValues, attempt, confirmDialog, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { monthOptions, who, TEAMS, OWNERSHIP, EVIDENCE, usersByRoles } from './common.ts';
import { projectsFor } from '../data/queries.ts';
import { can, canManageProject, ROLE_GROUP, ROLE_LABELS } from '../core/permissions.ts';
import { deliverableStats, backlogStats, backlogRemaining, reconcile, userName } from '../core/calc.ts';
import { fmtMonth, fmtDate, fmtDateTime, monthEnd, addMonths, currentMonth } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { Project, Month, MonthlyDeliverable, BacklogItem } from '../core/types.ts';
import { openAllocate } from './tasks.ts';
import { operatingMonth } from './dashboard.ts';

export function deploymentPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  const pid = route.query.project || '';
  const p = projects.find((x) => x.id === pid);
  const month = route.query.month || (p ? operatingMonth(db, p.id) : currentMonth());
  const overview = projects.map((x) => {
    const d = db.deployments.find((y) => y.projectId === x.id && y.month === month);
    const t = reconcile(db, x.id, month).totals;
    return { p: x, d, t };
  });
  return html`<div class="page">
    ${pageHeader('Monthly Deployment', 'Deploy each month’s deliverables from the approved SOW, carry backlog forward and add ad hoc work separately.')}
    <div class="filters-bar">
      <label class="inline-select">Project<select data-change="dep.project"><option value="">All projects (overview)</option>${projects.map((x) => html`<option value="${x.id}" ${x.id === pid ? 'selected' : ''}>${x.productName}</option>`)}</select></label>
      <label class="inline-select">Month<select data-change="dep.month">${monthOptions(6, 2).map(([v, l]) => html`<option value="${v}" ${v === month ? 'selected' : ''}>${l}</option>`)}</select></label>
    </div>
    ${p ? deploymentSection(ctx, p, month) : card(`Deployment status – ${fmtMonth(month)}`, html`<div class="table-scroll"><table class="table"><thead><tr><th>Project</th><th>Account Manager</th><th>Status</th><th class="ta-right">Planned</th><th class="ta-right">Prev. backlog</th><th>Progress</th><th></th></tr></thead><tbody>
      ${overview.map((o) => html`<tr class="row-link" data-act="nav.go" data-href="#/deployment?project=${o.p.id}&month=${month}" tabindex="0"><td class="strong">${o.p.productName}</td><td>${who(db, o.p.team.accountManagerId)}</td><td>${o.d ? badge(o.d.status) : badge('Not created', 'gray')}</td><td class="ta-right">${o.t.planned}</td><td class="ta-right">${o.t.previousBacklog}</td><td>${progress(o.t.completionPct)}</td><td>${icon('chevronRight', 16)}</td></tr>`)}
    </tbody></table></div>`, { pad: false, sub: `Drafts are generated automatically on day ${db.settings.deploymentDay} of each month for active projects with an approved SOW.` })}
  </div>`;
}

export function deploymentSection(ctx: Ctx, p: Project, month: Month): Raw {
  const { db, me } = ctx;
  const dep = db.deployments.find((d) => d.projectId === p.id && d.month === month);
  const manage = canManageProject(me, p);
  const isLead = ROLE_GROUP[me.role] === 'lead' || me.role === 'project_manager' || manage || me.role === 'super_admin';
  const sow = S.sowForMonth(db, p.id, month);
  const monthPicker = html`<label class="inline-select">Month<select data-change="dep.month">${monthOptions(6, 2).map(([v, l]) => html`<option value="${v}" ${v === month ? 'selected' : ''}>${l}</option>`)}</select></label>`;
  const backlog = db.backlog.filter((b) => b.projectId === p.id && b.originalMonth < month && b.status !== 'Cancelled' && backlogRemaining(db, b, addMonths(month, -1)) > 0);

  if (!dep) {
    return html`${card(`${p.productName} · ${fmtMonth(month)}`, html`${empty('No deployment for this month', sow ? `A draft will be pre-filled from SOW v${sow.version} (${sow.deliverables.length} deliverables).` : 'This project has no approved SOW yet.', manage && p.status === 'Active' && sow ? html`<button class="btn btn-primary" data-act="dep.generate" data-project="${p.id}" data-month="${month}">${icon('rocket', 15)} Generate ${fmtMonth(month)} draft</button>` : '', 'rocket')}`, { actions: monthPicker })}
      ${backlog.length ? backlogBlock(ctx, p, month, backlog, isLead) : ''}`;
  }
  const ds = db.deliverables.filter((d) => d.deploymentId === dep.id);
  const sowDs = ds.filter((d) => d.kind === 'SOW');
  const adhoc = ds.filter((d) => d.kind === 'AdHoc');
  const editable = dep.status !== 'Closed' && manage;
  const tot = reconcile(db, p.id, month).totals;
  const usedSow = db.sowVersions.find((s) => s.id === dep.sowVersionId);
  const variance = sowDs.filter((d) => d.plannedQty !== d.contractedQty);
  return html`
    ${dep.status === 'Draft' ? alertBox('warning', html`This deployment is a <strong>draft</strong>. Review quantities, Team Leaders and due dates, then deploy to notify the team.`) : ''}
    ${dep.status === 'Closed' ? alertBox('info', html`${fmtMonth(month)} is closed. Figures are frozen in the <a class="link" href="#/closure?project=${p.id}&month=${month}">month-end snapshot</a>; remaining work continues as backlog.`) : ''}
    <div class="kpi-grid kpi-6">
      ${kpi('Status', dep.status, { icon: 'rocket', sub: dep.deployedAt ? `Deployed ${fmtDate(dep.deployedAt)} by ${userName(db, dep.deployedBy)}` : 'Not deployed yet' })}
      ${kpi('SOW version', usedSow ? `v${usedSow.version}` : '—', { icon: 'fileText', sub: usedSow ? `effective ${fmtMonth(usedSow.effectiveFrom)}` : '' })}
      ${kpi('Planned (A + C)', tot.planned, { icon: 'layers' })}
      ${kpi('Previous backlog (B)', tot.previousBacklog, { icon: 'archive', tone: 'amber' })}
      ${kpi('QA-approved', tot.qaApproved, { icon: 'check', tone: 'green', sub: `${tot.completionPct}% of ${tot.totalWorkload}` })}
      ${kpi('Scope variances', variance.length, { icon: 'warning', tone: variance.length ? 'amber' : 'green', sub: variance.filter((d) => !d.varianceApprovedBy).length ? `${variance.filter((d) => !d.varianceApprovedBy).length} awaiting approval` : 'none pending' })}
    </div>
    ${card(html`<span class="sec-letter">A</span> Current month deliverables`, html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Deliverable</th><th class="ta-right">Contracted</th><th class="ta-right">Planned</th><th>Team</th><th>Ownership</th><th>Align with / Team Leader</th><th>Due</th><th>Allocation / approval</th><th>Status</th><th></th></tr></thead><tbody>
      ${sowDs.length ? sowDs.map((d) => delivRow(ctx, p, d, dep.status, editable, isLead)) : html`<tr><td colspan="10" class="td-empty">No SOW deliverables.</td></tr>`}
    </tbody></table></div>`, { pad: false, sub: `Pre-filled from SOW. Any variance from the contract needs a reason${can(me, 'approve', 'deployment') ? ' and your approval' : ' and management approval'}.`, actions: html`${monthPicker}${dep.status === 'Draft' && manage ? html`<button class="btn btn-primary btn-sm" data-act="dep.deploy" data-id="${dep.id}">${icon('send', 14)} Deploy Now</button>` : ''}` })}
    ${backlogBlock(ctx, p, month, backlog, isLead)}
    ${card(html`<span class="sec-letter">C</span> Ad hoc deliverables`, adhoc.length ? html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Deliverable</th><th class="ta-right">Qty</th><th>Team</th><th>Reason / request</th><th>Align with / Team Leader</th><th>Due</th><th>Allocation / approval</th><th></th></tr></thead><tbody>
      ${adhoc.map((d) => {
        const s = deliverableStats(db, d);
        return html`<tr><td class="strong">${d.name} ${badge('Ad hoc', 'violet')}</td><td class="ta-right">${d.plannedQty}</td><td>${d.team}</td><td class="muted small">${d.varianceReason}</td><td>${who(db, d.teamLeadId)}</td><td>${fmtDate(d.dueDate)}</td><td>${allocCell(s)}</td>
          <td class="nowrap">${dep.status === 'Deployed' && isLead && s.unallocated ? html`<button class="btn btn-sm" data-act="alloc.open" data-kind="deliverable" data-id="${d.id}">Allocate</button>` : ''}${editable && !s.tasks.length ? html`<button class="icon-btn" data-act="dep.removeAdhoc" data-id="${d.id}" aria-label="Remove ${d.name}">${icon('trash', 15)}</button>` : ''}</td></tr>`;
      })}</tbody></table></div>` : empty('No ad hoc work this month', 'Out-of-scope requests are tracked here so SOW completion stays accurate.'), { pad: false, actions: editable ? html`<button class="btn btn-sm" data-act="dep.addAdhoc" data-id="${dep.id}">${icon('plus', 14)} Add ad hoc deliverable</button>` : '' })}`;
}

function allocCell(s: ReturnType<typeof deliverableStats>): Raw {
  return html`<div class="alloc"><span class="small">${s.allocated}/${s.planned} allocated · <strong>${s.approved}</strong> approved${s.pendingQA ? ` · ${s.pendingQA} in QA` : ''}</span>${progress(s.pct, { label: false })}</div>`;
}

function delivRow(ctx: Ctx, p: Project, d: MonthlyDeliverable, status: string, editable: boolean, isLead: boolean): Raw {
  const { db, me } = ctx;
  const s = deliverableStats(db, d);
  const varies = d.plannedQty !== d.contractedQty;
  return html`<tr class="${varies ? 'row-variance' : ''}">
    <td class="strong">${d.name}${d.completionCriteria ? html`<span class="muted small block">${d.completionCriteria}</span>` : ''}</td>
    <td class="ta-right">${d.contractedQty}</td>
    <td class="ta-right">${d.plannedQty}${varies ? html`<span class="block">${badge(d.plannedQty > d.contractedQty ? `+${d.plannedQty - d.contractedQty}` : `${d.plannedQty - d.contractedQty}`, 'amber', d.varianceReason)}</span>` : ''}</td>
    <td>${d.team}</td><td>${badge(d.ownership)}</td>
    <td>${(canManageProject(me, p) || me.role === 'project_manager') && status !== 'Closed' ? leadSelect(db, d.team, d.teamLeadId, 'dep.lead', d.id) : who(db, d.teamLeadId)}</td>
    <td class="nowrap">${fmtDate(d.dueDate)}</td>
    <td>${allocCell(s)}</td>
    <td>${s.remaining === 0 ? badge('Completed') : s.allocated ? badge('In Progress') : badge('Not Assigned')}${varies ? html` ${d.varianceApprovedBy ? badge('Variance approved', 'green') : badge('Variance pending', 'amber', d.varianceReason)}` : ''}</td>
    <td class="nowrap">
      ${status === 'Deployed' && isLead && s.unallocated ? html`<button class="btn btn-sm" data-act="alloc.open" data-kind="deliverable" data-id="${d.id}">Allocate</button>` : ''}
      ${editable ? html`<button class="icon-btn" data-act="dep.editDeliv" data-id="${d.id}" aria-label="Edit ${d.name}">${icon('edit', 15)}</button>` : ''}
      ${varies && !d.varianceApprovedBy && can(me, 'approve', 'deployment') ? html`<button class="btn btn-sm" data-act="dep.approveVar" data-id="${d.id}">Approve variance</button>` : ''}
    </td></tr>`;
}

function leadSelect(db: ReturnType<typeof getDb>, team: string, value: string | null, act: string, id: string): Raw {
  const roles = team === 'Account Management' ? ['account_manager', 'project_manager'] : ['seo_tl', 'content_tl', 'tech_tl', 'outreach_tl'];
  const leads = usersByRoles(db, roles as never);
  return html`<select class="select-sm" data-change="${act}" data-id="${id}" aria-label="Team Leader"><option value="">Unassigned</option>${leads.map((u) => html`<option value="${u.id}" ${u.id === value ? 'selected' : ''}>${u.name} · ${ROLE_LABELS[u.role].replace(' Team Leader', ' TL')}</option>`)}</select>`;
}

function backlogBlock(ctx: Ctx, p: Project, month: Month, items: BacklogItem[], isLead: boolean): Raw {
  const { db, me } = ctx;
  return card(html`<span class="sec-letter">B</span> Previous month backlog`, items.length ? html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Code</th><th>Original month</th><th>Deliverable</th><th class="ta-right">Original pending</th><th class="ta-right">Remaining</th><th>Reason</th><th>Team</th><th>Dependency</th><th>Align with / Team Leader</th><th>Status</th><th></th></tr></thead><tbody>
    ${items.map((b) => {
      const s = backlogStats(db, b);
      const depRec = b.dependencyId ? db.dependencies.find((d) => d.id === b.dependencyId) : null;
      return html`<tr><td class="mono small"><a class="link" href="#/backlog?id=${b.id}">${b.code}</a></td><td>${badge(fmtMonth(b.originalMonth), 'navy')}</td><td class="strong">${b.deliverableName}</td><td class="ta-right">${b.originalQty}</td><td class="ta-right strong">${s.remaining}</td><td class="muted small">${b.reason}</td><td>${b.team}</td>
        <td>${depRec ? html`<a class="link small" href="#/dependencies?id=${depRec.id}">${depRec.code}</a> ${badge(depRec.status)}` : html`<span class="muted">—</span>`}</td>
        <td>${canManageProject(me, p) || me.role === 'project_manager' ? leadSelect(db, b.team, b.teamLeadId, 'dep.backlogLead', b.id) : who(db, b.teamLeadId)}</td>
        <td>${badge(b.status)}</td><td>${isLead && s.unallocated && b.status !== 'Cleared' ? html`<button class="btn btn-sm" data-act="alloc.open" data-kind="backlog" data-id="${b.id}">Allocate ${s.unallocated}</button>` : ''}</td></tr>`;
    })}</tbody></table></div>` : empty('No backlog carried into this month', 'Unresolved work appears here automatically after month-end closure, with its original month.', '', 'check'), { pad: false, sub: 'Backlog keeps its original month and is never duplicated when carried again.' });
}

actions({
  'dep.project': (el) => setQuery({ project: (el as HTMLSelectElement).value, month: null }),
  'dep.month': (el) => setQuery({ month: (el as HTMLSelectElement).value }),
  'dep.generate': (el) => attempt(() => S.generateDeploymentDraft(currentUser()!.id, el.dataset.project!, el.dataset.month!), el, 'Deployment draft generated from the approved SOW.'),
  'dep.deploy': (el) => confirmDialog({ title: 'Deploy this month?', body: 'Team Leaders are notified and can start allocating tasks. Contract variances must have reasons.', confirmLabel: 'Deploy', tone: 'primary', onConfirm: () => { S.deployMonth(currentUser()!.id, el.dataset.id!); toast('Month deployed. Team Leaders notified.', 'success'); } }),
  'dep.lead': (el) => attempt(() => S.updateMonthlyDeliverable(currentUser()!.id, el.dataset.id!, { teamLeadId: (el as HTMLSelectElement).value || null }), el, 'Team Leader assigned.'),
  'dep.backlogLead': (el) => attempt(() => S.assignBacklogLead(currentUser()!.id, el.dataset.id!, (el as HTMLSelectElement).value || null), el, 'Team Leader assigned.'),
  'dep.approveVar': (el) => attempt(() => S.approveVariance(currentUser()!.id, el.dataset.id!), el, 'Variance approved.'),
  'dep.editDeliv': (el) => {
    const d = getDb().deliverables.find((x) => x.id === el.dataset.id)!;
    openModal(() => modalShell(`Edit ${d.name}`, html`<form id="deliv-form" data-submit="dep.saveDeliv" data-id="${d.id}" novalidate>
      <p class="muted small">Contracted quantity: <strong>${d.contractedQty}</strong>. Changing the planned quantity creates a scope variance that needs a reason and management approval.</p>
      <div class="form-grid">${field({ label: 'Planned quantity', name: 'plannedQty', type: 'number', min: 0, step: '1', value: d.plannedQty, required: true })}${field({ label: 'Due date', name: 'dueDate', type: 'date', value: d.dueDate, required: true })}</div>
      ${textarea({ label: 'Variance reason', name: 'varianceReason', value: d.varianceReason, hint: 'Required when planned ≠ contracted' })}${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="deliv-form">Save</button>`), 'sm');
  },
  'dep.saveDeliv': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.updateMonthlyDeliverable(currentUser()!.id, f.dataset.id!, { plannedQty: Number(v.plannedQty), dueDate: v.dueDate, varianceReason: v.varianceReason }); closeModal(); }, f, 'Deliverable updated.');
  },
  'dep.addAdhoc': (el) => {
    const dep = getDb().deployments.find((x) => x.id === el.dataset.id)!;
    openModal(() => modalShell('Add ad hoc deliverable', html`<form id="adhoc-form" data-submit="dep.saveAdhoc" data-id="${dep.id}" novalidate>
      <div class="form-grid">${field({ label: 'Deliverable', name: 'name', required: true })}${field({ label: 'Quantity', name: 'plannedQty', type: 'number', min: 1, value: 1, required: true })}
      ${select({ label: 'Responsible team', name: 'team', options: TEAMS, value: 'Content' })}${select({ label: 'Ownership', name: 'ownership', options: OWNERSHIP, value: 'Agency' })}
      ${select({ label: 'Evidence required', name: 'evidence', options: EVIDENCE, value: 'URL' })}${field({ label: 'Due date', name: 'dueDate', type: 'date', value: monthEnd(dep.month) })}</div>
      ${textarea({ label: 'Reason / who requested it', name: 'reason', required: true })}${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="adhoc-form">Add</button>`));
  },
  'dep.saveAdhoc': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.addAdhocDeliverable(currentUser()!.id, f.dataset.id!, { name: v.name, plannedQty: Number(v.plannedQty), team: v.team as never, ownership: v.ownership as never, evidence: v.evidence as never, dueDate: v.dueDate, reason: v.reason }); closeModal(); }, f, 'Ad hoc deliverable added (tracked separately from SOW).');
  },
  'dep.removeAdhoc': (el) => confirmDialog({ title: 'Remove ad hoc deliverable?', body: 'It has no tasks yet, so nothing else is affected.', confirmLabel: 'Remove', tone: 'danger', onConfirm: () => { S.removeAdhocDeliverable(currentUser()!.id, el.dataset.id!); } }),
  'alloc.open': (el) => openAllocate(el.dataset.kind as 'deliverable' | 'backlog', el.dataset.id!),
});
void fmtDateTime;
