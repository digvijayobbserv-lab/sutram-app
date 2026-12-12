import test from 'node:test';
import assert from 'node:assert/strict';
import { configureStore, MemoryAdapter, getDB } from '../src/data/store.ts';
import { createEmptyPlatformDB, registerLocalTrial } from '../src/data/workspace.ts';
import { approveProject, setProjectStatus } from '../src/data/services.ts';
import { adminSections, projectLimit } from '../src/core/trial.ts';
import type { Project } from '../src/core/types.ts';

const input = {
  name: 'Test agency', administratorName: 'Test Admin', website: 'https://agency.example',
  phone: '0000000000', workEmail: 'admin@agency.example', localPassword: 'test-only',
};

test('trial starts with one administrator and no operational records', () => {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const user = registerLocalTrial(input);
  const db = getDB();
  assert.equal(user.role, 'super_admin');
  assert.equal(user.employeeCode, null);
  assert.equal(db.agencies[0].plan, 'Trial');
  assert.equal(db.users.length, 1);
  for (const rows of [db.companies, db.projects, db.tasks, db.invoices, db.teams]) assert.equal(rows.length, 0);
  assert.throws(() => registerLocalTrial(input), /already registered/);
  assert.equal(getDB().agencies.length, 1);
  assert.deepEqual(adminSections.map(([label]) => label),
    ['Overview', 'Projects', 'Team', 'My Tasks', 'Finance', 'Reports', 'Integrations', 'Settings']);
});

test('approval and resumption share an agency-specific active project limit', () => {
  configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  const user = registerLocalTrial(input);
  const db = getDB();
  const project = (id: string, status: Project['status']) => ({
    id, agencyId: user.agencyId, status, approvedAt: '2026-01-01', contacts: [], services: [],
    team: {}, commercial: {},
  } as Project);
  db.projects.push(project('1', 'Active'), project('2', 'Active'), project('3', 'Active'),
    project('4', 'On Hold'), project('5', 'Pending Approval'), { ...project('6', 'Active'), agencyId: 'other' });
  const resume = () => setProjectStatus(user.id, '4', 'Active', 'Resume');
  assert.throws(resume, /allows 3 active projects/);
  assert.throws(() => approveProject(user.id, '5', true), /allows 3 active projects/);
  assert.equal(getDB().projects[3].status, 'On Hold');
  setProjectStatus(user.id, '1', 'On Hold', 'Pause');
  assert.throws(resume, (error: Error) => /Basic information/.test(error.message) && !/allows 3/.test(error.message));
  assert.equal(projectLimit('Trial'), 3);
  assert.equal(projectLimit('Enterprise'), Infinity);
});
