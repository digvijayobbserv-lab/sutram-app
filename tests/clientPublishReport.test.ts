import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientPerformancePdfBytes,
  buildClientReportFilename,
} from '../src/core/clientReportPdf.ts';
import { buildDeterministicClientReportData } from '../server/clientReportIntel.ts';
import { createAccountHandler } from '../server/accounts.ts';

const AGENCY_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_CLIENT_ID = '99999999-9999-4999-9999-999999999999';
const PROJECT_ID = '44444444-4444-4444-8444-444444444444';
const AM_USER_ID = '33333333-3333-4333-8333-333333333333';

test('Client Performance Report generates exact 5-page 16:9 binary PDF with clickable proof links and zero invented telemetry', () => {
  const data = buildDeterministicClientReportData({
    agencyId: AGENCY_ID,
    agencyName: 'Opositive',
    clientId: CLIENT_ID,
    clientName: 'Aranya Wellness',
    clientIndustry: 'Wellness',
    reportType: 'Monthly',
    periodFrom: '2026-12-01',
    periodTo: '2026-12-18',
    accountManagerName: 'Ananya Verma',
    version: 1,
    projects: [{ id: PROJECT_ID, client_id: CLIENT_ID, name: 'Reddit Marketing', status: 'active' }],
    contracts: [{ project_id: PROJECT_ID, terms: { monthly_retainer_inr: 125000 } }],
    workRows: [
      {
        id: 't1',
        project_id: PROJECT_ID,
        kind: 'task',
        title: 'Organic Ayurveda Discussion Thread',
        state: 'approved',
        due_on: '2026-12-10',
        details: {
          service: 'Reddit Marketing',
          deliverable_type: 'Reddit Thread',
          evidence: {
            submission_title: 'Ayurveda Thread Live',
            publication_url: 'https://www.reddit.com/r/wellness/comments/demo123',
            verification_status: 'live',
          },
        },
      },
      {
        id: 't2',
        project_id: PROJECT_ID,
        kind: 'task',
        title: 'Sleep Health Subreddit FAQ',
        state: 'open',
        due_on: '2026-12-22',
        details: { service: 'Reddit Marketing', stage: 'awaiting_client_approval' },
      },
    ],
    additionalNotes: 'Client focused on seasonal sleep immunity topics.',
  });

  assert.equal(data.committedCount, 2);
  assert.equal(data.completedCount, 1);
  assert.equal(data.completionPct, 50);
  assert.ok(data.missingDataFlags.some((f) => f.includes('Search Console')));
  assert.ok(data.evidenceLinks[0].url.includes('reddit.com'));

  const bytes = buildClientPerformancePdfBytes(data);
  const str = new TextDecoder().decode(bytes);
  assert.ok(str.startsWith('%PDF-1.4'));
  assert.ok(str.includes('/Count 5'));
  assert.ok(str.includes('/MediaBox [0 0 960 540]'));
  assert.ok(str.includes('/Subtype /Link'));
  assert.ok(str.includes('https://www.reddit.com/r/wellness/comments/demo123'));
  // Never expose internal commercial retainer/profitability inside Client Report PDF
  assert.ok(!str.includes('1,25,000'));
  assert.equal(buildClientReportFilename('Aranya Wellness', '2026-12-18'), 'Aranya_Wellness_Performance_Report_2026-12-18.pdf');
});

