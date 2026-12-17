import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sendTeamsNotification,
  buildTeamsDigestPayload,
  createApprovalShareToken,
  isApprovalTokenValid,
  isEligibleFor48hNudge,
  buildGa4GscAuthUrl,
  saveClientGoogleMapping,
  syncClientGa4GscMetrics,
} from '../server/phase4Intel.ts';
import { listMcpTools, executeMcpTool } from '../server/mcpRegistry.ts';

test('sendTeamsNotification handles unset webhook cleanly and posts digest when configured', async () => {
  const unset = await sendTeamsNotification({ webhookUrl: '', title: 'Test', text: 'Body' });
  assert.equal(unset.configured, false);
  assert.equal(unset.delivered, false);

  const digest = buildTeamsDigestPayload({
    agencyName: 'Opositive',
    today: '2026-12-17',
    overdueCount: 2,
    pendingApprovalsCount: 3,
    atRiskClientsCount: 1,
    openReceivablesFormatted: '₹4,50,000',
  });
  assert.ok(digest.text.includes('₹4,50,000'));

  const sent = await sendTeamsNotification({
    webhookUrl: 'https://example.webhook.office.com/test',
    title: digest.title,
    text: digest.text,
    fetcher: async () => new Response('1', { status: 200 }),
  });
  assert.equal(sent.configured, true);
  assert.equal(sent.delivered, true);
});

test('1-click approval token validates pending, rejects used/expired, and checks 48h nudge', () => {
  const { rawToken, record } = createApprovalShareToken({ ttlDays: 7, recipientEmail: 'client@vistara.example' });
  assert.ok(rawToken.length >= 48);
  assert.equal(isApprovalTokenValid(record).ok, true);
  assert.equal(isApprovalTokenValid({ ...record, status: 'used' }).ok, false);
  assert.equal(isApprovalTokenValid({ ...record, expires_at: '2020-01-01T00:00:00Z' }).ok, false);

  assert.equal(isEligibleFor48hNudge(record, undefined, Date.now()), false);
  const oldTime = Date.now() - 49 * 3600 * 1000;
  assert.equal(isEligibleFor48hNudge({ ...record, created_at: new Date(oldTime).toISOString() }, undefined, Date.now()), true);
});

test('GA4/GSC connector builds read-only auth URL and reports Not Connected cleanly', async () => {
  const authUrl = buildGa4GscAuthUrl({
    clientId: 'cid-123',
    redirectUri: 'https://sutram-app.vercel.app/api/integrations/google/callback',
    state: 'agency-1',
  });
  assert.ok(authUrl.includes('analytics.readonly'));
  assert.ok(authUrl.includes('webmasters.readonly'));

  saveClientGoogleMapping('agency-unconnected', {
    clientId: 'client-1',
    ga4PropertyId: '384920194',
    gscSiteUrl: 'https://vistara.example/',
  });
  const snap = await syncClientGa4GscMetrics({ agencyId: 'agency-unconnected', clientId: 'client-1' });
  assert.equal(snap.connected, false);
  assert.equal(snap.mapped, true);
});

test('mcpRegistry lists tools and enforces role-based permissions', async () => {
  const tools = listMcpTools({ TEAMS_WEBHOOK_URL: 'https://example.com/hook' });
  assert.equal(tools.length, 5);
  assert.equal(tools.find((t) => t.name === 'teams_post_alert')?.status, 'active');

  await assert.rejects(
    () =>
      executeMcpTool({
        toolName: 'teams_post_alert',
        args: { title: 'Hi', text: 'Test' },
        ctx: { agencyId: 'a1', userId: 'u1', role: 'client', env: {} },
      }),
    /not permitted/,
  );

  const ok = await executeMcpTool({
    toolName: 'sutram_db_summary',
    args: { agencyId: 'a1' },
    ctx: { agencyId: 'a1', userId: 'u1', role: 'account_manager', env: {} },
    dbSummaryFn: async (agencyId) => ({ agencyId, activeClients: 4 }),
  });
  assert.equal(ok.activeClients, 4);
});
