import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { alertBox, badge, card, dataTable, field, pageHeader, select, formError } from '../ui/components.ts';
import { actions, attempt, formValues, me, toast } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { can, ROLE_LABELS } from '../core/permissions.ts';
import { userWorkload } from '../core/calc.ts';
import { currentMonth, today, uid } from '../core/util.ts';
import { transact } from '../data/store.ts';
import { isDemoModeActive } from '../data/store.ts';
import { barChart, C } from '../ui/charts.ts';

export function hrPage(ctx: Ctx): Raw {
  if (!can(ctx.me, 'view', 'hr')) return html`<div class="page">${alertBox('error', 'People & Culture access is required.')}</div>`;
  if (!isDemoModeActive()) return html`<div class="page">${pageHeader('People & Culture')}${alertBox('info', 'The HR performance preview is restricted to the separate local simulation workspace. Imported private directory records are not evaluated or assigned simulated performance.')}</div>`;
  const { db, me: actor } = ctx;
  const demoEmployees = db.users.filter((user) => user.agencyId === actor.agencyId && !user.employeeId && user.role !== 'client_admin' && user.role !== 'client_viewer' && user.role !== 'super_admin' && user.role !== 'platform_owner');
  const belongsToEmployee = (task: (typeof db.tasks)[number], user: (typeof db.users)[number]) =>
    task.assigneeId === user.id || (!!user.employeeId && task.assigneeEmployeeId === user.employeeId);
  const workload = demoEmployees.map((user) => ({
    user,
    load: userWorkload(db, user.id, today()),
    tasks: db.tasks.filter((task) => belongsToEmployee(task, user)),
    completed: db.tasks.filter((task) => belongsToEmployee(task, user) && ['QA Approved', 'Completed'].includes(task.status)).length,
    qaPassed: db.qaReviews.filter((review) => review.decision === 'Approved' && db.tasks.some((task) => task.id === review.taskId && belongsToEmployee(task, user))).length,
  }));
  const departments = [...new Set(demoEmployees.map((user) => user.department))].sort();
  const departmentStats = departments.map((department) => {
    const members = workload.filter((row) => row.user.department === department);
    return { department, open: members.reduce((sum, row) => sum + row.load.activeQty, 0), done: members.reduce((sum, row) => sum + row.completed, 0) };
  });
  const nominations = (db.hrNominations || []).filter((row) => row.agencyId === actor.agencyId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const canNominate = can(actor, 'create', 'hr');
  return html`<div class="page">
    ${pageHeader('People & Culture', 'Fictional local-simulation workload and recognition preview. No imported employee receives simulated performance.', '', [['Workspace'], ['People & Culture']])}
    ${alertBox('warning', 'All identities and task outcomes on this page belong to fictional simulation accounts. The private 88-record employee directory is separate staging data and is never scored here.')}
    <div class="kpi-grid kpi-4">
      <div class="kpi"><div class="kpi-label">Simulated employees</div><div class="kpi-value">${demoEmployees.length}</div></div>
      <div class="kpi"><div class="kpi-label">Assigned simulated tasks</div><div class="kpi-value">${workload.reduce((sum, row) => sum + row.tasks.length, 0)}</div></div>
      <div class="kpi"><div class="kpi-label">Completed simulated tasks</div><div class="kpi-value">${workload.reduce((sum, row) => sum + row.completed, 0)}</div></div>
      <div class="kpi"><div class="kpi-label">Past ETA · simulated</div><div class="kpi-value">${workload.reduce((sum, row) => sum + row.load.overdue, 0)}</div></div>
    </div>
    <div class="grid-2">
      ${card('Department workload', barChart({ labels: departmentStats.map((row) => row.department), series: [{ name: 'Open units', color: C.navy, values: departmentStats.map((row) => row.open) }, { name: 'Completed tasks', color: C.green, values: departmentStats.map((row) => row.done) }], height: 260, ariaLabel: 'Simulated workload by department' }))}
      ${card('Employee workload & quality preview', dataTable({
        id: 'hr-simulation-workload', rows: workload, rowKey: (row) => row.user.id, defaultSort: 'name',
        cols: [
          { key: 'name', label: 'Fictional simulation account', render: (row) => row.user.name, sort: (row) => row.user.name },
          { key: 'department', label: 'Department', render: (row) => row.user.department, sort: (row) => row.user.department },
          { key: 'workload', label: 'Open tasks', align: 'right', render: (row) => row.load.activeTasks, sort: (row) => row.load.activeTasks },
          { key: 'completed', label: 'Completed', align: 'right', render: (row) => row.completed, sort: (row) => row.completed },
          { key: 'eta', label: 'ETA monitoring', align: 'right', render: (row) => row.load.overdue ? badge(`${row.load.overdue} past ETA`, 'amber') : badge('On time', 'green'), sort: (row) => row.load.overdue },
          { key: 'quality', label: 'QA approvals', align: 'right', render: (row) => row.qaPassed, sort: (row) => row.qaPassed },
          { key: 'role', label: 'Role', render: (row) => ROLE_LABELS[row.user.role], sort: (row) => ROLE_LABELS[row.user.role] },
        ],
      }), { pad: false })}
    </div>
    ${card('Employee of the Month · nomination workflow', html`
      ${canNominate ? html`<form class="form-grid" data-submit="hr.nominate">
        ${select({ label: 'Fictional simulation nominee', name: 'nomineeId', options: demoEmployees.map((user) => [user.id, `${user.name} · ${user.department}`]), required: true })}
        ${field({ label: 'Recognition month', name: 'month', type: 'month', value: currentMonth(), required: true })}
        <label class="field form-span-2"><span>Reason for nomination</span><textarea name="reason" rows="2" required maxlength="500" placeholder="Describe a simulated contribution from the workflow"></textarea></label>
        <div class="form-span-2">${formError()}<button class="btn btn-primary" type="submit">Submit nomination</button></div>
      </form>      ` : alertBox('info', 'Nomination entry is available to People & Culture and Super Admin simulation roles.')}
      <div class="list" style="margin-top:16px">${nominations.length ? nominations.map((nomination) => html`<div class="list-row"><span class="list-main"><strong>${db.users.find((user) => user.id === nomination.nomineeId)?.name || 'Unknown simulation account'}</strong><span class="muted small"> · ${nomination.month} · ${nomination.reason}</span></span>${badge(nomination.status)}${can(actor, 'edit', 'hr') && nomination.status !== 'Selected' ? html`<button class="btn btn-sm" data-act="hr.nominationStatus" data-id="${nomination.id}" data-status="${nomination.status === 'Nominated' ? 'Reviewed' : 'Selected'}">${nomination.status === 'Nominated' ? 'Mark reviewed' : 'Select'}</button>` : ''}</div>`) : html`<p class="muted small">No nominations yet.</p>`}</div>
    `)}
  </div>`;
}

actions({
  'hr.nominate': (el) => {
    if (!isDemoModeActive()) throw new Error('Simulation nominations are available only in the local simulation workspace.');
    const form = el as HTMLFormElement;
    const values = formValues(form);
    attempt(() => {
      const actor = me();
      if (!actor || !can(actor, 'create', 'hr')) throw new Error('People & Culture permission is required.');
      const reason = values.reason.trim();
      if (reason.length < 8) throw new Error('Add a short reason for the nomination.');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(values.month)) throw new Error('Choose a valid nomination month.');
      transact((db) => {
        const nominee = db.users.find((user) => user.id === values.nomineeId && user.agencyId === actor.agencyId && user.role !== 'client_admin' && user.role !== 'client_viewer');
        if (!nominee) throw new Error('Choose a fictional simulation account from this agency.');
        db.hrNominations ||= [];
        if (db.hrNominations.some((row) => row.agencyId === actor.agencyId && row.nomineeId === nominee.id && row.month === values.month)) {
          throw new Error('This employee already has a nomination for that month.');
        }
        db.hrNominations.push({
          id: uid('nomination'),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdBy: actor.id,
          updatedBy: actor.id,
          agencyId: actor.agencyId || undefined,
          nomineeId: nominee.id,
          nominatedBy: actor.id,
          month: values.month,
          reason,
          status: 'Nominated',
        });
      });
    }, form, 'Simulation nomination saved.');
  },
  'hr.nominationStatus': (el) => {
    if (!isDemoModeActive()) throw new Error('Simulation nominations are available only in the local simulation workspace.');
    const actor = me();
    if (!actor || !can(actor, 'edit', 'hr')) throw new Error('People & Culture permission is required.');
    const status = el.dataset.status;
    if (status !== 'Reviewed' && status !== 'Selected') throw new Error('Invalid nomination status.');
    transact((db) => {
      const nomination = (db.hrNominations || []).find((row) => row.id === el.dataset.id && row.agencyId === actor.agencyId);
      if (!nomination || (status === 'Reviewed' && nomination.status !== 'Nominated') || (status === 'Selected' && nomination.status !== 'Reviewed')) {
        throw new Error('This nomination cannot move to the requested stage.');
      }
      nomination.status = status;
      nomination.updatedAt = new Date().toISOString();
      nomination.updatedBy = actor.id;
    });
    toast(`Nomination marked ${status.toLowerCase()}.`, 'success');
  },
});
