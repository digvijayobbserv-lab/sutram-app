// Repository layer. The UI and services only talk to `getDB()` / `transact()`.
// Swap `StorageAdapter` for a Supabase-backed adapter to move off the browser demo store.
import type { DB } from '../core/types.ts';
import { uid } from '../core/util.ts';

export interface StorageAdapter {
  load(): DB | null;
  save(db: DB): void;
  clear(): void;
}

export const STORAGE_KEY = 'sutram.local.v5';
export const DEMO_STORAGE_KEY = 'sutram.local.demo.v1';
export const ACTIVE_STORAGE_KEY = 'sutram.local.active-store';
export const SCHEMA_VERSION = 3;
const PREVIOUS_SCHEMA_VERSION = 2;

const REQUIRED_COLLECTIONS = [
  'agencies', 'users', 'teams', 'companies', 'projects', 'sowVersions', 'deployments', 'deliverables',
  'backlog', 'tasks', 'qaReviews', 'dependencies', 'closures', 'approvals', 'reports', 'documents',
  'invoices', 'payments', 'notifications', 'activity',
] as const;
const CURRENT_ROLES = new Set([
  'platform_owner', 'super_admin', 'account_manager', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl',
  'outreach_tl', 'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec', 'finance_exec',
  'reddit_exec', 'scrub_exec', 'people_exec', 'client_admin', 'client_viewer',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function hasDatabaseShape(value: unknown): value is DB {
  return isRecord(value)
    && typeof value.schemaVersion === 'number'
    && REQUIRED_COLLECTIONS.every((key) => Array.isArray(value[key]))
    && isRecord(value.counters)
    && isRecord(value.settings)
    && isRecord((value.settings as Record<string, unknown>).notificationPrefs);
}

function isLegacyFictionalUser(user: DB['users'][number]): boolean {
  const email = user.email.trim().toLowerCase();
  return email.endsWith('.demo')
    || email.endsWith('.invalid')
    || /^(demo|sample|pilot)(?:\s|[-_])/i.test(user.name.trim());
}

function isLegacyFictionalEmployee(employee: NonNullable<DB['employeeRoster']>[number]): boolean {
  const email = employee.officialEmail?.trim().toLowerCase() || '';
  return email.endsWith('.demo')
    || email.endsWith('.invalid')
    || /^(demo|sample|pilot)(?:\s|[-_])/i.test(employee.name.trim());
}

function migrateV2ToV3(source: DB, removeRegularFixtures: boolean): DB {
  const db = structuredClone(source);
  const removedUserIds = new Set<string>();
  const removedEmployeeIds = new Set<string>();

  if (removeRegularFixtures) {
    for (const user of db.users) if (isLegacyFictionalUser(user)) removedUserIds.add(user.id);
    for (const employee of db.employeeRoster || []) {
      if (isLegacyFictionalEmployee(employee)) removedEmployeeIds.add(employee.id);
    }
    const removedProjectIds = new Set(db.projects.filter((project) => project.demo || project.pilotRehearsal).map((project) => project.id));
    const removedCompanyIds = new Set(db.projects.filter((project) => removedProjectIds.has(project.id)).map((project) => project.companyId));
    const removedInvoiceIds = new Set(db.invoices.filter((invoice) => removedProjectIds.has(invoice.projectId)).map((invoice) => invoice.id));

    db.users = db.users.filter((user) => !removedUserIds.has(user.id));
    if (db.employeeRoster) db.employeeRoster = db.employeeRoster.filter((employee) => !removedEmployeeIds.has(employee.id));
    db.projects = db.projects.filter((project) => !removedProjectIds.has(project.id));
    for (const key of ['sowVersions', 'deployments', 'deliverables', 'backlog', 'tasks', 'qaReviews', 'aiQaChecks', 'dependencies', 'closures', 'approvals', 'reports', 'documents', 'invoices'] as const) {
      const rows = db[key];
      if (Array.isArray(rows)) (db as unknown as Record<string, unknown>)[key] = rows.filter((row) => !isRecord(row) || !removedProjectIds.has(String(row.projectId)));
    }
    db.payments = db.payments.filter((payment) => !removedInvoiceIds.has(payment.invoiceId));
    db.activity = db.activity.filter((entry) => !removedUserIds.has(entry.userId || '') && !removedProjectIds.has(entry.projectId || ''));
    db.notifications = db.notifications.filter((entry) => !removedUserIds.has(entry.userId));
    if (db.hrNominations) db.hrNominations = db.hrNominations.filter((entry) => !removedUserIds.has(entry.nomineeId) && !removedUserIds.has(entry.nominatedBy));
    db.companies = db.companies.filter((company) => {
      if (!removedCompanyIds.has(company.id)) return true;
      return db.projects.some((project) => project.companyId === company.id)
        || db.users.some((user) => user.companyId === company.id && !removedUserIds.has(user.id));
    });

    for (const user of db.users) if (user.managerId && removedUserIds.has(user.managerId)) user.managerId = null;
    for (const team of db.teams) if (team.leadId && removedUserIds.has(team.leadId)) team.leadId = null;
    for (const project of db.projects) {
      for (const key of ['accountManagerId', 'projectManagerId', 'seoTlId', 'contentTlId', 'techTlId', 'outreachTlId'] as const) {
        if (project.team[key] && removedUserIds.has(project.team[key]!)) project.team[key] = null;
      }
      project.team.memberIds = project.team.memberIds.filter((id) => !removedUserIds.has(id));
      if (project.submittedBy && removedUserIds.has(project.submittedBy)) project.submittedBy = null;
      if (project.approvedBy && removedUserIds.has(project.approvedBy)) project.approvedBy = null;
    }
    for (const row of db.sowVersions) if (row.approvedBy && removedUserIds.has(row.approvedBy)) row.approvedBy = null;
    for (const row of db.deployments) if (row.deployedBy && removedUserIds.has(row.deployedBy)) row.deployedBy = null;
    for (const row of db.deliverables) {
      if (row.varianceApprovedBy && removedUserIds.has(row.varianceApprovedBy)) row.varianceApprovedBy = null;
      if (row.teamLeadId && removedUserIds.has(row.teamLeadId)) row.teamLeadId = null;
    }
    for (const row of db.backlog) {
      if (row.teamLeadId && removedUserIds.has(row.teamLeadId)) row.teamLeadId = null;
      for (const adjustment of row.adjustments) if (adjustment.by && removedUserIds.has(adjustment.by)) adjustment.by = null;
    }
    for (const task of db.tasks) {
      if (task.assigneeId && removedUserIds.has(task.assigneeId)) {
        task.assigneeId = null;
        task.assigneeEmployeeId = null;
      }
      if (task.assignedById && removedUserIds.has(task.assignedById)) task.assignedById = null;
      if (task.approvedById && removedUserIds.has(task.approvedById)) task.approvedById = null;
      for (const comment of task.comments) if (removedUserIds.has(comment.userId)) comment.userId = null;
      for (const event of task.history) if (event.userId && removedUserIds.has(event.userId)) event.userId = null;
      for (const evidence of task.evidence) if (removedUserIds.has(evidence.addedBy || '')) evidence.addedBy = null;
    }
    for (const row of db.qaReviews) if (row.reviewerId && removedUserIds.has(row.reviewerId)) row.reviewerId = null;
    if (db.aiQaChecks) for (const row of db.aiQaChecks) if (row.userId && removedUserIds.has(row.userId)) row.userId = null;
    for (const row of db.dependencies) {
      if (row.assigneeId && removedUserIds.has(row.assigneeId)) row.assigneeId = null;
      for (const comment of row.comments) if (removedUserIds.has(comment.userId)) comment.userId = null;
    }
    for (const row of db.closures) {
      if (removedUserIds.has(row.approvedBy || '')) row.approvedBy = null;
      for (const event of row.reopenLog) if (removedUserIds.has(event.by || '')) event.by = null;
    }
    for (const row of db.approvals) {
      if (row.requestedBy && removedUserIds.has(row.requestedBy)) row.requestedBy = null;
      if (row.respondedBy && removedUserIds.has(row.respondedBy)) row.respondedBy = null;
    }
    for (const row of db.reports) if (row.publishedBy && removedUserIds.has(row.publishedBy)) row.publishedBy = null;

    for (const key of REQUIRED_COLLECTIONS) {
      for (const row of db[key] as unknown as Record<string, unknown>[]) {
        if (row && typeof row === 'object') {
          if (typeof row.createdBy === 'string' && removedUserIds.has(row.createdBy)) row.createdBy = null;
          if (typeof row.updatedBy === 'string' && removedUserIds.has(row.updatedBy)) row.updatedBy = null;
        }
      }
    }
  }

  for (const user of db.users) {
    const role = String(user.role);
    if (role === 'agency_mgmt') {
      if (!user.agencyId) throw new AppError('A legacy Agency Management account has no agency ID. Its backup is preserved; assign it to an agency before retrying migration.', 'storage');
      user.role = 'super_admin';
    } else if (role === 'super_admin' && !user.agencyId) {
      user.role = 'platform_owner';
    } else if (role === 'platform_owner' && user.agencyId) {
      throw new AppError('A legacy Product Owner account is assigned to an agency. Its backup is preserved; review the account before retrying migration.', 'storage');
    }
    if (!CURRENT_ROLES.has(user.role)) throw new AppError(`A stored account has an unsupported role. Its backup is preserved; review account ${user.id} before retrying migration.`, 'storage');
  }

  const employeeIds = new Set<string>();
  for (const employee of db.employeeRoster || []) {
    if (!employee.id || employeeIds.has(employee.id)) employee.id = uid('employee');
    employeeIds.add(employee.id);
  }
  for (const user of db.users) {
    if (user.employeeId && (!employeeIds.has(user.employeeId) || removedEmployeeIds.has(user.employeeId))) user.employeeId = null;
  }
  for (const task of db.tasks) {
    if (task.assigneeEmployeeId && (!employeeIds.has(task.assigneeEmployeeId) || removedEmployeeIds.has(task.assigneeEmployeeId))) task.assigneeEmployeeId = null;
    if (task.assigneeId) task.assigneeEmployeeId = db.users.find((user) => user.id === task.assigneeId)?.employeeId || null;
  }
  db.schemaVersion = SCHEMA_VERSION;
  return db;
}

function migrationBackupKey(key: string, version: number): string {
  const base = `${key}.backup.v${version}`;
  if (localStorage.getItem(base) === null) return base;
  let suffix = 2;
  while (localStorage.getItem(`${base}.${suffix}`) !== null) suffix++;
  return `${base}.${suffix}`;
}

export function isLocalDemoHost(): boolean {
  return typeof window !== 'undefined'
    && window.location.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
}

export function isDemoModeActive(): boolean {
  return isLocalDemoHost() && localStorage.getItem(ACTIVE_STORAGE_KEY) === 'demo';
}

export function activeStorageKey(): string {
  return isDemoModeActive() ? DEMO_STORAGE_KEY : STORAGE_KEY;
}

export function selectLocalDemoMode(active: boolean): void {
  if (!isLocalDemoHost()) throw new AppError('Demo access is available only on a local HTTP development host.', 'forbidden');
  if (active) localStorage.setItem(ACTIVE_STORAGE_KEY, 'demo');
  else localStorage.removeItem(ACTIVE_STORAGE_KEY);
}

export function localDemoExists(): boolean {
  return isLocalDemoHost() && new LocalStorageAdapter(DEMO_STORAGE_KEY).load()?.agencies.some((a) => a.name === 'Opositive') === true;
}

export function hasLocalDemoStore(): boolean {
  return isLocalDemoHost() && localStorage.getItem(DEMO_STORAGE_KEY) !== null;
}

export function resetLocalDemoStorage(): void {
  if (!isLocalDemoHost()) throw new AppError('Demo reset is available only on a local HTTP development host.', 'forbidden');
  new LocalStorageAdapter(DEMO_STORAGE_KEY).clear();
  localStorage.removeItem('sutram.local.demo.session.v1');
  sessionStorage.removeItem('sutram.local.demo.session.v1');
  selectLocalDemoMode(false);
}

export class MemoryAdapter implements StorageAdapter {
  data: DB | null = null;
  load() {
    return this.data ? structuredClone(this.data) : null;
  }
  save(db: DB) {
    this.data = structuredClone(db);
  }
  clear() {
    this.data = null;
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  private readonly key: string;

  constructor(key = STORAGE_KEY) {
    this.key = key;
  }

  load(): DB | null {
    let raw: string | null;
    try {
      raw = localStorage.getItem(this.key);
    } catch {
      throw new AppError('Browser storage could not be read. Existing workspace data was not changed.', 'storage');
    }
    if (raw === null) return null;

    let stored: unknown;
    try {
      stored = JSON.parse(raw);
    } catch {
      throw new AppError(`Workspace data in "${this.key}" is not valid JSON. It was left untouched; do not initialize a blank workspace over it.`, 'storage');
    }
    if (!hasDatabaseShape(stored)) {
      throw new AppError(`Workspace data in "${this.key}" is incomplete or invalid. It was left untouched; recover or export it before continuing.`, 'storage');
    }
    if (stored.schemaVersion === SCHEMA_VERSION) return stored;
    if (stored.schemaVersion !== PREVIOUS_SCHEMA_VERSION) {
      throw new AppError(`Workspace schema ${stored.schemaVersion} is not supported by this application. The original data was left untouched.`, 'storage');
    }

    let backupKey: string;
    try {
      backupKey = migrationBackupKey(this.key, stored.schemaVersion);
    } catch {
      throw new AppError('Migration stopped because a backup location could not be checked. The original workspace was left untouched.', 'storage');
    }
    try {
      localStorage.setItem(backupKey, raw);
    } catch {
      throw new AppError(`Migration stopped because a full backup could not be written to "${backupKey}". The original workspace was left untouched.`, 'storage');
    }
    const migrated = migrateV2ToV3(stored, this.key === STORAGE_KEY);
    try {
      localStorage.setItem(this.key, JSON.stringify(migrated));
    } catch {
      throw new AppError(`Migration could not save the updated workspace. The original backup is available at "${backupKey}".`, 'storage');
    }
    return migrated;
  }
  save(db: DB) {
    try {
      localStorage.setItem(this.key, JSON.stringify(db));
    } catch (e) {
      throw new AppError('Browser storage is full. Remove large attachments or export rehearsal data before clearing browser storage.', 'storage');
    }
  }
  clear() {
    localStorage.removeItem(this.key);
  }
}

export class AppError extends Error {
  code: string;
  field?: string;
  constructor(message: string, code = 'validation', field?: string) {
    super(message);
    this.code = code;
    this.field = field;
  }
}

type Listener = () => void;

let adapter: StorageAdapter = new MemoryAdapter();
let state: DB | null = null;
const listeners = new Set<Listener>();

export function configureStore(a: StorageAdapter, seed: () => DB): DB {
  adapter = a;
  state = adapter.load();
  if (!state) {
    state = seed();
    adapter.save(state);
  }
  return state;
}

export function replaceDB(db: DB): void {
  state = db;
  adapter.save(db);
  emit();
}

/** Temporarily point the store at another adapter/state (used to build seed data with the real services). */
export function swapStore(a: StorageAdapter, db: DB | null): { adapter: StorageAdapter; state: DB | null } {
  const prev = { adapter, state };
  adapter = a;
  state = db;
  return prev;
}
export function restoreStore(prev: { adapter: StorageAdapter; state: DB | null }): void {
  adapter = prev.adapter;
  state = prev.state;
}

export function getDB(): DB {
  if (!state) throw new AppError('Store not initialised', 'internal');
  return state;
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const l of listeners) l();
}

/**
 * Atomic unit of work: the mutation runs on a draft copy; if it throws, nothing is committed.
 * Mirrors a database transaction around multi-record operations (e.g. month-end closure).
 */
let cloneOnTransact = true;
/** Seed builder only: skip copy-on-write (no rollback) for speed. */
export function setFastTransactions(on: boolean): void {
  cloneOnTransact = !on;
}

export function transact<T>(fn: (draft: DB) => T): T {
  const draft = cloneOnTransact ? structuredClone(getDB()) : getDB();
  const result = fn(draft);
  if (cloneOnTransact) adapter.save(draft); // persist first: if storage fails, nothing is committed
  state = draft;
  emit();
  return result;
}

export function nextCode(db: DB, key: string, prefix: string, start = 1000): string {
  const n = (db.counters[key] ?? start) + 1;
  db.counters[key] = n;
  return `${prefix}${n}`;
}

/**
 * Run several service calls as one unit: if any of them throws, the workspace is put back
 * exactly as it was before the first call (each service call persists on its own).
 */
export function atomically<T>(fn: () => T): T {
  const snapshot = structuredClone(getDB());
  try {
    return fn();
  } catch (error) {
    if (cloneOnTransact) adapter.save(snapshot);
    state = snapshot;
    emit();
    throw error;
  }
}
