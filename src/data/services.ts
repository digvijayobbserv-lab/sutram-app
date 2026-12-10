// Domain services: the only place that mutates data.
// Every function enforces permissions + business rules server-side style, writes an audit
// record and raises notifications, inside one atomic transaction.
import type {
  DB, ID, User, Project, SowDeliverable, SowVersion, MonthlyDeployment, MonthlyDeliverable, Task, TaskStatus,
  Evidence, Dependency, BacklogItem, MonthlyClosure, ClientApproval, Report, DocumentRec, Invoice, Payment,
  Month, ISODate, Priority, TeamKey, RoleKey, Company, Contact, Competitor, Settings, Team, Ownership, EvidenceRequirement, AiQaCheck,
} from '../core/types.ts';
import { transact, AppError, nextCode, getDB } from './store.ts';
import {
  can, canManageProject, canSeeProject, isClient, isAgencyWide, isProjectMember, teamLeadFieldFor, ROLE_GROUP,
} from '../core/permissions.ts';
import type { Action, Module } from '../core/permissions.ts';
import {
  deliverableStats, backlogStats, reconcile, carryForwardPlan, evidenceSatisfied, invoiceAmounts, isCounted, isOpenTask,
  tasksForSource, isTaskOverdue, depIsOverdue, ADHOC_PREFIX, backlogRemaining,
} from '../core/calc.ts';
import {
  uid, nowISO, today, currentMonth, addMonths, monthDay, monthOf, isValidEmail, isValidUrl, fmtMonth, addDays, monthEnd, sum,
} from '../core/util.ts';
import { qtyForMonth } from '../core/sowPlan.ts';
import type { WebsiteResearch } from '../core/research.ts';

// ---------------- helpers ----------------
function fail(message: string, field?: string, code = 'validation'): never {
  throw new AppError(message, code, field);
}
function req(cond: unknown, message: string, field?: string): void {
  if (!cond) fail(message, field);
}
function actorOf(db: DB, actorId: ID | null): User {
  const u = db.users.find((x) => x.id === actorId);
  if (!u || !u.active) fail('Your session is no longer valid. Please sign in again.', undefined, 'auth');
  return u;
}
function deny(message = 'You do not have permission to perform this action.'): never {
  throw new AppError(message, 'forbidden');
}
function assertCan(u: User, action: Action, module: Module): void {
  if (!u.agencyId || u.role === 'platform_owner') deny('An agency workspace account is required for this action.');
  if (!can(u, action, module)) deny();
}
function projectOf(db: DB, id: ID): Project {
  const p = db.projects.find((x) => x.id === id);
  if (!p) fail('Project not found.', undefined, 'not_found');
  return p;
}
function assertProjectAccess(db: DB, u: User, p: Project): void {
  if (!canSeeProject(u, p, db)) deny('You do not have access to this project.');
}
function assertManage(db: DB, u: User, p: Project): void {
  if (!canManageProject(u, p)) deny('Only the project\'s Account Manager or a Super Admin can do this.');
}
function assertSameAgency(u: User, rec: { agencyId?: ID | null }): void {
  if (!u.agencyId || rec.agencyId !== u.agencyId) deny('This record belongs to a different agency workspace.');
}
function stamp<T extends { createdAt: string; updatedAt: string; createdBy: ID | null; updatedBy: ID | null; id: ID }>(
  rec: Omit<T, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy' | 'id'> & { id?: ID },
  actor: ID | null,
  prefix: string,
): T {
  const t = nowISO();
  const agencyId = actor ? getDB().users.find((user) => user.id === actor)?.agencyId || null : null;
  const clientId = 'companyId' in rec ? (rec as { companyId?: ID }).companyId : undefined;
  return { id: rec.id || uid(prefix), createdAt: t, updatedAt: t, createdBy: actor, updatedBy: actor, agencyId, ...(clientId ? { clientId } : {}), ...rec } as T;
}
function touch(rec: { updatedAt: string; updatedBy: ID | null }, actor: ID | null) {
  rec.updatedAt = nowISO();
  rec.updatedBy = actor;
}
function nonNegInt(n: unknown, label: string, field?: string, allowZero = true): number {
  const v = Number(n);
  req(Number.isFinite(v) && Number.isInteger(v), `${label} must be a whole number.`, field);
  req(allowZero ? v >= 0 : v > 0, `${label} must be ${allowZero ? 'zero or more' : 'greater than zero'}.`, field);
  return v;
}
function nonNegMoney(n: unknown, label: string, field?: string): number {
  const v = Number(n);
  req(Number.isFinite(v) && v >= 0, `${label} cannot be negative.`, field);
  return Math.round(v * 100) / 100;
}

export function log(db: DB, actorId: ID | null, action: string, entity: string, entityId: ID | null, projectId: ID | null, details = ''): void {
  db.activity.unshift({ id: uid('log'), at: nowISO(), userId: actorId, action, entity, entityId, projectId, details });
  if (db.activity.length > 1500) db.activity.length = 1500;
}

export function notify(db: DB, userIds: (ID | null | undefined)[], n: { type: string; title: string; body: string; link: string; dedupeKey: string }): void {
  for (const uidv of Array.from(new Set(userIds.filter(Boolean) as ID[]))) {
    const user = db.users.find((u) => u.id === uidv);
    if (!user || !user.active) continue;
    if (db.settings.notificationPrefs[uidv]?.[n.type] === false) continue;
    if (db.notifications.some((x) => x.userId === uidv && x.dedupeKey === n.dedupeKey)) continue; // no duplicates
    db.notifications.unshift({ id: uid('ntf'), userId: uidv, read: false, createdAt: nowISO(), ...n });
  }
  if (db.notifications.length > 2000) db.notifications.length = 2000;
}

function projectLabel(p: Project) {
  return p.productName;
}
function leadsOf(p: Project): ID[] {
  return [p.team.seoTlId, p.team.contentTlId, p.team.techTlId, p.team.outreachTlId].filter(Boolean) as ID[];
}
function clientUsers(db: DB, p: Project): ID[] {
  return db.users.filter((u) => isClient(u) && u.companyId === p.companyId && u.active).map((u) => u.id);
}
function qaUsers(db: DB): ID[] {
  return db.users.filter((u) => u.role === 'qa_exec' && u.active).map((u) => u.id);
}

// ---------------- Local rehearsal authentication ----------------
export function login(email: string, password: string, portal: 'product_owner' | 'agency' | 'client'): User {
  const db = getDB();
  req(isValidEmail(email), 'Enter a valid email address.', 'email');
  req(password, 'Enter your password.', 'password');
  const u = db.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
  if (!u || u.demoPassword !== password) fail('Incorrect email or password.', 'password', 'auth');
  if (!u.active) fail('This account has been deactivated. Contact your administrator.', 'email', 'auth');
  if (portal === 'product_owner' && (u.role !== 'platform_owner' || u.agencyId)) fail('This is not a Sutram Product Owner account.', 'email', 'auth');
  if (portal !== 'product_owner' && u.role === 'platform_owner') fail('Use the separate Sutram Product Owner sign-in route.', 'email', 'auth');
  if (portal === 'agency' && isClient(u)) fail('This is a client account. Use Client Login.', 'email', 'auth');
  if (portal === 'agency' && !u.agencyId) fail('This is not an agency account. Use the correct login.', 'email', 'auth');
  if (portal === 'client' && !isClient(u)) fail('This is not a client account. Use the correct login.', 'email', 'auth');
  if (portal === 'client' && !u.agencyId) fail('This client account is not linked to an agency workspace.', 'email', 'auth');
  if (u.agencyId) {
    const agency = db.agencies.find((x) => x.id === u.agencyId);
    if (!agency || agency.status !== 'Active') fail('This agency workspace is not active. Contact the platform administrator.', 'email', 'auth');
  }
  transact((d) => log(d, u.id, 'Signed in', 'session', u.id, null, portal === 'client' ? 'Client portal' : portal === 'product_owner' ? 'Sutram Product Owner portal' : 'Agency portal'));
  return u;
}

export function requestPasswordReset(email: string): string {
  req(isValidEmail(email), 'Enter a valid email address.', 'email');
  // Always the same response, whether or not the account exists (prevents account enumeration).
  return 'Password reset is not connected in this local workspace. No email has been sent.';
}

// ---------------- Users, teams, settings ----------------
export interface UserInput {
  name: string; email: string; role: RoleKey; designation: string; department: User['department']; teamId: ID | null;
  managerId: ID | null; companyId: ID | null; phone: string; employeeCode?: string | null; demoPassword?: string;
  employeeId?: ID | null;
  skills?: string[]; weeklyCapacityHours?: number;
}

export function createUser(actorId: ID, input: UserInput): User {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'users');
    validateUser(db, input, null, a.agencyId);
    const client = input.role === 'client_admin' || input.role === 'client_viewer';
    if (client && a.agencyId) {
      req(db.companies.some((company) => company.id === input.companyId && company.agencyId === a.agencyId), 'Select a client company in your agency workspace.', 'companyId');
    }
    const user = stamp<User>({
      name: input.name.trim(), email: input.email.trim().toLowerCase(), role: input.role, designation: input.designation.trim(),
      department: client ? 'Client' : input.department, teamId: client ? null : input.teamId, managerId: client ? null : input.managerId,
      companyId: client ? input.companyId : null, clientId: client ? input.companyId : null, agencyId: a.agencyId, phone: input.phone || '', active: true,
      employeeId: client ? null : input.employeeId || null,
      employeeCode: client ? null : (input.employeeCode || nextCode(db, 'emp', 'EMP-', 100)), demoPassword: input.demoPassword!,
      skills: client ? [] : cleanSkills(input.skills), weeklyCapacityHours: client ? undefined : input.weeklyCapacityHours,
      color: ['#2563EB', '#7C3AED', '#0891B2', '#DB2777', '#EA580C', '#16A34A'][db.users.length % 6],
    }, actorId, 'usr');
    db.users.push(user);
    log(db, actorId, 'Created user', 'user', user.id, null, `${user.name} (${user.role})`);
    return user;
  });
}

function validateUser(db: DB, input: UserInput, existingId: ID | null, agencyId: ID | null) {
  req(input.name?.trim(), 'Name is required.', 'name');
  req(isValidEmail(input.email || ''), 'Enter a valid email address.', 'email');
  req(!db.users.some((u) => u.email.toLowerCase() === input.email.trim().toLowerCase() && u.id !== existingId), 'A user with this email already exists.', 'email');
  req(input.role, 'Role is required.', 'role');
  // New accounts need their own password; there is no shared default password.
  if (existingId === null) req(typeof input.demoPassword === 'string' && input.demoPassword.length > 0, 'Set a unique local test password for this account.', 'demoPassword');
  req(input.demoPassword === undefined || input.demoPassword.length >= 8, 'Use a local test password of at least 8 characters.', 'demoPassword');
  const client = input.role === 'client_admin' || input.role === 'client_viewer';
  if (client) req(input.companyId, 'Client users must be linked to a company.', 'companyId');
  if (input.role === 'platform_owner') fail('Product Owner accounts are created only through the protected local setup route.', 'role');
  if (input.employeeId) {
    const employee = db.employeeRoster?.find((row) => row.id === input.employeeId && row.agencyId === agencyId);
    req(employee && !client, 'Select an Employee Master record in your agency workspace.', 'employeeId');
    req(employee.officialEmail && employee.officialEmail.toLowerCase() === input.email.trim().toLowerCase(), 'The employee account email must match the directory work email.', 'email');
    req(!db.users.some((user) => user.employeeId === input.employeeId && user.id !== existingId), 'An account is already linked to this employee record.', 'employeeId');
  }
  if (input.weeklyCapacityHours !== undefined) req(Number.isFinite(input.weeklyCapacityHours) && input.weeklyCapacityHours > 0 && input.weeklyCapacityHours <= 168, 'Weekly capacity must be between 1 and 168 hours.', 'weeklyCapacityHours');
  if (input.skills) req(input.skills.length <= 30 && input.skills.every((skill) => skill.trim().length <= 80), 'Enter at most 30 skills, each 80 characters or fewer.', 'skills');
}

function cleanSkills(skills?: string[]): string[] {
  return [...new Set((skills || []).map((skill) => skill.trim()).filter(Boolean))].slice(0, 30);
}

export function updateUser(actorId: ID, id: ID, input: UserInput): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'edit', 'users');
    const u = db.users.find((x) => x.id === id) || fail('User not found.');
    assertSameAgency(a, u);
    validateUser(db, input, id, a.agencyId);
    const previousEmployeeId = u.employeeId || null;
    if (u.role === 'super_admin' && input.role !== 'super_admin') {
      req(db.users.filter((x) => x.role === 'super_admin' && x.agencyId === a.agencyId && x.active).length > 1, 'At least one active Super Admin is required.', 'role');
    }
    Object.assign(u, {
      name: input.name.trim(), email: input.email.trim().toLowerCase(), role: input.role, designation: input.designation,
      department: input.department, teamId: input.teamId, managerId: input.managerId, companyId: input.companyId,
      clientId: input.role === 'client_admin' || input.role === 'client_viewer' ? input.companyId : null, phone: input.phone,
      employeeId: input.role === 'client_admin' || input.role === 'client_viewer' ? null : input.employeeId || null,
      skills: input.role === 'client_admin' || input.role === 'client_viewer' ? [] : cleanSkills(input.skills),
      weeklyCapacityHours: input.role === 'client_admin' || input.role === 'client_viewer' ? undefined : input.weeklyCapacityHours,
    });
    if (previousEmployeeId !== (u.employeeId || null)) {
      for (const task of db.tasks) if (task.assigneeId === u.id) task.assigneeEmployeeId = u.employeeId || null;
    }
    touch(u, actorId);
    log(db, actorId, 'Updated user', 'user', id, null, u.name);
  });
}

