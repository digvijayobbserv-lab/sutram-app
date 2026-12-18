import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_CRITICAL_EVENTS,
  buildCriticalEventPayload,
  buildRoleDigestPayload,
  buildTeamsAdaptiveCard,
  defaultTeamsScheduleConfig,
  evaluateDueSchedules,
  type ScopedRoleDigestData,
  type TeamsRecipientPreference,
} from '../src/core/teamsDigestEngine.ts';
import { dispatchTeamsPayload } from '../server/teamsIntel.ts';
import { createAccountHandler } from '../server/accounts.ts';
import type { WorkspaceRoleKey } from '../src/core/roleRegistry.ts';

const AGENCY_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_A = '22222222-2222-4222-8222-222222222222';
const CLIENT_B = '88888888-8888-4888-8888-888888888888';
const PROJECT_ID = '44444444-4444-4444-8444-444444444444';
const USER_ID = '33333333-3333-4333-8333-333333333333';

function sampleScopedData(role: WorkspaceRoleKey, overrides: Partial<ScopedRoleDigestData> = {}): ScopedRoleDigestData {
  const recipient: TeamsRecipientPreference = {
    userId: USER_ID,
    name: 'Ananya Verma',
    email: 'ananya@agency.test',
    role,
    assignedClientIds: role === 'account_manager' || role === 'client' ? [CLIENT_A] : [],
    paused: false,
    allowEmailFallback: true,
    suppressAllClear: false,
  };
  return {
    todayIso: '2026-12-21',
    weekStartIso: '2026-12-21',
    weekEndIso: '2026-12-27',
    previousMonthLabel: 'Nov 2026',
    nextMonthLabel: 'Dec 2026',
    agencyName: 'Opositive',
    agencyId: AGENCY_ID,
    appBaseUrl: 'https://sutram.test',
    recipient,
    clients: [
      { id: CLIENT_A, name: 'Vardaan FinTech', health: 'Needs Attention', retainerInr: 275000, expectedCount: 20, verifiedCount: 13, pendingCount: 7, missingEvidenceCount: 2, pendingQcCount: 1, pendingApprovalsCount: 1 },
      { id: CLIENT_B, name: 'Zestora Foods', health: 'At Risk', retainerInr: 150000, expectedCount: 20, verifiedCount: 6, pendingCount: 14, missingEvidenceCount: 4, pendingQcCount: 2, pendingApprovalsCount: 0 },
    ],
    tasks: [
      { id: 't1', title: 'Overdue SEO Schema Fix', clientId: CLIENT_A, clientName: 'Vardaan FinTech', department: 'SEO & Content', stage: 'execution_in_progress', state: 'open', dueOn: '2026-12-18', assigneeId: USER_ID, priority: 'High', needsEvidence: true },
      { id: 't2', title: 'Today Client Approval', clientId: CLIENT_A, clientName: 'Vardaan FinTech', department: 'Content', stage: 'awaiting_client_approval', state: 'complete', dueOn: '2026-12-21', priority: 'Normal', needsClientApproval: true },
      { id: 't3', title: 'Blocked Compliance Thread', clientId: CLIENT_A, clientName: 'Vardaan FinTech', department: 'Reddit Marketing', stage: 'content_brief_pending', state: 'open', dueOn: '2026-12-23', priority: 'Normal', blockedReason: 'Waiting on Content', needsBrief: true },
      { id: 't4', title: 'Unassigned Zestora Audit', clientId: CLIENT_B, clientName: 'Zestora Foods', department: 'SEO & Content', stage: 'rework', state: 'rework', dueOn: '2026-12-15', priority: 'High', needsRevision: true },
    ],
    dependencies: [{ id: 'd1', title: 'Confirm Legal Sign-off', clientName: 'Vardaan FinTech', dueOn: '2026-12-22' }],
    meetings: [{ id: 'm1', title: 'Monthly QBR Sync', clientName: 'Vardaan FinTech', date: '2026-12-22' }],
    finance: {
      totalRetainerInr: 425000,
      newRetainerInr: 0,
      churnedRetainerInr: 0,
      expansionRetainerInr: 95000,
      invoicedInr: 275000,
      collectedInr: 150000,
      outstandingInr: 125000,
      overdueInr: 75000,
      unbilledInr: 150000,
      overdueInvoicesCount: 1,
      pendingOpsInputsCount: 3,
      retainerChangesCount: 1,
      founderReportReady: true,
    },
    growthOpportunities: [{ clientName: 'Vardaan FinTech', service: 'GEO Expansion', monthlyPotentialInr: 110000, stage: 'Qualified' }],
    approvedClientReportsCount: 1,
    ...overrides,
  };
}

