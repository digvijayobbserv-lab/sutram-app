// Administration: employees, teams, users, roles matrix, activity log, settings, notifications.
import { html, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, dataTable, kpi, field, select, textarea, checkbox, formError, alertBox, person } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, formValues, attempt, confirmDialog, toast, me as currentUser, db as getDb, viewState, rerender, ui } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { TEAMS, DEPARTMENTS, userById } from './common.ts';
import { projectsFor, projectName } from '../data/queries.ts';
import { can, isClient, ROLE_LABELS, ROLE_GROUP, MATRIX, ACTIONS } from '../core/permissions.ts';
import type { Module } from '../core/permissions.ts';
import { userWorkload, userName } from '../core/calc.ts';
import { fmtDateTime, today, timeAgo } from '../core/util.ts';
import * as S from '../data/services.ts';
import { findRosterDuplicate, importRoster, parseRoster } from '../data/roster.ts';
import { readRosterFile, ROSTER_COLUMNS, type RosterColumn, type RosterFileTable } from '../data/rosterFile.ts';
import { importPilot } from '../data/pilot.ts';
import type { User, RoleKey, Team, ID } from '../core/types.ts';

const AGENCY_ROLES = (Object.keys(ROLE_LABELS) as RoleKey[]).filter((r) => ROLE_GROUP[r] !== 'client' && r !== 'platform_owner');

// ---------------- Employees ----------------
import { isDemoModeActive } from '../data/store.ts';

export function employeesPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const t = today();
  const staff = db.users.filter((u) => !(u.role === 'super_admin' && !u.employeeCode) && !isClient(u) && (!me.agencyId || u.agencyId === me.agencyId));
  const rows = staff.map((u) => ({ u, w: userWorkload(db, u.id, t), projects: db.projects.filter((p) => Object.values(p.team).flat().includes(u.id)).length }));
  if (route.query.id && !document.querySelector('.modal')) {
    const id = route.query.id;
    setTimeout(() => openEmployee(id), 0);
    history.replaceState(null, '', '#/admin/employees');
  }
  return html`<div class="page">${pageHeader('Employees', 'Everyone in the agency, their team and current workload.', can(me, 'create', 'users') ? html`<button class="btn btn-primary" data-act="user.new">${icon('plus', 14)} Add employee</button>` : '')}
    ${isDemoModeActive() ? html`${rosterPanel(ctx)}${pilotPanel()}` : ''}
    <div class="kpi-grid kpi-4">${kpi('Active employees', staff.filter((u) => u.active).length, { icon: 'users', tone: 'navy' })}${kpi('Executives', staff.filter((u) => u.active && ROLE_GROUP[u.role] === 'executive').length, { icon: 'user', tone: 'blue' })}${kpi('Team Leaders', staff.filter((u) => u.active && ROLE_GROUP[u.role] === 'lead').length, { icon: 'star', tone: 'violet' })}${kpi('With overdue work', rows.filter((r) => r.w.overdue).length, { icon: 'warning', tone: 'amber' })}</div>
    ${card('', dataTable({
      id: 'employees', rows, rowKey: (r) => r.u.id, rowAct: 'emp.open', exportName: 'employees', defaultSort: 'name',
      search: (r) => `${r.u.name} ${r.u.email} ${r.u.employeeCode} ${r.u.designation}`,
      filters: [
        { key: 'dept', label: 'Department', options: [...new Set([...DEPARTMENTS, ...db.teams.map((team) => team.name)])].sort(), get: (r) => r.u.department },
        { key: 'role', label: 'Role', options: AGENCY_ROLES.map((x) => [x, ROLE_LABELS[x]] as [string, string]), get: (r) => r.u.role },
        { key: 'active', label: 'Status', options: [['1', 'Active'], ['0', 'Inactive']], get: (r) => (r.u.active ? '1' : '0') },
      ],
      cols: [
        { key: 'name', label: 'Name', render: (r) => person(r.u, r.u.designation), sort: (r) => r.u.name, csv: (r) => r.u.name },
        { key: 'code', label: 'Emp. code', render: (r) => html`<span class="mono">${r.u.employeeCode || '—'}</span>`, sort: (r) => r.u.employeeCode || '', csv: (r) => r.u.employeeCode || '' },
        { key: 'role', label: 'Role', render: (r) => ROLE_LABELS[r.u.role], sort: (r) => ROLE_LABELS[r.u.role] },
        { key: 'dept', label: 'Department', render: (r) => r.u.department, sort: (r) => r.u.department, hideSm: true },
        { key: 'mgr', label: 'Reports to', render: (r) => userName(db, r.u.managerId), sort: (r) => userName(db, r.u.managerId), hideSm: true },
        { key: 'proj', label: 'Projects', align: 'right', render: (r) => r.projects, sort: (r) => r.projects },
        { key: 'active', label: 'Active tasks', align: 'right', render: (r) => r.w.activeTasks, sort: (r) => r.w.activeTasks },
        { key: 'od', label: 'Overdue', align: 'right', render: (r) => html`<span class="${cx(r.w.overdue && 'text-red strong')}">${r.w.overdue}</span>`, sort: (r) => r.w.overdue },
        { key: 'status', label: 'Status', render: (r) => badge(r.u.active ? 'Active' : 'Inactive'), sort: (r) => (r.u.active ? 1 : 0) },
      ],
    }), { pad: false })}</div>`;
}