export function setUserActive(actorId: ID, id: ID, active: boolean): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'archive', 'users');
    req(id !== actorId, 'You cannot deactivate your own account.');
    const u = db.users.find((x) => x.id === id) || fail('User not found.');
    assertSameAgency(a, u);
    if (!active && u.role === 'super_admin') req(db.users.filter((x) => x.role === 'super_admin' && x.agencyId === a.agencyId && x.active).length > 1, 'At least one active Super Admin is required.');
    u.active = active;
    touch(u, actorId);
    log(db, actorId, active ? 'Activated user' : 'Deactivated user', 'user', id, null, u.name);
  });
}

export function saveTeam(actorId: ID, input: { id?: ID; name: string; key: TeamKey; leadId: ID | null; description: string }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, input.id ? 'edit' : 'create', 'users');
    req(input.name?.trim(), 'Team name is required.', 'name');
    req(!db.teams.some((t) => (!a.agencyId || t.agencyId === a.agencyId) && t.name.toLowerCase() === input.name.trim().toLowerCase() && t.id !== input.id), 'A team with this name already exists.', 'name');
    if (input.id) {
      const t = db.teams.find((x) => x.id === input.id) || fail('Team not found.');
      assertSameAgency(a, t);
      Object.assign(t, { name: input.name.trim(), key: input.key, leadId: input.leadId, description: input.description });
      touch(t, actorId);
    } else {
      db.teams.push(stamp<Team>({ name: input.name.trim(), key: input.key, leadId: input.leadId, description: input.description }, actorId, 'team'));
    }
    log(db, actorId, input.id ? 'Updated team' : 'Created team', 'team', input.id || null, null, input.name);
  });
}

export function updateSettings(actorId: ID, patch: Partial<Settings>): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'edit', 'settings');
    if (patch.deploymentDay !== undefined) req(patch.deploymentDay >= 1 && patch.deploymentDay <= 28, 'Deployment day must be between 1 and 28.', 'deploymentDay');
    if (patch.closureReminderDay !== undefined) req(patch.closureReminderDay >= 1 && patch.closureReminderDay <= 28, 'Reminder day must be between 1 and 28.', 'closureReminderDay');
    if (patch.defaultTaxRate !== undefined) req(patch.defaultTaxRate >= 0 && patch.defaultTaxRate <= 50, 'Tax rate must be between 0 and 50%.', 'defaultTaxRate');
    if (patch.maxUploadMB !== undefined) req(patch.maxUploadMB >= 1 && patch.maxUploadMB <= 50, 'Max upload must be 1–50 MB.', 'maxUploadMB');
    if (patch.allowSelfApproval) req((patch.selfApprovalPolicy ?? db.settings.selfApprovalPolicy).trim().length >= 10, 'Document the self-approval exception policy (min. 10 characters).', 'selfApprovalPolicy');
    Object.assign(db.settings, patch);
    log(db, actorId, 'Updated settings', 'settings', null, null, Object.keys(patch).join(', '));
  });
}

export function setNotificationPref(actorId: ID, type: string, enabled: boolean): void {
  transact((db) => {
    actorOf(db, actorId);
    (db.settings.notificationPrefs[actorId] ||= {})[type] = enabled;
  });
}

// ---------------- Companies ----------------
export function saveCompany(actorId: ID, input: Partial<Company> & { name: string }): Company {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, input.id ? 'edit' : 'create', 'clients');
    req(input.name?.trim(), 'Company name is required.', 'name');
    req(!db.companies.some((c) => (!a.agencyId || c.agencyId === a.agencyId) && c.name.toLowerCase() === input.name.trim().toLowerCase() && c.id !== input.id), 'A company with this name already exists.', 'name');
    if (input.id) {
      const c = db.companies.find((x) => x.id === input.id) || fail('Company not found.');
      assertSameAgency(a, c);
      Object.assign(c, input, { name: input.name.trim() });
      touch(c, actorId);
      log(db, actorId, 'Updated company', 'company', c.id, null, c.name);
      return c;
    }
    const c = stamp<Company>({ name: input.name.trim(), industry: input.industry || '', city: input.city || '', state: input.state || '', country: input.country || 'India', gstin: input.gstin || '', status: 'Active' }, actorId, 'co');
    db.companies.push(c);
    log(db, actorId, 'Created company', 'company', c.id, null, c.name);
    return c;
  });
}

// ---------------- Projects & onboarding ----------------
export const SERVICES = ['Traditional SEO', 'AEO', 'GEO', 'Local SEO', 'Technical SEO', 'Content Marketing', 'Reddit Marketing', 'AI Listicles', 'Guest Posting', 'Digital PR', 'Link Building', 'ASO'];

export interface BasicInfo {
  productName: string; companyName: string; founderName: string; website: string; industry: string; businessModel: string;
  startDate: ISODate | ''; city: string; state: string; country: string; description: string; targetAudience: string;
  targetLocation: string; objectives: string;
  targetAge?: string; targetGender?: string; seoCod?: string; amLeadName?: string; financePoc?: string;
  websiteResearch?: WebsiteResearch;
}

function validateBasic(db: DB, b: BasicInfo, projectId: ID | null, agencyId?: ID | null) {
  req(b.productName?.trim(), 'Product / brand name is required.', 'productName');
  req(b.companyName?.trim(), 'Company name is required.', 'companyName');
  req(b.website?.trim() && isValidUrl(b.website), 'Enter a valid website URL starting with https://', 'website');
  req(b.industry?.trim(), 'Industry is required.', 'industry');
  req(b.startDate, 'Project start date is required.', 'startDate');
  req(b.country?.trim(), 'Country is required.', 'country');
  req(!db.projects.some((p) => p.id !== projectId && (!agencyId || p.agencyId === agencyId) && p.status !== 'Archived' && p.productName.trim().toLowerCase() === b.productName.trim().toLowerCase()), 'A project with this product name already exists.', 'productName');
}

function companyFor(db: DB, actorId: ID, name: string, b: Partial<BasicInfo>, agencyId?: ID | null): ID {
  const existing = db.companies.find((c) => c.name.toLowerCase() === name.trim().toLowerCase() && (!agencyId || c.agencyId === agencyId));
  if (existing) {
    if (!existing.website && b.website) existing.website = b.website;
    if (!existing.industry && b.industry) existing.industry = b.industry;
    if (!existing.city && b.city) existing.city = b.city;
    if (!existing.state && b.state) existing.state = b.state;
    if (!existing.country && b.country) existing.country = b.country;
    return existing.id;
  }
  const c = stamp<Company>({ name: name.trim(), website: b.website || '', industry: b.industry || '', city: b.city || '', state: b.state || '', country: b.country || '', gstin: '', status: 'Active' }, actorId, 'co');
  db.companies.push(c);
  log(db, actorId, 'Created company', 'company', c.id, null, c.name);
  return c.id;
}

export function createProjectDraft(actorId: ID, b: BasicInfo): Project {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'projects');
    validateBasic(db, b, null, a.agencyId);
    const companyId = companyFor(db, actorId, b.companyName, b, a.agencyId);
    const p = stamp<Project>({
      companyId, productName: b.productName.trim(), founderName: b.founderName || '', website: b.website.trim(), industry: b.industry,
      websiteResearch: b.websiteResearch,
      businessModel: b.businessModel || '', startDate: b.startDate, city: b.city || '', state: b.state || '', country: b.country,
      targetAge: b.targetAge || '', targetGender: b.targetGender || '', seoCod: b.seoCod || '', amLeadName: b.amLeadName || '', financePoc: b.financePoc || '', description: b.description || '', targetAudience: b.targetAudience || '', targetLocation: b.targetLocation || '', objectives: b.objectives || '',
      status: 'Draft', contacts: [], services: [], competitors: [],
      team: { accountManagerId: a.role === 'account_manager' ? a.id : null, projectManagerId: null, seoTlId: null, contentTlId: null, techTlId: null, outreachTlId: null, memberIds: [] },
      commercial: { retainer: 0, billingFrequency: 'Monthly', billingModel: 'Prepaid', agreementStart: '', agreementEnd: '', additionalBudget: 0, taxRate: db.settings.defaultTaxRate, notes: '' },
      onboardingStep: 1, submittedBy: null, approvedBy: null, approvedAt: null,
      color: ['#E10600', '#2563EB', '#16A34A', '#7C3AED', '#EA580C', '#0891B2', '#DB2777', '#151C28'][db.projects.length % 8], demo: false,
    }, actorId, 'prj');
    db.projects.push(p);
    log(db, actorId, 'Created project draft', 'project', p.id, p.id, p.productName);
    return p;
  });
}

function assertEditableProject(db: DB, a: User, p: Project) {
  assertSameAgency(a, p);
  const ok = (a.role === 'super_admin' && a.agencyId === p.agencyId) || (a.role === 'account_manager' && (p.team.accountManagerId === a.id || p.createdBy === a.id)) || (can(a, 'edit', 'projects') && isAgencyWide(a));
  if (!ok) deny('You cannot edit this project.');
}

export type OnboardingPatch =
  | { step: 1; data: BasicInfo }
  | { step: 2; data: { contacts: Contact[] } }
  | { step: 3; data: Project['team'] }
  | { step: 4; data: { services: string[] } }
  | { step: 5; data: { deliverables: SowDeliverable[] } }
  | { step: 6; data: { competitors: Competitor[] } }
  | { step: 7; data: Project['commercial'] }
  | { step: 8; data: Record<string, never> };

export function saveOnboardingStep(actorId: ID, projectId: ID, patch: OnboardingPatch): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const p = projectOf(db, projectId);
    assertEditableProject(db, a, p);
    switch (patch.step) {
      case 1: {
        validateBasic(db, patch.data, p.id, a.agencyId);
        const companyId = companyFor(db, actorId, patch.data.companyName, patch.data, a.agencyId);
        const { companyName: _c, ...rest } = patch.data;
        Object.assign(p, rest, { companyId });
        break;
      }
      case 2: {
        const cs = patch.data.contacts.filter((c) => c.name.trim() || c.email.trim());
        req(cs.length > 0, 'Add at least one client point of contact.', 'contacts');
        cs.forEach((c, i) => {
          req(c.name.trim(), `Contact ${i + 1}: name is required.`, `contacts.${i}.name`);
          req(isValidEmail(c.email), `Contact ${i + 1}: enter a valid email.`, `contacts.${i}.email`);
          if (c.phone) req(/^[+\d][\d\s-]{6,}$/.test(c.phone), `Contact ${i + 1}: enter a valid phone number.`, `contacts.${i}.phone`);
        });
        if (!cs.some((c) => c.primary)) cs[0].primary = true;
        p.contacts = cs.map((c) => ({ ...c, id: c.id || uid('ct') }));
        break;
      }
      case 3: {
        const t = patch.data;
        req(t.accountManagerId, 'Assign an Account Manager.', 'accountManagerId');
        const am = db.users.find((u) => u.id === t.accountManagerId);
        req(am && am.role === 'account_manager' && am.active, 'Selected Account Manager is not valid.', 'accountManagerId');
        p.team = { ...t, memberIds: Array.from(new Set(t.memberIds || [])) };
        break;
      }
      case 4: {
        req(patch.data.services.length > 0, 'Select at least one service.', 'services');
        p.services = Array.from(new Set(patch.data.services.map((s) => s.trim()).filter(Boolean)));
        break;
      }
      case 5: {
        const ds = patch.data.deliverables.filter((d) => d.name.trim());
        req(ds.length > 0, 'Define at least one deliverable in the Scope of Work.', 'deliverables');
        validateDeliverables(ds);
        upsertDraftSow(db, actorId, p, ds, 'Initial scope defined during onboarding', p.startDate ? monthOf(p.startDate) : currentMonth());
        break;
      }
      case 6: {
        const cs = patch.data.competitors.filter((c) => c.name.trim() || c.url.trim());
        cs.forEach((c, i) => {
          req(c.name.trim(), `Competitor ${i + 1}: name is required.`, `competitors.${i}.name`);
          if (c.url) req(isValidUrl(c.url), `Competitor ${i + 1}: enter a valid URL.`, `competitors.${i}.url`);
        });
        p.competitors = cs.map((c) => ({ ...c, id: c.id || uid('cmp') }));
        break;
      }
      case 7: {
        const c = patch.data;
        const retainer = nonNegMoney(c.retainer, 'Monthly retainer', 'retainer');
        req(retainer > 0, 'Monthly retainer is required.', 'retainer');
        req(c.agreementStart, 'Agreement start date is required.', 'agreementStart');
        if (c.agreementEnd) req(c.agreementEnd > c.agreementStart, 'Agreement end date must be after the start date.', 'agreementEnd');
        p.commercial = { ...c, retainer, additionalBudget: nonNegMoney(c.additionalBudget, 'Additional budget', 'additionalBudget'), taxRate: nonNegMoney(c.taxRate, 'Tax rate', 'taxRate') };
        break;
      }
      case 8:
        break;
    }
    p.onboardingStep = Math.max(p.onboardingStep, patch.step + 1);
    touch(p, actorId);
    log(db, actorId, `Saved onboarding step ${patch.step}`, 'project', p.id, p.id);
  });
}

