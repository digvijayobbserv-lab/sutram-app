// AI onboarding pipeline: signed contract -> analysis -> SOW -> monthly plan -> allocation ->
// admin approval -> assigned tasks -> QA. Uses the real document extractor on the fictional
// sample contract (DOCX and Word-exported PDF) and the real domain services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { configureStore, MemoryAdapter, getDB } from '../src/data/store.ts';
import { buildDemoDB } from './fixtures/demoSeed.ts';
import { setNow, uid } from '../src/core/util.ts';
import { extractDocumentText, wordXmlToText, DocumentError } from '../server/documentText.ts';
import { pageProfile } from '../server/onboardAnalyze.ts';
import { analyzeContractText, reviewItems, toSowExtraction, findDates, parseAmount, extractDeliverables } from '../src/core/contractIntel.ts';
import { normaliseExtraction } from '../src/core/sowPlan.ts';
import { buildExecutionTasks, buildExecutionPlan, splitQty } from '../src/core/executionPlan.ts';
import { recommendAssignees } from '../src/core/allocation.ts';
import { launchOnboardedClient, addSampleDeliveryTeam } from '../src/data/aiOnboarding.ts';
import { draftReportFromWork } from '../src/core/reportDraft.ts';
import * as S from '../src/data/services.ts';
import type { Project, SowDeliverable } from '../src/core/types.ts';

const DOCX = 'samples/contracts/brightpaw-signed-seo-agreement.docx';
const PDF = 'samples/contracts/brightpaw-signed-seo-agreement.pdf';

test('DOCX and Word-exported PDF contracts give the same key terms and deliverables', () => {
  for (const file of [DOCX, PDF]) {
    const doc = extractDocumentText(file, '', readFileSync(file));
    const a = analyzeContractText(doc.text);
    assert.equal(a.clientName.value, 'Brightpaw Pet Care Private Limited', file);
    assert.equal(a.startDate.value, '2027-01-01');
    assert.equal(a.endDate.value, '2027-12-31');
    assert.equal(a.durationMonths.value, 12);
    assert.equal(a.currency.value, 'INR');
    assert.equal(a.monthlyFee.value, 150000);
    assert.equal(a.contractValue.value, 1800000);
    assert.equal(a.taxRate.value, 18);
    assert.equal(a.billingFrequency.value, 'Monthly');
    assert.equal(a.billingModel.value, 'Prepaid');
    assert.equal(a.paymentTermsDays.value, 15);
    assert.equal(a.kpis.length, 3);
    assert.ok(a.approvals.some((c) => /written approval/.test(c.text)));
    assert.ok(a.responsibilities.some((c) => c.party === 'Client' && /Search Console/.test(c.text)));
    const names = a.deliverables.map((d) => `${d.name}|${d.quantity}|${d.quantityPeriod}`);
    for (const expected of ['SEO blog articles (1,200+ words)|8|per_month', 'Backlinks from DA 40+ websites|20|per_month', 'On-page optimisation of priority pages|10|per_month', 'Google Business Profile posts|2|per_week', 'Technical SEO audit|1|per_quarter', 'Monthly performance report and review call|1|per_month', 'Website migration SEO checklist|1|one_time']) {
      assert.ok(names.includes(expected), `${file}: missing ${expected}; got ${names.join(', ')}`);
    }
    assert.ok(a.deliverables.every((d) => d.sourceQuote.length > 5), 'every deliverable has a source quote');
  }
});

test('missing and ambiguous contract terms are flagged, never invented', () => {
  const a = analyzeContractText('Scope. The Agency will write 4 blog posts per month and 2 guest posts per month for the Client. Fees to be agreed.');
  assert.equal(a.startDate.value, null);
  assert.equal(a.monthlyFee.value, null);
  assert.equal(a.currency.value, null);
  assert.equal(a.deliverables.length, 2);
  const review = reviewItems(a);
  for (const field of ['startDate', 'endDate', 'durationMonths', 'monthlyFee', 'currency', 'kpis', 'approvals']) {
    assert.ok(review.some((r) => r.field === field && r.severity === 'missing'), `expected ${field} to be flagged`);
  }
  const conflict = analyzeContractText('The term is twelve (12) months. This Agreement commences on 1 April 2027 and ends on 30 September 2027. Retainer of INR 50,000 per month. Total contract value is INR 9,00,000.');
  assert.ok(conflict.ambiguities.some((q) => /does not match the start and end dates/.test(q)));
  assert.ok(conflict.ambiguities.some((q) => /not the monthly fee × term/.test(q)));
});