function pilotPanel(): Raw { return card('Private Opositive pilot rehearsal', html`<p>This optional import is separate from the employee directory. It is available only in the selected Opositive agency workspace and creates synthetic clients, tasks, dependencies and test accounts. No actual work or billing is implied.</p><form data-submit="pilot.import" class="stack"><label class="field"><span>Private pilot JSON</span><input name="pilotFile" type="file" accept=".json,application/json" required></label><label class="field"><span>Unique local test password (8+ characters; shared by synthetic accounts only)</span><input name="pilotPassword" type="password" required minlength="8"></label><label class="check"><input name="confirmPilot" type="checkbox" value="yes" required><span>I understand all generated tasks and accounts are simulations, not real employee performance.</span></label>${formError()}<button class="btn btn-primary" type="submit">Import rehearsal</button></form>`); }

function rosterPanel(ctx: Ctx): Raw {
  const { db } = ctx;
  const rows = db.employeeRoster || [];
  const agencyRows = rows.filter((row) => row.agencyId === ctx.me.agencyId);
  const departments = [...new Set(agencyRows.map(r => r.team))].sort();
  return card('Employee Master — private directory staging', html`
    ${alertBox('warning', 'Local rehearsal only. Directory data stays in this browser store and is not secure tenant storage. Importing never creates or activates logins, and does not verify work-email ownership.')}
    <div class="kpi-grid kpi-4">${kpi('Directory records', agencyRows.length)}${kpi('Departments', departments.length)}${kpi('Accounts created by import', 0)}</div>
    <form data-submit="roster.preview" class="stack" novalidate>
      <label class="field"><span>Choose private employee roster</span><input name="rosterFile" type="file" accept=".csv,.xlsx,.json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/json" required><span class="hint">CSV or XLSX up to 5 MB. File parsing stays in this browser; the source file is not uploaded.</span></label>
      ${formError()}<div><button class="btn" type="submit">Preview and map columns</button></div>
    </form>
    ${renderRosterPreview(agencyRows)}
    ${agencyRows.length ? dataTable({id:'private-roster', rows:agencyRows, rowKey:r=>r.id, defaultSort:'name', search:r=>`${r.id} ${r.name} ${r.team} ${r.jobTitle} ${r.officialEmail || ""}`, filters:[{key:'team',label:'Department',options:departments,get:r=>r.team}], cols:[{key:'id',label:'Employee ID',render:r=>html`<span class="mono">${r.id}</span>`,sort:r=>r.id},{key:'name',label:'Employee',render:r=>r.name,sort:r=>r.name},{key:'team',label:'Department',render:r=>r.team,sort:r=>r.team},{key:'title',label:'Designation',render:r=>r.jobTitle,sort:r=>r.jobTitle},{key:'email',label:'Official work email',render:r=>r.officialEmail || 'Not supplied',sort:r=>r.officialEmail || ''}]}) : html`<p class="muted">No directory imported for this agency.</p>`}
  `);
}

interface RosterPreviewState {
  fileName: string;
  headers: string[];
  rows: string[][];
  mapping: Partial<Record<RosterColumn, number>>;
  values: { name: string; team: string; jobTitle: string; officialEmail?: string; employeeCode?: string; skills?: string[]; weeklyCapacityHours?: number }[];
  duplicateMode: 'skip' | 'update';
}

const ROSTER_PREVIEW_KEY = 'employee-roster-preview';

function mappedRoster(table: RosterFileTable): RosterPreviewState['values'] {
  return table.rows.map((row) => {
    const value = (key: RosterColumn) => {
      const index = table.mapping[key];
      return index === undefined ? '' : row[index] || '';
    };
    const skills = value('skills');
    const capacity = Number(value('weeklyCapacityHours'));
    return {
      name: value('name'),
      team: value('team'),
      jobTitle: value('jobTitle'),
      officialEmail: value('officialEmail'),
      employeeCode: value('employeeCode'),
      skills: skills ? skills.split(',').map((skill) => skill.trim()).filter(Boolean) : [],
      weeklyCapacityHours: value('weeklyCapacityHours') ? (Number.isFinite(capacity) ? capacity : Number.NaN) : undefined,
    };
  });
}