export function validateDeliverables(ds: SowDeliverable[]) {
  const names = new Set<string>();
  ds.forEach((d, i) => {
    req(d.name.trim(), `Deliverable ${i + 1}: name is required.`, `deliverables.${i}.name`);
    req(!names.has(d.name.trim().toLowerCase()), `Deliverable "${d.name}" is listed twice.`, `deliverables.${i}.name`);
    names.add(d.name.trim().toLowerCase());
    nonNegInt(d.monthlyQty, `Deliverable ${i + 1}: monthly quantity`, `deliverables.${i}.monthlyQty`, false);
    req(d.team, `Deliverable ${i + 1}: responsible team is required.`, `deliverables.${i}.team`);
    req(d.ownership, `Deliverable ${i + 1}: ownership is required.`, `deliverables.${i}.ownership`);
  });
}

function upsertDraftSow(db: DB, actorId: ID, p: Project, ds: SowDeliverable[], note: string, effectiveFrom: Month): SowVersion {
  const clean = ds.map((d) => ({ ...d, id: d.id || uid('sd'), name: d.name.trim(), monthlyQty: Number(d.monthlyQty) }));
  let draft = db.sowVersions.find((s) => s.projectId === p.id && s.status === 'Draft');
  if (draft) {
    draft.deliverables = clean;
    draft.changeNote = note || draft.changeNote;
    draft.effectiveFrom = effectiveFrom;
    touch(draft, actorId);
  } else {
    const version = Math.max(0, ...db.sowVersions.filter((s) => s.projectId === p.id).map((s) => s.version)) + 1;
    draft = stamp<SowVersion>({ projectId: p.id, version, status: 'Draft', effectiveFrom, changeNote: note, approvedBy: null, approvedAt: null, deliverables: clean }, actorId, 'sow');
    db.sowVersions.push(draft);
  }
  return draft;
}

export function projectActivationIssues(db: DB, p: Project): string[] {
  const issues: string[] = [];
  if (!p.productName || !p.website || !p.industry || !p.startDate || !p.country) issues.push('Basic information is incomplete.');
  if (!p.contacts.length) issues.push('At least one client point of contact is required.');
  if (!p.team.accountManagerId) issues.push('An Account Manager must be assigned.');
  if (!p.services.length) issues.push('At least one service must be selected.');
  const sow = db.sowVersions.filter((s) => s.projectId === p.id && s.status !== 'Superseded');
  if (!sow.some((s) => s.deliverables.length)) issues.push('Scope of Work must contain at least one deliverable.');
  if (!(p.commercial.retainer > 0) || !p.commercial.agreementStart) issues.push('Commercial details (retainer and agreement start) are required.');
  const teamsNeeded = new Set(sow.flatMap((s) => s.deliverables.map((d) => d.team)));
  for (const t of teamsNeeded) {
    const f = teamLeadFieldFor(t);
    if (f && f !== 'accountManagerId' && !p.team[f]) issues.push(`A ${t} Team Leader is required because the SOW includes ${t} deliverables.`);
  }
  return issues;
}

export function submitProjectForApproval(actorId: ID, projectId: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const p = projectOf(db, projectId);
    assertEditableProject(db, a, p);
    req(p.status === 'Draft' || p.status === 'Inactive', `Project is already ${p.status}.`);
    const issues = projectActivationIssues(db, p);
    req(!issues.length, 'Complete onboarding first: ' + issues.join(' '));
    p.status = 'Pending Approval';
    p.submittedBy = actorId;
    touch(p, actorId);
    log(db, actorId, 'Submitted project for approval', 'project', p.id, p.id);
    const approvers = db.users.filter((u) => u.active && u.role === 'super_admin' && u.agencyId === p.agencyId).map((u) => u.id);
    notify(db, approvers, { type: 'project', title: 'Project awaiting approval', body: `${p.productName} is ready for activation review.`, link: `#/projects/${p.id}`, dedupeKey: `proj-approve:${p.id}:${p.updatedAt}` });
  });
}

export function approveProject(actorId: ID, projectId: ID, approve: boolean, note = ''): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, approve ? 'approve' : 'reject', 'projects');
    const p = projectOf(db, projectId);
    req(p.status === 'Pending Approval', 'Only projects pending approval can be approved or returned.');
    if (approve) {
      const issues = projectActivationIssues(db, p);
      req(!issues.length, issues.join(' '));
      req(p.submittedBy !== actorId || a.role === 'super_admin', 'You cannot approve a project you submitted.');
      p.status = 'Active';
      p.approvedBy = actorId;
      p.approvedAt = nowISO();
      const draft = db.sowVersions.find((s) => s.projectId === p.id && s.status === 'Draft');
      if (draft) approveSowInDb(db, actorId, draft);
      log(db, actorId, 'Activated project', 'project', p.id, p.id, note);
      notify(db, [p.team.accountManagerId, p.team.projectManagerId, ...leadsOf(p), ...p.team.memberIds], { type: 'project', title: 'New project assignment', body: `${p.productName} is now active and you are on the team.`, link: `#/projects/${p.id}`, dedupeKey: `proj-active:${p.id}` });
    } else {
      req(note.trim(), 'Give a reason for returning the project.', 'note');
      p.status = 'Draft';
      log(db, actorId, 'Returned project to draft', 'project', p.id, p.id, note);
      notify(db, [p.submittedBy], { type: 'project', title: 'Project returned', body: `${p.productName}: ${note}`, link: `#/projects/${p.id}`, dedupeKey: `proj-return:${p.id}:${nowISO()}` });
    }
    touch(p, actorId);
  });
}

export function updateProject(actorId: ID, projectId: ID, patch: Partial<Project> & { companyName?: string }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const p = projectOf(db, projectId);
    assertEditableProject(db, a, p);
    if (patch.commercial) {
      if (!can(a, 'edit', 'commercial')) deny('Commercial information is restricted.');
    }
    const merged = { ...p, ...patch } as Project;
    validateBasic(db, { ...merged, companyName: patch.companyName || db.companies.find((c) => c.id === p.companyId)?.name || '' } as BasicInfo, p.id, a.agencyId);
    if (patch.companyName) merged.companyId = companyFor(db, actorId, patch.companyName, merged, a.agencyId);
    delete (merged as Partial<Project & { companyName: string }>).companyName;
    if (merged.status === 'Active') req(!projectActivationIssues(db, merged).length, 'This change would leave an active project without mandatory information.');
    Object.assign(p, merged, { status: p.status });
    touch(p, actorId);
    log(db, actorId, 'Updated project', 'project', p.id, p.id, Object.keys(patch).join(', '));
  });
}

export function setProjectStatus(actorId: ID, projectId: ID, status: 'On Hold' | 'Inactive' | 'Archived' | 'Active', reason: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const p = projectOf(db, projectId);
    if (status === 'Archived') assertCan(a, 'archive', 'projects');
    else assertEditableProject(db, a, p);
    req(reason.trim(), 'A reason is required for status changes.', 'reason');
    if (status === 'Active') {
      req(p.status === 'On Hold' || p.status === 'Inactive', 'Use the approval workflow to activate a draft project.');
      req(p.approvedAt, 'This project has never been approved; submit it for approval.');
      req(!projectActivationIssues(db, p).length, 'Mandatory onboarding information is missing.');
    }
    const prev = p.status;
    p.status = status;
    touch(p, actorId);
    log(db, actorId, `Changed project status ${prev} → ${status}`, 'project', p.id, p.id, reason);
  });
}

// ---------------- Scope of Work ----------------
export function saveSowDraft(actorId: ID, projectId: ID, deliverables: SowDeliverable[], changeNote: string, effectiveFrom: Month): SowVersion {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'edit', 'sow');
    const p = projectOf(db, projectId);
    if (a.role === 'account_manager') assertManage(db, a, p);
    const ds = deliverables.filter((d) => d.name.trim());
    req(ds.length, 'Add at least one deliverable.', 'deliverables');
    validateDeliverables(ds);
    req(/^\d{4}-\d{2}$/.test(effectiveFrom), 'Choose the month this version takes effect.', 'effectiveFrom');
    const hasApproved = db.sowVersions.some((s) => s.projectId === projectId && s.status === 'Approved');
    if (hasApproved) req(changeNote.trim(), 'Describe what changed in this SOW version.', 'changeNote');
    const s = upsertDraftSow(db, actorId, p, ds, changeNote, effectiveFrom);
    log(db, actorId, `Saved SOW v${s.version} draft`, 'sow', s.id, p.id, changeNote);
    return s;
  });
}

function approveSowInDb(db: DB, actorId: ID, s: SowVersion) {
  for (const o of db.sowVersions.filter((x) => x.projectId === s.projectId && x.status === 'Approved')) {
    o.status = 'Superseded';
    touch(o, actorId);
  }
  s.status = 'Approved';
  s.approvedBy = actorId;
  s.approvedAt = nowISO();
  touch(s, actorId);
  log(db, actorId, `Approved SOW v${s.version}`, 'sow', s.id, s.projectId, s.changeNote);
}

export function approveSow(actorId: ID, sowId: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const s = db.sowVersions.find((x) => x.id === sowId) || fail('SOW version not found.');
    const p = projectOf(db, s.projectId);
    const allowed = can(a, 'approve', 'sow');
    if (!allowed) deny('SOW changes require an authorized Super Admin or project manager.');
    req(s.status === 'Draft', 'Only draft versions can be approved.');
    req(s.deliverables.length, 'SOW has no deliverables.');
    approveSowInDb(db, actorId, s);
    notify(db, [p.team.accountManagerId], { type: 'sow', title: 'SOW version approved', body: `${p.productName} SOW v${s.version} is effective from ${fmtMonth(s.effectiveFrom)}.`, link: `#/projects/${p.id}/sow`, dedupeKey: `sow-approved:${s.id}` });
  });
}

export function discardSowDraft(actorId: ID, sowId: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'edit', 'sow');
    const s = db.sowVersions.find((x) => x.id === sowId) || fail('SOW version not found.');
    req(s.status === 'Draft', 'Only drafts can be discarded.');
    const p = projectOf(db, s.projectId);
    req(p.status !== 'Draft' || db.sowVersions.some((x) => x.projectId === p.id && x.id !== s.id), 'The onboarding SOW cannot be discarded; edit it instead.');
    db.sowVersions = db.sowVersions.filter((x) => x.id !== sowId);
    log(db, actorId, `Discarded SOW v${s.version} draft`, 'sow', s.id, s.projectId);
  });
}

export function sowForMonth(db: DB, projectId: ID, month: Month): SowVersion | undefined {
  return db.sowVersions
    .filter((s) => s.projectId === projectId && s.status !== 'Draft' && s.effectiveFrom <= month)
    .sort((a, b) => b.version - a.version)[0] ||
    db.sowVersions.filter((s) => s.projectId === projectId && s.status === 'Approved').sort((a, b) => b.version - a.version)[0];
}

// ---------------- Monthly deployment ----------------
export function generateDeploymentDraft(actorId: ID | null, projectId: ID, month: Month, system = false): MonthlyDeployment {
  return transact((db) => generateDeploymentInDb(db, actorId, projectId, month, system));
}

function generateDeploymentInDb(db: DB, actorId: ID | null, projectId: ID, month: Month, system: boolean): MonthlyDeployment {
  const p = projectOf(db, projectId);
  if (!system) {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'deployment');
    assertManage(db, a, p);
  }
  req(p.status === 'Active', 'Monthly deployments can only be created for active projects.');
  req(/^\d{4}-\d{2}$/.test(month), 'Select a valid month.');
  req(!db.deployments.some((d) => d.projectId === projectId && d.month === month), `A deployment for ${fmtMonth(month)} already exists for ${p.productName}.`);
  const sow = sowForMonth(db, projectId, month);
  req(sow, 'No approved Scope of Work exists for this project. Approve a SOW first.');
  const dep = stamp<MonthlyDeployment>({ projectId, month, sowVersionId: sow!.id, status: 'Draft', deployedBy: null, deployedAt: null, notes: '' }, actorId, 'dep');
  db.deployments.push(dep);
  for (const d of sow!.deliverables) {
    // Quarterly and one-time deliverables are only due in some months (see core/sowPlan.ts).
    const qty = qtyForMonth(d, sow!.effectiveFrom, month);
    if (qty <= 0) continue;
    const lead = teamLeadFieldFor(d.team);
    db.deliverables.push(stamp<MonthlyDeliverable>({
      deploymentId: dep.id, projectId, month, kind: 'SOW', sowDeliverableId: d.id, name: d.name, team: d.team, ownership: d.ownership,
      evidence: d.evidence, completionCriteria: d.completionCriteria, contractedQty: qty, plannedQty: qty, varianceReason: '',
      varianceApprovedBy: null, dueDate: monthEnd(month), teamLeadId: lead && lead !== 'accountManagerId' ? (p.team[lead] as ID | null) : p.team.accountManagerId,
    }, actorId, 'md'));
  }
  log(db, actorId, `Generated ${fmtMonth(month)} deployment draft`, 'deployment', dep.id, projectId, `SOW v${sow!.version}`);
  if (system) notify(db, [p.team.accountManagerId], { type: 'deployment', title: 'Monthly deployment due', body: `${p.productName}: ${fmtMonth(month)} draft is ready for review.`, link: `#/deployment?project=${p.id}&month=${month}`, dedupeKey: `deploy-due:${p.id}:${month}` });
  return dep;
}

