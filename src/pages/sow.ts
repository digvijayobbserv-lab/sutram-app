// Scope of Work: versioned contractual deliverables per project.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, empty, alertBox, formError } from '../ui/components.ts';
import { actions, viewState, setView, ui, formValues, attempt, confirmDialog, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { monthOptions, projectChip } from './common.ts';
import { projectsFor } from '../data/queries.ts';
import { can, canManageProject } from '../core/permissions.ts';
import { userName } from '../core/calc.ts';
import { fmtMonth, fmtDateTime, currentMonth, addMonths, sum } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { Project, SowVersion, SowDeliverable } from '../core/types.ts';
import { sowRowsEditor, readSowRows } from './onboarding.ts';
import { planTable } from './sowAi.ts';
import { buildPlan } from '../core/sowPlan.ts';

export function sowPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const projects = projectsFor(db, me).filter((p) => p.status !== 'Archived');
  const rows = projects.map((p) => {
    const versions = db.sowVersions.filter((s) => s.projectId === p.id);
    const current = versions.filter((s) => s.status === 'Approved').sort((a, b) => b.version - a.version)[0];
    const draft = versions.find((s) => s.status === 'Draft');
    return { p, current, draft, versions };
  });
  return html`<div class="page">${pageHeader('Scope of Work', 'Contracted monthly deliverables per project, with full version history. New versions never change months already deployed.')}
    ${card('', dataTable({
      id: 'sow-all', rows, rowKey: (r) => r.p.id, rowHref: (r) => `#/projects/${r.p.id}/sow`, search: (r) => `${r.p.productName} ${r.current?.deliverables.map((d) => d.name).join(' ')}`, exportName: 'scope-of-work',
      filters: [{ key: 'state', label: 'Status', options: [['draft', 'Has pending change'], ['approved', 'Approved only']], get: (r) => (r.draft ? 'draft' : 'approved') }],
      cols: [
        { key: 'p', label: 'Project', render: (r) => projectChip(r.p), sort: (r) => r.p.productName },
        { key: 'v', label: 'Current version', render: (r) => (r.current ? html`v${r.current.version} ${badge('Approved')}` : html`<span class="muted">None</span>`), sort: (r) => r.current?.version || 0 },
        { key: 'eff', label: 'Effective from', render: (r) => fmtMonth(r.current?.effectiveFrom || ''), sort: (r) => r.current?.effectiveFrom || '' },
        { key: 'n', label: 'Deliverables', align: 'right', render: (r) => r.current?.deliverables.length || 0, sort: (r) => r.current?.deliverables.length || 0 },
        { key: 'units', label: 'Monthly units', align: 'right', render: (r) => sum(r.current?.deliverables || [], (d) => d.monthlyQty), sort: (r) => sum(r.current?.deliverables || [], (d) => d.monthlyQty) },
        { key: 'draft', label: 'Pending change', render: (r) => (r.draft ? html`${badge('Draft', 'amber')} v${r.draft.version}` : html`<span class="muted">—</span>`), sort: (r) => (r.draft ? 1 : 0) },
        { key: 'hist', label: 'Versions', align: 'right', render: (r) => r.versions.length, sort: (r) => r.versions.length },
      ],
    }), { pad: false })}</div>`;
}

function sowTable(d: SowDeliverable[], compare?: SowDeliverable[]): Raw {
  return html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Deliverable</th><th class="ta-right">Monthly qty</th><th>Responsible team</th><th>Ownership</th><th>Evidence</th><th>Frequency</th><th>Completion criteria</th></tr></thead><tbody>
    ${d.map((x) => {
      const prev = compare?.find((c) => c.name.toLowerCase() === x.name.toLowerCase());
      const changed = compare && (!prev || prev.monthlyQty !== x.monthlyQty);
      return html`<tr class="${changed ? 'row-changed' : ''}"><td class="strong">${x.name} ${compare && !prev ? badge('New', 'blue') : ''}</td><td class="ta-right">${prev && prev.monthlyQty !== x.monthlyQty ? html`<span class="muted strike">${prev.monthlyQty}</span> → ` : ''}${x.monthlyQty}</td><td>${x.team}</td><td>${badge(x.ownership)}</td><td>${x.evidence}</td><td>${x.frequency}</td><td class="muted">${x.completionCriteria}</td></tr>`;
    })}
    ${compare ? compare.filter((c) => !d.some((x) => x.name.toLowerCase() === c.name.toLowerCase())).map((c) => html`<tr class="row-removed"><td class="strike">${c.name}</td><td class="ta-right strike">${c.monthlyQty}</td><td colspan="5">${badge('Removed', 'red')}</td></tr>`) : ''}
  </tbody></table></div>`;
}

