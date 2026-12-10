// AI SOW extraction: the deterministic maths (sowPlan) and the server handler with a stubbed
// Anthropic client, so these tests never call the real API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseExtraction, buildPlan, qtyForMonth } from '../src/core/sowPlan.ts';
import type { SowExtraction, ExtractedDeliverable, ExtractedCommercialTerms } from '../src/core/sowPlan.ts';
import { EXTRACTION_SCHEMA, handleExtract, MODEL } from '../server/sowExtract.ts';

let n = 0;
const id = () => `sd_${++n}`;
const line = (p: Partial<ExtractedDeliverable>): ExtractedDeliverable => ({
  name: 'Item', quantity: 1, quantityPeriod: 'per_month', team: 'SEO', ownership: 'Agency', evidence: 'URL',
  completionCriteria: '', sourceQuote: '', confidence: 'high', assumptions: '', ...p,
});
const missingCommercialTerms: ExtractedCommercialTerms = {
  currency: { value: null, sourceQuote: '', confidence: 'missing' },
  retainer: { value: null, sourceQuote: '', confidence: 'missing' },
  billingFrequency: { value: null, sourceQuote: '', confidence: 'missing' },
  billingModel: { value: null, sourceQuote: '', confidence: 'missing' },
  agreementStart: { value: null, sourceQuote: '', confidence: 'missing' },
  agreementEnd: { value: null, sourceQuote: '', confidence: 'missing' },
  taxRate: { value: null, sourceQuote: '', confidence: 'missing' },
  additionalBudget: { value: null, sourceQuote: '', confidence: 'missing' },
};
const extraction = (ds: ExtractedDeliverable[], term = 6): SowExtraction => ({ clientName: 'Acme', projectName: 'acme.example', contractStartMonth: '2027-01', contractTermMonths: term, deliverables: ds, ambiguities: [], commercialTerms: structuredClone(missingCommercialTerms) });

test('periods convert to monthly quantities and frequencies', () => {
  const rows = normaliseExtraction(extraction([
    line({ name: 'Blog posts', quantity: 2, quantityPeriod: 'per_week', team: 'Content' }),
    line({ name: 'Backlinks', quantity: 60, quantityPeriod: 'per_contract_term', team: 'Outreach' }),
    line({ name: 'Technical audit', quantity: 1, quantityPeriod: 'quarter' as never }),
    line({ name: 'Site migration', quantity: 1, quantityPeriod: 'one_time', team: 'Technical' }),
    line({ name: 'Quarterly review', quantity: 1, quantityPeriod: 'per_quarter', team: 'Account Management' }),
  ]), id);
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(by['Blog posts'].monthlyQty, 8);
  assert.equal(by['Blog posts'].frequency, 'Weekly');
  assert.equal(by['Backlinks'].monthlyQty, 10);
  assert.equal(by['Technical audit'].originalPeriod, 'per_month');
  assert.equal(by['Site migration'].frequency, 'One-time');
  assert.equal(by['Quarterly review'].frequency, 'Quarterly');
  assert.ok(by['Blog posts'].notes.some((x) => /4 weeks/.test(x)));
});

test('unknown term, bad team, zero quantity and duplicates are handled and flagged', () => {
  const rows = normaliseExtraction(extraction([
    line({ name: 'Backlinks', quantity: 100, quantityPeriod: 'per_contract_term' }),
    line({ name: 'backlinks', quantity: 5 }),
    line({ name: 'Press release', quantity: 0, team: 'PR' as never }),
    line({ name: '   ' }),
  ], 0), id);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].monthlyQty, 9); // 100 / 12 rounded up
  assert.ok(rows[0].notes.some((x) => /assumed 12 months/.test(x)));
  assert.equal(rows[1].monthlyQty, 1);
  assert.equal(rows[1].team, 'SEO');
  assert.equal(rows[1].notes.length, 2);
});