export function updateMonthlyDeliverable(actorId: ID, id: ID, patch: { plannedQty?: number; varianceReason?: string; dueDate?: ISODate; teamLeadId?: ID | null }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const d = db.deliverables.find((x) => x.id === id) || fail('Deliverable not found.');
    const p = projectOf(db, d.projectId);
    const dep = db.deployments.find((x) => x.id === d.deploymentId)!;
    req(dep.status !== 'Closed', 'This month is closed. Reopen it before making changes.');
    if (patch.teamLeadId !== undefined && Object.keys(patch).length === 1) {
      assignLeadInDb(db, a, p, d, d.name, patch.teamLeadId);
      return;
    }
    assertManage(db, a, p);
    if (patch.plannedQty !== undefined) {
      const q = nonNegInt(patch.plannedQty, 'Planned quantity', 'plannedQty');
      const allocated = deliverableStats(db, d).allocated;
      req(q >= allocated, `Planned quantity cannot be lower than the ${allocated} already allocated to tasks.`, 'plannedQty');
      d.plannedQty = q;
    }
    if (patch.varianceReason !== undefined) d.varianceReason = patch.varianceReason.trim();
    if (patch.dueDate) d.dueDate = patch.dueDate;
    if (d.kind === 'SOW' && d.plannedQty !== d.contractedQty) {
      req(d.varianceReason, `Give a reason for changing "${d.name}" from the contracted ${d.contractedQty}.`, 'varianceReason');
      d.varianceApprovedBy = null;
    } else {
      d.varianceApprovedBy = null;
    }
    if (patch.teamLeadId !== undefined) d.teamLeadId = patch.teamLeadId;
    touch(d, actorId);
    log(db, actorId, 'Updated monthly deliverable', 'deliverable', d.id, p.id, `${d.name}: planned ${d.plannedQty}${d.varianceReason ? ' — ' + d.varianceReason : ''}`);
  });
}

export function approveVariance(actorId: ID, id: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    if (!can(a, 'approve', 'deployment')) deny('Only an authorized Super Admin can approve scope variances.');
    const d = db.deliverables.find((x) => x.id === id) || fail('Deliverable not found.');
    d.varianceApprovedBy = actorId;
    touch(d, actorId);
    log(db, actorId, 'Approved scope variance', 'deliverable', d.id, d.projectId, `${d.name}: ${d.contractedQty} → ${d.plannedQty}`);
  });
}

function assignLeadInDb(db: DB, a: User, p: Project, target: { id: ID; teamLeadId: ID | null; updatedAt: string; updatedBy: ID | null }, name: string, leadId: ID | null) {
  if (!(canManageProject(a, p) || a.role === 'project_manager')) deny('Only the Account Manager or Project Manager can assign deliverables to Team Leaders.');
  if (leadId) {
    const lead = db.users.find((u) => u.id === leadId);
    req(lead && lead.active && (ROLE_GROUP[lead.role] === 'lead' || lead.role === 'account_manager'), 'Choose an active Team Leader.');
  }
  target.teamLeadId = leadId;
  touch(target, a.id);
  log(db, a.id, 'Assigned deliverable to Team Leader', 'deliverable', target.id, p.id, `${name} → ${leadId ? db.users.find((u) => u.id === leadId)!.name : 'unassigned'}`);
  notify(db, [leadId], { type: 'task', title: 'Deliverable assigned to you', body: `${p.productName}: ${name} — distribute it among your team.`, link: `#/projects/${p.id}/deployment`, dedupeKey: `deliv-lead:${target.id}:${leadId}` });
}

export function assignBacklogLead(actorId: ID, backlogId: ID, leadId: ID | null): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const b = db.backlog.find((x) => x.id === backlogId) || fail('Backlog item not found.');
    assignLeadInDb(db, a, projectOf(db, b.projectId), b, b.deliverableName, leadId);
  });
}

export function addAdhocDeliverable(actorId: ID, deploymentId: ID, input: { name: string; plannedQty: number; team: TeamKey; ownership: Ownership; evidence: EvidenceRequirement; dueDate: ISODate; reason: string }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const dep = db.deployments.find((x) => x.id === deploymentId) || fail('Deployment not found.');
    const p = projectOf(db, dep.projectId);
    assertManage(db, a, p);
    req(dep.status !== 'Closed', 'This month is closed.');
    req(input.name?.trim(), 'Deliverable name is required.', 'name');
    const q = nonNegInt(input.plannedQty, 'Quantity', 'plannedQty', false);
    req(input.reason?.trim(), 'Explain why this ad hoc work was requested.', 'reason');
    req(!db.deliverables.some((d) => d.deploymentId === dep.id && d.kind === 'AdHoc' && d.name.toLowerCase() === input.name.trim().toLowerCase()), 'This ad hoc deliverable already exists for the month.', 'name');
    const lead = teamLeadFieldFor(input.team);
    db.deliverables.push(stamp<MonthlyDeliverable>({
      deploymentId: dep.id, projectId: p.id, month: dep.month, kind: 'AdHoc', sowDeliverableId: null, name: input.name.trim(), team: input.team,
      ownership: input.ownership, evidence: input.evidence, completionCriteria: '', contractedQty: 0, plannedQty: q, varianceReason: input.reason.trim(),
      varianceApprovedBy: null, dueDate: input.dueDate || monthEnd(dep.month), teamLeadId: lead && lead !== 'accountManagerId' ? (p.team[lead] as ID | null) : p.team.accountManagerId,
    }, actorId, 'md'));
    log(db, actorId, 'Added ad hoc deliverable', 'deployment', dep.id, p.id, `${input.name} ×${q}`);
  });
}

export function removeAdhocDeliverable(actorId: ID, id: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const d = db.deliverables.find((x) => x.id === id) || fail('Deliverable not found.');
    assertManage(db, a, projectOf(db, d.projectId));
    req(d.kind === 'AdHoc', 'Contracted SOW deliverables cannot be removed; set the planned quantity with a reason instead.');
    req(!tasksForSource(db, 'deliverable', d.id).length, 'This deliverable already has tasks. Cancel the tasks first.');
    db.deliverables = db.deliverables.filter((x) => x.id !== id);
    log(db, actorId, 'Removed ad hoc deliverable', 'deliverable', id, d.projectId, d.name);
  });
}

export function deployMonth(actorId: ID, deploymentId: ID, notes = ''): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const dep = db.deployments.find((x) => x.id === deploymentId) || fail('Deployment not found.');
    const p = projectOf(db, dep.projectId);
    assertManage(db, a, p);
    req(dep.status === 'Draft', 'This month has already been deployed.');
    const ds = db.deliverables.filter((d) => d.deploymentId === dep.id);
    req(ds.length, 'Nothing to deploy.');
    for (const d of ds) if (d.kind === 'SOW' && d.plannedQty !== d.contractedQty) req(d.varianceReason, `"${d.name}" differs from the contract and needs a reason.`);
    dep.status = 'Deployed';
    dep.deployedBy = actorId;
    dep.deployedAt = nowISO();
    dep.notes = notes;
    touch(dep, actorId);
    log(db, actorId, `Deployed ${fmtMonth(dep.month)}`, 'deployment', dep.id, p.id, `${ds.length} deliverables`);
    for (const d of ds) {
      notify(db, [d.teamLeadId], { type: 'task', title: 'Monthly deliverables deployed', body: `${p.productName} · ${fmtMonth(dep.month)}: ${d.name} ×${d.plannedQty}`, link: `#/projects/${p.id}/deployment`, dedupeKey: `deployed:${d.id}` });
    }
  });
}

// ---------------- Tasks ----------------
export interface TaskInput {
  projectId: ID;
  sourceKind: 'deliverable' | 'backlog' | 'standalone';
  sourceId: ID | null;
  title: string;
  description: string;
  assigneeId: ID | null;
  startDate: ISODate;
  dueDate: ISODate;
  priority: Priority;
  quantity: number;
  dependencyNA: boolean;
  dependencyIds: ID[];
  team?: TeamKey;
  deliverableType?: string;
  evidenceRequirement?: EvidenceRequirement;
}

function canPlanTasks(db: DB, a: User, p: Project, leadId: ID | null): boolean {
  if (!a.agencyId || p.agencyId !== a.agencyId || !can(a, 'create', 'tasks')) return false;
  if (a.role === 'super_admin' || a.role === 'project_manager') return true;
  if (a.role === 'account_manager') return p.team.accountManagerId === a.id;
  if (ROLE_GROUP[a.role] === 'lead') return leadId === a.id || isProjectMember(a, p);
  return false;
}

export function createTask(actorId: ID, input: TaskInput): Task {
  return transact((db) => createTaskInDb(db, actorId, input));
}

export function createTasksBulk(actorId: ID, inputs: TaskInput[]): Task[] {
  return transact((db) => {
    req(inputs.length, 'Add at least one allocation.');
    return inputs.map((i) => createTaskInDb(db, actorId, i));
  });
}

function createTaskInDb(db: DB, actorId: ID, input: TaskInput): Task {
  const a = actorOf(db, actorId);
  const p = projectOf(db, input.projectId);
  req(p.status === 'Active', 'Tasks can only be created on active projects.');
  let month = currentMonth();
  let deliverableType = input.deliverableType || 'General';
  let team: TeamKey = input.team || 'SEO';
  let evidence: EvidenceRequirement = input.evidenceRequirement || 'Any';
  let leadId: ID | null = null;
  const qty = nonNegInt(input.quantity, 'Quantity', 'quantity', false);
  if (input.sourceKind === 'deliverable') {
    const d = db.deliverables.find((x) => x.id === input.sourceId) || fail('Select the monthly deliverable this task delivers.', 'sourceId');
    const dep = db.deployments.find((x) => x.id === d.deploymentId)!;
    req(dep.status === 'Deployed', dep.status === 'Draft' ? 'Deploy the month before allocating tasks.' : 'This month is closed; allocate against the backlog instead.', 'sourceId');
    const s = deliverableStats(db, d);
    req(qty <= s.unallocated, `Only ${s.unallocated} of ${d.plannedQty} "${d.name}" remain unallocated. Duplicate allocation is not allowed.`, 'quantity');
    month = d.month;
    deliverableType = d.name;
    team = d.team;
    evidence = d.evidence;
    leadId = d.teamLeadId;
  } else if (input.sourceKind === 'backlog') {
    const b = db.backlog.find((x) => x.id === input.sourceId) || fail('Backlog item not found.', 'sourceId');
    req(b.status !== 'Cancelled' && b.status !== 'Cleared', 'This backlog item is closed.');
    const s = backlogStats(db, b);
    req(qty <= s.unallocated, `Only ${s.unallocated} of this backlog remain unallocated.`, 'quantity');
    month = b.carriedToMonth;
    deliverableType = b.deliverableName;
    team = b.team;
    evidence = b.evidence;
    leadId = b.teamLeadId;
  }
  if (!canPlanTasks(db, a, p, leadId)) deny('You cannot create tasks for this project.');
  req(input.title?.trim(), 'Task title is required.', 'title');
  req(input.assigneeId, 'Every task needs an owner. Choose an assignee.', 'assigneeId');
  const assignee = db.users.find((u) => u.id === input.assigneeId);
  req(assignee && assignee.active && !isClient(assignee) && assignee.agencyId === p.agencyId, 'The assignee must be an active user in this agency workspace.', 'assigneeId');
  req(input.dueDate, 'Every task needs a due date.', 'dueDate');
  req(input.startDate, 'Start date is required.', 'startDate');
  req(input.dueDate >= input.startDate, 'Due date cannot be before the start date.', 'dueDate');
  req(input.dependencyNA || input.dependencyIds.length > 0, 'Link a dependency or tick "No dependency (N/A)".', 'dependencyIds');
  for (const depId of input.dependencyIds) req(db.dependencies.some((d) => d.id === depId && d.projectId === p.id), 'Dependencies must belong to the same project.', 'dependencyIds');
  const t = stamp<Task>({
    code: nextCode(db, 'task', 'GT-'), projectId: p.id, month, source: { kind: input.sourceKind, id: input.sourceId }, deliverableType,
    title: input.title.trim(), description: input.description || '', team, assigneeId: input.assigneeId, assigneeEmployeeId: assignee!.employeeId || null, assignedById: actorId,
    startDate: input.startDate, dueDate: input.dueDate, priority: input.priority || 'Medium', status: 'Assigned', quantity: qty,
    evidenceRequirement: evidence, dependencyNA: input.dependencyNA && !input.dependencyIds.length, dependencyIds: input.dependencyIds,
    evidence: [], comments: [], history: [{ at: nowISO(), userId: actorId, text: `Created and assigned to ${assignee!.name} (qty ${qty})` }],
    submittedAt: null, approvedAt: null, approvedById: null, reworkCount: 0,
  }, actorId, 'tsk');
  db.tasks.push(t);
  for (const depId of input.dependencyIds) {
    const dd = db.dependencies.find((d) => d.id === depId)!;
    if (!dd.taskIds.includes(t.id)) dd.taskIds.push(t.id);
  }
  if (input.sourceKind === 'backlog') {
    const b = db.backlog.find((x) => x.id === input.sourceId)!;
    if (b.status === 'Open') b.status = 'In Progress';
  }
  log(db, actorId, 'Created task', 'task', t.id, p.id, `${t.code} ${t.title} → ${assignee!.name}`);
  notify(db, [t.assigneeId], { type: 'task', title: 'New task assigned', body: `${t.code} · ${t.title} (${p.productName}), due ${t.dueDate}`, link: `#/tasks/${t.id}`, dedupeKey: `task-assigned:${t.id}:${t.assigneeId}` });
  return t;
}