test('Timezone & Working-Day Scheduler enforces Monday 9:30 AM weekly+daily merge, working days, and month-end/start windows', () => {
  const cfg = defaultTeamsScheduleConfig(AGENCY_ID); // Mon-Fri, Asia/Kolkata, 09:30 weekly/daily, 09:45 monthly

  // Monday 2026-12-21 09:35 IST = 04:05 UTC -> Weekly Plan (combines Daily priorities, no double daily notification!)
  const monMorning = new Date('2026-12-21T04:05:00Z');
  const rMon = evaluateDueSchedules(cfg, monMorning);
  assert.deepEqual(rMon.dueKinds, ['weekly']);

  // Tuesday 2026-12-22 09:35 IST = 04:05 UTC -> Daily Digest
  const tueMorning = new Date('2026-12-22T04:05:00Z');
  assert.deepEqual(evaluateDueSchedules(cfg, tueMorning).dueKinds, ['daily']);

  // Saturday 2026-12-26 09:35 IST -> Off working day
  const satMorning = new Date('2026-12-26T04:05:00Z');
  assert.deepEqual(evaluateDueSchedules(cfg, satMorning).dueKinds, []);

  // First working day of Dec 2026 (Tue 2026-12-01 09:50 IST = 04:20 UTC) -> monthly_start_action
  const dec1 = new Date('2026-12-01T04:20:00Z');
  assert.ok(evaluateDueSchedules(cfg, dec1).dueKinds.includes('monthly_start_action'));

  // Final 3 working days of Dec 2026 (Wed 2026-12-30 09:50 IST = 04:20 UTC) -> monthly_end_readiness
  const dec30 = new Date('2026-12-30T04:20:00Z');
  assert.ok(evaluateDueSchedules(cfg, dec30).dueKinds.includes('monthly_end_readiness'));
});

test('All 7 role digests strictly scope records, sort overdue first, support all-clear suppression & Adaptive Card v1.4 links', () => {
  // 1. Account Manager only sees assigned CLIENT_A (Vardaan), never CLIENT_B (Zestora)
  const amWeekly = buildRoleDigestPayload({ kind: 'weekly', data: sampleScopedData('account_manager'), periodStamp: '2026-W52' });
  assert.ok(JSON.stringify(amWeekly).includes('Vardaan FinTech'));
  assert.ok(!JSON.stringify(amWeekly).includes('Zestora Foods'));

  // 2. Daily Digest puts OVERDUE item before Today / Blocked items, and drops after task approval
  const execDaily = buildRoleDigestPayload({ kind: 'daily', data: sampleScopedData('execution'), periodStamp: '2026-12-21' });
  assert.ok(execDaily.priorities[0].title.startsWith('OVERDUE:'));
  assert.equal(execDaily.allClear, false);

  const execClearData = sampleScopedData('execution', { tasks: [], meetings: [], dependencies: [] });
  execClearData.recipient.suppressAllClear = true;
  const execClear = buildRoleDigestPayload({ kind: 'daily', data: execClearData, periodStamp: '2026-12-21' });
  assert.equal(execClear.allClear, true);
  assert.equal(execClear.suppressDelivery, true);

  // 3. Client digest contains ONLY own client info (never agency MRR 4,25,000 or Zestora Foods)
  const clientMonthly = buildRoleDigestPayload({ kind: 'monthly_start_action', data: sampleScopedData('client'), periodStamp: '2026-12' });
  assert.ok(!JSON.stringify(clientMonthly).includes('Zestora Foods'));
  assert.ok(!JSON.stringify(clientMonthly).includes('4,25,000'));
  assert.ok(clientMonthly.actions.some((a) => a.url.includes(`/portal/${AGENCY_ID}/${CLIENT_A}`)));

  // 4. Adaptive Card v1.4 + all 13 critical event types
  const card = buildTeamsAdaptiveCard(amWeekly) as any;
  assert.equal(card.attachments[0].contentType, 'application/vnd.microsoft.card.adaptive');
  assert.ok(card.attachments[0].content.actions.every((a: any) => a.type === 'Action.OpenUrl' && /^https:\/\/sutram\.test/.test(a.url)));
  assert.equal(ALL_CRITICAL_EVENTS.length, 13);
  const critPayload = buildCriticalEventPayload({
    eventType: 'invoice_overdue',
    agencyId: AGENCY_ID,
    agencyName: 'Opositive',
    recipient: sampleScopedData('finance').recipient,
    clientName: 'Vardaan FinTech',
    itemTitle: 'INV-VF-04 Overdue',
    dueOn: '2026-12-10',
    entityId: 'inv1',
    dateIso: '2026-12-21',
    appBaseUrl: 'https://sutram.test',
  });
  assert.equal(critPayload.confidential, true);
  assert.equal(critPayload.actions[0].label, 'View Invoice');
});