function renderRosterPreview(existing: NonNullable<Ctx['db']['employeeRoster']>): Raw {
  const preview = viewState<RosterPreviewState | null>(ROSTER_PREVIEW_KEY, null);
  if (!preview) return html``;
  const valid = preview.values.map((row) => {
    try { parseRoster([row]); return true; } catch { return false; }
  });
  const duplicates = preview.values.map((row) => findRosterDuplicate(existing, row));
  const invalidCount = valid.filter((ok) => !ok).length;
  const duplicateCount = duplicates.filter(Boolean).length;
  const canSave = preview.values.length > 0 && invalidCount === 0;
  return card('Review employee import', html`
    <p class="muted small">File: ${preview.fileName}. Edit the mapped values before saving. Existing matching records are skipped by default; choosing update merges these edited fields without changing accounts or project records.</p>
    <div class="form-grid cols-3">${ROSTER_COLUMNS.map((column) => html`<div class="field"><label for="roster-map-${column.key}">${column.label}${column.required ? ' · required' : ''}</label>
      <select id="roster-map-${column.key}" data-change="roster.mapping" data-column="${column.key}">
        <option value="-1" ${preview.mapping[column.key] === undefined ? 'selected' : ''}>Not mapped</option>
        ${preview.headers.map((header, i) => html`<option value="${i}" ${preview.mapping[column.key] === i ? 'selected' : ''}>${header}</option>`)}
      </select></div>`)}</div>
    <form data-submit="roster.save" novalidate>
      <div class="table-scroll"><table class="table table-compact roster-preview-table"><thead><tr><th>Name</th><th>Department</th><th>Designation</th><th>Official work email</th><th>Employee ID</th><th>Skills</th><th>Weekly capacity</th><th>Match</th></tr></thead><tbody>
        ${preview.values.map((row, i) => html`<tr>
          <td><input data-input="roster.edit" data-row="${i}" data-column="name" aria-label="Employee name row ${i + 1}" value="${row.name}"></td>
          <td><input data-input="roster.edit" data-row="${i}" data-column="team" aria-label="Department row ${i + 1}" value="${row.team}"></td>
          <td><input data-input="roster.edit" data-row="${i}" data-column="jobTitle" aria-label="Designation row ${i + 1}" value="${row.jobTitle}"></td>
          <td><input data-input="roster.edit" data-row="${i}" data-column="officialEmail" aria-label="Work email row ${i + 1}" value="${row.officialEmail || ''}"></td>
          <td><input data-input="roster.edit" data-row="${i}" data-column="employeeCode" aria-label="Employee ID row ${i + 1}" value="${row.employeeCode || ''}"></td>
          <td><input data-input="roster.edit" data-row="${i}" data-column="skills" aria-label="Skills row ${i + 1}" value="${row.skills?.join(', ') || ''}"></td>
          <td><input data-input="roster.edit" data-row="${i}" data-column="weeklyCapacityHours" aria-label="Weekly capacity hours row ${i + 1}" type="number" min="1" max="168" value="${row.weeklyCapacityHours || ''}"></td>
          <td>${!valid[i] ? badge('Needs correction', 'red') : duplicates[i] ? badge('Existing match', 'amber') : badge('New', 'green')}</td>
        </tr>`)}
      </tbody></table></div>
      <div class="form-grid cols-2" style="margin-top:12px">
        <label class="check"><input type="radio" name="duplicateMode" value="skip" ${preview.duplicateMode === 'skip' ? 'checked' : ''} data-change="roster.duplicateMode"><span>Skip existing matches (recommended)</span></label>
        <label class="check"><input type="radio" name="duplicateMode" value="update" ${preview.duplicateMode === 'update' ? 'checked' : ''} data-change="roster.duplicateMode"><span>Update matching directory fields with these edits</span></label>
      </div>
      ${invalidCount ? alertBox('error', `${invalidCount} row${invalidCount === 1 ? ' needs' : 's need'} a valid name, department and designation; correct them before saving.`) : ''}
      ${duplicateCount ? alertBox('info', `${duplicateCount} existing match${duplicateCount === 1 ? '' : 'es'} detected by work email or name + department + designation.`) : ''}
      ${formError()}
      <div class="page-actions"><button type="button" class="btn" data-act="roster.cancel">Cancel preview</button><button class="btn btn-primary" type="submit" ${canSave ? '' : 'disabled'}>Save ${preview.values.length} directory row${preview.values.length === 1 ? '' : 's'}</button></div>
    </form>
  `);
}

function openEmployee(id: ID) {
  openModal(() => {
    const db = getDb();
    const u = db.users.find((x) => x.id === id);
    if (!u) return modalShell('Employee', alertBox('info', 'Not found.'));
    const w = userWorkload(db, u.id, today());
    const projects = db.projects.filter((p) => Object.values(p.team).flat().includes(u.id));
    return modalShell(u.name, html`${person(u, `${ROLE_LABELS[u.role]} · ${u.designation}`)}
      <dl class="dl dl-tight dl-2" style="margin-top:12px"><div class="dl-row"><dt>Email</dt><dd>${u.email}</dd></div><div class="dl-row"><dt>Phone</dt><dd>${u.phone || '—'}</dd></div><div class="dl-row"><dt>Employee code</dt><dd>${u.employeeCode || '—'}</dd></div><div class="dl-row"><dt>Department</dt><dd>${u.department}</dd></div><div class="dl-row"><dt>Reports to</dt><dd>${userName(db, u.managerId)}</dd></div><div class="dl-row"><dt>Status</dt><dd>${badge(u.active ? 'Active' : 'Inactive')}</dd></div></dl>
      <div class="stat-row" style="margin:12px 0"><div class="stat"><div class="stat-label">Active tasks</div><div class="stat-value">${w.activeTasks}</div></div><div class="stat"><div class="stat-label">Active units</div><div class="stat-value">${w.activeQty}</div></div><div class="stat"><div class="stat-label">Pending QA</div><div class="stat-value">${w.pendingQA}</div></div><div class="stat"><div class="stat-label">Overdue</div><div class="stat-value">${w.overdue}</div></div><div class="stat"><div class="stat-label">Completed</div><div class="stat-value">${w.completed}</div></div></div>
      <h4 class="sub-title">Projects (${projects.length})</h4><div class="badges">${projects.map((p) => html`<a class="pill" href="#/projects/${p.id}" data-act="modal.close">${p.productName}</a>`)}${projects.length ? '' : html`<span class="muted small">None</span>`}</div>`,
      html`<button class="btn" data-act="modal.close">Close</button>${can(currentUser(), 'edit', 'users') ? html`<button class="btn btn-primary" data-act="user.edit" data-id="${u.id}">${icon('edit', 14)} Edit</button>` : ''}`);
  }, 'md');
}