function taskOf(db: DB, id: ID): Task {
  return db.tasks.find((x) => x.id === id) || fail('Task not found.', undefined, 'not_found');
}

function canManageTask(db: DB, a: User, t: Task): boolean {
  const p = projectOf(db, t.projectId);
  if (!a.agencyId || p.agencyId !== a.agencyId || !can(a, 'edit', 'tasks')) return false;
  if (a.role === 'super_admin' || a.role === 'project_manager') return true;
  if (a.role === 'account_manager') return p.team.accountManagerId === a.id;
  if (ROLE_GROUP[a.role] === 'lead') return isProjectMember(a, p) || t.assignedById === a.id;
  return false;
}

export function updateTask(actorId: ID, id: ID, patch: Partial<Pick<Task, 'title' | 'description' | 'assigneeId' | 'startDate' | 'dueDate' | 'priority' | 'quantity' | 'dependencyIds' | 'dependencyNA'>>): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, id);
    if (!canManageTask(db, a, t)) deny('Only the task planner (Team Leader / Account Manager) can edit this task.');
    req(isOpenTask(t), 'Completed or cancelled tasks cannot be edited.');
    const changes: string[] = [];
    if (patch.title !== undefined) { req(patch.title.trim(), 'Title is required.', 'title'); t.title = patch.title.trim(); }
    if (patch.description !== undefined) t.description = patch.description;
    if (patch.priority && patch.priority !== t.priority) { changes.push(`priority ${t.priority} → ${patch.priority}`); t.priority = patch.priority; }
    if (patch.startDate) t.startDate = patch.startDate;
    if (patch.dueDate && patch.dueDate !== t.dueDate) { changes.push(`due ${t.dueDate} → ${patch.dueDate}`); t.dueDate = patch.dueDate; }
    req(t.dueDate >= t.startDate, 'Due date cannot be before the start date.', 'dueDate');
    if (patch.quantity !== undefined && patch.quantity !== t.quantity) {
      const q = nonNegInt(patch.quantity, 'Quantity', 'quantity', false);
      if (t.source.kind !== 'standalone' && t.source.id) {
        const avail = t.source.kind === 'deliverable' ? deliverableStats(db, db.deliverables.find((d) => d.id === t.source.id)!).unallocated : backlogStats(db, db.backlog.find((b) => b.id === t.source.id)!).unallocated;
        req(q - t.quantity <= avail, `Only ${avail} more can be allocated.`, 'quantity');
      }
      changes.push(`qty ${t.quantity} → ${q}`);
      t.quantity = q;
    }
    if (patch.assigneeId && patch.assigneeId !== t.assigneeId) {
      const u = db.users.find((x) => x.id === patch.assigneeId);
      req(u && u.active && !isClient(u) && u.agencyId === projectOf(db, t.projectId).agencyId, 'Choose an active user in this agency workspace.', 'assigneeId');
      changes.push(`reassigned to ${u!.name}`);
      t.assigneeId = patch.assigneeId;
      t.assigneeEmployeeId = u!.employeeId || null;
      if (t.status === 'Not Assigned') t.status = 'Assigned';
      notify(db, [u!.id], { type: 'task', title: 'New task assigned', body: `${t.code} · ${t.title}`, link: `#/tasks/${t.id}`, dedupeKey: `task-assigned:${t.id}:${u!.id}` });
    }
    if (patch.dependencyIds !== undefined || patch.dependencyNA !== undefined) {
      const ids = patch.dependencyIds ?? t.dependencyIds;
      const na = patch.dependencyNA ?? t.dependencyNA;
      req(na || ids.length, 'Link a dependency or tick "No dependency (N/A)".', 'dependencyIds');
      for (const d of db.dependencies) {
        if (d.projectId !== t.projectId) continue;
        const has = d.taskIds.includes(t.id);
        if (ids.includes(d.id) && !has) d.taskIds.push(t.id);
        if (!ids.includes(d.id) && has) d.taskIds = d.taskIds.filter((x) => x !== t.id);
      }
      t.dependencyIds = ids;
      t.dependencyNA = na && !ids.length;
      changes.push('dependencies updated');
    }
    t.history.push({ at: nowISO(), userId: actorId, text: `Edited${changes.length ? ': ' + changes.join(', ') : ''}` });
    touch(t, actorId);
    log(db, actorId, 'Updated task', 'task', t.id, t.projectId, `${t.code} ${changes.join(', ')}`);
  });
}

const EXEC_TRANSITIONS: Partial<Record<TaskStatus, TaskStatus[]>> = {
  Assigned: ['In Progress', 'Blocked', 'On Hold'],
  'In Progress': ['Blocked', 'On Hold'],
  'On Hold': ['In Progress'],
  Blocked: ['In Progress'],
  'Rework Required': ['In Progress'],
};
const LEAD_TRANSITIONS: Partial<Record<TaskStatus, TaskStatus[]>> = {
  'Not Assigned': ['Assigned'],
  Assigned: ['In Progress', 'Blocked', 'On Hold'],
  'In Progress': ['Assigned', 'Blocked', 'On Hold'],
  'On Hold': ['In Progress', 'Assigned'],
  Blocked: ['In Progress', 'Assigned'],
  'Rework Required': ['In Progress'],
  'QA Approved': ['Completed'],
};

export function allowedTransitions(db: DB, a: User, t: Task): TaskStatus[] {
  const own = t.assigneeId === a.id;
  const lead = canManageTask(db, a, t);
  const set = new Set<TaskStatus>();
  if (own) (EXEC_TRANSITIONS[t.status] || []).forEach((s) => set.add(s));
  if (lead) (LEAD_TRANSITIONS[t.status] || []).forEach((s) => set.add(s));
  return Array.from(set);
}

export function changeTaskStatus(actorId: ID, id: ID, status: TaskStatus, note = ''): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, id);
    if (status === 'Submitted for QA') fail('Use "Submit for QA" so evidence can be checked.');
    if (status === 'QA Approved' || status === 'Rework Required') fail('QA outcomes can only be recorded from the QA review screen.');
    if (status === 'Cancelled') fail('Use "Cancel task" and give a reason.');
    const allowed = allowedTransitions(db, a, t);
    req(allowed.includes(status), `You cannot move ${t.code} from "${t.status}" to "${status}".`);
    if (status === 'Blocked') req(note.trim() || t.dependencyIds.length, 'Explain what is blocking this task or link a dependency.', 'note');
    const prev = t.status;
    t.status = status;
    t.history.push({ at: nowISO(), userId: actorId, text: `Status ${prev} → ${status}${note ? ': ' + note : ''}` });
    touch(t, actorId);
    log(db, actorId, `Task ${prev} → ${status}`, 'task', t.id, t.projectId, `${t.code}${note ? ' — ' + note : ''}`);
  });
}

export function cancelTask(actorId: ID, id: ID, reason: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, id);
    if (!canManageTask(db, a, t)) deny('Only Team Leaders, Project Managers or the Account Manager can cancel tasks.');
    req(isOpenTask(t), 'This task is already closed.');
    req(reason.trim(), 'A cancellation reason is required.', 'reason');
    const prev = t.status;
    t.status = 'Cancelled';
    t.history.push({ at: nowISO(), userId: actorId, text: `Cancelled (was ${prev}): ${reason}` });
    touch(t, actorId);
    log(db, actorId, 'Cancelled task', 'task', t.id, t.projectId, `${t.code} — ${reason}`);
  });
}

const ALLOWED_MIME = [
  'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
];
export const ALLOWED_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'png', 'jpg', 'jpeg', 'webp', 'gif'];

export function validateFile(db: DB, name: string, size: number, mime: string): void {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  req(ALLOWED_EXT.includes(ext) && (!mime || ALLOWED_MIME.includes(mime) || mime === 'application/octet-stream'), `"${name}" is not an allowed file type. Allowed: ${ALLOWED_EXT.join(', ')}.`, 'file');
  req(size > 0, `"${name}" is empty.`, 'file');
  req(size <= db.settings.maxUploadMB * 1024 * 1024, `"${name}" is larger than ${db.settings.maxUploadMB} MB.`, 'file');
}

export function addEvidence(actorId: ID, taskId: ID, ev: Omit<Evidence, 'id' | 'addedBy' | 'addedAt'> & { id?: ID }): Evidence {
  return transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, taskId);
    req(t.assigneeId === actorId || canManageTask(db, a, t), 'Only the assignee or task planner can add evidence.');
    req(['Assigned', 'In Progress', 'Rework Required', 'Blocked', 'On Hold'].includes(t.status), `Evidence cannot be changed while the task is "${t.status}".`);
    if (ev.kind === 'file') validateFile(db, ev.fileName, ev.fileSize, ev.mime);
    else {
      req(isValidUrl(ev.url), 'Enter a valid URL starting with http:// or https://', 'url');
      req(!t.evidence.some((e) => e.url && e.url === ev.url.trim()), 'This URL is already attached.', 'url');
      const dupe = db.tasks.find((x) => x.id !== t.id && x.status !== 'Cancelled' && x.evidence.some((e) => e.url && e.url === ev.url.trim()));
      req(!dupe, `This URL is already evidence on ${dupe?.code}. The same completed work cannot be counted twice.`, 'url');
    }
    const e: Evidence = { ...ev, url: ev.url?.trim() || '', label: ev.label?.trim() || ev.fileName || ev.url, id: ev.id || uid('ev'), addedBy: actorId, addedAt: nowISO() };
    t.evidence.push(e);
    t.history.push({ at: nowISO(), userId: actorId, text: `Added evidence: ${e.label}` });
    touch(t, actorId);
    log(db, actorId, 'Added evidence', 'task', t.id, t.projectId, `${t.code}: ${e.label}`);
    return e;
  });
}

export function removeEvidence(actorId: ID, taskId: ID, evidenceId: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, taskId);
    req(t.assigneeId === actorId || canManageTask(db, a, t), 'Only the assignee or task planner can remove evidence.');
    req(!['Submitted for QA', 'QA Approved', 'Completed', 'Cancelled'].includes(t.status), 'Evidence is locked once submitted or approved.');
    const e = t.evidence.find((x) => x.id === evidenceId) || fail('Evidence not found.');
    t.evidence = t.evidence.filter((x) => x.id !== evidenceId);
    t.history.push({ at: nowISO(), userId: actorId, text: `Removed evidence: ${e.label}` });
    touch(t, actorId);
  });
}

export function submitForQA(actorId: ID, taskId: ID, note = ''): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, taskId);
    req(t.assigneeId === actorId || canManageTask(db, a, t), 'Only the assignee can submit this task for QA.');
    req(['Assigned', 'In Progress', 'Rework Required'].includes(t.status), `A task that is "${t.status}" cannot be submitted for QA.`);
    const ev = evidenceSatisfied(t);
    if (!ev.ok) {
      notify(db, [t.assigneeId], { type: 'evidence', title: 'Missing supporting evidence', body: `${t.code}: ${ev.message}`, link: `#/tasks/${t.id}`, dedupeKey: `missing-evidence:${t.id}:${t.reworkCount}` });
      fail(ev.message, 'evidence');
    }
    t.status = 'Submitted for QA';
    t.submittedAt = nowISO();
    t.history.push({ at: nowISO(), userId: actorId, text: `Submitted for QA${t.reworkCount ? ` (resubmission #${t.reworkCount})` : ''}${note ? ': ' + note : ''}` });
    if (note) t.comments.push({ id: uid('cm'), userId: actorId, at: nowISO(), text: note, internal: true });
    touch(t, actorId);
    log(db, actorId, 'Submitted for QA', 'task', t.id, t.projectId, t.code);
    notify(db, qaUsers(db), { type: 'qa', title: 'Task awaiting QA', body: `${t.code} · ${t.title}`, link: `#/qa?task=${t.id}`, dedupeKey: `qa-pending:${t.id}:${t.reworkCount}` });
  });
}

