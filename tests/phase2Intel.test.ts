import test from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyEvidenceUrl,
  checkScopeCreep,
  detectWhitespaceOpportunities,
  buildExpansionDeck,
  computeChurnRadar,
  generateChurnRecoveryPlan,
} from '../server/phase2Intel.ts';
import type { LlmClient } from '../server/aiProvider.ts';

function mockLlm(model: string, payload: unknown): LlmClient {
  return {
    provider: 'gemini',
    label: (m) => m,
    async json<T>() {
      return { data: payload as T, model };
    },
  };
}

const publicDns = async () => [{ address: '93.184.216.34', family: 4 as const }];

test('verifyEvidenceUrl enforces SSRF protection and classifies live, removed, and unable_to_verify', async () => {
  for (const bad of ['http://localhost:5173/test', 'http://127.0.0.1/secret', 'http://192.168.1.10/a', 'http://10.0.0.5/b']) {
    await assert.rejects(() => verifyEvidenceUrl({ url: bad, checkedBy: 'tester' }), /blocked|resolve/i);
  }

  const live = await verifyEvidenceUrl({
    url: 'https://example.com/vistara-sofa-guide',
    checkedBy: 'qa@agency.test',
    brandKeyword: 'Vistara',
    resolveHost: publicDns,
    fetcher: async () => new Response('<html><head><title>Vistara Living Sofa Guide</title></head><body>Vistara Living</body></html>', { status: 200 }),
  });
  assert.equal(live.verification_status, 'live');
  assert.equal(live.page_title, 'Vistara Living Sofa Guide');
  assert.equal(live.brand_mention_detected, true);

  const removedReddit = await verifyEvidenceUrl({
    url: 'https://www.reddit.com/r/IndianHomeDecor/comments/abc123/test',
    checkedBy: 'qa@agency.test',
    resolveHost: publicDns,
    fetcher: async () => new Response('<html><title>Reddit</title><body>Sorry, this post was removed by moderators.</body></html>', { status: 200 }),
  });
  assert.equal(removedReddit.verification_status, 'removed');

  const blocked = await verifyEvidenceUrl({
    url: 'https://example.com/rate-limited',
    checkedBy: 'qa@agency.test',
    resolveHost: publicDns,
    fetcher: async () => new Response('Too many requests', { status: 429 }),
  });
  assert.equal(blocked.verification_status, 'unable_to_verify');
});

test('checkScopeCreep flags out-of-scope requests and generates editable change order', async () => {
  const res = await checkScopeCreep({
    agencyId: 'a1',
    clientId: 'c1',
    clientName: 'Avenza Motors',
    userId: 'u1',
    sourceType: 'meeting_notes',
    textContent: 'Client asked for 12 Instagram Reels and Google Paid Ads setup this month.',
    signedSow: { services: ['Reddit Marketing'], scope: { threads: 20, comments: 60 } },
    monthUsageSummary: { delivered: 12, in_progress: 8 },
    primaryClient: mockLlm('gemini-2.5-flash', {
      is_out_of_scope: true,
      confidence: 'high',
      matched_sow_clause: 'Signed SOW covers Reddit Marketing only; Paid Ads & Instagram Reels excluded.',
      out_of_scope_items: [{ item: '12 Instagram Reels + Paid Ads', reason: 'Not in Reddit retainer', estimated_effort: '24 hrs' }],
      draft_change_order: {
        title: 'Add-on Change Order — Paid Ads & Reels',
        client_facing_summary: 'Proposed expansion beyond Reddit Marketing SOW.',
        proposed_deliverables: ['12 Instagram Reels', 'Google Paid Ads Setup'],
        recommended_action: 'Approve scope amendment before execution.',
      },
    }),
  });
  assert.equal(res.is_out_of_scope, true);
  assert.equal(res.confidence, 'high');
  assert.equal(res.draft_change_order.fee_note, 'TBD / Configure Fee');
});

test('detectWhitespaceOpportunities and buildExpansionDeck generate real 16:9 PDF deck', async () => {
  const opps = await detectWhitespaceOpportunities({
    agencyId: 'a1',
    userId: 'u1',
    clients: [
      { clientId: 'c1', clientName: 'Avenza Motors', industry: 'Automotive', activeServices: ['Reddit Marketing'], verifiedDeliverables: 45 },
      { clientId: 'c4', clientName: 'Nexora Technologies', industry: 'Technology', activeServices: ['SEO', 'GEO/AEO'], verifiedDeliverables: 32 },
    ],
  });
  assert.ok(opps.length >= 2);
  assert.equal(opps[0].clientName, 'Avenza Motors');
  assert.notEqual(opps[0].targetService, 'Reddit Marketing');

  const deck = await buildExpansionDeck({
    agencyId: 'a1',
    agencyName: 'Opositive',
    generatedBy: 'am@opositive.io',
    clientId: 'c1',
    clientName: 'Avenza Motors',
    industry: 'Automotive',
    activeServices: ['Reddit Marketing'],
    verifiedCount: 45,
    targetService: opps[0].targetService,
    rationale: opps[0].rationale,
    recommendedOffer: opps[0].recommendedOffer,
  });
  assert.equal(deck.mimeType, 'application/pdf');
  assert.ok(deck.bytes.byteLength > 500);
  assert.equal(new TextDecoder().decode(deck.bytes.slice(0, 5)), '%PDF-');
});

test('computeChurnRadar ranks at-risk clients higher and produces 3-point recovery plan', async () => {
  const radar = computeChurnRadar([
    {
      clientId: 'c1',
      clientName: 'Avenza Motors',
      services: ['Reddit Marketing'],
      expectedToDate: 20,
      verifiedToDate: 19,
      overdueTasks: 0,
      unresolvedDependencies: 0,
      revisionCount: 1,
      totalReviewed: 20,
      overdueInvoicesCount: 0,
    },
    {
      clientId: 'c2',
      clientName: 'Purevia Skin',
      services: ['Reddit Marketing'],
      expectedToDate: 20,
      verifiedToDate: 7,
      overdueTasks: 4,
      unresolvedDependencies: 1,
      revisionCount: 6,
      totalReviewed: 15,
      overdueInvoicesCount: 1,
    },
  ]);
  assert.equal(radar[0].clientName, 'Purevia Skin');
  assert.ok(radar[0].riskScore >= 75);
  assert.equal(radar[0].classification, 'Critical');
  assert.equal(radar[1].clientName, 'Avenza Motors');
  assert.equal(radar[1].classification, 'Low');

  const recovery = await generateChurnRecoveryPlan({
    agencyId: 'a1',
    userId: 'u1',
    entry: radar[0],
  });
  assert.equal(recovery.actions.length, 3);
});