test('date and amount parsing', () => {
  assert.deepEqual(findDates('from 1st March, 2027 to March 31, 2028 and 2027-05-09 or 05/06/2027').map((d) => d.iso), ['2027-03-01', '2028-03-31', '2027-05-09', '2027-06-05']);
  assert.equal(parseAmount('1,50,000'), 150000);
  assert.equal(parseAmount('2.5 lakh'), 250000);
  assert.equal(parseAmount('12k'), 12000);
  assert.equal(extractDeliverables('Notice must be given within 30 days per month.').length, 0);
});

test('document extraction rejects unsupported and unreadable files', () => {
  assert.throws(() => extractDocumentText('a.doc', 'application/msword', Buffer.from('not a real doc file at all')), DocumentError);
  assert.throws(() => extractDocumentText('a.pdf', 'application/pdf', Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF')), /No readable text/);
  assert.match(wordXmlToText('<w:p><w:r><w:t>A &amp; B</w:t></w:r><w:r><w:tab/><w:t>C</w:t></w:r></w:p>'), /A & B\tC/);
});

test('a minimal hand-built DOCX is read (zip directory + deflate)', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>The Agency shall deliver 6 blog articles per month for the Client starting from 1 February 2027.</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZip([['word/document.xml', Buffer.from(xml)]]);
  const doc = extractDocumentText('t.docx', '', zip);
  assert.match(doc.text, /6 blog articles per month/);
  assert.equal(analyzeContractText(doc.text).deliverables[0].quantity, 6);
});

test('website profile from page data only: structured data, contacts, no invented industry or competitors', () => {
  const html = `<html><head><title>Brightpaw | Pet care</title><meta name="description" content="Vet-approved food and grooming for dogs and cats.">
    <link rel="apple-touch-icon" href="/icon.png">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"PetStore","name":"Brightpaw","logo":"https://brightpaw.example/logo.png","telephone":"+91 98765 43210","address":{"streetAddress":"12 Lake View Road","addressLocality":"Pune","addressCountry":"IN"}}</script></head>
    <body><nav><a href="/">Home</a><a href="/food">Dog Food</a><a href="/grooming">Grooming</a><a href="/contact">Contact</a></nav><a href="mailto:hello@brightpaw.example">Email</a></body></html>`;
  const p = pageProfile(html, 'https://brightpaw.example/');
  assert.equal(p.method, 'page');
  assert.equal(p.companyName.value, 'Brightpaw');
  assert.equal(p.logoUrl.value, 'https://brightpaw.example/logo.png');
  assert.equal(p.overview.value, 'Vet-approved food and grooming for dogs and cats.');
  assert.equal(p.industry.value, 'Pet Store');
  assert.deepEqual(p.productsServices.value, ['Dog Food', 'Grooming']);
  assert.equal(p.productsServices.confidence, 'low');
  assert.equal(p.email.value, 'hello@brightpaw.example');
  assert.equal(p.phone.value, '+91 98765 43210');
  assert.match(p.address.value || '', /Pune/);
  assert.equal(p.targetAudience.value, null);
  assert.equal(p.competitors.value, null);
});

test('execution tasks: batches add up to the contracted quantity, with dates, order and reviewers', () => {
  const sd = (id: string, name: string, monthlyQty: number, team: SowDeliverable['team'], frequency: SowDeliverable['frequency'] = 'Monthly'): SowDeliverable => ({ id, name, monthlyQty, team, ownership: 'Agency', evidence: 'URL', frequency, completionCriteria: 'Done' });
  const ds = [sd('b', 'Blogs', 8, 'Content'), sd('l', 'Backlinks', 20, 'Outreach'), sd('a', 'Audit', 1, 'Technical', 'Quarterly'), sd('r', 'Report', 1, 'Account Management'), sd('m', 'Migration', 1, 'Technical', 'One-time')];
  const jan = buildExecutionTasks(ds, '2027-01', '2027-01', { firstMonth: true, approvalsRequired: true });
  const sumFor = (id: string) => jan.filter((t) => t.deliverableId === id).reduce((a, t) => a + t.quantity, 0);
  assert.equal(sumFor('b'), 8);
  assert.equal(sumFor('l'), 20);
  assert.equal(jan.filter((t) => t.deliverableId === 'b').length, 4);
  assert.ok(jan.some((t) => t.key === 'setup-kickoff' && t.standalone));
  assert.ok(jan.every((t) => t.dueDate >= t.startDate && t.dueDate <= '2027-01-31' && t.startDate >= '2027-01-01'));
  const blog2 = jan.find((t) => t.key === 'b-b2')!;
  assert.deepEqual(blog2.dependsOn, ['b-b1']);
  assert.match(jan.find((t) => t.key === 'b-b1')!.description, /Client approval/);
  assert.equal(jan.find((t) => t.deliverableId === 'r')!.dueDate, '2027-01-31');
  const feb = buildExecutionTasks(ds, '2027-01', '2027-02', { firstMonth: false, approvalsRequired: false });
  assert.equal(feb.some((t) => t.standalone), false);
  assert.equal(feb.some((t) => t.deliverableId === 'a' || t.deliverableId === 'm'), false, 'quarterly and one-time items are not due in month 2');
  assert.deepEqual(splitQty(10, 4), [3, 3, 2, 2]);
});

// ---------------------------------------------------------------- full pipeline on the workspace

const base = buildDemoDB(new Date('2026-12-02T10:00:00'));
configureStore(new MemoryAdapter(), () => structuredClone(base));
setNow('2026-12-11T10:00:00');

test('end to end: contract to assigned tasks, then QA, in one approval', () => {
  const db0 = getDB();
  const admin = db0.users.find((u) => u.role === 'super_admin' && u.agencyId)!;
  const created = addSampleDeliveryTeam(admin.id, 'local-test-pass-1');
  assert.equal(created, 13);
  assert.equal(addSampleDeliveryTeam(admin.id, 'local-test-pass-1'), 0, 'adding the sample team twice creates nobody new');

  const doc = extractDocumentText(DOCX, '', readFileSync(DOCX));
  const analysis = analyzeContractText(doc.text);
  const sow = normaliseExtraction(toSowExtraction(analysis, 'Brightpaw'), () => uid('sd'));
  const deliverables: SowDeliverable[] = sow.map(({ sourceQuote: _q, confidence: _c, notes: _n, originalQty: _o, originalPeriod: _p, ...d }) => d);
  const gbp = deliverables.find((d) => /Google Business/.test(d.name))!;
  assert.equal(gbp.monthlyQty, 8, '2 per week planned as 8 per month');

  const db = getDB();
  const pick = (role: string) => db.users.find((u) => u.role === role && u.agencyId === admin.agencyId && u.email.endsWith('sample-team.sutram.invalid'))!;
  const team: Project['team'] = { accountManagerId: pick('account_manager').id, projectManagerId: null, seoTlId: pick('seo_tl').id, contentTlId: pick('content_tl').id, techTlId: pick('tech_tl').id, outreachTlId: pick('outreach_tl').id, memberIds: [] };
  const draft = { id: 'draft-project', agencyId: admin.agencyId, productName: 'Brightpaw', industry: 'Pet care e-commerce', services: analysis.services.value || [], team } as unknown as Project;
  const plan = buildExecutionPlan(db, draft, deliverables, '2027-01', '2027-01', true);
  assert.equal(plan.unassigned, 0, 'every task has a recommended owner');
  const writerA = pick('content_exec');
  const blogTasks = plan.tasks.filter((t) => /blog/i.test(t.deliverableName));
  assert.ok(blogTasks.some((t) => t.assigneeId === writerA.id), 'the pet-care writer gets blog work');
  assert.ok(blogTasks[0].recommendation.some((r) => /Industry experience/.test(r)) || blogTasks.some((t) => t.recommendation.some((r) => /Industry experience/.test(r))));
  const outreachOwners = new Set(plan.tasks.filter((t) => t.team === 'Outreach').map((t) => t.assigneeId));
  assert.ok(outreachOwners.size >= 2, 'outreach batches spread over more than one person');

  const result = launchOnboardedClient(admin.id, {
    basic: { productName: 'Brightpaw', companyName: analysis.clientName.value!, founderName: '', website: 'https://brightpaw.example', industry: 'Pet care e-commerce', businessModel: '', startDate: analysis.startDate.value!, city: 'Pune', state: 'Maharashtra', country: 'India', description: 'Pet care brand', targetAudience: 'Pet owners', targetLocation: 'India', objectives: analysis.kpis.map((k) => k.text).join('\n') },
    contact: { name: 'A. Sample', designation: 'Director', email: 'a.sample@brightpaw.example', phone: '' },
    team,
    services: analysis.services.value!,
    deliverables,
    competitors: [],
    commercial: { retainer: analysis.monthlyFee.value!, billingFrequency: 'Monthly', billingModel: 'Prepaid', agreementStart: analysis.startDate.value!, agreementEnd: analysis.endDate.value!, additionalBudget: 0, taxRate: 18, notes: '' },
    month: '2027-01',
    tasks: plan.tasks,
    clientDependencies: analysis.responsibilities.filter((r) => r.party === 'Client').map((r) => ({ description: r.text, expectedDate: '2027-01-07' })),
  });
  const after = getDB();
  const p = after.projects.find((x) => x.id === result.projectId)!;
  assert.equal(p.status, 'Active');
  assert.ok(after.sowVersions.some((s) => s.projectId === p.id && s.status === 'Approved'));
  assert.equal(after.deployments.find((d) => d.id === result.deploymentId)!.status, 'Deployed');
  assert.equal(result.taskIds.length, plan.tasks.length);
  assert.equal(result.dependencyIds.length, 2);
  const tasks = after.tasks.filter((t) => t.projectId === p.id);
  assert.ok(tasks.every((t) => t.status === 'Assigned' && t.assigneeId));
  const blogMonthly = after.deliverables.find((d) => d.deploymentId === result.deploymentId && /blog/i.test(d.name))!;
  assert.equal(tasks.filter((t) => t.source.id === blogMonthly.id).reduce((a, t) => a + t.quantity, 0), 8, 'no over- or under-allocation');
  assert.ok(tasks.some((t) => t.dependencyIds.length), 'client access dependencies gate the first work');

  // Employee works the task, QA approves it.
  const first = tasks.find((t) => t.source.id === blogMonthly.id)!;
  S.changeTaskStatus(first.assigneeId!, first.id, 'In Progress');
  S.addEvidence(first.assigneeId!, first.id, { kind: 'url', label: 'Live URL', url: 'https://brightpaw.example/blog/first', fileName: '', fileSize: 0, mime: '' });
  S.submitForQA(first.assigneeId!, first.id, 'Ready');
  S.reviewTask(pick('qa_exec').id, first.id, 'Approved', 'Meets brief', true);
  assert.equal(getDB().tasks.find((t) => t.id === first.id)!.status, 'QA Approved');

  // Client reporting drafts itself from the verified work only.
  const rptDraft = draftReportFromWork(getDB(), p.id, 'Monthly', first.month);
  assert.equal(rptDraft.approvedCount, 1);
  assert.match(rptDraft.completed, /brightpaw\.example\/blog\/first/);
  assert.match(rptDraft.achievements, /of \d+ planned units/);
  assert.match(rptDraft.updates, /Waiting on the client/);
  const report = S.saveReport(admin.id, { projectId: p.id, type: 'Monthly', title: 'Monthly Performance Report', period: first.month, completed: rptDraft.completed, pending: rptDraft.pending, achievements: rptDraft.achievements, updates: rptDraft.updates, nextPriorities: rptDraft.nextPriorities });
  S.publishReport(admin.id, report.id);
  assert.equal(getDB().reports.find((r) => r.id === report.id)!.status, 'Published');
});

test('a failed approval leaves the workspace unchanged', () => {
  const before = JSON.stringify(getDB());
  const admin = getDB().users.find((u) => u.role === 'super_admin' && u.agencyId)!;
  assert.throws(() => launchOnboardedClient(admin.id, {
    basic: { productName: 'Brokenco', companyName: 'Brokenco Ltd', founderName: '', website: 'https://broken.example', industry: 'Retail', businessModel: '', startDate: '2027-01-01', city: '', state: '', country: 'India', description: '', targetAudience: '', targetLocation: '', objectives: '' },
    contact: { name: 'X', designation: '', email: 'x@broken.example', phone: '' },
    team: { accountManagerId: null, projectManagerId: null, seoTlId: null, contentTlId: null, techTlId: null, outreachTlId: null, memberIds: [] },
    services: ['Traditional SEO'], deliverables: [], competitors: [], commercial: { retainer: 0, billingFrequency: 'Monthly', billingModel: 'Prepaid', agreementStart: '', agreementEnd: '', additionalBudget: 0, taxRate: 18, notes: '' },
    month: '2027-01', tasks: [], clientDependencies: [],
  }));
  assert.equal(JSON.stringify(getDB()), before);
});

test('allocation explains industry, client load and verified history', () => {
  const db = getDB();
  const p = db.projects.find((x) => x.productName === 'Brightpaw')!;
  const recs = recommendAssignees(db, 'Content', p.id, '2027-01-20', 'blog');
  assert.ok(recs.length >= 2);
  assert.ok(recs.every((r) => r.reasons.some((x) => /client account/.test(x))));
  assert.ok(recs.every((r) => r.reasons.some((x) => /QA-verified history|Verified history/.test(x))));
});

function buildZip(files: [string, Buffer][]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const comp = deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, comp);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

if (!existsSync(DOCX)) throw new Error('Run scripts/make-sample-contract.ps1 to create the sample contract.');
