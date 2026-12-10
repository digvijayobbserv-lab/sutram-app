// AI QA Gate: request validation, prompt building, result normalisation, the server handler
// (with a fake Anthropic client, so no network or API key is needed) and the audit service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAiRequest, buildUserPrompt, normaliseAiResult, aiFixesAsComments, AI_QA_MODEL } from '../src/core/aiQaGate.ts';
import { SAMPLE_POST } from '../src/core/aiQaSample.ts';
import { handleQaGate, setClientForTests } from '../server/qaGate.ts';
import { configureStore, MemoryAdapter, getDB, AppError } from '../src/data/store.ts';
import { buildDemoDB } from './fixtures/demoSeed.ts';
import * as S from '../src/data/services.ts';

const brief = { client: 'AutoNova Motors', industry: 'Automotive', targetAudience: 'First-time buyers', objectives: 'More test drives', deliverable: 'Blog Content', completionCriteria: 'Published, meta set', taskTitle: 'Blog', taskNotes: '', targetKeyword: 'ev vs hybrid' };
const good = { post: SAMPLE_POST, brief, brandRules: 'Always write "AutoNova".' };

const modelJson = {
  overall_score: 140,
  verdict: 'Rework needed',
  summary: 'Off-brand in places.',
  criteria: [{ name: 'Brief alignment', score: 8, comment: 'On topic' }, { name: 'Brand rules and voice', score: -3, comment: 'Misspells brand' }],
  issues: [
    { severity: 'Low', category: 'SEO basics', quote: '', problem: 'No meta description', suggested_fix: 'Add one' },
    { severity: 'High', category: 'Brand rules and voice', quote: 'Autonova', problem: 'Brand misspelled', suggested_fix: 'Write AutoNova' },
    { severity: 'Weird', category: 'X', quote: '', problem: '', suggested_fix: '' },
  ],
  strengths: ['Clear structure'],
};

test('validation rejects short, missing or oversized posts', () => {
  assert.throws(() => validateAiRequest(null), /JSON/);
  assert.throws(() => validateAiRequest({ post: 'too short' }), /200 characters/);
  assert.throws(() => validateAiRequest({ post: 'x'.repeat(60001) }), /longer than/);
  const ok = validateAiRequest({ ...good, brief: { ...brief, client: 'y'.repeat(999) } });
  assert.equal(ok.brief.client.length, 200);
});

test('prompt carries brief, brand rules and post in separate tags', () => {
  const p = buildUserPrompt(validateAiRequest(good));
  assert.match(p, /<brief>[\s\S]*Client: AutoNova Motors[\s\S]*<\/brief>/);
  assert.match(p, /<brand_rules>\nAlways write "AutoNova"\.\n<\/brand_rules>/);
  assert.match(p, /<blog_post>\nEV vs Hybrid/);
  const noRules = buildUserPrompt(validateAiRequest({ ...good, brandRules: '' }));
  assert.match(noRules, /No brand rules recorded/);
});

test('normalise clamps scores, fills every criterion and sorts issues by severity', () => {
  const r = normaliseAiResult(modelJson, 'm');
  assert.equal(r.score, 100);
  assert.equal(r.criteria.length, 5);
  assert.equal(r.criteria.find((c) => c.name === 'Brand rules and voice')!.score, 0);
  assert.equal(r.criteria.find((c) => c.name === 'SEO basics')!.score, 0);
  assert.deepEqual(r.issues.map((i) => i.severity), ['High', 'Low']); // empty issue dropped
  assert.match(aiFixesAsComments(r), /^AI QA Gate score 100\/100[\s\S]*1\. \[High\] Brand misspelled/);
  assert.equal(normaliseAiResult({ overall_score: 70 }, 'm').verdict, 'Minor fixes needed');
});

test('handler calls Claude with structured output and returns the normalised result', async () => {
  let sent: Record<string, unknown> | null = null;
  setClientForTests({ beta: { messages: { create: async (params: Record<string, unknown>) => {
    sent = params;
    return { model: AI_QA_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(modelJson) }] };
  } } } });
  const out = await handleQaGate(good);
  assert.equal(out.status, 200);
  assert.ok(out.body.ok && out.body.result.score === 100);
  assert.equal(sent!.model, 'claude-opus-5-5');
  assert.equal((sent!.output_config as { format: { type: string } }).format.type, 'json_schema');
  assert.equal(sent!.fallbacks, 'default');
});

test('handler reports bad input, refusals and unreadable output without throwing', async () => {
  assert.equal((await handleQaGate({ post: 'short' })).status, 400);
  setClientForTests({ beta: { messages: { create: async () => ({ model: 'm', stop_reason: 'refusal', content: [] }) } } });
  assert.equal((await handleQaGate(good)).status, 422);
  setClientForTests({ beta: { messages: { create: async () => ({ model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: 'not json' }] }) } } });
  assert.equal((await handleQaGate(good)).status, 502);
  setClientForTests({ beta: { messages: { create: async () => { throw new Error('boom'); } } } });
  const err = await handleQaGate(good);
  assert.equal(err.status, 500);
});

test('AI checks are recorded with audit, and clients and outsiders are refused', () => {
  configureStore(new MemoryAdapter(), () => buildDemoDB(new Date('2026-12-02T10:00:00')));
  const db = getDB();
  const p = db.projects.find((x) => x.productName === 'AutoNova Motors')!;
  assert.match(p.brandGuidelines || '', /AutoNova/);
  const t = db.tasks.find((x) => x.projectId === p.id && x.status === 'Submitted for QA' && x.team === 'Content')!;
  const input = { projectId: p.id, taskId: t.id, score: 72.4, verdict: 'Minor fixes needed', summary: 's', issueCount: 3, highIssues: 1, wordCount: 400, model: 'm', result: '{}' };
  const rec = S.recordAiQaCheck('u_qa', input);
  assert.equal(rec.score, 72);
  assert.equal(getDB().aiQaChecks![0].id, rec.id);
  assert.match(getDB().activity[0].details, /score 72\/100/);
  const clientUser = db.users.find((u) => u.email === 'client@autonova.demo')!;
  assert.throws(() => S.recordAiQaCheck(clientUser.id, input), AppError);
  // Brand rules: the project's own Account Manager can save, a QA executive cannot.
  S.saveBrandGuidelines(p.team.accountManagerId!, p.id, 'New rules');
  assert.equal(getDB().projects.find((x) => x.id === p.id)!.brandGuidelines, 'New rules');
  assert.throws(() => S.saveBrandGuidelines('u_qa', p.id, 'x'), AppError);
});
