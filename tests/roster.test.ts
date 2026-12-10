import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyPlatformDB, initializeLocalPlatformOwner, registerAgency } from '../src/data/workspace.ts';
import { configureStore, MemoryAdapter, getDB } from '../src/data/store.ts';
import { importRoster } from '../src/data/roster.ts';
import { createUser } from '../src/data/services.ts';
import type { RegisterAgencyInput } from '../src/data/workspace.ts';

const rows = [{ name: 'Fictional employee', team: 'New Team', jobTitle: 'Enthusiast' }];
function setup(name = 'Opositive') {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const platformAdmin = initializeLocalPlatformOwner('Platform Admin', 'platform@example.com', 'only-local-test-password');
  const input: RegisterAgencyInput = {
    name, legalName: `${name} Ltd`, website: 'https://agency.example', industry: 'Services',
    administratorName: `${name} Admin`, workEmail: `${name.toLowerCase()}@agency.example`, phone: '+1 555 123 4567',
    country: 'US', timeZone: 'America/New_York', currency: 'USD', logoDataUrl: '', plan: 'Trial', status: 'Active',
    localPassword: 'local-rehearsal-password',
  };
  const agency = registerAgency(platformAdmin.id, input);
  return getDB().users.find((user) => user.agencyId === agency.id)!;
}

test('directory import persists for the selected agency without account creation', () => {
  const admin = setup();
  assert.deepEqual(importRoster(admin.id, rows), { added: 1, updated: 0, skipped: 0 });
  const agencyId = admin.agencyId;
  assert.equal(getDB().employeeRoster?.[0].agencyId, agencyId);
  assert.ok(getDB().employeeRoster?.[0].id);
  assert.equal(getDB().employeeRoster?.[0].name, rows[0].name);
  assert.equal(getDB().users.length, 2);
  assert.deepEqual(importRoster(admin.id, rows), { added: 0, updated: 0, skipped: 1 });
  assert.equal(getDB().employeeRoster?.length, 1);
});

test('unauthorized and invalid roster imports leave existing data unchanged', () => {
  const admin = setup();
  const initial = [{ ...rows[0], officialEmail: 'person@agency.example' }];
  importRoster(admin.id, initial);
  assert.throws(() => importRoster('unknown', rows));
  assert.throws(() => importRoster(admin.id, [...rows, ...rows]));
  assert.throws(() => importRoster(admin.id, [{ name: 'bad' }]));
  assert.throws(() => importRoster(admin.id, [{ ...rows[0], officialEmail: 'not-an-email' }]));
  assert.equal(getDB().employeeRoster?.length, 1);
});

test('the private roster cannot be imported into another agency or create logins', () => {
  const firstAdmin = setup('First');
  assert.throws(() => importRoster(firstAdmin.id, rows));
  const opositiveAdmin = setup('Opositive');
  importRoster(opositiveAdmin.id, [{ ...rows[0], officialEmail: 'person@opositive.example' }]);
  const platformAdmin = getDB().users.find((user) => user.role === 'platform_owner')!;
  const secondAgency = registerAgency(platformAdmin.id, {
    name: 'Second', legalName: 'Second Ltd', website: 'https://second.example', industry: 'Services',
    administratorName: 'Second Admin', workEmail: 'second@agency.example', phone: '+1 555 222 3344',
    country: 'US', timeZone: 'America/New_York', currency: 'USD', logoDataUrl: '', plan: 'Trial', status: 'Active',
    localPassword: 'second-local-password',
  });
  const secondAdmin = getDB().users.find((user) => user.agencyId === secondAgency.id)!;
  assert.throws(() => importRoster(secondAdmin.id, [{ name: 'Another fictional employee', team: 'Other', jobTitle: 'Analyst' }]));
  assert.deepEqual(getDB().employeeRoster?.map((row) => row.agencyId), [opositiveAdmin.agencyId]);
  assert.equal(getDB().users.some((user) => user.name === 'Fictional employee' && user.role !== 'super_admin'), false);
});

test('merge import preserves records and only updates explicit duplicate matches when selected', () => {
  const admin = setup();
  importRoster(admin.id, [{ ...rows[0], officialEmail: 'person@opositive.example', employeeCode: 'P-1', skills: ['SEO'] }]);
  assert.deepEqual(importRoster(admin.id, [{ ...rows[0], team: 'Content', officialEmail: 'person@opositive.example' }]), { added: 0, updated: 0, skipped: 1 });
  assert.deepEqual(importRoster(admin.id, [{ ...rows[0], team: 'Content', officialEmail: 'person@opositive.example' }], 'update'), { added: 0, updated: 1, skipped: 0 });
  const saved = getDB().employeeRoster?.[0];
  assert.equal(saved?.team, 'Content');
  assert.equal(saved?.employeeCode, 'P-1');
  const savedId = saved?.id;
  assert.ok(savedId);
  assert.equal(getDB().employeeRoster?.[0].id, savedId);
  assert.deepEqual(saved?.skills, ['SEO']);
  assert.equal(getDB().users.length, 2);
});

test('directory IDs can be linked explicitly to accounts without changing import activation behavior', () => {
  const admin = setup();
  const email = 'person@opositive.example';
  importRoster(admin.id, [{ ...rows[0], officialEmail: email }]);
  const entry = getDB().employeeRoster?.[0];
  assert.ok(entry?.id);
  assert.equal(getDB().users.length, 2);
  const account = createUser(admin.id, {
    name: entry!.name, email, role: 'seo_exec', designation: entry!.jobTitle, department: 'SEO',
    teamId: null, managerId: null, companyId: null, phone: '', employeeId: entry!.id,
    demoPassword: 'local-only-password',
  });
  assert.equal(account.employeeId, entry!.id);
  assert.throws(() => importRoster(admin.id, [{ ...rows[0], officialEmail: 'changed@opositive.example' }], 'update'), /linked employee email/);
});

test('roster import validates capacity, skills and duplicate names', () => {
  const admin = setup();
  assert.throws(() => importRoster(admin.id, [{ ...rows[0], weeklyCapacityHours: 200 }]));
  assert.throws(() => importRoster(admin.id, [rows[0], { ...rows[0], officialEmail: 'different@example.com' }]));
  assert.equal(getDB().employeeRoster?.length || 0, 0);
});
