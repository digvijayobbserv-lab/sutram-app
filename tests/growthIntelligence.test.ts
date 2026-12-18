import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SERVICE_CATALOGUE,
  deterministicClientWhitespaceAnalysis,
  mergeServiceCatalogue,
  redactGrowthAnalysisForClient,
  scoreOpportunity,
} from '../src/core/growthEngine.ts';
import { buildGrowthPdfBytes, buildGrowthPdfFilename } from '../src/core/growthPdf.ts';
import { createAccountHandler } from '../server/accounts.ts';

const AGENCY_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_CLIENT_ID = '99999999-9999-4999-9999-999999999999';
const PROJECT_ID = '44444444-4444-4444-8444-444444444444';
const USER_ID = '33333333-3333-4333-8333-333333333333';

test('Service Catalogue enforces exact O+ (11), SCRUB (7 + ethical rule), and zero unconfirmed Zedofy defaults', () => {
  const oPlus = DEFAULT_SERVICE_CATALOGUE.filter((s) => s.parentBrand === 'O+');
  const scrub = DEFAULT_SERVICE_CATALOGUE.filter((s) => s.parentBrand === 'SCRUB');
  const zedofy = DEFAULT_SERVICE_CATALOGUE.filter((s) => s.parentBrand === 'Zedofy');

  assert.equal(oPlus.length, 11);
  assert.equal(scrub.length, 7);
  assert.equal(zedofy.length, 0);
  assert.ok(scrub.every((s) => Boolean(s.ethicalConstraint && /zero fake|lawful/i.test(s.ethicalConstraint))));

  const withConfirmedZedofy = mergeServiceCatalogue([
    {
      id: 'zedofy-cro-sprint',
      offeringName: 'Conversion Funnel Architecture',
      parentBrand: 'Zedofy',
      category: 'Growth Solutions',
      description: 'Landing funnel diagnostics and lead conversion lift.',
      applicableIndustries: ['FinTech', 'Wellness'],
      businessChallenges: ['Low landing conversion rate'],
      expectedOutcomes: ['Better customer acquisition'],
      requiredInputs: ['GA4 funnel events'],
      identificationSignals: ['High traffic with low lead rate'],
      approvedMonthlyPriceInr: 140000,
      active: true,
    },
  ]);
  assert.equal(withConfirmedZedofy.filter((s) => s.parentBrand === 'Zedofy').length, 1);
});

test('Weighted scoring computes 35/30/20/15 weights accurately and withholds misleading scores when evidence is insufficient', () => {
  // High priority >= 80: 90*0.35 + 85*0.30 + 80*0.20 + 80*0.15 = 31.5 + 25.5 + 16 + 12 = 85
  const high = scoreOpportunity({ impact: 90, alignment: 85, evidence: 80, feasibility: 80 });
  assert.equal(high.score.weightedTotal, 85);
  assert.equal(high.priority, 'High Priority');
  assert.equal(high.quadrant, 'Quick Wins');

  // Medium priority 60-79
  const med = scoreOpportunity({ impact: 75, alignment: 70, evidence: 65, feasibility: 50 });
  assert.equal(med.priority, 'Medium Priority');
  assert.equal(med.quadrant, 'Strategic Investments');

  // Needs assessment guard -> null score!
  const missing = scoreOpportunity({ impact: 85, alignment: 80, evidence: 30, feasibility: 75, insufficientEvidence: true });
  assert.equal(missing.priority, 'Needs Assessment');
  assert.equal(missing.score.weightedTotal, null);
  assert.equal(missing.quadrant, 'Pending Assessment');
});