export function sowSection(ctx: Ctx, p: Project): Raw {
  const { db, me } = ctx;
  const versions = db.sowVersions.filter((s) => s.projectId === p.id).sort((a, b) => b.version - a.version);
  const current = versions.find((s) => s.status === 'Approved');
  const draft = versions.find((s) => s.status === 'Draft');
  const editing = viewState<string>('sow-edit', '') === p.id;
  const canEdit = can(me, 'edit', 'sow') && (canManageProject(me, p) || me.role === 'super_admin');
  const canApprove = can(me, 'approve', 'sow');
  if (p.status === 'Draft') {
    return card('Scope of Work', html`${alertBox('info', 'The initial SOW is defined in onboarding step 5 and approved together with the project.')}${draft ? sowTable(draft.deliverables) : empty('No deliverables yet')}`, { actions: canEdit ? html`<a class="btn btn-sm" href="#/projects/${p.id}/onboarding?step=5">Edit in onboarding</a>` : '' });
  }
  let draftBlock: Raw = html``;
  if (editing) {
    const list = viewState<SowDeliverable[]>('onb-sow-' + p.id, structuredClone((draft || current)?.deliverables || []));
    draftBlock = card(draft ? `Edit draft v${draft.version}` : `Propose SOW v${(versions[0]?.version || 0) + 1}`, html`<form data-submit="sow.save" data-project="${p.id}" novalidate>
      ${alertBox('info', 'A new version applies from the chosen month onward. Months already deployed keep the quantities they were deployed with.')}
      <div data-field="deliverables">${sowRowsEditor(list)}</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-sm" data-act="onb.addRow" data-list="sow">${icon('plus', 14)} Add deliverable</button><button type="button" class="btn btn-sm" data-act="aiSow.open" data-project="${p.id}">${icon('sparkles', 14)} Extract from SOW document</button></div>
      <div class="form-grid" style="margin-top:12px">
        <div class="field" data-field="effectiveFrom"><label>Effective from<span class="req">*</span></label><select name="effectiveFrom">${monthOptions(1, 6).map(([v, l]) => html`<option value="${v}" ${v === (draft?.effectiveFrom || addMonths(currentMonth(), 1)) ? 'selected' : ''}>${l}</option>`)}</select></div>
        <div class="field" data-field="changeNote"><label>What changed and why<span class="req">*</span></label><input name="changeNote" value="${draft?.changeNote || ''}" placeholder="e.g. Client upgraded backlinks from 20 to 25"></div>
      </div>${formError()}
      <div class="wizard-foot"><button type="button" class="btn" data-act="sow.cancel">Cancel</button><span class="toolbar-spacer"></span><button class="btn btn-primary" type="submit">Save draft version</button></div></form>`);
  } else if (draft) {
    draftBlock = card(html`Pending change · v${draft.version} ${badge('Draft', 'amber')}`, html`<p class="muted small">Effective ${fmtMonth(draft.effectiveFrom)} · proposed by ${userName(db, draft.updatedBy)} · ${draft.changeNote}</p>${sowTable(draft.deliverables, current?.deliverables)}`, {
      actions: html`${canEdit ? html`<button class="btn btn-sm" data-act="sow.edit" data-project="${p.id}">${icon('edit', 14)} Edit</button><button class="btn btn-sm" data-act="sow.discard" data-id="${draft.id}">Discard</button>` : ''}${canApprove ? html`<button class="btn btn-sm btn-primary" data-act="sow.approve" data-id="${draft.id}">${icon('check', 14)} Approve v${draft.version}</button>` : html`<span class="muted small">Awaiting management approval</span>`}`,
    });
  }
  return html`${draftBlock}
    ${card(current ? html`Current SOW · v${current.version} ${badge('Approved')}` : 'Current SOW', current ? html`<p class="muted small">Effective from ${fmtMonth(current.effectiveFrom)} · approved ${fmtDateTime(current.approvedAt)} by ${userName(db, current.approvedBy)}</p>${sowTable(current.deliverables)}` : empty('No approved SOW'), {
      actions: canEdit && !draft && !editing && p.status !== 'Archived' ? html`<button class="btn btn-sm btn-primary" data-act="sow.edit" data-project="${p.id}">${icon('edit', 14)} Propose change</button>` : '',
    })}
    ${current && current.deliverables.length ? card('Monthly plan', planTable(buildPlan(current.deliverables, currentMonth() < current.effectiveFrom ? current.effectiveFrom : currentMonth(), 6, current.effectiveFrom)), { sub: `What SOW v${current.version} schedules for the next 6 months. Quarterly and one-time items count from ${fmtMonth(current.effectiveFrom)}.`, pad: false }) : ''}
    ${card('Version history', html`<div class="timeline">${versions.map((v) => html`<div class="tl-item"><div class="tl-dot tl-${v.status === 'Approved' ? 'green' : v.status === 'Draft' ? 'amber' : 'gray'}"></div><div><div><strong>v${v.version}</strong> ${badge(v.status)} <span class="muted small">effective ${fmtMonth(v.effectiveFrom)} · ${v.deliverables.length} deliverables · ${sum(v.deliverables, (d) => d.monthlyQty)} units/month</span></div><div class="small">${v.changeNote || '—'}</div><div class="muted small">${v.approvedAt ? `Approved ${fmtDateTime(v.approvedAt)} by ${userName(db, v.approvedBy)}` : `Last edited ${fmtDateTime(v.updatedAt)} by ${userName(db, v.updatedBy)}`}</div></div></div>`)}</div>`)}`;
}