export function reviewTask(actorId: ID, taskId: ID, decision: 'Approved' | 'Rejected' | 'Rework Required', comments: string, criteriaMet: boolean, exceptionReason = ''): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, decision === 'Approved' ? 'approve' : 'reject', 'qa');
    const t = taskOf(db, taskId);
    req(t.status === 'Submitted for QA', 'Only tasks submitted for QA can be reviewed.');
    if (t.assigneeId === actorId) {
      req(db.settings.allowSelfApproval, 'You cannot review your own work. Another QA reviewer must review it.');
      req(exceptionReason.trim().length >= 10, 'Self-review is only allowed under the documented exception; record the reason.', 'exceptionReason');
    }
    if (decision === 'Approved') req(criteriaMet, 'Confirm the completion criteria are met before approving.', 'criteriaMet');
    else req(comments.trim(), 'Give the reason so the assignee knows what to correct.', 'comments');
    // Double-count guard: a deliverable can never have more approved than planned.
    if (decision === 'Approved' && t.source.kind === 'deliverable' && t.source.id) {
      const d = db.deliverables.find((x) => x.id === t.source.id)!;
      const s = deliverableStats(db, d);
      req(s.approved + t.quantity <= d.plannedQty, `Approving would exceed the planned ${d.plannedQty} for "${d.name}".`);
    }
    const round = db.qaReviews.filter((r) => r.taskId === t.id).length + 1;
    db.qaReviews.push(stamp({ taskId: t.id, projectId: t.projectId, reviewerId: actorId, decision, comments: comments.trim(), criteriaMet, submittedAt: t.submittedAt || nowISO(), reviewedAt: nowISO(), round, selfApprovalException: t.assigneeId === actorId ? exceptionReason : '' }, actorId, 'qa'));
    if (decision === 'Approved') {
      t.status = 'QA Approved';
      t.approvedAt = nowISO();
      t.approvedById = actorId;
      if (t.source.kind === 'backlog' && t.source.id) {
        const b = db.backlog.find((x) => x.id === t.source.id)!;
        if (backlogRemaining(db, b) <= 0) b.status = 'Cleared';
      }
    } else {
      t.status = 'Rework Required';
      t.reworkCount += 1;
    }
    t.history.push({ at: nowISO(), userId: actorId, text: `QA ${decision}${comments ? ': ' + comments : ''}` });
    if (comments) t.comments.push({ id: uid('cm'), userId: actorId, at: nowISO(), text: `QA ${decision}: ${comments}`, internal: true });
    touch(t, actorId);
    const p = projectOf(db, t.projectId);
    log(db, actorId, `QA ${decision}`, 'task', t.id, t.projectId, `${t.code}${comments ? ' — ' + comments : ''}`);
    notify(db, [t.assigneeId, t.assignedById], {
      type: 'qa', title: decision === 'Approved' ? 'QA approved' : 'QA returned for rework',
      body: `${t.code} · ${t.title} (${p.productName})${decision !== 'Approved' ? ': ' + comments : ''}`, link: `#/tasks/${t.id}`, dedupeKey: `qa-result:${t.id}:${round}`,
    });
  });
}

// ---------------- AI QA Gate ----------------
/** Record an AI QA Gate run (advisory). The human decision is still recorded by reviewTask. */
export function recordAiQaCheck(actorId: ID, input: { projectId: ID; taskId: ID | null; score: number; verdict: string; summary: string; issueCount: number; highIssues: number; wordCount: number; model: string; result: string }): AiQaCheck {
  return transact((db) => {
    const a = actorOf(db, actorId);
    if (isClient(a)) deny();
    assertCan(a, 'view', 'qa');
    const p = projectOf(db, input.projectId);
    assertProjectAccess(db, a, p);
    if (input.taskId) req(taskOf(db, input.taskId).projectId === p.id, 'The task does not belong to this project.');
    const rec = stamp<AiQaCheck>({ ...input, userId: actorId, score: Math.max(0, Math.min(100, Math.round(input.score))) }, actorId, 'aiqa');
    (db.aiQaChecks ||= []).unshift(rec);
    if (db.aiQaChecks.length > 300) db.aiQaChecks.length = 300; // keep browser storage small
    const t = input.taskId ? db.tasks.find((x) => x.id === input.taskId) : null;
    log(db, actorId, 'AI QA Gate check', t ? 'task' : 'project', t ? t.id : p.id, p.id, `${t ? t.code + ' · ' : ''}score ${rec.score}/100 (${rec.verdict})`);
    return rec;
  });
}

/** Save a client's brand rules (Account Manager of the project or Super Admin). */
export function saveBrandGuidelines(actorId: ID, projectId: ID, text: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const p = projectOf(db, projectId);
    assertManage(db, a, p);
    req(text.length <= 8000, 'Brand rules are limited to 8,000 characters.', 'brandRules');
    p.brandGuidelines = text.trim();
    touch(p, actorId);
    log(db, actorId, 'Updated brand rules', 'project', p.id, p.id, `${p.brandGuidelines.length} characters`);
  });
}

export function addTaskComment(actorId: ID, taskId: ID, text: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const t = taskOf(db, taskId);
    assertProjectAccess(db, a, projectOf(db, t.projectId));
    req(!isClient(a), 'Clients cannot see internal task discussions.');
    req(text.trim(), 'Comment cannot be empty.', 'text');
    t.comments.push({ id: uid('cm'), userId: actorId, at: nowISO(), text: text.trim(), internal: true });
    touch(t, actorId);
    const mentions = [t.assigneeId, t.assignedById].filter((x) => x && x !== actorId);
    notify(db, mentions, { type: 'comment', title: `New comment on ${t.code}`, body: text.slice(0, 120), link: `#/tasks/${t.id}`, dedupeKey: `cm:${t.id}:${t.comments.length}` });
  });
}

// ---------------- Dependencies ----------------
export interface DependencyInput {
  projectId: ID; taskIds: ID[]; type: Dependency['type']; description: string; responsibleParty: Dependency['responsibleParty'];
  assigneeId: ID | null; assigneeName: string; expectedDate: ISODate; impact: Dependency['impact']; priority: Priority; clientVisible: boolean;
}

export function createDependency(actorId: ID, input: DependencyInput): Dependency {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'dependencies');
    const p = projectOf(db, input.projectId);
    assertProjectAccess(db, a, p);
    req(input.description?.trim(), 'Describe the dependency.', 'description');
    req(input.expectedDate, 'Expected resolution date is required.', 'expectedDate');
    req(input.assigneeId || input.assigneeName?.trim(), 'Name the person responsible for resolving it.', 'assigneeId');
    for (const tid of input.taskIds) req(db.tasks.some((t) => t.id === tid && t.projectId === p.id), 'Linked tasks must belong to the same project.', 'taskIds');
    const d = stamp<Dependency>({
      code: nextCode(db, 'dep', 'DEP-', 100), projectId: p.id, taskIds: input.taskIds, type: input.type, description: input.description.trim(),
      responsibleParty: input.responsibleParty, assigneeId: input.assigneeId, assigneeName: input.assigneeName || (input.assigneeId ? db.users.find((u) => u.id === input.assigneeId)?.name || '' : ''),
      raisedAt: today(), expectedDate: input.expectedDate, resolvedAt: null, impact: input.impact, priority: input.priority, status: 'Open',
      clientVisible: !!input.clientVisible, comments: [], documents: [],
    }, actorId, 'dpn');
    db.dependencies.push(d);
    for (const tid of input.taskIds) {
      const t = db.tasks.find((x) => x.id === tid)!;
      if (!t.dependencyIds.includes(d.id)) t.dependencyIds.push(d.id);
      t.dependencyNA = false;
      t.history.push({ at: nowISO(), userId: actorId, text: `Dependency ${d.code} linked` });
    }
    log(db, actorId, 'Raised dependency', 'dependency', d.id, p.id, `${d.code} ${d.type}: ${d.description}`);
    const targets = [d.assigneeId, p.team.accountManagerId, ...(d.clientVisible && d.responsibleParty === 'Client' ? clientUsers(db, p) : [])];
    notify(db, targets, { type: 'dependency', title: 'New dependency raised', body: `${p.productName}: ${d.description}`, link: isClient(a) ? '#/client/dependencies' : `#/dependencies?id=${d.id}`, dedupeKey: `dep-new:${d.id}` });
    return d;
  });
}

export function updateDependency(actorId: ID, id: ID, patch: Partial<Pick<Dependency, 'status' | 'expectedDate' | 'impact' | 'priority' | 'clientVisible' | 'description' | 'assigneeId' | 'assigneeName'>> & { note?: string }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'edit', 'dependencies');
    const d = db.dependencies.find((x) => x.id === id) || fail('Dependency not found.');
    const p = projectOf(db, d.projectId);
    assertProjectAccess(db, a, p);
    const changes: string[] = [];
    if (patch.status && patch.status !== d.status) {
      if (patch.status === 'Resolved') {
        d.resolvedAt = today();
        for (const t of db.tasks.filter((x) => d.taskIds.includes(x.id) && x.status === 'Blocked')) {
          const stillBlocked = t.dependencyIds.some((did) => did !== d.id && db.dependencies.find((z) => z.id === did)?.status !== 'Resolved');
          if (!stillBlocked) {
            t.status = 'In Progress';
            t.history.push({ at: nowISO(), userId: actorId, text: `Unblocked: ${d.code} resolved` });
          }
        }
      } else if (d.status === 'Resolved') d.resolvedAt = null;
      if (patch.status === 'Escalated') notify(db, [p.team.accountManagerId, p.team.projectManagerId, ...db.users.filter((u) => u.role === 'super_admin' && u.agencyId === p.agencyId).map((u) => u.id)], { type: 'dependency', title: 'Dependency escalated', body: `${d.code} · ${p.productName}: ${d.description}`, link: `#/dependencies?id=${d.id}`, dedupeKey: `dep-esc:${d.id}:${nowISO()}` });
      changes.push(`${d.status} → ${patch.status}`);
      d.status = patch.status;
    }
    if (patch.expectedDate && patch.expectedDate !== d.expectedDate) { changes.push(`expected ${d.expectedDate} → ${patch.expectedDate}`); d.expectedDate = patch.expectedDate; }
    if (patch.impact) d.impact = patch.impact;
    if (patch.priority) d.priority = patch.priority;
    if (patch.description) d.description = patch.description;
    if (patch.assigneeId !== undefined) { d.assigneeId = patch.assigneeId; d.assigneeName = patch.assigneeId ? db.users.find((u) => u.id === patch.assigneeId)?.name || '' : patch.assigneeName || d.assigneeName; }
    if (patch.clientVisible !== undefined && patch.clientVisible !== d.clientVisible) { changes.push(patch.clientVisible ? 'shared with client' : 'hidden from client'); d.clientVisible = patch.clientVisible; }
    if (patch.note?.trim()) d.comments.push({ id: uid('cm'), userId: actorId, at: nowISO(), text: patch.note.trim(), internal: !d.clientVisible });
    touch(d, actorId);
    log(db, actorId, 'Updated dependency', 'dependency', d.id, p.id, `${d.code} ${changes.join(', ')}`);
  });
}

/** Client users can mark a client-visible dependency as done from their portal (agency verifies). */
export function clientRespondDependency(actorId: ID, id: ID, note: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    req(a.role === 'client_admin', 'Only Client Admins can respond to dependencies.');
    const d = db.dependencies.find((x) => x.id === id) || fail('Dependency not found.');
    const p = projectOf(db, d.projectId);
    req(p.companyId === a.companyId && d.clientVisible, 'Dependency not found.');
    req(note.trim(), 'Add a short update for the agency.', 'note');
    d.comments.push({ id: uid('cm'), userId: actorId, at: nowISO(), text: note.trim(), internal: false });
    if (d.status === 'Open') d.status = 'In Progress';
    touch(d, actorId);
    log(db, actorId, 'Client updated dependency', 'dependency', d.id, p.id, note);
    notify(db, [p.team.accountManagerId, d.assigneeId], { type: 'dependency', title: 'Client responded to dependency', body: `${d.code}: ${note.slice(0, 100)}`, link: `#/dependencies?id=${d.id}`, dedupeKey: `dep-client:${d.id}:${d.comments.length}` });
  });
}

