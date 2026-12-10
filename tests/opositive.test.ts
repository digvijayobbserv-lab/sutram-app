import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyPlatformDB, initializeLocalPlatformOwner, registerAgency } from '../src/data/workspace.ts';
import { configureStore, MemoryAdapter, getDB } from '../src/data/store.ts';
import { login, createUser, createProjectDraft } from '../src/data/services.ts';
import { can, canSeeProject } from '../src/core/permissions.ts';
import { globalSearch, tasksFor } from '../src/data/queries.ts';
import type { RegisterAgencyInput } from '../src/data/workspace.ts';

const agencyInput = (name = 'Opositive'): RegisterAgencyInput => ({
  name, legalName: `${name} Services Pvt Ltd`, website: 'https://agency.example', industry: 'Digital Marketing',
  administratorName: 'Agency Admin', workEmail: `${name.toLowerCase()}@agency.example`, phone: '+91 9876543210',
  country: 'India', timeZone: 'Asia/Kolkata', currency: 'INR', logoDataUrl: '', plan: 'Trial', status: 'Active',
  localPassword: 'local-rehearsal-password',
});

test('fresh platform has no agency or operational records', () => {
  const d = createEmptyPlatformDB();
  assert.equal(d.settings.agencyName, 'Sutram');
  assert.equal(d.agencies.length, 0);
  for (const [key, value] of Object.entries(d)) if (Array.isArray(value)) assert.equal(value.length, 0, key);
});

test('first-time setup creates only a Product Owner; platform login is distinct', () => {
  const adapter = new MemoryAdapter(); configureStore(adapter, createEmptyPlatformDB);
  assert.throws(() => initializeLocalPlatformOwner('Too Short', 'short@example.com', '1234567'), /8 characters/);
  const admin = initializeLocalPlatformOwner('Platform Admin', 'platform@example.com', '12345678');
  assert.throws(() => initializeLocalPlatformOwner('Other', 'other@example.com', '12345678'));
  configureStore(adapter, createEmptyPlatformDB);
  assert.equal(getDB().agencies.length, 0);
  assert.equal(getDB().companies.length, 0);
  assert.equal(login('platform@example.com', '12345678', 'product_owner').id, admin.id);
  assert.throws(() => login('platform@example.com', '12345678', 'agency'));
  assert.throws(() => login('admin@sutram.demo', 'Demo@123', 'product_owner'));
});

test('Agency Master registers an empty agency and separate agency login', () => {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const platformAdmin = initializeLocalPlatformOwner('Platform Admin', 'platform@example.com', 'only-local-test-password');
  assert.throws(() => registerAgency(platformAdmin.id, { ...agencyInput('Short'), localPassword: '1234567' }), /8 characters/);
  const registeredAgencyInput = { ...agencyInput(), localPassword: '12345678' };
  const agency = registerAgency(platformAdmin.id, registeredAgencyInput);
  const agencyAdmin = getDB().users.find((user) => user.agencyId === agency.id)!;
  assert.equal(agency.name, 'Opositive');
  assert.equal(agencyAdmin.role, 'super_admin');
  assert.equal(agencyAdmin.email, agency.workEmail);
  assert.equal(login(agencyAdmin.email, registeredAgencyInput.localPassword, 'agency').id, agencyAdmin.id);
  assert.throws(() => login(agencyAdmin.email, registeredAgencyInput.localPassword, 'product_owner'));
  assert.equal(getDB().agencies.length, 1);
  assert.equal(getDB().companies.length, 0);
  assert.equal(getDB().projects.length, 0);
  assert.equal(getDB().tasks.length, 0);
  assert.equal(getDB().invoices.length, 0);
  assert.throws(() => registerAgency('unknown', agencyInput('Another')));
  assert.throws(() => registerAgency(platformAdmin.id, agencyInput()));
  assert.throws(() => registerAgency(platformAdmin.id, { ...agencyInput('Bad URL'), website: 'not-a-url' }));
});

test('agency IDs scope normal project visibility and client IDs identify customer records', () => {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const platformAdmin = initializeLocalPlatformOwner('Platform Admin', 'platform@example.com', 'only-local-test-password');
  const first = registerAgency(platformAdmin.id, agencyInput('First'));
  const second = registerAgency(platformAdmin.id, agencyInput('Second'));
  const firstAdmin = getDB().users.find((user) => user.agencyId === first.id)!;
  const secondAdmin = getDB().users.find((user) => user.agencyId === second.id)!;
  const project = createProjectDraft(firstAdmin.id, {
    productName: 'First Agency Project', companyName: 'First Agency Client', founderName: '', website: 'https://client.example',
    industry: 'Technology', businessModel: '', startDate: '2026-01-01', city: '', state: '', country: 'India',
    description: '', targetAudience: '', targetLocation: '', objectives: '',
  });
  assert.equal(project.agencyId, first.id);
  assert.equal(project.clientId, project.companyId);
  assert.equal(canSeeProject(firstAdmin, project, getDB()), true);
  assert.equal(canSeeProject(secondAdmin, project, getDB()), false);
  assert.equal(can(firstAdmin, 'create', 'users'), true);
});

test('finance role cannot view project and task modules; finance search excludes employees', () => {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const productOwner = initializeLocalPlatformOwner('Local Test', 'test@example.com', 'only-test-password');
  const agency = registerAgency(productOwner.id, agencyInput('LocalTestAgency'));
  const admin = getDB().users.find((user) => user.agencyId === agency.id)!;
  assert.throws(() => createUser(admin.id, { name: 'No password', email: 'no-pass@example.com', role: 'seo_exec', designation: '', department: 'SEO', teamId: null, managerId: null, companyId: null, phone: '' }), /unique local test password/);
  assert.throws(() => createUser(admin.id, { name: 'Short password', email: 'short-pass@example.com', role: 'seo_exec', designation: '', department: 'SEO', teamId: null, managerId: null, companyId: null, phone: '', demoPassword: '1234567' }), /8 characters/);
  const finance = createUser(admin.id, { name: 'Finance test', email: 'fin@example.com', role: 'finance_exec', department: 'Finance', designation: '', teamId: null, managerId: null, companyId: null, phone: '', demoPassword: 'only-test-password2' });
  assert.equal(can(finance, 'view', 'finance'), true); assert.equal(can(finance, 'view', 'projects'), false); assert.equal(can(finance, 'view', 'tasks'), false);
  assert.deepEqual(tasksFor(getDB(), finance), []); assert.deepEqual(globalSearch(getDB(), finance, 'Local Test'), []);
});
