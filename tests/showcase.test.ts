import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { configureStore, MemoryAdapter, getDB } from '../src/data/store.ts';
import { emptyDB } from '../src/data/empty.ts';
import { uid } from '../src/core/util.ts';
import { createShowcaseDB, showcaseDepartments, SHOWCASE_DOMAIN } from '../src/data/showcase.ts';
import { extractDocumentText } from '../server/documentText.ts';
import { analyzeContractText, toSowExtraction } from '../src/core/contractIntel.ts';
import { normaliseExtraction } from '../src/core/sowPlan.ts';
import { buildExecutionPlan } from '../src/core/executionPlan.ts';
import { launchOnboardedClient } from '../src/data/aiOnboarding.ts';
import type { Project, SowDeliverable } from '../src/core/types.ts';

test('showcase: 88 anonymized profiles in 18 departments, five reference clients, linked logins', () => {
  configureStore(new MemoryAdapter(), emptyDB);
  const db = createShowcaseDB();
  const agency = db.agencies[0];
  assert.equal(agency.name, 'Opositive');
  const roster = (db.employeeRoster || []).filter((r) => r.agencyId === agency.id);
  assert.equal(roster.length, 88);
  assert.equal(new Set(roster.map((r) => r.team)).size, 18);
  assert.equal(showcaseDepartments().reduce((a, d) => a + d.size, 0), 88);
  assert.ok(roster.every((r) => r.officialEmail?.endsWith('@' + SHOWCASE_DOMAIN)), 'only reserved .invalid addresses');
  assert.ok(roster.every((r) => !/@(gmail|opositive)\./i.test(r.officialEmail || '')));
  const clients = db.projects.filter((p) => p.agencyId === agency.id).map((p) => p.productName).sort();
  assert.deepEqual(clients, ['Godrej Koerber', 'Newristics', 'Novo Shoes Group', 'Sunsure Energy', 'Tempsens']);
  assert.ok(db.projects.every((p) => /ILLUSTRATIVE/.test(p.description)), 'every client is labelled illustrative');
  const linked = db.users.filter((u) => u.agencyId === agency.id && u.employeeId && roster.some((r) => r.id === u.employeeId));
  assert.ok(linked.length >= 50, `delivery staff have linked logins (${linked.length})`);
  assert.equal(new Set(linked.map((u) => u.employeeId)).size, linked.length, 'one login per profile');
  assert.ok(db.users.some((u) => u.role === 'super_admin' && u.agencyId === agency.id && u.demoPassword));
});

test('showcase: AI onboarding plans and assigns a new client to the anonymized team', () => {
  configureStore(new MemoryAdapter(), createShowcaseDB);
  const db = getDB();
  const admin = db.users.find((u) => u.role === 'super_admin' && u.agencyId)!;
  const text = extractDocumentText('c.docx', '', readFileSync('samples/contracts/brightpaw-signed-seo-agreement.docx')).text;
  const analysis = analyzeContractText(text);
  const deliverables: SowDeliverable[] = normaliseExtraction(toSowExtraction(analysis, 'Brightpaw'), () => uid('sd')).map(({ sourceQuote: _q, confidence: _c, notes: _n, originalQty: _o, originalPeriod: _p, ...d }) => d);
  const pick = (role: string) => db.users.find((u) => u.role === role && u.agencyId === admin.agencyId && u.employeeId)!;
  const team: Project['team'] = { accountManagerId: pick('account_manager').id, projectManagerId: null, seoTlId: pick('seo_tl').id, contentTlId: pick('content_tl').id, techTlId: pick('tech_tl').id, outreachTlId: pick('outreach_tl').id, memberIds: [] };
  const draft = { id: 'draft', agencyId: admin.agencyId, productName: 'Brightpaw', industry: 'Pet care e-commerce', services: analysis.services.value || [], team } as unknown as Project;
  const plan = buildExecutionPlan(db, draft, deliverables, '2027-01', '2027-01', true);
  assert.equal(plan.unassigned, 0);
  assert.ok(new Set(plan.tasks.map((t) => t.assigneeId)).size >= 8, 'work is spread across the team');
  const result = launchOnboardedClient(admin.id, {
    basic: { productName: 'Brightpaw', companyName: analysis.clientName.value!, founderName: '', website: 'https://brightpaw.example', industry: 'Pet care e-commerce', businessModel: '', startDate: analysis.startDate.value!, city: '', state: '', country: 'India', description: '', targetAudience: '', targetLocation: '', objectives: '' },
    contact: { name: 'A. Sample', designation: 'Director', email: 'a.sample@brightpaw.example', phone: '' },
    team, services: analysis.services.value!, deliverables, competitors: [],
    commercial: { retainer: analysis.monthlyFee.value!, billingFrequency: 'Monthly', billingModel: 'Prepaid', agreementStart: analysis.startDate.value!, agreementEnd: analysis.endDate.value!, additionalBudget: 0, taxRate: 18, notes: '' },
    month: '2027-01', tasks: plan.tasks, clientDependencies: [],
  });
  assert.equal(getDB().projects.find((p) => p.id === result.projectId)!.status, 'Active');
  assert.equal(result.taskIds.length, plan.tasks.length);
});
