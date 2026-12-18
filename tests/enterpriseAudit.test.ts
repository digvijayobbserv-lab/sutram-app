import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountHandler } from '../server/accounts.ts';
import { summarize } from '../src/core/portfolioMetrics.ts';
import {
  resolveDateRange,
  resolveComparisonRange,
  computePeriodDelta,
  formatFreshnessTimestamp,
  DATE_PRESET_OPTIONS,
} from '../src/core/dateRange.ts';
import {
  computeCanonicalDelivery,
  computeCanonicalFinance,
  resolvePurchasedServices,
} from '../src/core/canonicalMetrics.ts';
import { synthesizeProjectViews } from '../src/data/workspaceBundle.ts';

test('Monthly Retainer never flips to Unavailable when a client has a secondary project without duplicate fee', () => {
  const redditStream = {
    status: 'active',
    view: {
      work: [{ kind: 'task', state: 'approved', due: '2026-12-10', verified: '2026-12-11', effort: 45 }],
      delivery: [{ title: 'Thread', task: 't1', due: '2026-12-10', verified: '2026-12-11', accepted: true, quantity: 1 }],
      pipeline: [],
      purchased: ['Reddit'],
      finance: true,
      currency: 'INR',
      fee: 27_500_000,
      expected: 27_500_000,
      invoices: [{ state: 'historical', currency: 'INR', invoice_on: '2026-12-01', gross_minor: 32_450_000, collected: 32_450_000, balance: 0 }],
    },
  };
  const seoStreamNoDuplicateFee = {
    status: 'active',
    view: {
      work: [{ kind: 'task', state: 'open', due: '2026-12-15', effort: 60 }],
      delivery: [{ title: 'SEO Audit', task: 't2', due: '2026-12-15', verified: null, accepted: false, quantity: 1 }],
      pipeline: [],
      purchased: ['SEO / GEO'],
      finance: true,
      currency: 'INR',
      fee: null,
      expected: 0,
      invoices: [],
    },
  };

  const vardaanSummary = summarize([redditStream, seoStreamNoDuplicateFee], '2026-12-01', '2026-12-31', '2026-12-18');
  const retainerRow = vardaanSummary.totals.find(([label]) => label === 'Monthly Retainer');
  assert.ok(retainerRow);
  assert.equal(retainerRow[1], 'INR 275000.00');
  assert.deepEqual(vardaanSummary.services, ['Reddit', 'SEO / GEO']);

  // Only when NO project in scope has a fee should it report Unavailable
  const noFeeOnly = summarize([seoStreamNoDuplicateFee], '2026-12-01', '2026-12-31', '2026-12-18');
  assert.equal(noFeeOnly.totals.find(([l]) => l === 'Monthly Retainer')?.[1], 'Unavailable');
});

test('All 11 date presets, comparison windows, and honest delta computation work accurately', () => {
  assert.equal(DATE_PRESET_OPTIONS.length, 11);
  const today = '2026-12-18';

  assert.deepEqual(resolveDateRange('today', '', '', today), { preset: 'today', label: 'Today', from: '2026-12-18', to: '2026-12-18', days: 1 });
  assert.deepEqual(resolveDateRange('yesterday', '', '', today), { preset: 'yesterday', label: 'Yesterday', from: '2026-12-17', to: '2026-12-17', days: 1 });
  assert.equal(resolveDateRange('last_7_days', '', '', today).from, '2026-12-12');
  assert.equal(resolveDateRange('last_14_days', '', '', today).from, '2026-12-05');
  assert.equal(resolveDateRange('last_28_days', '', '', today).from, '2026-11-21');
  assert.equal(resolveDateRange('last_30_days', '', '', today).from, '2026-11-19');
  assert.deepEqual(resolveDateRange('this_month', '', '', today), { preset: 'this_month', label: 'This Month', from: '2026-12-01', to: '2026-12-31', days: 31 });
  assert.deepEqual(resolveDateRange('last_month', '', '', today), { preset: 'last_month', label: 'Last Month', from: '2026-11-01', to: '2026-11-30', days: 30 });
  assert.deepEqual(resolveDateRange('this_quarter', '', '', today), { preset: 'this_quarter', label: 'This Quarter', from: '2026-10-01', to: '2026-12-31', days: 92 });
  assert.deepEqual(resolveDateRange('this_year', '', '', today), { preset: 'this_year', label: 'This Year', from: '2026-01-01', to: '2026-12-31', days: 365 });
  // Swapped custom dates normalize cleanly
  assert.deepEqual(resolveDateRange('custom', '2026-12-20', '2026-12-05', today), { preset: 'custom', label: 'Custom Range', from: '2026-12-05', to: '2026-12-20', days: 16 });

  const monthRange = resolveDateRange('this_month', '', '', today);
  assert.deepEqual(resolveComparisonRange(monthRange, 'previous_period'), { from: '2026-10-31', to: '2026-11-30', label: 'vs. previous period' });
  assert.deepEqual(resolveComparisonRange(monthRange, 'previous_year'), { from: '2025-12-01', to: '2025-12-31', label: 'vs. previous year' });

  // Never fabricates history when no comparison records exist
  const missing = computePeriodDelta(275_000, null, false, 'vs. previous month');
  assert.equal(missing.direction, 'unavailable');
  assert.match(missing.label, /No historical comparison/);

  const validDelta = computePeriodDelta(120, 100, true, 'vs. previous month');
  assert.equal(validDelta.pct, 20);
  assert.equal(validDelta.label, '+20% vs. previous month');
});

