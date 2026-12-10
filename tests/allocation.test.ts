import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoDB } from './fixtures/demoSeed.ts';
import { recommendAssignees } from '../src/core/allocation.ts';

test('allocation suggestions use local skills and declared capacity without sending employee data', () => {
  const db = buildDemoDB(new Date('2026-12-10T12:00:00Z'));
  const project = db.projects.find((item) => item.status === 'Active')!;
  const candidates = db.users.filter((user) => user.active && user.role === 'seo_exec');
  assert.ok(candidates.length >= 2);
  project.demo = false;
  project.pilotRehearsal = false;
  project.agencyId = undefined;
  for (const user of candidates) user.agencyId = undefined;
  const [first, second] = candidates;
  first.skills = ['SaaS technical SEO'];
  first.weeklyCapacityHours = 40;
  db.employeeRoster = [{
    id: 'employee_first',
    agencyId: undefined,
    name: first.name,
    team: 'SEO',
    jobTitle: first.designation,
    officialEmail: first.email,
    skills: ['SaaS'],
    weeklyCapacityHours: 40,
  }];
  const recommendations = recommendAssignees(db, 'SEO', project.id, '2026-12-20', 'SaaS SEO audit');
  assert.deepEqual(recommendations.map((item) => item.userId), [first.id]);
  assert.ok(recommendations[0].reasons.some((reason) => /Declared skills match/.test(reason)));
  assert.ok(recommendations[0].reasons.some((reason) => /weekly hours remain/.test(reason)));
  assert.equal(recommendations.some((item) => item.userId === second.id), false);
});

test('directory entries without an authorized active account are not assigned', () => {
  const db = buildDemoDB(new Date('2026-12-10T12:00:00Z'));
  const project = db.projects.find((item) => item.status === 'Active')!;
  project.demo = false;
  project.pilotRehearsal = false;
  project.agencyId = undefined;
  db.employeeRoster = [{ id: 'employee_private', agencyId: undefined, name: 'Private Employee', team: 'SEO', jobTitle: 'Executive', officialEmail: 'not-a-login@example.com' }];
  assert.deepEqual(recommendAssignees(db, 'SEO', project.id, '2026-12-20'), []);
});