test('End-to-End AM Generate -> Preview/Download -> Regenerate v2 -> Publish -> Client Portal Isolation Workflow', async () => {
  const workStore: any[] = [
    {
      id: 'task-1',
      agency_id: AGENCY_ID,
      project_id: PROJECT_ID,
      kind: 'task',
      title: 'SEO Pillar Page Delivered',
      state: 'approved',
      due_on: '2026-12-08',
      details: {
        service: 'SEO / GEO',
        evidence: { publication_url: 'https://vardaanfintech.in/guides/tax-planning', verification_status: 'live' },
      },
    },
  ];
  const fileStore: any[] = [];
  let clientMembershipActive = false;

  const fakeFetcher: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const bodyText = init?.body ? String(init.body) : '';

    if (url.includes('/auth/v1/user')) return Response.json({ id: AM_USER_ID, email: 'ananya@agency.test' });
    if (url.includes('/rest/v1/rpc/my_workspaces')) {
      return Response.json(clientMembershipActive ? {} : { [AGENCY_ID]: { modules: ['all'], designation: 'Account Manager' } });
    }
    if (url.includes('/rest/v1/account_profiles')) return Response.json([{ user_id: AM_USER_ID, name: 'Ananya Verma', active: true }]);
    if (url.includes('/rest/v1/platform_owners')) return Response.json([]);
    if (url.includes('/rest/v1/client_memberships')) {
      return Response.json(clientMembershipActive && url.includes(CLIENT_ID) ? [{ id: 'cm1' }] : []);
    }
    if (url.includes('/rest/v1/agencies')) return Response.json([{ id: AGENCY_ID, name: 'Opositive' }]);
    if (url.includes('/rest/v1/clients')) return Response.json([{ id: CLIENT_ID, name: 'Vardaan FinTech', industry: 'FinTech' }]);
    if (url.includes('/rest/v1/op_projects')) return Response.json([{ id: PROJECT_ID, agency_id: AGENCY_ID, client_id: CLIENT_ID, name: 'SEO / GEO', status: 'active' }]);
    if (url.includes('/rest/v1/op_contracts')) return Response.json([]);
    if (url.includes('/rest/v1/op_files')) {
      if (method === 'POST') {
        const rec = { id: `file-${fileStore.length + 1}`, ...JSON.parse(bodyText) };
        fileStore.push(rec);
        return Response.json([rec], { status: 201 });
      }
      return Response.json(fileStore);
    }
    if (url.includes('/rest/v1/op_work')) {
      if (method === 'POST') {
        const rec = { id: `88888888-8888-4888-8888-${String(workStore.length + 1).padStart(12, '0')}`, created_at: new Date().toISOString(), ...JSON.parse(bodyText) };
        workStore.unshift(rec);
        return Response.json([rec], { status: 201 });
      }
      if (method === 'PATCH') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
        const patch = JSON.parse(bodyText);
        for (const item of workStore) if (idMatch && item.id === idMatch[1]) Object.assign(item, patch);
        return Response.json([], { status: 200 });
      }
      const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
      if (idMatch) return Response.json(workStore.filter((w) => w.id === idMatch[1]));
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
      SUTRAM_AUTH_MODE: 'production',
      SUTRAM_ENVIRONMENT: 'staging',
      SUTRAM_OPERATIONS: 'enabled',
      SUTRAM_WORKSPACE_ACCESS: 'approved',
    },
    fakeFetcher,
  );

  const post = (path: string, body: unknown) =>
    handler.handle(
      new Request(`https://sutram.test${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify(body),
      }),
    );

  // 1. Account Manager generates Report v1 (Draft 5-page PDF)
  const gen1 = await post('/api/reports/client/generate', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    projectId: PROJECT_ID,
    reportType: 'Monthly',
    fromDate: '2026-12-01',
    toDate: '2026-12-18',
    role: 'account_manager',
  });
  const g1Json: any = await gen1.json();
  assert.equal(gen1.status, 200);
  assert.equal(g1Json.report.status, 'Draft');
  assert.equal(g1Json.report.version, 1);
  assert.ok(g1Json.base64.length > 500);
  const v1PdfStr = Buffer.from(g1Json.base64, 'base64').toString('ascii');
  assert.ok(v1PdfStr.startsWith('%PDF-1.4'));
  assert.ok(v1PdfStr.includes('/Count 5'));

  // 2. Regenerate creates v2 while preserving v1 in history
  const gen2 = await post('/api/reports/client/generate', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    projectId: PROJECT_ID,
    reportType: 'Monthly',
    fromDate: '2026-12-01',
    toDate: '2026-12-18',
    role: 'account_manager',
  });
  const g2Json: any = await gen2.json();
  assert.equal(gen2.status, 200);
  assert.equal(g2Json.report.version, 2);

  // Client is blocked from downloading Draft reports!
  clientMembershipActive = true;
  const blockedDraftRes = await post('/api/reports/client/download', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    reportId: g2Json.report.id,
    role: 'client',
  });
  assert.equal(blockedDraftRes.status, 403);
  clientMembershipActive = false;

  // 3. Guard: cannot publish a Failed report with no valid PDF
  workStore.unshift({
    id: 'bad-report-id',
    agency_id: AGENCY_ID,
    project_id: PROJECT_ID,
    kind: 'report',
    state: 'rework',
    details: { report_kind: 'client_performance_pdf', meta: { clientId: CLIENT_ID, status: 'Failed' }, pdfBase64: '' },
  });
  const badPub = await post('/api/reports/client/publish', { agencyId: AGENCY_ID, reportId: 'bad-report-id', role: 'account_manager' });
  assert.equal(badPub.status, 400);

  // 4. Publish v2 with edited insights -> saves to op_files & transitions to Published
  const pubRes = await post('/api/reports/client/publish', {
    agencyId: AGENCY_ID,
    reportId: g2Json.report.id,
    role: 'account_manager',
    editedInsights: { workingWell: ['Pillar SEO guide live and verified in Dec cycle.'] },
  });
  const pubJson: any = await pubRes.json();
  assert.equal(pubRes.status, 200);
  assert.equal(pubJson.published, true);
  assert.equal(fileStore.length, 1);
  assert.equal(pubJson.report.status, 'Published');

  // 5. Client Workspace sees Published v2 ONLY and downloads stored PDF; Other client is denied (403)
  clientMembershipActive = true;
  const clientListRes = await handler.handle(
    new Request(`https://sutram.test/api/reports/client/list?agencyId=${AGENCY_ID}&clientId=${CLIENT_ID}&role=client`, {
      headers: { Authorization: 'Bearer tok' },
    }),
  );
  const cList: any = await clientListRes.json();
  assert.equal(clientListRes.status, 200);
  assert.equal(cList.reports.length, 1);
  assert.equal(cList.reports[0].version, 2);
  assert.equal(cList.reports[0].status, 'Published');

  const clientDlRes = await post('/api/reports/client/download', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_ID,
    reportId: g2Json.report.id,
    role: 'client',
  });
  const cDl: any = await clientDlRes.json();
  assert.equal(clientDlRes.status, 200);
  assert.ok(Buffer.from(cDl.base64, 'base64').toString('ascii').includes('Pillar SEO guide live and verified'));

  const crossClientBlocked = await post('/api/reports/client/download', {
    agencyId: AGENCY_ID,
    clientId: OTHER_CLIENT_ID,
    reportId: g2Json.report.id,
    role: 'client',
  });
  assert.equal(crossClientBlocked.status, 403);
});
