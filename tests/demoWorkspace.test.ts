import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalDemoDB, DEMO_PASSWORD, importOptionalArtoreal } from '../src/data/demoWorkspace.ts';
import { configureStore, getDB, MemoryAdapter } from '../src/data/store.ts';
import { projectsFor } from '../src/data/queries.ts';
import { can } from '../src/core/permissions.ts';

const clientNames = ['Tempsens', 'Novo Shoes Group', 'Sunsure Energy', 'Newristics', 'Godrej Koerber'];
const teams = ['Analyst', 'Backlink', 'BGC', 'Business Development', 'CAT', 'Client Servicing', 'Content', 'Finance & Administration', "Founder's office", 'IT & Technology', 'Operations', 'Outreach', 'People & Culture', 'Reddit', 'scrub', 'SEO', 'SGV', 'Strategy & Innovation'];
const pilot = clientNames.map((brand, index) => ({
  name: `Private legal name ${index}`,
  brand,
  service: 'SEO',
  tasks: [
    { name: `Audit ${index}`, team: 'SEO', quantity: 2 },
    { name: `Content ${index}`, team: 'Content', quantity: 1 },
    { name: `Outreach ${index}`, team: 'Outreach', quantity: 1 },
  ],
}));
const roster = Array.from({ length: 88 }, (_, index) => ({
  name: `Private employee ${index + 1}`,
  team: teams[index % teams.length],
  jobTitle: `Designation ${index + 1}`,
  ...(index < 81 ? { officialEmail: `employee${index + 1}@private-demo.invalid` } : {}),
}));

test('local demo initialization creates one isolated, simulated Opositive workspace', () => {
  const db = createLocalDemoDB(pilot, roster);
  assert.equal(db.agencies.length, 1);
  assert.equal(db.agencies[0].name, 'Opositive');
  assert.deepEqual(db.companies.map((company) => company.name), clientNames);
  assert.equal(db.projects.length, 5);
  assert.equal(db.employeeRoster?.length, 88);
  assert.equal(new Set(db.employeeRoster?.map((row) => row.team)).size, 18);
  assert.equal(db.users.filter((user) => user.role === 'client_admin').length, 5);
  assert.equal(db.users.some((user) => user.email.startsWith('employee')), false);
  assert.ok(db.users.every((user) => user.demoPassword === DEMO_PASSWORD));
  assert.ok(db.projects.every((project) => project.demo && !project.pilotRehearsal && !project.commercial.agreementStart && !project.commercial.agreementEnd));
  assert.ok(db.invoices.every((invoice) => invoice.status === 'Draft' && invoice.notes.includes('SIMULATED DRAFT ONLY')));
  assert.equal(db.deployments.length, 5);
  assert.equal(db.approvals.length, 5);
  assert.equal(db.reports.length, 5);
  assert.equal(db.backlog.length, 5);
  assert.equal(db.tasks.length, 25);
  assert.deepEqual(new Set(db.tasks.map((task) => task.status)), new Set(['Blocked', 'In Progress', 'QA Approved', 'Submitted for QA', 'Rework Required', 'Completed', 'Assigned']));
  assert.ok(db.tasks.every((task) => task.estimatedHours && task.estimatedHours > 0));
  assert.ok(db.tasks.every((task) => db.users.find((user) => user.id === task.assigneeId)?.email.endsWith('@sample.sutram.invalid')));
  const people = db.users.find((user) => user.role === 'people_exec')!;
  const reddit = db.users.find((user) => user.role === 'reddit_exec')!;
  const finance = db.users.find((user) => user.role === 'finance_exec')!;
  assert.equal(can(people, 'view', 'hr'), true);
  assert.equal(can(people, 'view', 'finance'), false);
  assert.equal(can(reddit, 'view', 'tasks'), true);
  assert.equal(can(finance, 'view', 'finance'), true);
  for (const client of db.users.filter((user) => user.role === 'client_admin')) {
    const visible = projectsFor(db, client);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].companyId, client.companyId);
    assert.ok(client.email.endsWith('.invalid'));
  }
});

test('local demo refuses partial private roster and wrong pilot shape', () => {
  assert.throws(() => createLocalDemoDB(pilot, roster.slice(0, 87)), /88-record/);
  assert.throws(() => createLocalDemoDB(pilot.slice(0, 4), roster), /exactly 5/);
});

test('Artoreal imports once as a separate optional sixth simulation client', () => {
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  const keys = ['window', 'localStorage', 'sessionStorage'];
  for (const key of keys) descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => store.delete(key),
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { protocol: 'http:', hostname: 'localhost' } } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  try {
    store.set('sutram.local.active-store', 'demo');
    const db = createLocalDemoDB(pilot, roster);
    configureStore(new MemoryAdapter(), () => db);
    const actor = db.users.find((user) => user.role === 'super_admin' && user.agencyId)!;
    const optional = [{ name: 'Artoreal Example Pvt Ltd', brand: 'Artoreal', service: 'SEO', tasks: [{ name: 'Technical review', team: 'Technical', quantity: 1 }] }];
    importOptionalArtoreal(actor.id, optional);
    assert.equal(getDB().companies.length, 6);
    assert.equal(getDB().companies.filter((company) => company.name === 'Artoreal').length, 1);
    assert.equal(getDB().projects.filter((project) => project.productName === 'Artoreal').length, 1);
    assert.ok(getDB().invoices.find((invoice) => invoice.companyId === getDB().companies.find((company) => company.name === 'Artoreal')?.id)?.notes.includes('SIMULATED DRAFT ONLY'));
    assert.throws(() => importOptionalArtoreal(actor.id, optional), /not already present|Optional demo import/);
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  }
});