// ---------------- Users ----------------
export function usersPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const rows = db.users.filter((user) => !me.agencyId || user.agencyId === me.agencyId);
  return html`<div class="page">${pageHeader('User Management', 'Create accounts, assign roles and deactivate access. Deactivated users can no longer sign in; their history is kept.', can(me, 'create', 'users') ? html`<button class="btn btn-primary" data-act="user.new">${icon('plus', 14)} Create user</button>` : '')}
    ${alertBox('warning', html`<strong>Local rehearsal authentication.</strong> Local test passwords are stored in browser data and are not secure. Supabase Auth, email verification and password reset are not implemented; production sign-in remains a separate backend phase.`)}
    ${card('', dataTable({
      id: 'users', rows, rowKey: (r) => r.id, exportName: 'users', defaultSort: 'name',
      search: (r) => `${r.name} ${r.email} ${ROLE_LABELS[r.role]}`,
      filters: [
        { key: 'kind', label: 'Type', options: [['agency', 'Agency'], ['client', 'Client']], get: (r) => (isClient(r) ? 'client' : 'agency') },
        { key: 'role', label: 'Role', options: (Object.keys(ROLE_LABELS) as RoleKey[]).map((x) => [x, ROLE_LABELS[x]] as [string, string]), get: (r) => r.role },
        { key: 'active', label: 'Status', options: [['1', 'Active'], ['0', 'Inactive']], get: (r) => (r.active ? '1' : '0') },
      ],
      cols: [
        { key: 'name', label: 'User', render: (r) => person(r, r.email), sort: (r) => r.name, csv: (r) => r.name },
        { key: 'email', label: 'Email', render: (r) => r.email, sort: (r) => r.email, hideSm: true },
        { key: 'role', label: 'Role', render: (r) => html`${ROLE_LABELS[r.role]}${isClient(r) ? html` <span class="muted small">· ${db.companies.find((c) => c.id === r.companyId)?.name || ''}</span>` : ''}`, sort: (r) => ROLE_LABELS[r.role], csv: (r) => ROLE_LABELS[r.role] },
        { key: 'status', label: 'Status', render: (r) => badge(r.active ? 'Active' : 'Inactive'), sort: (r) => (r.active ? 1 : 0) },
        { key: 'act', label: '', render: (r) => html`<div class="row-actions">${can(me, 'edit', 'users') ? html`<button class="btn btn-sm" data-act="user.edit" data-id="${r.id}">Edit</button>` : ''}${can(me, 'archive', 'users') && r.id !== me.id ? html`<button class="btn btn-sm btn-ghost" data-act="user.toggle" data-id="${r.id}">${r.active ? 'Deactivate' : 'Activate'}</button>` : ''}</div>` },
      ],
    }), { pad: false })}</div>`;
}

function userForm(u?: User): Raw {
  const db = getDb();
  const managers = db.users.filter((x) => x.active && !isClient(x) && (!currentUser()?.agencyId || x.agencyId === currentUser()?.agencyId) && ['admin', 'management', 'manager', 'lead'].includes(ROLE_GROUP[x.role]));
  return modalShell(u ? `Edit ${u.name}` : 'Create user', html`<form id="user-form" data-submit="user.save" data-id="${u?.id || ''}" novalidate>
    <div class="form-grid">
      ${field({ label: 'Full name', name: 'name', value: u?.name, required: true })}
      ${field({ label: 'Email', name: 'email', type: 'email', value: u?.email, required: true })}
      ${select({ label: 'Role', name: 'role', value: u?.role || 'seo_exec', options: AGENCY_ROLES.map((r) => [r, ROLE_LABELS[r]]), required: true })}
      ${field({ label: 'Designation', name: 'designation', value: u?.designation })}
      ${select({ label: 'Department', name: 'department', value: u?.department || 'SEO', options: [...DEPARTMENTS, 'Client'] })}
      ${select({ label: 'Employee Master record (optional)', name: 'employeeId', value: u?.employeeId || '', options: db.employeeRoster?.filter((row) => row.agencyId === currentUser()?.agencyId && row.officialEmail).map((row) => [row.id, `${row.name} · ${row.team} · ${row.officialEmail}`]) || [], empty: '— not linked —' })}
      ${select({ label: 'Team', name: 'teamId', value: u?.teamId || '', options: db.teams.filter((t) => !currentUser()?.agencyId || t.agencyId === currentUser()?.agencyId).map((t) => [t.id, t.name]), empty: '— none —' })}
      ${select({ label: 'Reports to', name: 'managerId', value: u?.managerId || '', options: managers.map((m) => [m.id, `${m.name} (${ROLE_LABELS[m.role]})`]), empty: '— none —' })}
      ${select({ label: 'Client company (client users only)', name: 'companyId', value: u?.companyId || '', options: db.companies.filter((c) => !currentUser()?.agencyId || c.agencyId === currentUser()?.agencyId).map((c) => [c.id, c.name]), empty: '— agency user —' })}
      ${field({ label: 'Phone', name: 'phone', value: u?.phone })}
      ${field({ label: 'Employee code', name: 'employeeCode', value: u?.employeeCode || '', placeholder: 'Auto-generated if blank' })}
      ${field({ label: 'Skills (comma-separated)', name: 'skills', value: u?.skills?.join(', '), hint: 'Optional; used only for private local task recommendations.' })}
      ${field({ label: 'Declared weekly capacity (hours)', name: 'weeklyCapacityHours', type: 'number', min: 1, max: 168, step: '1', value: u?.weeklyCapacityHours, hint: 'Leave blank when availability is unknown.' })}
    </div>
    ${u ? '' : field({label:'Local test password (8+ characters)',name:'demoPassword',type:'password',required:true,minLength:8})}${u ? '' : html`<p class="hint">Use a unique local test password, never a real password. Production requires Supabase Auth invitations.</p>`}
    ${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="user-form">${u ? 'Save changes' : 'Create user'}</button>`);
}

