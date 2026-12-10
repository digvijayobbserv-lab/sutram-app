import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoDB } from './fixtures/demoSeed.ts';
import { emptyDB } from '../src/data/empty.ts';
import type { User } from '../src/core/types.ts';
import { AppError, configureStore, LocalStorageAdapter, SCHEMA_VERSION, STORAGE_KEY } from '../src/data/store.ts';

function withLocalStorage(run: (values: Map<string, string>) => void) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, String(value)); },
    removeItem: (key: string) => { values.delete(key); },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    run(values);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as Record<string, unknown>).localStorage;
  }
}

function storedUser(id: string, email: string, role: string, agencyId: string | null): User {
  return {
    id, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: null, updatedBy: null, agencyId, clientId: null, name: id, email,
    demoPassword: 'local-only-password', role: role as User['role'], employeeCode: null,
    designation: '', department: 'Management', teamId: null, managerId: null, companyId: null,
    phone: '', active: true, color: '#c81020',
  };
}

test('v2 migration backs up first, maps scoped roles, removes regular fixtures and preserves user records', () => {
  withLocalStorage((values) => {
    const legacy = buildDemoDB(new Date('2026-12-10T12:00:00Z'));
    legacy.schemaVersion = 2;
    const platformOwner = storedUser('platform-owner', 'owner@company.example', 'super_admin', null);
    const agencyAdmin = storedUser('agency-admin', 'admin@agency.example', 'agency_mgmt', 'agency_fixture');
    const realEmployee = storedUser('real-employee', 'employee@agency.example', 'seo_exec', 'agency_fixture');
    const fictionalEmployee = storedUser('fictional-employee', 'demo.seo@agency.demo', 'seo_exec', 'agency_fixture');
    legacy.users.push(platformOwner, agencyAdmin, realEmployee, fictionalEmployee);
    const preservedProject = structuredClone(legacy.projects[0]);
    preservedProject.id = 'user-created-project';
    preservedProject.productName = 'User Created Project';
    preservedProject.demo = false;
    preservedProject.pilotRehearsal = false;
    preservedProject.createdBy = realEmployee.id;
    preservedProject.updatedBy = realEmployee.id;
    legacy.projects.push(preservedProject);
    const preservedTask = structuredClone(legacy.tasks[0]);
    preservedTask.id = 'user-created-task';
    preservedTask.projectId = preservedProject.id;
    preservedTask.assigneeId = fictionalEmployee.id;
    preservedTask.assigneeEmployeeId = 'fictional-directory-row';
    legacy.tasks.push(preservedTask);
    legacy.activity.push({
      id: 'real-activity', at: '2026-12-10T12:00:00.000Z', userId: realEmployee.id,
      action: 'Saved user record', entity: 'agency', entityId: null, projectId: null, details: 'Kept through migration',
    });
    legacy.employeeRoster = [{
      name: 'Private Employee', team: 'SEO', jobTitle: 'Executive', officialEmail: 'employee@agency.example', agencyId: 'agency_fixture',
    }, {
      id: 'fictional-directory-row', name: 'Demo SEO', team: 'SEO', jobTitle: 'Executive',
      officialEmail: 'demo.seo@agency.demo', agencyId: 'agency_fixture',
    }, {
      id: 'fictional-directory-row-without-email', name: 'Demo Content', team: 'Content', jobTitle: 'Writer',
    } as unknown as NonNullable<typeof legacy.employeeRoster>[number]];
    const raw = JSON.stringify(legacy);
    values.set(STORAGE_KEY, raw);

    const migrated = new LocalStorageAdapter(STORAGE_KEY).load()!;
    assert.equal(migrated.schemaVersion, SCHEMA_VERSION);
    assert.equal(values.get(`${STORAGE_KEY}.backup.v2`), raw);
    assert.equal(migrated.users.find((user) => user.id === platformOwner.id)?.role, 'platform_owner');
    assert.equal(migrated.users.find((user) => user.id === agencyAdmin.id)?.role, 'super_admin');
    assert.equal(migrated.users.some((user) => user.id === fictionalEmployee.id), false);
    assert.equal(migrated.projects.length, 1);
    assert.equal(migrated.projects[0].id, preservedProject.id);
    assert.equal(migrated.activity.some((entry) => entry.id === 'real-activity'), true);
    assert.equal(migrated.activity.some((entry) => entry.userId?.endsWith('_admin')), false);
    assert.equal(migrated.users.some((user) => user.email.endsWith('.demo')), false);
    assert.equal(migrated.employeeRoster?.some((employee) => employee.id === 'fictional-directory-row'), false);
    assert.equal(migrated.employeeRoster?.some((employee) => employee.id === 'fictional-directory-row-without-email'), false);
    assert.ok(migrated.employeeRoster?.[0].id);
    assert.equal(migrated.tasks.find((task) => task.id === preservedTask.id)?.assigneeId, null);
    assert.equal(migrated.tasks.find((task) => task.id === preservedTask.id)?.assigneeEmployeeId, null);
    assert.equal(JSON.parse(values.get(STORAGE_KEY)!).schemaVersion, SCHEMA_VERSION);
  });
});

test('unsupported or corrupt browser data is surfaced and never replaced with an empty seed', () => {
  withLocalStorage((values) => {
    const unsupportedDb = emptyDB();
    unsupportedDb.schemaVersion = 1;
    const unsupported = JSON.stringify(unsupportedDb);
    values.set(STORAGE_KEY, unsupported);
    let seeded = false;
    assert.throws(
      () => configureStore(new LocalStorageAdapter(STORAGE_KEY), () => { seeded = true; return buildDemoDB(); }),
      (error: unknown) => error instanceof AppError && /not supported/.test(error.message),
    );
    assert.equal(seeded, false);
    assert.equal(values.get(STORAGE_KEY), unsupported);

    values.set(STORAGE_KEY, '{broken');
    assert.throws(() => new LocalStorageAdapter(STORAGE_KEY).load(), /not valid JSON/);
    assert.equal(values.get(STORAGE_KEY), '{broken');
  });
});