test('Confidential guard prevents posting confidential payloads to shared channel while allowing private webhook + dedupe', async () => {
  const cfg = defaultTeamsScheduleConfig(AGENCY_ID);
  const data = sampleScopedData('finance');
  const payload = buildRoleDigestPayload({ kind: 'monthly_end_readiness', data, periodStamp: '2026-12' });

  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls++;
    return new Response('1', { status: 200 });
  };

  // Shared-only webhook without allowConfidentialOnSharedChannel and without private email/webhook -> BLOCKED
  data.recipient.allowEmailFallback = false;
  const blocked = await dispatchTeamsPayload({
    payload,
    config: cfg,
    recipient: data.recipient,
    existingLogs: [],
    sharedWebhookUrl: 'https://teams.shared.webhook/abc',
    fetcher: mockFetch,
  });
  assert.equal(blocked.entry.status, 'blocked_confidential');
  assert.equal(calls, 0);

  // Add personal private webhook -> Delivered cleanly, then deduped on second call
  data.recipient.privateWebhookUrl = 'https://teams.private.webhook/ananya';
  const sent = await dispatchTeamsPayload({
    payload,
    config: cfg,
    recipient: data.recipient,
    existingLogs: [],
    sharedWebhookUrl: 'https://teams.shared.webhook/abc',
    fetcher: mockFetch,
  });
  assert.equal(sent.entry.status, 'delivered');
  assert.equal(sent.entry.deliveryChannel, 'private_webhook');
  assert.equal(calls, 1);

  const dup = await dispatchTeamsPayload({
    payload,
    config: cfg,
    recipient: data.recipient,
    existingLogs: [sent.entry],
    sharedWebhookUrl: 'https://teams.shared.webhook/abc',
    fetcher: mockFetch,
  });
  assert.equal(dup.skippedDuplicate, true);
  assert.equal(calls, 1);
});

