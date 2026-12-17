import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  runDeterministicQualityRules,
  runRuleBasedQualityCheck,
  generateCrossSellPitch,
  autoOnboardWebsiteAndSow,
} from '../server/showdownIntel.ts';

test('runRuleBasedQualityCheck auto-approves high-quality organic content and explains rules', async () => {
  const goodContent =
    'Sharing practical highway fast-charger stops between Pune and Mumbai based on recent commuter logs. Includes charging speeds, queue times, reliability notes, and backup stations for daily EV commuters looking to plan weekend drives smoothly without range anxiety.';
  const res = await runRuleBasedQualityCheck({
    agencyId: 'a1',
    userId: 'u1',
    title: 'Pune-Mumbai EV Charging Guide',
    deliverableType: 'Reddit Thread',
    clientName: 'Kaveri Mobility',
    content: goodContent,
    briefContext: 'r/IndianEVs highway log',
    threshold: 85,
    env: {},
  });
  assert.equal(res.auto_approved_internal, true);
  assert.equal(res.verdict, 'ai_approved_internal');
  assert.ok(res.overall_score >= 85);
  assert.equal(res.rule_checks.length, 4);
  assert.ok(res.rule_checks.every((r) => r.passed));
  assert.ok(res.client_quality_summary.includes('Kaveri Mobility'));
});

test('runRuleBasedQualityCheck rejects spammy or short content with failed rule trace', async () => {
  const rules = runDeterministicQualityRules({
    title: 'Bad Post',
    content: 'Buy now! Click here for miracle cure!',
    deliverableType: 'Reddit Thread',
  });
  assert.equal(rules[0].passed, false); // too short
  assert.equal(rules[1].passed, false); // banned spam phrase

  const res = await runRuleBasedQualityCheck({
    agencyId: 'a1',
    userId: 'u1',
    title: 'Bad Post',
    deliverableType: 'Reddit Thread',
    clientName: 'Kaveri Mobility',
    content: 'Buy now! Click here for miracle cure!',
    threshold: 85,
    env: {},
  });
  assert.equal(res.auto_approved_internal, false);
  assert.equal(res.verdict, 'revision_required');
  assert.ok(res.remediation_steps.length >= 1);
});

test('generateCrossSellPitch returns fixed 7-part playbook for Reddit->SEO and SEO->Reddit', async () => {
  const p1 = await generateCrossSellPitch({
    agencyId: 'a1',
    clientId: 'c1',
    clientName: 'Kaveri Mobility',
    industry: 'EV & Mobility',
    userId: 'u1',
    activeServices: ['Reddit Marketing (Tier 1)'],
    verifiedUnits: 12,
    env: {},
  });
  assert.ok(p1.recommended_addon_scope.target_service.includes('SEO'));
  assert.ok(p1.how_to_convince.length >= 2);
  assert.ok(p1.objection_handling.length >= 1);
  assert.ok(p1.outreach_script.includes('Kaveri Mobility'));

  const p2 = await generateCrossSellPitch({
    agencyId: 'a1',
    clientId: 'c4',
    clientName: 'Zestora Foods',
    industry: 'FMCG & D2C Foods',
    userId: 'u1',
    activeServices: ['SEO Retainer'],
    verifiedUnits: 8,
    env: {},
  });
  assert.ok(p2.recommended_addon_scope.target_service.includes('Reddit'));
});

test('autoOnboardWebsiteAndSow validates input and allocates roles cleanly', async () => {
  await assert.rejects(
    () =>
      autoOnboardWebsiteAndSow({
        agencyId: 'a1',
        userId: 'u1',
        clientName: 'TestCo',
        websiteUrl: 'https://example.com',
        sowText: 'too short',
        employees: [],
        env: {},
      }),
    /20 characters/,
  );
});

test('018_showdown_5client_seed.sql contains 5 clients, 7 named employees, and zero dummy labels', () => {
  const sql = readFileSync('supabase/production_migrations/018_showdown_5client_seed.sql', 'utf8');
  assert.equal(/\b(Dummy|Test User|Placeholder)\b/i.test(sql), false);
  for (const emp of ['Rohan Deshmukh', 'Meera Nair', 'Vikramaditya Joshi', 'Ananya Kulkarni', 'Siddharth Verma', 'Kavita Sharma', 'Arjun Malhotra']) {
    assert.ok(sql.includes(emp), `Missing employee ${emp}`);
  }
  for (const cli of ['Kaveri Mobility', 'Vardaan FinTech', 'Aranya Wellness', 'Zestora Foods', 'Nirmaan Infra']) {
    assert.ok(sql.includes(cli), `Missing client ${cli}`);
  }
});