// ---------------- Backlog ----------------
export function adjustBacklog(actorId: ID, id: ID, qty: number, reason: string, kind: 'Cancellation' | 'Scope Adjustment'): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    const b = db.backlog.find((x) => x.id === id) || fail('Backlog item not found.');
    const p = projectOf(db, b.projectId);
    if (!(can(a, 'approve', 'backlog') || canManageProject(a, p))) deny('Backlog cancellations need Account Manager or Management approval.');
    req(reason.trim().length >= 5, 'An approval reason is required for backlog adjustments.', 'reason');
    const remaining = backlogRemaining(db, b);
    const allocatedOpen = sum(tasksForSource(db, 'backlog', b.id).filter(isOpenTask), (t) => t.quantity);
    const q = nonNegInt(qty, 'Adjustment quantity', 'qty', false);
    req(q <= remaining - allocatedOpen, `You can adjust at most ${Math.max(0, remaining - allocatedOpen)} (remaining ${remaining}, ${allocatedOpen} already allocated to open tasks).`, 'qty');
    b.adjustments.push({ qty: q, reason: reason.trim(), by: actorId, at: nowISO(), kind });
    if (backlogRemaining(db, b) <= 0) b.status = kind === 'Cancellation' ? 'Cancelled' : 'Cleared';
    touch(b, actorId);
    log(db, actorId, `Backlog ${kind.toLowerCase()}`, 'backlog', b.id, p.id, `${b.code} −${q}: ${reason}`);
  });
}

// ---------------- Month-end closure ----------------
export function closeMonth(actorId: ID, projectId: ID, month: Month, comments: string): MonthlyClosure {
  return transact((db) => {
    const a = actorOf(db, actorId);
    const p = projectOf(db, projectId);
    if (!(canManageProject(a, p) || can(a, 'approve', 'closure'))) deny('Month-end closure must be approved by the project\'s Account Manager or Management.');
    const dep = db.deployments.find((d) => d.projectId === projectId && d.month === month);
    req(dep, `${fmtMonth(month)} was never deployed for ${p.productName}.`);
    req(dep!.status === 'Deployed', dep!.status === 'Closed' ? `${fmtMonth(month)} is already closed.` : 'Deploy the month before closing it.');
    const earlierOpen = db.deployments.find((d) => d.projectId === projectId && d.month < month && d.status !== 'Closed');
    req(!earlierOpen, `Close ${fmtMonth(earlierOpen?.month || '')} first; months must be closed in order.`);
    req(month <= currentMonth(), 'You cannot close a future month.');
    req(comments.trim(), 'Add closure comments (discrepancies, delays, notes).', 'comments');

    const { rows, totals } = reconcile(db, projectId, month);
    const plan = carryForwardPlan(db, projectId, month);
    const next = addMonths(month, 1);
    const created: ID[] = [];
    const relinked: { taskId: ID; deliverableId: ID }[] = [];

    for (const { deliverable: d, remaining } of plan.newItems) {
      const openDep = db.dependencies.find((x) => x.status !== 'Resolved' && tasksForSource(db, 'deliverable', d.id).some((t) => x.taskIds.includes(t.id)));
      const b = stamp<BacklogItem>({
        code: nextCode(db, 'bl', 'BL-', 100), projectId, originalMonth: month, sourceDeliverableId: d.id,
        deliverableName: d.kind === 'AdHoc' ? ADHOC_PREFIX + d.name : d.name, team: d.team, evidence: d.evidence, originalQty: remaining,
        reason: openDep ? `Dependency ${openDep.code}: ${openDep.description}` : 'Not completed within the month', dependencyId: openDep?.id || null,
        carriedToMonth: next, carryHistory: [{ month: next, remaining }], adjustments: [], status: 'Open', teamLeadId: d.teamLeadId,
      }, actorId, 'bl');
      db.backlog.push(b);
      created.push(b.id);
      // Open work keeps going against the backlog item, so the same quantity is never counted twice.
      for (const t of tasksForSource(db, 'deliverable', d.id).filter(isOpenTask)) {
        relinked.push({ taskId: t.id, deliverableId: d.id });
        t.source = { kind: 'backlog', id: b.id };
        t.month = next;
        t.history.push({ at: nowISO(), userId: actorId, text: `Carried forward to ${fmtMonth(next)} as ${b.code}` });
        b.status = 'In Progress';
      }
    }
    for (const { item, remaining } of plan.carried) {
      if (remaining <= 0) {
        item.status = 'Cleared';
      } else {
        item.carriedToMonth = next;
        if (!item.carryHistory.some((h) => h.month === next)) item.carryHistory.push({ month: next, remaining }); // no duplicate entries
        for (const t of tasksForSource(db, 'backlog', item.id).filter(isOpenTask)) t.month = next;
      }
      touch(item, actorId);
    }
    dep!.status = 'Closed';
    touch(dep!, actorId);
    const closure = stamp<MonthlyClosure>({ projectId, month, status: 'Closed', approvedBy: actorId, approvedAt: nowISO(), comments: comments.trim(), rows, totals, reopenLog: [], backlogCreated: sum(plan.newItems, (x) => x.remaining), createdBacklogIds: created, relinked }, actorId, 'cls');
    const prev = db.closures.find((c) => c.projectId === projectId && c.month === month);
    if (prev) Object.assign(prev, closure, { id: prev.id, reopenLog: prev.reopenLog });
    else db.closures.push(closure);
    log(db, actorId, `Closed ${fmtMonth(month)}`, 'closure', closure.id, projectId, `${totals.qaApproved}/${totals.totalWorkload} approved (${totals.completionPct}%), ${totals.remaining} carried forward`);
    notify(db, [p.team.accountManagerId, p.team.projectManagerId, ...leadsOf(p)], { type: 'backlog', title: 'Backlog carried forward', body: `${p.productName}: ${totals.remaining} item(s) from ${fmtMonth(month)} carried to ${fmtMonth(next)}.`, link: `#/backlog?project=${p.id}`, dedupeKey: `carry:${p.id}:${month}:${closure.approvedAt}` });
    return prev || closure;
  });
}

export function reopenMonth(actorId: ID, projectId: ID, month: Month, reason: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    if (a.role !== 'super_admin') deny('Only a Super Admin can reopen a closed month.');
    req(reason.trim().length >= 10, 'Reopening must be justified (min. 10 characters).', 'reason');
    const c = db.closures.find((x) => x.projectId === projectId && x.month === month && x.status === 'Closed') || fail('Closed month not found.');
    req(!db.deployments.some((d) => d.projectId === projectId && d.month > month && d.status === 'Closed'), 'A later month is already closed; reopen that first.');
    const created = c.createdBacklogIds;
    for (const bid of created) {
      const touched = tasksForSource(db, 'backlog', bid).some((t) => isCounted(t) || !c.relinked.some((r) => r.taskId === t.id));
      req(!touched, 'Work has already been approved against this month\'s carried-forward backlog; it cannot be reopened safely. Record an adjustment instead.');
    }
    for (const r of c.relinked) {
      const t = db.tasks.find((x) => x.id === r.taskId);
      if (t) {
        t.source = { kind: 'deliverable', id: r.deliverableId };
        t.month = month;
        t.history.push({ at: nowISO(), userId: actorId, text: `Returned to ${fmtMonth(month)} (month reopened)` });
      }
    }
    db.backlog = db.backlog.filter((b) => !created.includes(b.id));
    for (const b of db.backlog.filter((x) => x.projectId === projectId && x.carriedToMonth === addMonths(month, 1) && x.originalMonth < month)) {
      b.carriedToMonth = month;
      b.carryHistory = b.carryHistory.filter((h) => h.month !== addMonths(month, 1));
      if (b.status === 'Cleared' && backlogRemaining(db, b) > 0) b.status = 'Open';
    }
    const dep = db.deployments.find((d) => d.projectId === projectId && d.month === month)!;
    dep.status = 'Deployed';
    c.status = 'Reopened';
    c.reopenLog.push({ by: actorId, at: nowISO(), reason: reason.trim() });
    c.createdBacklogIds = [];
    c.relinked = [];
    touch(c, actorId);
    log(db, actorId, `Reopened ${fmtMonth(month)}`, 'closure', c.id, projectId, reason);
  });
}

// ---------------- Client approvals ----------------
export function requestClientApproval(actorId: ID, input: { projectId: ID; title: string; description: string; type: ClientApproval['type']; link: string; taskId: ID | null }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'approvals');
    const p = projectOf(db, input.projectId);
    assertProjectAccess(db, a, p);
    req(input.title?.trim(), 'Title is required.', 'title');
    if (input.link) req(isValidUrl(input.link), 'Enter a valid link.', 'link');
    const ap = stamp<ClientApproval>({ projectId: p.id, title: input.title.trim(), description: input.description || '', type: input.type, link: input.link || '', taskId: input.taskId, status: 'Pending', requestedBy: actorId, respondedBy: null, respondedAt: null, clientComment: '' }, actorId, 'apr');
    db.approvals.push(ap);
    log(db, actorId, 'Requested client approval', 'approval', ap.id, p.id, ap.title);
    notify(db, clientUsers(db, p), { type: 'approval', title: 'Approval requested', body: `${p.productName}: ${ap.title}`, link: '#/client/approvals', dedupeKey: `apr:${ap.id}` });
  });
}

export function respondClientApproval(actorId: ID, id: ID, decision: 'Approved' | 'Changes Requested', comment: string): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, decision === 'Approved' ? 'approve' : 'reject', 'approvals');
    const ap = db.approvals.find((x) => x.id === id) || fail('Approval not found.');
    const p = projectOf(db, ap.projectId);
    if (isClient(a)) req(p.companyId === a.companyId, 'Approval not found.');
    req(ap.status === 'Pending', 'This item has already been responded to.');
    if (decision === 'Changes Requested') req(comment.trim(), 'Describe the changes you need.', 'comment');
    ap.status = decision;
    ap.respondedBy = actorId;
    ap.respondedAt = nowISO();
    ap.clientComment = comment.trim();
    touch(ap, actorId);
    log(db, actorId, `Client ${decision.toLowerCase()}`, 'approval', ap.id, p.id, `${ap.title}${comment ? ' — ' + comment : ''}`);
    notify(db, [ap.requestedBy, p.team.accountManagerId], { type: 'approval', title: `Client ${decision.toLowerCase()}`, body: `${p.productName}: ${ap.title}`, link: `#/projects/${p.id}/overview`, dedupeKey: `apr-resp:${ap.id}` });
  });
}

// ---------------- Reports & documents ----------------
export function saveReport(actorId: ID, input: Partial<Report> & { projectId: ID; type: Report['type']; title: string; period: string }): Report {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, input.id ? 'edit' : 'create', 'reports');
    const p = projectOf(db, input.projectId);
    assertProjectAccess(db, a, p);
    req(input.title?.trim(), 'Report title is required.', 'title');
    req(input.period?.trim(), 'Reporting period is required.', 'period');
    for (const l of input.links || []) req(isValidUrl(l.url), `Link "${l.label || l.url}" is not a valid URL.`, 'links');
    if (input.id) {
      const r = db.reports.find((x) => x.id === input.id) || fail('Report not found.');
      req(r.status === 'Draft', 'Published reports are locked. Create a new version instead.');
      Object.assign(r, input);
      touch(r, actorId);
      log(db, actorId, 'Updated report', 'report', r.id, p.id, r.title);
      return r;
    }
    req(!db.reports.some((r) => r.projectId === p.id && r.type === input.type && r.period === input.period && r.title.toLowerCase() === input.title.trim().toLowerCase()), 'A report with this title already exists for the period.', 'title');
    const r = stamp<Report>({
      projectId: p.id, type: input.type, title: input.title.trim(), period: input.period, status: 'Draft', completed: input.completed || '', pending: input.pending || '',
      achievements: input.achievements || '', updates: input.updates || '', nextPriorities: input.nextPriorities || '', seoNotes: input.seoNotes || '',
      metrics: input.metrics || [], links: input.links || [], publishedAt: null, publishedBy: null,
    }, actorId, 'rpt');
    db.reports.push(r);
    log(db, actorId, 'Created report', 'report', r.id, p.id, r.title);
    return r;
  });
}

export function publishReport(actorId: ID, id: ID): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'publish', 'reports');
    const r = db.reports.find((x) => x.id === id) || fail('Report not found.');
    const p = projectOf(db, r.projectId);
    req(r.status === 'Draft', 'Already published.');
    req(r.completed.trim() || r.links.length, 'Add a summary of completed work or attach the report file/link before publishing.');
    r.status = 'Published';
    r.publishedAt = nowISO();
    r.publishedBy = actorId;
    touch(r, actorId);
    log(db, actorId, 'Published report', 'report', r.id, p.id, r.title);
    notify(db, [...clientUsers(db, p), p.team.projectManagerId], { type: 'report', title: `${r.type} report published`, body: `${p.productName}: ${r.title}`, link: r.type === 'Weekly' ? '#/client/weekly-reports' : '#/client/monthly-reports', dedupeKey: `rpt:${r.id}` });
  });
}

export function addDocument(actorId: ID, input: Omit<DocumentRec, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): DocumentRec {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'documents');
    const p = projectOf(db, input.projectId);
    assertProjectAccess(db, a, p);
    req(input.name?.trim(), 'Document name is required.', 'name');
    if (input.fileName) validateFile(db, input.fileName, input.fileSize, input.mime);
    else req(isValidUrl(input.url), 'Attach a file or provide a valid link.', 'url');
    if (['Client Agreement', 'Commercial Proposal'].includes(input.category) && !can(a, 'view', 'commercial')) deny('Commercial documents are restricted.');
    const d = stamp<DocumentRec>({ ...input, name: input.name.trim() }, actorId, 'doc');
    db.documents.push(d);
    log(db, actorId, 'Uploaded document', 'document', d.id, p.id, d.name);
    return d;
  });
}