actions({
  'sow.edit': (el) => {
    delete ui.view['onb-sow-' + el.dataset.project];
    setView('sow-edit', el.dataset.project!);
  },
  'sow.cancel': () => setView('sow-edit', ''),
  'sow.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const pid = f.dataset.project!;
    attempt(() => {
      S.saveSowDraft(currentUser()!.id, pid, readSowRows(f), v.changeNote, v.effectiveFrom);
      delete ui.view['onb-sow-' + pid];
      setView('sow-edit', '');
    }, f, 'Draft SOW version saved. Management approval is required before it takes effect.');
  },
  'sow.approve': (el) => {
    const s = getDb().sowVersions.find((x) => x.id === el.dataset.id) as SowVersion;
    confirmDialog({ title: `Approve SOW v${s.version}?`, body: `It becomes the contract from ${fmtMonth(s.effectiveFrom)}. The previous version is kept as Superseded; existing monthly deployments are not changed.`, confirmLabel: 'Approve', tone: 'primary', onConfirm: () => { S.approveSow(currentUser()!.id, s.id); toast('SOW version approved.', 'success'); } });
  },
  'sow.discard': (el) => confirmDialog({ title: 'Discard draft version?', body: 'The proposed changes will be deleted. Approved versions are not affected.', confirmLabel: 'Discard', tone: 'danger', onConfirm: () => { S.discardSowDraft(currentUser()!.id, el.dataset.id!); toast('Draft discarded.', 'info'); } }),
});