// ---------------- Teams ----------------
export function teamsPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const t = today();
  const teams = db.teams.filter((team) => !me.agencyId || team.agencyId === me.agencyId);
  return html`<div class="page">${pageHeader('Departments & Teams', 'Configure agency departments, teams, designations and current workload.', can(me, 'create', 'users') ? html`<button class="btn btn-primary" data-act="team.new">${icon('plus', 14)} New department</button>` : '')}
    <div class="grid-3">${teams.map((team) => {
      const members = db.users.filter((u) => u.active && u.teamId === team.id && (!me.agencyId || u.agencyId === me.agencyId));
      const load = members.reduce((s, u) => s + userWorkload(db, u.id, t).activeQty, 0);
      const od = members.reduce((s, u) => s + userWorkload(db, u.id, t).overdue, 0);
      return card(team.name, html`<p class="muted small">${team.description}</p>
        <div class="dl-row small"><span class="muted">Leader</span> ${person(userById(db, team.leadId))}</div>
        <div class="stat-row" style="margin:10px 0"><div class="stat"><div class="stat-label">Members</div><div class="stat-value">${members.length}</div></div><div class="stat"><div class="stat-label">Active units</div><div class="stat-value">${load}</div></div><div class="stat"><div class="stat-label">Overdue</div><div class="stat-value">${od}</div></div></div>
        <div class="avatars">${members.map((m) => html`<span title="${m.name} · ${ROLE_LABELS[m.role]}">${person(m)}</span>`)}</div>`, { actions: can(me, 'edit', 'users') ? html`<button class="btn btn-sm" data-act="team.edit" data-id="${team.id}">Edit</button>` : '' });
    })}</div></div>`;
}

function teamForm(t?: Team): Raw {
  const db = getDb();
  const leads = db.users.filter((u) => u.active && (!currentUser()?.agencyId || u.agencyId === currentUser()?.agencyId) && ['lead', 'manager', 'management', 'qa', 'finance'].includes(ROLE_GROUP[u.role]));
  return modalShell(t ? `Edit ${t.name}` : 'New team', html`<form id="team-form" data-submit="team.save" data-id="${t?.id || ''}" novalidate>
    ${field({ label: 'Team name', name: 'name', value: t?.name, required: true })}
    <div class="form-grid">${select({ label: 'Function', name: 'key', value: t?.key || 'SEO', options: DEPARTMENTS })}${select({ label: 'Team leader', name: 'leadId', value: t?.leadId || '', options: leads.map((u) => [u.id, `${u.name} (${ROLE_LABELS[u.role]})`]), empty: '— none —' })}</div>
    ${textarea({ label: 'Description', name: 'description', value: t?.description, rows: 2 })}${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="team-form">Save team</button>`);
}

// ---------------- Roles matrix ----------------
const MODULE_LABELS: [Module, string][] = [
  ['dashboard', 'Dashboard'], ['management', 'Management dashboard'], ['projects', 'Projects'], ['clients', 'Clients'], ['deployment', 'Monthly deployment'], ['tasks', 'Tasks'], ['sow', 'Scope of Work'],
  ['dependencies', 'Dependencies'], ['qa', 'Quality assurance'], ['backlog', 'Backlog'], ['closure', 'Month-end closure'], ['reports', 'Reports'], ['performance', 'Performance'], ['finance', 'Finance'],
  ['commercial', 'Commercial details'], ['employees', 'Employees'], ['users', 'Users & teams'], ['roles', 'Roles'], ['activity', 'Activity log'], ['settings', 'Settings'], ['documents', 'Documents'], ['approvals', 'Client approvals'], ['client_portal', 'Client portal'],
];

