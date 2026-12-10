// Helpers shared by pages.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { badge, person } from '../ui/components.ts';
import type { DB, Task, User, Project, ID, RoleKey, TeamKey } from '../core/types.ts';
import { isTaskOverdue, userWorkload } from '../core/calc.ts';
import { today, fmtMonth, addMonths, currentMonth } from '../core/util.ts';
import { ROLE_LABELS, EXEC_ROLE_FOR_TEAM, LEAD_ROLE_FOR_TEAM } from '../core/permissions.ts';
import type { Route } from '../app/core.ts';

export interface Ctx {
  db: DB;
  me: User;
  route: Route;
}

export const TEAMS: TeamKey[] = ['SEO', 'Content', 'Technical', 'Outreach', 'Account Management'];
export const DEPARTMENTS: TeamKey[] = [
  'Analyst', 'Backlink', 'BGC', 'Business Development', 'CAT', 'Client Servicing', 'Content',
  'Finance & Administration', "Founder's office", 'IT & Technology', 'Operations', 'Outreach',
  'People & Culture', 'Reddit', 'scrub', 'SEO', 'SGV', 'Strategy & Innovation', 'Technical',
  'Quality Assurance', 'Management', 'Finance', 'Account Management',
];
export const OWNERSHIP = ['Agency', 'Client', 'Third-Party Vendor', 'Shared'];
export const EVIDENCE = ['URL', 'Document', 'Before/After', 'Report File', 'Any'];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
export const TASK_STATUSES = ['Not Assigned', 'Assigned', 'In Progress', 'Submitted for QA', 'QA Approved', 'Completed', 'On Hold', 'Blocked', 'Rework Required', 'Cancelled'];
export const DEP_TYPES = ['Internal Agency', 'Client', 'Technical', 'Content', 'Third-Party', 'Approval', 'Access'];

export function taskStatus(t: Task): Raw {
  return html`${badge(t.status)}${isTaskOverdue(t, today()) ? html` ${badge('Overdue', 'red', `Due ${t.dueDate}`)}` : ''}`;
}

export function userById(db: DB, id: ID | null | undefined): User | undefined {
  return id ? db.users.find((u) => u.id === id) : undefined;
}
export function who(db: DB, id: ID | null | undefined, sub = ''): Raw {
  return person(userById(db, id), sub);
}

export function monthOptions(back = 6, fwd = 2): [string, string][] {
  const m = currentMonth();
  const out: [string, string][] = [];
  for (let i = fwd; i >= -back; i--) {
    const v = addMonths(m, i);
    out.push([v, fmtMonth(v)]);
  }
  return out;
}

export function projectOptions(projects: Project[]): [string, string][] {
  return projects.map((p) => [p.id, p.productName]);
}

export function usersByRoles(db: DB, roles: RoleKey[]): User[] {
  return db.users.filter((u) => u.active && roles.includes(u.role)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Assignee options with live workload so leads can balance allocation. */
export function assigneeOptions(db: DB, team: string): [string, string][] {
  const roles: RoleKey[] = [];
  if (EXEC_ROLE_FOR_TEAM[team]) roles.push(EXEC_ROLE_FOR_TEAM[team], LEAD_ROLE_FOR_TEAM[team]);
  if (team === 'Account Management') roles.push('account_manager', 'project_manager');
  const list = usersByRoles(db, roles.length ? roles : ['seo_exec', 'content_exec', 'tech_exec', 'outreach_exec']);
  const t = today();
  return list.map((u) => {
    const w = userWorkload(db, u.id, t);
    return [u.id, `${u.name} — ${ROLE_LABELS[u.role]} · ${w.activeTasks} active (${w.activeQty} units)${w.overdue ? `, ${w.overdue} overdue` : ''}`];
  });
}

export function qtyCell(done: number, total: number): Raw {
  return html`<span class="qty"><strong>${done}</strong><span class="muted">/${total}</span></span>`;
}

export function linkTo(href: string, label: string): Raw {
  return html`<a href="${href}" class="link">${label}</a>`;
}

export function projectChip(p: Project | undefined): Raw {
  if (!p) return html`<span class="muted">—</span>`;
  return html`<a class="proj-chip" href="#/projects/${p.id}"><span class="proj-logo" style="background:${p.color}">${p.productName.slice(0, 1)}</span>${p.productName}</a>`;
}

export function projectLogo(p: Project, size = 34): Raw {
  const ini = p.productName.split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  return html`<span class="proj-logo" style="background:${p.color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${ini}</span>`;
}

export function forbidden(): Raw {
  return html`<div class="page"><div class="card"><div class="card-body"><div class="empty"><div class="empty-title">You don't have access to this page</div><p class="muted">Your role does not include permission for this module. Ask a Super Admin if you need access.</p><a class="btn" href="#/">Back to dashboard</a></div></div></div></div>`;
}

export function notFound(what = 'Page'): Raw {
  return html`<div class="page"><div class="card"><div class="card-body"><div class="empty"><div class="empty-title">${what} not found</div><p class="muted">It may have been archived, or you may not have access to it.</p><a class="btn" href="#/">Back to dashboard</a></div></div></div></div>`;
}