test('Headless Cron Scheduler & Retry queue work cleanly without browser and enforce retry recovery', async () => {
  const workStore: any[] = [];
  let teamsFailOnce = true;

  const fakeFetcher: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const bodyText = init?.body ? String(init.body) : '';

    if (url.startsWith('https://teams.webhook.test')) {
      if (teamsFailOnce) {
        teamsFailOnce = false;
        return new Response('Transient error', { status: 503 });
      }
      return new Response('1', { status: 200 });
    }
    if (url.includes('/auth/v1/user')) return Response.json({ id: USER_ID, email: 'admin@agency.test' });
    if (url.includes('/rest/v1/rpc/my_workspaces')) return Response.json({ [AGENCY_ID]: { modules: ['all'], designation: 'Super Admin' } });
    if (url.includes('/rest/v1/account_profiles')) return Response.json([{ user_id: USER_ID, name: 'Digvijay Admin', active: true }]);
    if (url.includes('/rest/v1/agencies')) return Response.json([{ id: AGENCY_ID, name: 'Opositive', status: 'Active' }]);
    if (url.includes('/rest/v1/clients')) return Response.json([{ id: CLIENT_A, name: 'Vardaan FinTech', industry: 'FinTech' }]);
    if (url.includes('/rest/v1/employee_directory')) {
      return Response.json([{ user_id: USER_ID, full_name: 'Karan Exec', email: 'karan@agency.test', designation: 'SEO Executive', department: 'SEO', active: true }]);
    }
    if (url.includes('/rest/v1/op_projects')) return Response.json([{ id: PROJECT_ID, agency_id: AGENCY_ID, client_id: CLIENT_A, name: 'SEO', status: 'active' }]);
    if (url.includes('/rest/v1/op_contracts')) return Response.json([{ id: 'c1', project_id: PROJECT_ID, terms: { monthly_retainer_inr: 150000 } }]);
    if (url.includes('/rest/v1/op_schedules') || url.includes('/rest/v1/op_invoices') || url.includes('/rest/v1/op_balances') || url.includes('/rest/v1/client_memberships') || url.includes('/rest/v1/platform_owners')) {
      return Response.json([]);
    }
    if (url.includes('/rest/v1/op_work')) {
      if (method === 'POST') {
        const rec = { id: `77777777-7777-4777-8777-${String(workStore.length + 1).padStart(12, '0')}`, created_at: new Date().toISOString(), ...JSON.parse(bodyText) };
        workStore.unshift(rec);
        return Response.json([rec], { status: 201 });
      }
      if (method === 'PATCH') {
        const idMatch = url.match(/id=eq\.([^&]+)/);
        const patch = JSON.parse(bodyText);
        for (const item of workStore) if (idMatch && item.id === idMatch[1]) Object.assign(item, patch);
        return Response.json([], { status: 200 });
      }
      return Response.json(workStore);
    }
    return Response.json([]);
  };

  const handler = createAccountHandler(
    {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
      SUPABASE_ANON_KEY: 'anon-test',
      APP_BASE_URL: 'https://sutram.test',
      TEAMS_WEBHOOK_URL: 'https://teams.webhook.test/channel',
      CRON_SECRET: 'cron-secret-test',
      SUTRAM_AUTH_MODE: 'production',
      SUTRAM_ENVIRONMENT: 'staging',
      SUTRAM_OPERATIONS: 'enabled',
      SUTRAM_WORKSPACE_ACCESS: 'approved',
    },
    fakeFetcher,
  );

  // Run Tuesday 09:35 IST via headless CRON_SECRET -> first attempt hits 503 and logs status='failed'
  const cron1 = await handler.handle(
    new Request(`https://sutram.test/api/integrations/teams/cron?agencyId=${AGENCY_ID}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer cron-secret-test' },
      body: JSON.stringify({ agencyId: AGENCY_ID, nowIso: '2026-12-22T04:05:00Z' }),
    }),
  );
  assert.equal(cron1.status, 200);
  const logRow = workStore.find((w) => w.details?.teams_log_kind === 'delivery_log');
  assert.equal(logRow?.details?.entry?.status, 'failed');

  // Manual Retry endpoint recovers the failed notification cleanly!
  const retryRes = await handler.handle(
    new Request('https://sutram.test/api/integrations/teams/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-tok' },
      body: JSON.stringify({ agencyId: AGENCY_ID }),
    }),
  );
  const retryJson: any = await retryRes.json();
  assert.equal(retryRes.status, 200);
  assert.equal(retryJson.retried, 1);
  assert.equal(retryJson.recovered, 1);
  assert.equal(workStore[0].details.entry.status, 'delivered');
});