export function rolesPage(ctx: Ctx): Raw {
  const role = (ctx.route.query.role as RoleKey) || 'account_manager';
  const m = MATRIX[role] || {};
  const letters: Record<string, string> = { view: 'v', create: 'c', edit: 'e', assign: 'a', approve: 'p', reject: 'r', archive: 'd', export: 'x', publish: 'u' };
  return html`<div class="page">${pageHeader('Roles & Permissions', 'Local permission checks support rehearsal. Database-enforced tenant isolation and production authentication have not been implemented or verified.')}
    <div class="role-picker">${AGENCY_ROLES.concat(['client_admin', 'client_viewer']).map((r) => html`<a class="${cx('pill', r === role && 'pill-active')}" href="#/admin/roles?role=${r}">${ROLE_LABELS[r]}</a>`)}</div>
    ${card(`${ROLE_LABELS[role]} · ${ROLE_GROUP[role]}`, html`<div class="table-scroll"><table class="table table-compact perm-matrix"><thead><tr><th>Module</th>${ACTIONS.map((a) => html`<th class="ta-center">${a}</th>`)}</tr></thead><tbody>
      ${MODULE_LABELS.map(([mod, label]) => html`<tr><td>${label}</td>${ACTIONS.map((a) => html`<td class="ta-center">${(m[mod] || '').includes(letters[a]) ? html`<span class="perm-yes" aria-label="Allowed">${icon('check', 14)}</span>` : html`<span class="perm-no" aria-label="Not allowed">·</span>`}</td>`)}</tr>`)}
    </tbody></table></div>`, { pad: false, sub: 'Row-level rules also apply: Team Leaders and Executives only see projects they are assigned to; client users only see their own company; executives only see their own tasks.' })}</div>`;
}

// ---------------- Activity log ----------------
export function activityPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const ids = new Set(projectsFor(db, me).map((p) => p.id));
  const rows = db.activity.filter((a) => (!me.agencyId || a.agencyId === me.agencyId) && (!a.projectId || ids.has(a.projectId)));
  const entities = Array.from(new Set(rows.map((r) => r.entity))).sort();
  return html`<div class="page">${pageHeader('Activity Logs', 'Audit trail of every change: who did what, when, and on which record. Entries cannot be edited or deleted from the application.')}
    ${card('', dataTable({
      id: 'activity', rows, rowKey: (r) => r.id, exportName: 'activity-log', defaultSort: 'at', defaultDir: -1, pageSize: 40,
      search: (r) => `${r.action} ${r.details} ${userName(db, r.userId)} ${projectName(db, r.projectId)}`,
      filters: [
        { key: 'entity', label: 'Record', options: entities, get: (r) => r.entity },
        { key: 'user', label: 'User', options: Array.from(new Set(rows.map((r) => r.userId).filter(Boolean) as string[])).map((u) => [u, userName(db, u)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1])), get: (r) => r.userId || '' },
        { key: 'project', label: 'Project', options: Array.from(ids).map((p) => [p, projectName(db, p)] as [string, string]), get: (r) => r.projectId || '' },
      ],
      cols: [
        { key: 'at', label: 'When', render: (r) => html`${fmtDateTime(r.at)}<span class="muted small block">${timeAgo(r.at)}</span>`, sort: (r) => r.at, csv: (r) => r.at },
        { key: 'user', label: 'User', render: (r) => (r.userId ? userName(db, r.userId) : html`<span class="muted">System</span>`), sort: (r) => userName(db, r.userId), csv: (r) => (r.userId ? userName(db, r.userId) : 'System') },
        { key: 'action', label: 'Action', render: (r) => html`<span class="strong">${r.action}</span>`, sort: (r) => r.action, csv: (r) => r.action },
        { key: 'entity', label: 'Record', render: (r) => badge(r.entity, 'gray'), sort: (r) => r.entity, csv: (r) => r.entity },
        { key: 'project', label: 'Project', render: (r) => projectName(db, r.projectId), sort: (r) => projectName(db, r.projectId) },
        { key: 'details', label: 'Details', render: (r) => html`<span class="small">${r.details}</span>`, sort: (r) => r.details, csv: (r) => r.details },
      ],
    }), { pad: false })}</div>`;
}