export function setDocumentFlags(actorId: ID, id: ID, flags: { clientVisible?: boolean; approved?: boolean }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'edit', 'documents');
    const d = db.documents.find((x) => x.id === id) || fail('Document not found.');
    Object.assign(d, flags);
    if (d.clientVisible && !d.approved) fail('Approve the document before sharing it with the client.');
    touch(d, actorId);
    log(db, actorId, 'Updated document sharing', 'document', d.id, d.projectId, `${d.name}: ${d.clientVisible ? 'client-visible' : 'internal'}${d.approved ? ', approved' : ''}`);
  });
}

// ---------------- Finance ----------------
export interface InvoiceInput {
  id?: ID; number?: string; projectId: ID; billingMonth: Month; invoiceDate: ISODate; dueDate: ISODate; retainer: number; additional: number; discount: number; taxRate: number; notes: string;
}

export function saveInvoice(actorId: ID, input: InvoiceInput): Invoice {
  return transact((db) => saveInvoiceInDb(db, actorId, input));
}

function saveInvoiceInDb(db: DB, actorId: ID, input: InvoiceInput): Invoice {
  const a = actorOf(db, actorId);
  assertCan(a, input.id ? 'edit' : 'create', 'finance');
  const p = projectOf(db, input.projectId);
  req(!p.pilotRehearsal, 'Billing is disabled for rehearsal projects.');
  req(/^\d{4}-\d{2}$/.test(input.billingMonth), 'Billing month is required.', 'billingMonth');
  req(input.invoiceDate, 'Invoice date is required.', 'invoiceDate');
  req(input.dueDate && input.dueDate >= input.invoiceDate, 'Due date must be on or after the invoice date.', 'dueDate');
  const retainer = nonNegMoney(input.retainer, 'Retainer', 'retainer');
  const additional = nonNegMoney(input.additional, 'Additional charges', 'additional');
  const discount = nonNegMoney(input.discount, 'Discount', 'discount');
  req(discount <= retainer + additional, 'Discount cannot exceed the invoice amount.', 'discount');
  const taxRate = nonNegMoney(input.taxRate, 'Tax rate', 'taxRate');
  req(taxRate <= 50, 'Tax rate looks wrong (max 50%).', 'taxRate');
  const number = (input.number || '').trim() || nextCode(db, 'inv', `${db.settings.invoicePrefix}-${input.billingMonth.replace('-', '')}-`, 0).replace(/-(\d+)$/, (_, n) => '-' + String(n).padStart(3, '0'));
  req(!db.invoices.some((i) => i.number.toLowerCase() === number.toLowerCase() && i.id !== input.id), `Invoice number ${number} already exists.`, 'number');
  req(!db.invoices.some((i) => i.projectId === p.id && i.billingMonth === input.billingMonth && i.status !== 'Cancelled' && i.id !== input.id), `${p.productName} already has an invoice for ${fmtMonth(input.billingMonth)}.`, 'billingMonth');
  if (input.id) {
    const inv = db.invoices.find((x) => x.id === input.id) || fail('Invoice not found.');
    req(inv.status === 'Draft' || inv.status === 'Generated', 'Sent invoices cannot be edited. Cancel and reissue instead.');
    Object.assign(inv, { number, billingMonth: input.billingMonth, invoiceDate: input.invoiceDate, dueDate: input.dueDate, retainer, additional, discount, taxRate, notes: input.notes });
    touch(inv, actorId);
    log(db, actorId, 'Updated invoice', 'invoice', inv.id, p.id, number);
    return inv;
  }
  const inv = stamp<Invoice>({ number, projectId: p.id, companyId: p.companyId, billingMonth: input.billingMonth, billingModel: p.commercial.billingModel, invoiceDate: input.invoiceDate, dueDate: input.dueDate, retainer, additional, discount, taxRate, status: 'Draft', notes: input.notes || '' }, actorId, 'inv');
  db.invoices.push(inv);
  log(db, actorId, 'Created invoice', 'invoice', inv.id, p.id, number);
  return inv;
}

/** Prepaid: bill the upcoming month in advance. Postpaid: bill a month only after it is closed (reconciled). */
export function generateInvoices(actorId: ID, month: Month): { created: string[]; skipped: string[] } {
  return transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'finance');
    const created: string[] = [];
    const skipped: string[] = [];
    for (const p of db.projects.filter((x) => x.status === 'Active' && !x.pilotRehearsal)) {
      const model = p.commercial.billingModel;
      if (db.invoices.some((i) => i.projectId === p.id && i.billingMonth === month && i.status !== 'Cancelled')) { skipped.push(`${p.productName}: already invoiced`); continue; }
      if (model === 'Postpaid' && !db.closures.some((c) => c.projectId === p.id && c.month === month && c.status === 'Closed')) { skipped.push(`${p.productName}: postpaid — ${fmtMonth(month)} not closed yet`); continue; }
      const invoiceDate = model === 'Prepaid' ? monthDay(addMonths(month, -1), 25) : monthDay(addMonths(month, 1), 3);
      const inv = saveInvoiceInDb(db, actorId, { projectId: p.id, billingMonth: month, invoiceDate, dueDate: addDays(invoiceDate, 15), retainer: p.commercial.retainer, additional: 0, discount: 0, taxRate: p.commercial.taxRate, notes: `${model} retainer for ${fmtMonth(month)}` });
      inv.status = 'Generated';
      created.push(inv.number);
    }
    log(db, actorId, `Generated invoices for ${fmtMonth(month)}`, 'invoice', null, null, `${created.length} created`);
    return { created, skipped };
  });
}

export function setInvoiceStatus(actorId: ID, id: ID, status: 'Generated' | 'Sent' | 'Cancelled', reason = ''): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, status === 'Cancelled' ? 'archive' : 'edit', 'finance');
    const inv = db.invoices.find((x) => x.id === id) || fail('Invoice not found.');
    const p = projectOf(db, inv.projectId);
    const amt = invoiceAmounts(inv, db.payments);
    if (status === 'Cancelled') {
      req(amt.paid === 0, 'Invoices with recorded payments cannot be cancelled.');
      req(reason.trim(), 'A cancellation reason is required.', 'reason');
    }
    if (status === 'Sent') req(inv.status === 'Generated' || inv.status === 'Draft', 'Only generated invoices can be sent.');
    if (status === 'Generated') req(inv.status === 'Draft', 'Only drafts can be generated.');
    inv.status = status;
    touch(inv, actorId);
    log(db, actorId, `Invoice ${status.toLowerCase()}`, 'invoice', inv.id, p.id, `${inv.number}${reason ? ' — ' + reason : ''}`);
    if (status === 'Sent' || status === 'Generated') notify(db, [...db.users.filter((u) => u.role === 'client_admin' && u.companyId === p.companyId).map((u) => u.id), p.team.accountManagerId], { type: 'invoice', title: 'Invoice generated', body: `${inv.number} · ${p.productName} · ${fmtMonth(inv.billingMonth)}`, link: '#/client/invoices', dedupeKey: `inv:${inv.id}:${status}` });
  });
}

export function recordPayment(actorId: ID, input: { invoiceId: ID; amount: number; date: ISODate; reference: string; method: Payment['method'] }): void {
  transact((db) => {
    const a = actorOf(db, actorId);
    assertCan(a, 'create', 'finance');
    const inv = db.invoices.find((x) => x.id === input.invoiceId) || fail('Invoice not found.');
    req(inv.status !== 'Cancelled' && inv.status !== 'Draft', 'Payments can only be recorded on issued invoices.');
    const amount = nonNegMoney(input.amount, 'Amount', 'amount');
    req(amount > 0, 'Amount must be greater than zero.', 'amount');
    const { outstanding } = invoiceAmounts(inv, db.payments);
    req(amount <= outstanding + 0.001, `Payment exceeds the outstanding amount (${outstanding}).`, 'amount');
    req(input.date, 'Payment date is required.', 'date');
    req(input.reference?.trim(), 'Payment reference is required.', 'reference');
    req(!db.payments.some((p) => p.reference.toLowerCase() === input.reference.trim().toLowerCase()), 'This payment reference has already been recorded.', 'reference');
    const pay = stamp<Payment>({ invoiceId: inv.id, amount, date: input.date, reference: input.reference.trim(), method: input.method }, actorId, 'pay');
    db.payments.push(pay);
    if (inv.status === 'Generated') inv.status = 'Sent';
    touch(inv, actorId);
    const p = projectOf(db, inv.projectId);
    log(db, actorId, 'Recorded payment', 'payment', pay.id, p.id, `${inv.number}: ${amount} (${input.reference})`);
    notify(db, [p.team.accountManagerId, ...db.users.filter((u) => u.role === 'finance_exec').map((u) => u.id)], { type: 'payment', title: 'Payment received', body: `${inv.number} · ${p.productName}`, link: '#/finance/payments', dedupeKey: `pay:${pay.id}` });
  });
}

// ---------------- Notifications ----------------
export function markNotificationsRead(actorId: ID, ids: ID[] | 'all'): void {
  transact((db) => {
    for (const n of db.notifications) if (n.userId === actorId && (ids === 'all' || ids.includes(n.id))) n.read = true;
  });
}

/** Time-based reminders + scheduled automation. Idempotent thanks to dedupe keys. */
export function runAutomation(): void {
  transact((db) => {
    const t = today();
    const month = currentMonth();
    // 1. Auto-generate deployment drafts on the configured day.
    if (Number(t.slice(8)) >= db.settings.deploymentDay) {
      for (const p of db.projects.filter((x) => x.status === 'Active')) {
        if (db.deployments.some((d) => d.projectId === p.id && d.month === month)) continue;
        if (!sowForMonth(db, p.id, month)) continue;
        generateDeploymentInDb(db, null, p.id, month, true);
      }
    }
    // 2. Task deadlines.
    for (const task of db.tasks.filter(isOpenTask)) {
      if (!task.assigneeId) continue;
      if (isTaskOverdue(task, t)) notify(db, [task.assigneeId, task.assignedById], { type: 'deadline', title: 'Task overdue', body: `${task.code} · ${task.title} was due ${task.dueDate}`, link: `#/tasks/${task.id}`, dedupeKey: `overdue:${task.id}:${task.dueDate}` });
      else if (task.dueDate <= addDays(t, 2) && task.status !== 'Submitted for QA') notify(db, [task.assigneeId], { type: 'deadline', title: 'Task due soon', body: `${task.code} · ${task.title} is due ${task.dueDate}`, link: `#/tasks/${task.id}`, dedupeKey: `due-soon:${task.id}:${task.dueDate}` });
    }
    // 3. Dependencies.
    for (const d of db.dependencies.filter((x) => depIsOverdue(x, t))) {
      const p = db.projects.find((x) => x.id === d.projectId)!;
      notify(db, [d.assigneeId, p.team.accountManagerId], { type: 'dependency', title: 'Dependency overdue', body: `${d.code} · ${p.productName}: ${d.description}`, link: `#/dependencies?id=${d.id}`, dedupeKey: `dep-overdue:${d.id}:${d.expectedDate}` });
    }
    // 4. Month-end closure reminders.
    for (const dep of db.deployments.filter((d) => d.status === 'Deployed' && d.month < month)) {
      const p = db.projects.find((x) => x.id === dep.projectId)!;
      notify(db, [p.team.accountManagerId], { type: 'closure', title: 'Month-end closure pending', body: `${p.productName}: ${fmtMonth(dep.month)} is ready to reconcile and close.`, link: `#/closure?project=${p.id}&month=${dep.month}`, dedupeKey: `closure-due:${p.id}:${dep.month}` });
    }
    // 5. Invoices due.
    for (const inv of db.invoices.filter((i) => i.status === 'Sent' || i.status === 'Generated')) {
      const { outstanding } = invoiceAmounts(inv, db.payments);
      if (outstanding > 0 && inv.dueDate <= addDays(t, 3)) {
        notify(db, db.users.filter((u) => u.role === 'finance_exec' || (u.role === 'client_admin' && u.companyId === inv.companyId)).map((u) => u.id), { type: 'invoice', title: inv.dueDate < t ? 'Invoice overdue' : 'Invoice due', body: `${inv.number} due ${inv.dueDate}`, link: '#/finance/invoices', dedupeKey: `inv-due:${inv.id}:${inv.dueDate < t ? 'over' : 'soon'}` });
      }
    }
    // 6. Pending client approvals older than 3 days.
    for (const ap of db.approvals.filter((x) => x.status === 'Pending' && x.createdAt.slice(0, 10) <= addDays(t, -3))) {
      const p = db.projects.find((x) => x.id === ap.projectId)!;
      notify(db, clientUsers(db, p), { type: 'approval', title: 'Approval still pending', body: `${ap.title} is waiting for your review.`, link: '#/client/approvals', dedupeKey: `apr-remind:${ap.id}` });
    }
  });
}