test('White-Space analysis distinguishes coverage states and flags missing GA4/GSC without false claims', () => {
  const analysis = deterministicClientWhitespaceAnalysis({
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    clientName: 'Vardaan FinTech',
    industry: 'FinTech',
    website: 'https://vardaanfintech.in',
    activeServices: ['Reddit Marketing'],
    confirmedRetainerInr: 150000,
    deliverableCount: 16,
    verifiedCount: 14,
    overdueCount: 0,
    revisionCount: 0,
    blockedDependenciesCount: 0,
    clientHealthStatus: 'On Track',
    ga4Connected: false,
    gscConnected: false,
    analysisPeriod: '2026-12',
    catalogue: DEFAULT_SERVICE_CATALOGUE,
  });

  const redditCell = analysis.coverageHeatmap.find((c) => c.offeringName === 'Reddit Marketing');
  const hyperlocalCell = analysis.coverageHeatmap.find((c) => c.offeringName === 'Hyperlocal Growth / Footfall+');
  const geoCell = analysis.coverageHeatmap.find((c) => c.offeringName === 'Generative Engine Optimization');

  assert.equal(redditCell?.status, 'existing_service');
  assert.equal(hyperlocalCell?.status, 'not_relevant');
  assert.equal(geoCell?.status, 'untapped_opportunity');
  assert.ok(analysis.evidenceGaps.some((g) => g.includes('GA4')));
  assert.ok(analysis.evidenceGaps.some((g) => g.includes('Search Console')));
  assert.ok(analysis.opportunities.some((o) => o.recommendedService === 'Search Engine Optimization'));

  const redacted = redactGrowthAnalysisForClient(analysis);
  assert.equal(redacted.confirmedRetainerInr, 0);
  assert.ok(redacted.opportunities.every((o) => o.approvedMonthlyPotentialInr === null && o.score.weightedTotal === null));
});

test('5-page 16:9 Growth PDF renders exact 5 pages, filename format, and strictly separates Internal vs Client variants', () => {
  const analysis = deterministicClientWhitespaceAnalysis({
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    clientName: 'Kaveri Mobility',
    industry: 'Automobile',
    website: 'https://kaverimobility.in',
    activeServices: ['Reddit Marketing'],
    confirmedRetainerInr: 200000,
    deliverableCount: 24,
    verifiedCount: 18,
    overdueCount: 1,
    revisionCount: 0,
    blockedDependenciesCount: 0,
    clientHealthStatus: 'On Track',
    analysisPeriod: '2026-12',
    catalogue: DEFAULT_SERVICE_CATALOGUE,
  });

  const fname = buildGrowthPdfFilename('Kaveri Mobility', '2026-12-18');
  assert.equal(fname, 'Kaveri_Mobility_Growth_Intelligence_2026-12-18.pdf');

  const internalBytes = buildGrowthPdfBytes({
    analysis,
    audience: 'internal',
    agencyName: 'Opositive',
    commercialStage: 'Proposal Shared',
    generatedDate: '2026-12-18',
  });
  const internalStr = new TextDecoder().decode(internalBytes);
  assert.ok(internalStr.startsWith('%PDF-1.4'));
  assert.ok(internalStr.includes('/Count 5'));
  assert.ok(internalStr.includes('/MediaBox [0 0 960 540]'));
  assert.ok(internalStr.includes('INTERNAL COMMERCIAL SUMMARY'));
  assert.ok(internalStr.includes('2,00,000'));

  const clientBytes = buildGrowthPdfBytes({
    analysis,
    audience: 'client',
    agencyName: 'Opositive',
    generatedDate: '2026-12-18',
  });
  const clientStr = new TextDecoder().decode(clientBytes);
  assert.ok(clientStr.includes('/Count 5'));
  assert.ok(!clientStr.includes('INTERNAL COMMERCIAL SUMMARY'));
  assert.ok(!clientStr.includes('2,00,000'));
  assert.ok(clientStr.includes('RECOMMENDED ALIGNMENT & NEXT STEPS'));
});