// ---------------- Settings ----------------
export function settingsPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const s = db.settings;
  const canEdit = can(me, 'edit', 'settings');
  return html`<div class="page">${pageHeader('Settings', 'Agency-wide rules for automation, uploads, QA and billing.')}
    <form data-submit="settings.save" novalidate class="stack">
      ${card('Agency', html`<div class="form-grid">${field({ label: 'Agency name', name: 'agencyName', value: s.agencyName, required: true, disabled: !canEdit })}${field({ label: 'Currency', name: 'currency', value: s.currency, disabled: true, hint: 'INR in this MVP' })}${field({ label: 'Default tax rate (%)', name: 'defaultTaxRate', type: 'number', min: 0, max: 50, step: '0.01', value: s.defaultTaxRate, disabled: !canEdit })}${field({ label: 'Invoice number prefix', name: 'invoicePrefix', value: s.invoicePrefix, disabled: !canEdit })}</div>`)}
      ${card('Automation', html`<div class="form-grid">${field({ label: 'Deployment draft day', name: 'deploymentDay', type: 'number', min: 1, max: 28, value: s.deploymentDay, disabled: !canEdit, hint: 'On this day each month a draft deployment is generated from the active SOW for every active project.' })}${field({ label: 'Closure reminder day', name: 'closureReminderDay', type: 'number', min: 1, max: 28, value: s.closureReminderDay, disabled: !canEdit, hint: 'Account Managers are reminded to close the previous month from this day.' })}${field({ label: 'Max upload size (MB)', name: 'maxUploadMB', type: 'number', min: 1, max: 50, value: s.maxUploadMB, disabled: !canEdit })}</div>`)}
      ${card('Quality assurance', html`${checkbox('allowSelfApproval', 'Allow self-review as a documented exception', s.allowSelfApproval, 'on', canEdit ? '' : 'disabled')}
        <p class="hint">Off by default: nobody can approve their own work. If enabled, every self-review must record a reason and is flagged in QA history.</p>
        ${textarea({ label: 'Exception policy', name: 'selfApprovalPolicy', value: s.selfApprovalPolicy, rows: 2, disabled: !canEdit })}`)}
      ${canEdit ? html`<div class="form-actions">${formError()}<button class="btn btn-primary" type="submit">Save settings</button></div>` : alertBox('info', 'Only Super Admins can change settings.')}
    </form></div>`;
}

// ---------------- Notifications ----------------
const NOTIF_TYPES: [string, string][] = [['task', 'Task assignments'], ['qa', 'QA submissions & results'], ['dependency', 'Dependencies'], ['deadline', 'Due dates & overdue work'], ['backlog', 'Backlog carry-forward'], ['approval', 'Approvals'], ['report', 'Published reports'], ['invoice', 'Invoices'], ['payment', 'Payments'], ['closure', 'Month-end closure'], ['comment', 'Comments'], ['evidence', 'Evidence reminders'], ['deployment', 'Monthly deployment'], ['project', 'Project onboarding']];

