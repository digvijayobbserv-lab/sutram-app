import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  selectModelTier,
  routeAiTask,
  evaluateQcGate,
  generateBriefFirstDraft,
  resolveRevisionWithAi,
} from '../server/aiRouter.ts';
import type { AiTelemetryRecord } from '../server/aiRouter.ts';
import type { LlmClient } from '../server/aiProvider.ts';

function mockLlm(model: string, payload: unknown, shouldFail = false): LlmClient {
  return {
    provider: model.includes('claude') ? 'anthropic' : 'gemini',
    label: (m) => m,
    async json<T>() {
      if (shouldFail) throw new Error('Simulated 503 outage');
      return { data: payload as T, model };
    },
  };
}

test('017 migration adds AI QC governance columns, ai_usage_logs with RLS, and update_ai_preferences RPC', () => {
  const sql = readFileSync('supabase/production_migrations/017_phase1_autonomous_ai.sql', 'utf8');
  assert.match(sql, /ai_auto_advance_qc boolean NOT NULL DEFAULT true/);
  assert.match(sql, /ai_auto_advance_threshold integer NOT NULL DEFAULT 90/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.ai_usage_logs/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.update_ai_preferences/);
});

test('aiRouter routes Tier 1 vs Tier 2 tasks and falls back automatically with telemetry', async () => {
  assert.equal(selectModelTier('routine_qc_check'), 'tier_1');
  assert.equal(selectModelTier('brief_parsing'), 'tier_1');
  assert.equal(selectModelTier('first_draft_generation'), 'tier_2');
  assert.equal(selectModelTier('revision_resolution'), 'tier_2');

  const logs: AiTelemetryRecord[] = [];
  const res = await routeAiTask<{ ok: boolean }>({
    taskType: 'first_draft_generation',
    system: 'sys',
    prompt: 'prompt',
    schema: { type: 'object' },
    agencyId: 'agency-1',
    clientId: 'client-1',
    userId: 'user-1',
    primaryClient: mockLlm('claude-opus-5-5', null, true),
    fallbackClient: mockLlm('gemini-2.5-flash', { ok: true }, false),
    onTelemetry: (r) => { logs.push(r); },
  });

  assert.equal(res.tier, 'tier_2');
  assert.equal(res.fallbackTriggered, true);
  assert.equal(res.modelUsed, 'gemini-2.5-flash');
  assert.equal(res.data.ok, true);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].status, 'fallback');
  assert.equal(logs[0].fallback_triggered, true);
});

test('Auto-Advance QC advances >= 90 with 0 flags, blocks < 90 or flagged, and respects disabled toggle', async () => {
  const brief = { topic: 'Small apartment furniture', word_count: 50 };
  const body = Array.from({ length: 50 }, (_, i) => `word${i}`).join(' ');

  // 1. Score 94, 0 critical flags, enabled -> autoAdvance = true
  const passRes = await evaluateQcGate({
    agencyId: 'a1',
    autoAdvanceEnabled: true,
    autoAdvanceThreshold: 90,
    service: 'Reddit Marketing',
    title: 'Small Apartment Furniture Guide',
    body,
    brief,
    primaryClient: mockLlm('gemini-2.5-flash', {
      score: 94,
      criteria_results: [{ criterion: 'Brief alignment', passed: true, score: 94, note: 'Strong' }],
      critical_flags: [],
      warnings: [],
      summary: 'Meets all criteria.',
    }),
  });
  assert.equal(passRes.deterministic_passed, true);
  assert.equal(passRes.auto_advance, true);

  // 2. Score 82 (< 90) -> autoAdvance = false
  const lowRes = await evaluateQcGate({
    agencyId: 'a1',
    autoAdvanceEnabled: true,
    autoAdvanceThreshold: 90,
    service: 'Reddit Marketing',
    title: 'Small Apartment Furniture Guide',
    body,
    brief,
    primaryClient: mockLlm('gemini-2.5-flash', {
      score: 82,
      criteria_results: [],
      critical_flags: [],
      warnings: ['Needs more detail'],
      summary: 'Below threshold.',
    }),
  });
  assert.equal(lowRes.auto_advance, false);

  // 3. Score 95 with 1 critical flag -> autoAdvance = false
  const flagRes = await evaluateQcGate({
    agencyId: 'a1',
    autoAdvanceEnabled: true,
    autoAdvanceThreshold: 90,
    service: 'Reddit Marketing',
    title: 'Small Apartment Furniture Guide',
    body,
    brief,
    primaryClient: mockLlm('gemini-2.5-flash', {
      score: 95,
      criteria_results: [],
      critical_flags: ['Promotional claim detected'],
      warnings: [],
      summary: 'Flagged.',
    }),
  });
  assert.equal(flagRes.auto_advance, false);

  // 4. Disabled toggle -> autoAdvance = false even at score 98
  const offRes = await evaluateQcGate({
    agencyId: 'a1',
    autoAdvanceEnabled: false,
    autoAdvanceThreshold: 90,
    service: 'Reddit Marketing',
    title: 'Small Apartment Furniture Guide',
    body,
    brief,
    primaryClient: mockLlm('gemini-2.5-flash', {
      score: 98,
      criteria_results: [],
      critical_flags: [],
      warnings: [],
      summary: 'Passed.',
    }),
  });
  assert.equal(offRes.auto_advance, false);
});

test('Brief-to-First-Draft and Revision Resolver produce structured outputs with telemetry', async () => {
  const logs: AiTelemetryRecord[] = [];
  const draft = await generateBriefFirstDraft({
    agencyId: 'a1',
    clientId: 'c1',
    clientName: 'Avenza Motors',
    userId: 'u1',
    service: 'Reddit Marketing',
    brief: { topic: 'EV maintenance checklist', word_count: 300 },
    primaryClient: mockLlm('claude-opus-5-5', {
      title: 'EV Maintenance Checklist for Indian Summers',
      content: 'Battery cooling, tire pressure, and brake regen checks...',
      notes: 'Aligned with r/CarsIndia tone.',
    }),
    onTelemetry: (r) => { logs.push(r); },
  });
  assert.match(draft.title, /EV Maintenance/);
  assert.equal(logs[0].task_type, 'first_draft_generation');

  const rev = await resolveRevisionWithAi({
    agencyId: 'a1',
    clientId: 'c1',
    userId: 'u1',
    service: 'SEO',
    currentDraft: 'Old draft text',
    reviewerFeedback: 'Add H2 for warranty comparison.',
    failedCriteria: ['Missing heading structure'],
    brief: { topic: 'Sofa buying guide' },
    primaryClient: mockLlm('claude-opus-5-5', {
      revised_content: '## Warranty Comparison\n\nOld draft text updated.',
      changes_made: ['Added H2 Warranty Comparison section per reviewer note.'],
      remaining_manual_checks: ['Verify latest warranty duration link.'],
    }),
    onTelemetry: (r) => { logs.push(r); },
  });
  assert.match(rev.revised_content, /Warranty Comparison/);
  assert.equal(rev.changes_made.length, 1);
  assert.equal(logs[1].task_type, 'revision_resolution');
});