test('monthly plan schedules quarterly and one-time items', () => {
  const ds = [
    { id: 'a', name: 'Blogs', monthlyQty: 8, frequency: 'Weekly', team: 'Content' },
    { id: 'b', name: 'Audit', monthlyQty: 1, frequency: 'Quarterly', team: 'Technical' },
    { id: 'c', name: 'Setup', monthlyQty: 3, frequency: 'One-time', team: 'SEO' },
  ] as never;
  const plan = buildPlan(ds, '2026-11', 6);
  assert.deepEqual(plan.months, ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
  assert.deepEqual(plan.rows[1].byMonth, [1, 0, 0, 1, 0, 0]);
  assert.deepEqual(plan.rows[2].byMonth, [3, 0, 0, 0, 0, 0]);
  assert.deepEqual(plan.monthTotals, [12, 8, 8, 9, 8, 8]);
  // Starting later than the SOW keeps the quarter rhythm of the SOW
  assert.deepEqual(buildPlan(ds, '2027-01', 3, '2026-11').rows[1].byMonth, [0, 1, 0]);
  assert.equal(qtyForMonth({ monthlyQty: 2, frequency: 'Monthly' }, '2027-01', '2026-12'), 2);
});

function stubClient(reply: object, seen: { params?: any }) {
  return { beta: { messages: { create: async (p: unknown) => { seen.params = p; return reply; } } } } as never;
}
const okReply = (json: object) => ({ model: MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(json) }], usage: { input_tokens: 1200, output_tokens: 300 } });

test('handler sends the PDF as a document with structured output and returns the extraction', async () => {
  const seen: { params?: any } = {};
  const ex = extraction([line({ name: 'Backlinks', quantity: 20 })]);
  ex.commercialTerms.currency = { value: 'INR', sourceQuote: 'Monthly fee of INR 80,000', confidence: 'high' };
  ex.commercialTerms.retainer = { value: 80000, sourceQuote: 'Monthly fee of INR 80,000', confidence: 'high' };
  const [status, out] = await handleExtract({ consent: true, fileName: 'sow.pdf', mediaType: 'application/pdf', dataBase64: Buffer.from('%PDF-1.4 test').toString('base64'), projectName: 'Acme' }, stubClient(okReply(ex), seen));
  assert.equal(status, 200);
  assert.deepEqual((out as any).extraction, ex);
  const p = seen.params;
  assert.equal(p.model, 'claude-opus-5-5');
  assert.equal(p.thinking.type, 'adaptive');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.equal(p.messages[0].content[0].type, 'document');
  assert.equal(p.messages[0].content[0].source.media_type, 'application/pdf');
  assert.match(p.messages[0].content[1].text, /Acme/);
  assert.deepEqual((out as any).extraction.commercialTerms.retainer, ex.commercialTerms.retainer);
  assert.ok(EXTRACTION_SCHEMA.properties.commercialTerms);
});

test('handler sends pasted text as a text document', async () => {
  const seen: { params?: any } = {};
  const [status] = await handleExtract({ consent: true, text: 'Scope of Work. The agency will deliver 4 blog posts per month and 20 backlinks per month.' }, stubClient(okReply(extraction([])), seen));
  assert.equal(status, 200);
  assert.equal(seen.params.messages[0].content[0].source.type, 'text');
});

test('handler rejects bad input and model refusals with clear messages', async () => {
  const seen: { params?: any } = {};
  assert.deepEqual(await handleExtract({ consent: true, text: 'too short' }, stubClient(okReply({}), seen)), [400, { error: 'The document text is empty or too short to be a Scope of Work.' }]);
  assert.equal((await handleExtract({ consent: true, mediaType: 'image/png', dataBase64: 'AAAA' }, stubClient(okReply({}), seen)))[0], 400);
  assert.equal((await handleExtract(null))[0], 400);
  assert.deepEqual(await handleExtract({ text: 'A sufficiently long but unapproved contract section.' }, stubClient(okReply({}), seen)), [400, { error: 'Confirm the contract data-sharing notice before using AI extraction.' }]);
  const refused = { ...okReply({}), stop_reason: 'refusal', content: [] };
  const [s, o] = await handleExtract({ consent: true, text: 'x'.repeat(100) }, stubClient(refused, seen));
  assert.equal(s, 422);
  assert.match((o as any).error, /declined/);
  const garbled = { ...okReply({}), content: [{ type: 'text', text: '{not json' }] };
  assert.equal((await handleExtract({ consent: true, text: 'x'.repeat(100) }, stubClient(garbled, seen)))[0], 502);
});