test('End-to-end Growth API: catalogue RBAC, cached scan, 5-page PDF generation/sharing, client isolation, and approved conversion', async () => {
  const workStore: any[] = [];
  const projectStore: any[] = [{ id: PROJECT_ID, agency_id: AGENCY_ID, client_id: CLIENT_ID, name: 'Reddit Marketing', status: 'active' }];
  const contractStore: any[] = [{ id: 'con1', agency_id: AGENCY_ID, project_id: PROJECT_ID, terms: { monthly_retainer_inr: 150000 } }];
  const scheduleStore: any[] = [];
  let clientMembershipActive = false;

  const fakeFetcher: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const bodyText = init?.body ? String(init.body) : '';

    if (url.includes('/auth/v1/user')) {
      return Response.json({ id: USER_ID, email: 'admin@agency.test' });
    }
    if (url.includes('/rest/v1/rpc/my_workspaces')) {
      return Response.json(
        clientMembershipActive ? {} : { [AGENCY_ID]: { modules: ['all'], designation: 'Super Admin' } },
      );
    }
    if (url.includes('/rest/v1/account_profiles')) {
      return Response.json([{ user_id: USER_ID, name: 'Rohan Admin', active: true }]);
    }
    if (url.includes('/rest/v1/platform_owners')) return Response.json([]);
    if (url.includes('/rest/v1/client_memberships')) {
      return Response.json(clientMembershipActive && url.includes(CLIENT_ID) ? [{ id: 'cm1' }] : []);
    }
    if (url.includes('/rest/v1/agencies')) return Response.json([{ id: AGENCY_ID, name: 'Opositive' }]);
    if (url.includes('/rest/v1/clients')) {
      return Response.json([{ id: CLIENT_ID, name: 'Vardaan FinTech', industry: 'FinTech', website: 'https://vardaanfintech.in' }]);
    }
    if (url.includes('/rest/v1/employee_directory')) return Response.json([]);
    if (url.includes('/rest/v1/op_files')) return Response.json([]);

    if (url.includes('/rest/v1/op_projects')) {
      if (method === 'POST') {
        const rec = { id: `55555555-5555-4555-8555-00000000000${projectStore.length + 1}`, ...JSON.parse(bodyText) };
        projectStore.push(rec);
        return Response.json([rec], { status: 201 });
      }
      return Response.json(projectStore);
    }
    if (url.includes('/rest/v1/op_contracts')) {
      if (method === 'POST') {
        const rec = { id: `66666666-6666-4666-8666-00000000000${contractStore.length + 1}`, ...JSON.parse(bodyText) };
        contractStore.push(rec);
        return Response.json([rec], { status: 201 });
      }
      return Response.json(contractStore);
    }
    if (url.includes('/rest/v1/op_schedules')) {
      if (method === 'POST') {
        scheduleStore.push(JSON.parse(bodyText));
        return Response.json([], { status: 201 });
      }
      return Response.json(scheduleStore);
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
        for (const item of workStore) {
          if (idMatch && item.id === idMatch[1]) Object.assign(item, patch);
        }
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
      APP_BASE_URL: 'https://app.test',
      SUTRAM_AUTH_MODE: 'production',
      SUTRAM_ENVIRONMENT: 'staging',
      SUTRAM_OPERATIONS: 'enabled',
      SUTRAM_WORKSPACE_ACCESS: 'approved',
    },
    fakeFetcher,
  );

  const authPost = (path: string, body: unknown) =>
    handler.handle(
      new Request(`https://app.test${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify(body),
      }),
    );

  // 1. Catalogue RBAC: non-admin denied; Admin creates confirmed Zedofy offering
  const forbiddenCat = await authPost('/api/growth/catalogue', {
    agencyId: AGENCY_ID,
    role: 'account_manager',
    entry: { parentBrand: 'Zedofy', offeringName: 'Funnel Scaling' },
  });
  assert.equal(forbiddenCat.status, 403);

  const savedCat = await authPost('/api/growth/catalogue', {
    agencyId: AGENCY_ID,
    role: 'agency_admin',
    entry: {
      parentBrand: 'Zedofy',
      offeringName: 'Funnel Scaling Sprint',
      approvedMonthlyPriceInr: 95000,
      applicableIndustries: 'FinTech',
    },
  });
  assert.equal(savedCat.status, 200);

  // 2. Scan white space (fresh, then cached on second call)
  const scan1 = await authPost('/api/growth/detect-whitespace', { agencyId: AGENCY_ID, clientId: CLIENT_ID });
  assert.equal(scan1.status, 200);
  const s1Json: any = await scan1.json();
  assert.ok(s1Json.analysis);
  assert.ok(s1Json.opportunities.length >= 1);
  assert.equal(Boolean(s1Json.analysis.cached), false);

  const scan2 = await authPost('/api/growth/detect-whitespace', { agencyId: AGENCY_ID, clientId: CLIENT_ID });
  const s2Json: any = await scan2.json();
  assert.equal(s2Json.analysis.cached, true);

  // 3. Generate Internal & Client 5-page PDFs + reuse + Share approval gating
  const repInternal = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    role: 'agency_admin',
    audience: 'internal',
  });
  const repIntJson: any = await repInternal.json();
  assert.equal(repInternal.status, 200);
  assert.ok(repIntJson.filename.startsWith('Vardaan_FinTech_Growth_Intelligence_'));

  const repClient = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    role: 'account_manager',
    audience: 'client',
  });
  const repCliJson: any = await repClient.json();
  assert.equal(repClient.status, 200);
  assert.equal(repCliJson.meta.clientApproved, false);

  // Reuse unchanged client PDF
  const repClientCached = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    role: 'account_manager',
    audience: 'client',
  });
  assert.equal((await repClientCached.json() as any).reused, true);

  // Client denied before AM/Admin approval!
  clientMembershipActive = true;
  const blockedClientRes = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    role: 'client',
    reportId: repCliJson.meta.id,
    action: 'download',
  });
  assert.equal(blockedClientRes.status, 403);

  // AM approves & shares client PDF -> Client can download only client report, NEVER internal report
  clientMembershipActive = false;
  const sharedRes = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    role: 'account_manager',
    reportId: repCliJson.meta.id,
    action: 'share_client',
  });
  assert.equal(sharedRes.status, 200);

  clientMembershipActive = true;
  const allowedClientRes = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    role: 'client',
    reportId: repCliJson.meta.id,
    action: 'download',
  });
  assert.equal(allowedClientRes.status, 200);

  const clientBlockedInternal = await authPost('/api/growth/report', {
    agencyId: AGENCY_ID,
    clientId: OTHER_CLIENT_ID,
    role: 'client',
    reportId: repIntJson.meta.id,
    action: 'download',
  });
  assert.equal(clientBlockedInternal.status, 403);
  clientMembershipActive = false;

  // 4. Follow-up action & explicit Conversion into Operations + Finance!
  const firstOppId = s1Json.opportunities[0].id;
  const followUpRes = await authPost('/api/growth/opportunity', {
    agencyId: AGENCY_ID,
    role: 'account_manager',
    opportunityId: firstOppId,
    action: 'create_action',
    stage: 'Client Discussion',
    followUpAction: 'Review GEO pilot proposal with CFO',
    deadline: '2026-12-24',
    discussionNote: 'Positive QBR alignment recorded',
  });
  const fJson: any = await followUpRes.json();
  assert.equal(followUpRes.status, 200);
  assert.ok(fJson.createdTaskId);
  assert.equal(fJson.opportunity.stage, 'Client Discussion');

  // Conversion requires confirmation
  const unconfirmedConv = await authPost('/api/growth/opportunity', {
    agencyId: AGENCY_ID,
    role: 'agency_admin',
    opportunityId: firstOppId,
    action: 'convert',
    confirmConversion: false,
  });
  assert.equal(unconfirmedConv.status, 400);

  const convRes = await authPost('/api/growth/opportunity', {
    agencyId: AGENCY_ID,
    role: 'agency_admin',
    opportunityId: firstOppId,
    action: 'convert',
    approvedMonthlyInr: 125000,
    confirmConversion: true,
  });
  const convJson: any = await convRes.json();
  assert.equal(convRes.status, 200);
  assert.equal(convJson.opportunity.stage, 'Converted');
  assert.equal(projectStore.length, 2); // Provisioned new active project
  assert.equal(contractStore.length, 2); // Provisioned approved retainer contract
  assert.equal(scheduleStore.length, 1); // Provisioned billing schedule for Finance & Founder Report
  assert.ok(workStore.some((w) => w.kind === 'task' && w.details?.source === 'growth_conversion'));
});