test('Canonical formatting rules produce exact INR and DD MMM YYYY strings', async () => {
  if (!(globalThis as any).localStorage) {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
    };
  }
  const { formatStandardDate, formatStandardInr } = await import('../src/components/DashboardHeader.ts');
  assert.equal(formatStandardInr(11_800_000), '₹1,18,000');
  assert.equal(formatStandardInr(100_000_000), '₹10,00,000');
  assert.equal(formatStandardInr(null), 'Unavailable');
  assert.equal(formatStandardDate('2026-12-18'), '18 Dec 2026');
  assert.match(formatFreshnessTimestamp('2026-12-18T06:40:00Z', 'Asia/Kolkata'), /18 Dec 2026.*IST$/);
});

test('Workspace bundle enforces RBAC isolation, financial hiding, and fast cold vs warm caching', async () => {
  const agencyId = '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  const cAranya = '10000000-0000-4000-8000-000000000001';
  const cVardaan = '10000000-0000-4000-8000-000000000005';
  const pAranya = '20000000-0000-4000-8000-000000000001';
  const pVardaan1 = '20000000-0000-4000-8000-000000000005';
  const pVardaan2 = '20000000-0000-4000-8000-000000000006';

  const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const execId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const clientViewerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const clientAdminId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  const tokens: Record<string, { id: string; email: string }> = {
    'tok-admin': { id: adminId, email: 'admin@sutram.in' },
    'tok-exec': { id: execId, email: 'exec@sutram.in' },
    'tok-cview': { id: clientViewerId, email: 'viewer@aranya.in' },
    'tok-cadmin': { id: clientAdminId, email: 'cadmin@aranya.in' },
  };

  let dbLatencyMs = 8;
  const dbRows = {
    clients: [
      { id: cAranya, agency_id: agencyId, name: 'Aranya Wellness', status: 'Active', industry: 'Wellness' },
      { id: cVardaan, agency_id: agencyId, name: 'Vardaan FinTech', status: 'Active', industry: 'FinTech' },
    ],
    op_projects: [
      { id: pAranya, agency_id: agencyId, client_id: cAranya, name: 'Reddit Marketing', status: 'active', slot: 1 },
      { id: pVardaan1, agency_id: agencyId, client_id: cVardaan, name: 'Reddit Growth Stream', status: 'active', slot: 1 },
      { id: pVardaan2, agency_id: agencyId, client_id: cVardaan, name: 'SEO / GEO Growth Stream', status: 'active', slot: 2 },
    ],
    op_contracts: [
      { id: 'con-1', agency_id: agencyId, project_id: pAranya, monthly_minor: 12_500_000, status: 'approved', terms: { service: 'Reddit', monthly_retainer_minor: 12_500_000 } },
      { id: 'con-2', agency_id: agencyId, project_id: pVardaan1, monthly_minor: 27_500_000, status: 'approved', terms: { service: 'Reddit', monthly_retainer_minor: 27_500_000 } },
    ],
    op_schedules: [
      { id: 'sch-1', agency_id: agencyId, project_id: pAranya, base_minor: 12_500_000 },
      { id: 'sch-2', agency_id: agencyId, project_id: pVardaan1, base_minor: 27_500_000 },
    ],
    op_invoices: [
      { id: 'inv-ar', agency_id: agencyId, project_id: pAranya, state: 'historical', external_no: 'INV-AR-01', invoice_on: '2026-12-02', due_on: '2026-12-10', base_minor: 12_500_000, gst_minor: 2_250_000, gross_minor: 14_750_000, currency: 'INR' },
      { id: 'inv-vf', agency_id: agencyId, project_id: pVardaan1, state: 'draft', external_no: 'DRAFT-VF-01', invoice_on: '2026-12-05', due_on: '2026-12-20', base_minor: 27_500_000, gst_minor: 4_950_000, gross_minor: 32_450_000, currency: 'INR' },
    ],
    op_payments: [],
    op_work: [
      { id: 't-1', agency_id: agencyId, project_id: pAranya, kind: 'task', title: 'Organic Reddit AMA Thread', due_on: '2026-12-12', state: 'approved', details: { stage: 'verified_complete' } },
      { id: 't-2', agency_id: agencyId, project_id: pVardaan1, kind: 'task', title: 'FinTech Community Seed', due_on: '2026-12-14', state: 'complete', details: { workflow_stage: 'Awaiting Client Approval', stage: 'awaiting_client_approval' } },
    ],
    employee_directory: [
      { id: 'emp-1', agency_id: agencyId, user_id: execId, name: 'Aarav Mehta', designation: 'Reddit Executive', department: 'Reddit' },
    ],
  };

  let dataQueryCount = 0;
  let authQueryCount = 0;
  const dataTables = new Set(['clients', 'op_projects', 'op_contracts', 'op_schedules', 'op_invoices', 'op_payments', 'op_work', 'op_balances', 'employee_directory']);
  const fetcher: typeof fetch = async (input) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith('/auth/v1/user')) {
      return Response.json(tokens['tok-admin']);
    }
    if (u.pathname.includes('/rest/v1/rpc/my_workspaces')) {
      return Response.json({ [agencyId]: { modules: ['*'], designation: 'Super Admin' } });
    }
    if (u.pathname.includes('/rest/v1/')) {
      const tbl = u.pathname.split('/rest/v1/')[1];
      if (dataTables.has(tbl) && !u.searchParams.has('status')) dataQueryCount++;
      else authQueryCount++;
      await new Promise((r) => setTimeout(r, dbLatencyMs));
      if (tbl === 'platform_owners') return Response.json([]);
      if (tbl === 'account_profiles') return Response.json([{ active: true }]);
      if (tbl === 'agencies') return Response.json([{ id: agencyId, name: 'GrowthPulse Digital', status: 'Active' }]);
      if (tbl === 'agency_memberships') {
        const uid = u.searchParams.get('user_id')?.replace('eq.', '');
        if (uid === adminId) return Response.json([{ agency_id: agencyId, role: 'super_admin' }]);
        if (uid === execId) return Response.json([{ agency_id: agencyId, role: 'reddit_exec' }]);
        return Response.json([]);
      }
      if (tbl === 'client_memberships') {
        const uid = u.searchParams.get('user_id')?.replace('eq.', '');
        if (uid === clientViewerId) return Response.json([{ client_id: cAranya, role: 'client_viewer' }]);
        if (uid === clientAdminId) return Response.json([{ client_id: cAranya, role: 'client_admin' }]);
        return Response.json([]);
      }
      const list = (dbRows as any)[tbl] || [];
      return Response.json(list);
    }
    return Response.json([]);
  };

  // Wrapper fetcher matching Bearer token to user for requireUser
  const tokenAwareFetch: typeof fetch = async (input, init) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith('/auth/v1/user')) {
      const tok = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') || '';
      const usr = tokens[tok];
      return usr ? Response.json(usr) : Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    return fetcher(input, init);
  };

  const handler = createAccountHandler({
    SUTRAM_AUTH_MODE: 'production',
    SUTRAM_ENVIRONMENT: 'staging',
    SUTRAM_OPERATIONS: 'enabled',
    SUTRAM_WORKSPACE_ACCESS: 'approved',
    SUPABASE_URL: 'https://example.invalid',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
  }, tokenAwareFetch);

  const req = (tok: string, qs: string) => handler.handle(new Request(
    `https://example.invalid/api/accounts/workspace-bundle?${qs}`,
    { headers: { Authorization: `Bearer ${tok}` } },
  ));

  // 1. Cold start Admin bundle
  const t0 = performance.now();
  const coldRes = await req('tok-admin', `agencyId=${agencyId}&role=agency_admin`);
  const coldMs = performance.now() - t0;
  assert.equal(coldRes.status, 200);
  const coldJson = await coldRes.json();
  assert.equal(coldJson.cacheHit, false);
  assert.equal(coldJson.clients.length, 2);
  assert.equal(coldJson.invoices.length, 2);

  // Verify synthesizeProjectViews + canonical finance match cleanly across workspaces
  const synthViews = synthesizeProjectViews(coldJson);
  const agg = summarize(synthViews.map((x) => ({ ...x.project, view: x.view })), '2026-12-01', '2026-12-31', '2026-12-18');
  assert.equal(agg.totals.find(([l]) => l === 'Monthly Retainer')?.[1], 'INR 400000.00');
  const canonFin = computeCanonicalFinance({
    contracts: coldJson.contracts,
    schedules: coldJson.schedules,
    invoices: coldJson.invoices,
    payments: coldJson.payments,
    balances: coldJson.balances,
    today: coldJson.today,
  });
  assert.equal(canonFin.mrrMinor, 40_000_000);
  assert.equal(canonFin.outstandingBaseMinor, 12_500_000);
  assert.deepEqual(
    resolvePurchasedServices(
      coldJson.projects.filter((p: any) => p.client_id === cVardaan),
      coldJson.contracts.filter((c: any) => c.project_id === pVardaan1 || c.project_id === pVardaan2),
    ),
    ['Reddit', 'Reddit Growth Stream', 'SEO / GEO Growth Stream'],
  );

  // 2. Warm cache Admin bundle -> cacheHit === true and zero new operational DB queries (RBAC checks still run!)
  const queriesBeforeWarm = dataQueryCount;
  const authBeforeWarm = authQueryCount;
  const t1 = performance.now();
  const warmRes = await req('tok-admin', `agencyId=${agencyId}&role=agency_admin`);
  const warmMs = performance.now() - t1;
  assert.equal(warmRes.status, 200);
  const warmJson = await warmRes.json();
  assert.equal(warmJson.cacheHit, true);
  assert.equal(dataQueryCount, queriesBeforeWarm);
  assert.ok(authQueryCount > authBeforeWarm);
  assert.ok(warmMs <= coldMs || warmMs < 15, `Warm (${warmMs.toFixed(2)}ms) expected faster than cold (${coldMs.toFixed(2)}ms)`);

  // Force-fresh bypasses cache cleanly
  const freshRes = await req('tok-admin', `agencyId=${agencyId}&role=agency_admin&fresh=1`);
  assert.equal(freshRes.status, 200);
  const freshJson = await freshRes.json();
  assert.equal(freshJson.cacheHit, false);
  assert.ok(dataQueryCount > queriesBeforeWarm);

  // 3. Execution employee cannot see financial records even if passing role=agency_admin
  const execAttempt = await req('tok-exec', `agencyId=${agencyId}&role=agency_admin`);
  assert.equal(execAttempt.status, 200);
  const execJson = await execAttempt.json();
  assert.deepEqual(execJson.invoices, []);
  assert.deepEqual(execJson.payments, []);
  assert.deepEqual(execJson.balances, []);

  // 4. Client Viewer sees ONLY their own client, zero drafts, zero invoices, zero employees, and gets 403 on other client
  const cvRes = await req('tok-cview', `agencyId=${agencyId}&role=client`);
  assert.equal(cvRes.status, 200);
  const cvJson = await cvRes.json();
  assert.deepEqual(cvJson.clients.map((c: any) => c.id), [cAranya]);
  assert.deepEqual(cvJson.invoices, []);
  assert.deepEqual(cvJson.employees, []);
  const cvForbidden = await req('tok-cview', `agencyId=${agencyId}&role=client&clientId=${cVardaan}`);
  assert.equal(cvForbidden.status, 403);

  // 5. Client Admin sees ONLY own client non-draft invoices
  const caRes = await req('tok-cadmin', `agencyId=${agencyId}&role=client`);
  assert.equal(caRes.status, 200);
  const caJson = await caRes.json();
  assert.deepEqual(caJson.clients.map((c: any) => c.id), [cAranya]);
  assert.equal(caJson.invoices.length, 1);
  assert.equal(caJson.invoices[0].external_no, 'INV-AR-01');

  const { DashboardHeader } = await import('../src/components/DashboardHeader.ts');
  const { ClientOverviewDirectory } = await import('../src/components/ClientOverviewCards.ts');

  // 6. UI Components render required freshness pill, presets, and ClientOverviewDirectory cards without raw errors
  const hdrHtml = String(DashboardHeader({
    workspaceKey: `admin:${agencyId}`,
    agencyId,
    role: 'agency_admin',
    title: 'Agency Overview & Command Centre',
    bundle: coldJson,
    showDateFilter: true,
    showComparison: true,
    askHref: `#/agency/${agencyId}/ask`,
  }));
  assert.match(hdrHtml, /Data as of/);
  assert.match(hdrHtml, /This Month/);
  assert.match(hdrHtml, /Ask Sutram/);

  const delivCanon = computeCanonicalDelivery(coldJson.tasks, [], '2026-12-18');
  assert.equal(delivCanon.verified, 1);
  assert.equal(delivCanon.clientApprovals, 1);

  const dirHtml = String(ClientOverviewDirectory({
    workspaceKey: `admin:${agencyId}`,
    agencyId,
    clients: [{
      id: cAranya,
      name: 'Aranya Wellness',
      industry: 'Wellness',
      engagementStatus: 'Active',
      accountManager: 'Riya Sharma',
      services: ['Reddit'],
      healthLabel: 'On Track',
      healthTone: 'green',
      verifiedUnits: 16,
      expectedUnits: 20,
      achievementPct: 80,
      activeProjectsCount: 1,
      overdueCount: 0,
      pendingApprovalsCount: 1,
      blockedCount: 0,
      monthlyRetainerMinor: 12_500_000,
      outstandingMinor: 0,
      overdueMinor: 0,
      priorityAction: { title: 'Approve deliverable', owner: 'Riya Sharma', dueOn: '2026-12-18' },
      viewClientHref: `#/agency/${agencyId}/clients/${cAranya}`,
      manageAccessHref: `#/agency/${agencyId}/clients/${cAranya}/Client-Users`,
    }],
    canViewFinance: true,
  }));
  assert.match(dirHtml, /Aranya Wellness/);
  assert.match(dirHtml, /View Client/);
  assert.match(dirHtml, /Manage Client Access/);
  assert.match(dirHtml, /₹1,25,000/);

  // 7. POST /api/ask/sutram returns live At Risk & Needs Attention clients accurately (never "0 active clients")
  const askRes = await handler.handle(new Request('https://example.invalid/api/ask/sutram', {
    method: 'POST',
    headers: { Authorization: 'Bearer tok-admin', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agencyId,
      role: 'agency_admin',
      question: 'Which client is on risk',
      context: { reportingPeriod: { from: '2026-12-01', to: '2026-12-31', label: 'This Month' } },
    }),
  }));
  assert.equal(askRes.status, 200);
  const askJson = await askRes.json();
  assert.equal(askJson.ok, true);
  assert.doesNotMatch(askJson.result.answer, /All 0 active clients/);
  assert.match(askJson.result.answer, /Vardaan FinTech/);

  console.log(`[Audit Benchmark] Cold bundle: ${coldMs.toFixed(2)}ms | Warm cache: ${warmMs.toFixed(2)}ms | Server reported queryMs cold/warm: ${coldJson.queryMs}ms / ${warmJson.queryMs}ms`);
});