export function notificationsPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const mine = db.notifications.filter((n) => n.userId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const prefs = db.settings.notificationPrefs[me.id] || {};
  return html`<div class="page">${pageHeader('Notifications', `${mine.filter((n) => !n.read).length} unread`, mine.some((n) => !n.read) ? html`<button class="btn" data-act="notif.readAll">${icon('check', 14)} Mark all as read</button>` : '')}
    <div class="grid-2-1">
      ${card('', mine.length ? html`<div class="list">${mine.map((n) => html`<a class="${cx('list-row notif-row', !n.read && 'unread')}" href="${n.link}" data-act="notif.open" data-id="${n.id}" data-href="${n.link}"><span class="notif-dot"></span><span class="list-main"><strong>${n.title}</strong><span class="small block">${n.body}</span><span class="muted small">${timeAgo(n.createdAt)} · ${n.type}</span></span></a>`)}</div>` : html`<div class="empty"><div class="empty-title">You're all caught up</div></div>`, { pad: false })}
      ${card('Preferences', html`<p class="muted small">Choose which in-app notifications you receive. Critical security and approval notices are always sent.</p>
        <div class="stack-sm">${NOTIF_TYPES.map(([k, l]) => html`<label class="check"><input type="checkbox" data-change="notif.pref" data-type="${k}" ${prefs[k] === false ? '' : 'checked'}><span>${l}</span></label>`)}</div>`)}
    </div></div>`;
}

actions({
  'pilot.import': async (el) => {
    const f=el as HTMLFormElement, v=formValues(f), file=(f.elements.namedItem('pilotFile') as HTMLInputElement)?.files?.[0];
    if(!file||file.size>2000000||!v.confirmPilot){attempt(()=>{throw new Error('Select pilot JSON and confirm rehearsal.');},f);return;}
    const raw=await file.text();
    attempt(()=>{const a=currentUser();if(!a)throw new Error('Sign in first.');importPilot(a.id,JSON.parse(raw),v.pilotPassword);},f,'Pilot imported. All tasks and logins are synthetic.');
  },
  'roster.preview': async (el) => {
    const f = el as HTMLFormElement;
    const file = (f.elements.namedItem('rosterFile') as HTMLInputElement)?.files?.[0];
    try {
      if (!file) throw new Error('Choose a private roster file to preview.');
      const table = await readRosterFile(file);
      if (table.rows.length > 1_000) throw new Error('Preview supports up to 1,000 rows at a time. Split the roster into smaller files.');
      ui.view[ROSTER_PREVIEW_KEY] = {
        fileName: file.name,
        headers: table.headers,
        rows: table.rows,
        mapping: table.mapping,
        values: mappedRoster(table),
        duplicateMode: 'skip',
      } satisfies RosterPreviewState;
      rerender();
    } catch (error) {
      attempt(() => { throw error; }, f);
    }
  },
  'roster.mapping': (el) => {
    const preview = viewState<RosterPreviewState | null>(ROSTER_PREVIEW_KEY, null);
    if (!preview) return;
    const column = (el as HTMLSelectElement).dataset.column as RosterColumn;
    const index = Number((el as HTMLSelectElement).value);
    if (!Number.isInteger(index) || index < 0) delete preview.mapping[column];
    else preview.mapping[column] = index;
    const table: RosterFileTable = { headers: preview.headers, rows: preview.rows, headerRow: 0, mapping: preview.mapping };
    preview.values = mappedRoster(table);
    rerender();
  },
  'roster.duplicateMode': (el) => {
    const preview = viewState<RosterPreviewState | null>(ROSTER_PREVIEW_KEY, null);
    if (!preview) return;
    preview.duplicateMode = (el as HTMLInputElement).value as 'skip' | 'update';
    rerender();
  },
  'roster.edit': (el) => {
    const preview = viewState<RosterPreviewState | null>(ROSTER_PREVIEW_KEY, null);
    if (!preview) return;
    const input = el as HTMLInputElement;
    const row = preview.values[Number(input.dataset.row)];
    if (!row) return;
    const value = input.value.trim();
    switch (input.dataset.column as RosterColumn) {
      case 'name': row.name = value; break;
      case 'team': row.team = value; break;
      case 'jobTitle': row.jobTitle = value; break;
      case 'officialEmail': row.officialEmail = value; break;
      case 'employeeCode': row.employeeCode = value; break;
      case 'skills': row.skills = value ? value.split(',').map((skill) => skill.trim()).filter(Boolean) : []; break;
      case 'weeklyCapacityHours': row.weeklyCapacityHours = value ? Number(value) : undefined; break;
    }
  },
  'roster.cancel': () => {
    ui.view[ROSTER_PREVIEW_KEY] = null;
    rerender();
  },
  'roster.save': (el) => {
    const form = el as HTMLFormElement;
    const preview = viewState<RosterPreviewState | null>(ROSTER_PREVIEW_KEY, null);
    if (!preview) return;
    attempt(() => {
      const actor = currentUser();
      if (!actor) throw new Error('Please sign in.');
      const result = importRoster(actor.id, preview.values, preview.duplicateMode);
      ui.view[ROSTER_PREVIEW_KEY] = null;
      toast(`Directory saved: ${result.added} added, ${result.updated} updated, ${result.skipped} existing matches skipped. No login accounts were created.`, 'success');
      rerender();
    }, form);
  },
  'emp.open': (el) => openEmployee(el.dataset.id!),
  'user.new': () => openModal(() => userForm(), 'lg'),
  'user.edit': (el) => { const u = getDb().users.find((x) => x.id === el.dataset.id); openModal(() => userForm(u), 'lg'); },
  'user.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const capacity = v.weeklyCapacityHours ? Number(v.weeklyCapacityHours) : undefined;
    const input: S.UserInput = { name: v.name, email: v.email, role: v.role as RoleKey, designation: v.designation, department: v.department as User['department'], teamId: v.teamId || null, managerId: v.managerId || null, companyId: v.companyId || null, phone: v.phone, employeeCode: v.employeeCode || null, employeeId: v.employeeId || null, skills: (v.skills || '').split(',').map((skill) => skill.trim()).filter(Boolean), weeklyCapacityHours: capacity };
    attempt(() => {
      if (f.dataset.id) S.updateUser(currentUser()!.id, f.dataset.id, input);
      else { if ((v.demoPassword || '').length < 8) throw new Error('Use a local test password of at least 8 characters.'); S.createUser(currentUser()!.id, {...input, demoPassword: v.demoPassword}); }
      closeModal();
    }, f, f.dataset.id ? 'User updated.' : 'User created.');
  },
  'user.toggle': (el) => {
    const u = getDb().users.find((x) => x.id === el.dataset.id)!;
    confirmDialog({ title: `${u.active ? 'Deactivate' : 'Activate'} ${u.name}?`, body: u.active ? 'They will no longer be able to sign in. Their tasks and history stay in place; reassign open tasks separately.' : 'They will be able to sign in again.', confirmLabel: u.active ? 'Deactivate' : 'Activate', tone: u.active ? 'danger' : 'primary', onConfirm: () => { S.setUserActive(currentUser()!.id, u.id, !u.active); toast(`${u.name} ${u.active ? 'deactivated' : 'activated'}.`, 'info'); } });
  },
  'team.new': () => openModal(() => teamForm(), 'md'),
  'team.edit': (el) => { const t = getDb().teams.find((x) => x.id === el.dataset.id); openModal(() => teamForm(t), 'md'); },
  'team.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.saveTeam(currentUser()!.id, { id: f.dataset.id || undefined, name: v.name, key: v.key as Team['key'], leadId: v.leadId || null, description: v.description }); closeModal(); }, f, 'Team saved.');
  },
  'settings.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => S.updateSettings(currentUser()!.id, { agencyName: v.agencyName, defaultTaxRate: Number(v.defaultTaxRate), invoicePrefix: v.invoicePrefix.trim().toUpperCase(), deploymentDay: Number(v.deploymentDay), closureReminderDay: Number(v.closureReminderDay), maxUploadMB: Number(v.maxUploadMB), allowSelfApproval: !!v.allowSelfApproval, selfApprovalPolicy: v.selfApprovalPolicy }), f, 'Settings saved.');
  },
  'notif.readAll': () => S.markNotificationsRead(currentUser()!.id, 'all'),
  'notif.pref': (el) => {
    S.setNotificationPref(currentUser()!.id, el.dataset.type!, (el as HTMLInputElement).checked);
    toast('Preference saved.', 'success');
  },
});
