import test from 'node:test';
import assert from 'node:assert/strict';
import { configureStore, MemoryAdapter, getDB } from '../src/data/store.ts';
import { createEmptyPlatformDB, initializeLocalPlatformOwner, registerAgency } from '../src/data/workspace.ts';
import type { RegisterAgencyInput } from '../src/data/workspace.ts';
import { importPilot } from '../src/data/pilot.ts';
import { importRoster } from '../src/data/roster.ts';
import { projectsFor, tasksFor } from '../src/data/queries.ts';
import { generateInvoices, saveInvoice, login } from '../src/data/services.ts';

const fixtures = Array.from({ length: 5 }, (_, i) => ({ name: `Example ${i}`, brand: `Example brand ${i}`, service: 'SEO', tasks: [{ name: 'Audit', team: 'SEO', quantity: 2 }, { name: 'Content plan', team: 'Content', quantity: 1 }] }));
const input: RegisterAgencyInput = {
  name: 'Opositive', legalName: 'Opositive Services Pvt Ltd', website: 'https://opositive.example', industry: 'Digital Marketing',
  administratorName: 'Agency Admin', workEmail: 'admin@opositive.example', phone: '+91 9876543210', country: 'India',
  timeZone: 'Asia/Kolkata', currency: 'INR', logoDataUrl: '', plan: 'Trial', status: 'Active', localPassword: 'local-rehearsal-password',
};

test('a legacy bulk import cannot exceed the trial limit', () => {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const owner = initializeLocalPlatformOwner('Test Owner', 'owner@example.com', 'local-test-only');
  const agency = registerAgency(owner.id, input);
  const admin = getDB().users.find((user) => user.agencyId === agency.id)!;
  assert.throws(() => importPilot(admin.id, fixtures, 'local-test-only'), /active project limit/);
  assert.equal(getDB().projects.length, 0);
});

test('private pilot is separate, Opositive-only and requires its selected workspace', () => {
  const adapter = new MemoryAdapter(); configureStore(adapter, createEmptyPlatformDB);
  const platformAdmin = initializeLocalPlatformOwner('Platform Admin', 'platform@example.com', 'only-local-test-password');
  const otherAgency = registerAgency(platformAdmin.id, { ...input, name: 'Other Agency', legalName: 'Other Ltd', workEmail: 'other@agency.example' });
  const otherAdmin = getDB().users.find((user) => user.agencyId === otherAgency.id)!;
  assert.throws(() => importPilot(otherAdmin.id, fixtures, 'pilot-test-secret'));
  const agency = registerAgency(platformAdmin.id, { ...input, plan: 'Enterprise' });
  const admin = getDB().users.find((user) => user.agencyId === agency.id)!;
  importRoster(admin.id, [{ name: 'Private Test', team: 'scrub', jobTitle: 'Analyst', officialEmail: 'test@scrub.example' }]);
  assert.throws(() => importPilot(admin.id, fixtures, '1234567'), /8 characters/);
  assert.throws(() => importPilot('bad', fixtures, 'pilot-test-secret'));
  assert.deepEqual(importPilot(admin.id, fixtures, '12345678'), { clients: 5, tasks: 10 });
  configureStore(adapter, createEmptyPlatformDB);
  const db = getDB();
  assert.equal(db.companies.length, 5);
  assert.equal(db.dependencies.filter((row) => row.agencyId === agency.id).length, 5);
  assert.equal(db.employeeRoster?.filter((row) => row.agencyId === agency.id).length, 1);
  assert.equal(db.users.some((user) => user.name === 'Private Test'), false);
  for (const user of db.users.filter((row) => row.role === 'client_admin' && row.agencyId === agency.id)) {
    assert.equal(projectsFor(db, user).length, 1);
    assert.equal(tasksFor(db, user).length, 0);
    assert.equal(user.clientId, user.companyId);
  }
  assert.equal(login('client1@pilot.example', '12345678', 'client').role, 'client_admin');
  assert.throws(() => login('client1@pilot.example', '12345678', 'agency'));
  assert.equal(generateInvoices(admin.id, db.deployments[0].month).created.length, 0);
  assert.throws(() => saveInvoice(admin.id, { projectId: db.projects[0].id, billingMonth: db.deployments[0].month, invoiceDate: '2026-12-01', dueDate: '2026-12-15', retainer: 100, additional: 0, discount: 0, taxRate: 0, notes: '' }));
  assert.throws(() => importPilot(admin.id, fixtures, 'pilot-test-secret'));
  assert.equal(getDB().companies.length, 5);
});
