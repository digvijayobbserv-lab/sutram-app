import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createAccountHandler } from '../server/accounts.ts';
import {
  buildFounderPdfBytes,
  buildFounderPdfFilename,
  formatCompactInr,
  formatFullInr,
} from '../src/core/founderPdf.ts';
import { buildFounderClientCsv, buildFounderReportSnapshot } from '../src/core/founderReportEngine.ts';

function buildReference5ClientDataset(extra?: { raiseVardaanInvoice?: boolean; recordZestoraPartialPay?: boolean }) {
  const clients = [
    { id: 'c-aw', name: 'Aranya Wellness', status: 'Active' },
    { id: 'c-km', name: 'Kaveri Mobility', status: 'Active' },
    { id: 'c-ni', name: 'Nirmaan Infra', status: 'Active' },
    { id: 'c-zf', name: 'Zestora Foods', status: 'Active' },
    { id: 'c-vf', name: 'Vardaan FinTech', status: 'Active' },
  ];
  const projects = [
    { id: 'p-aw', client_id: 'c-aw', name: 'Reddit Marketing', status: 'active' },
    { id: 'p-km', client_id: 'c-km', name: 'Reddit Marketing', status: 'active' },
    { id: 'p-ni', client_id: 'c-ni', name: 'SEO / GEO', status: 'active' },
    { id: 'p-zf', client_id: 'c-zf', name: 'SEO / GEO', status: 'active' },
    { id: 'p-vf', client_id: 'c-vf', name: 'Reddit + SEO/GEO', status: 'active' },
  ];
  const contracts = [
    { id: 'ct-aw', project_id: 'p-aw', effective_on: '2026-10-01', terms: { service: 'Reddit', retainer_minor: 12_500_000 } },
    { id: 'ct-km', project_id: 'p-km', effective_on: '2026-10-01', terms: { service: 'Reddit', retainer_minor: 20_000_000 } },
    { id: 'ct-ni', project_id: 'p-ni', effective_on: '2026-10-01', terms: { service: 'SEO / GEO', retainer_minor: 25_000_000 } },
    { id: 'ct-zf', project_id: 'p-zf', effective_on: '2026-10-01', terms: { service: 'SEO / GEO', retainer_minor: 15_000_000 } },
    {
      id: 'ct-vf',
      project_id: 'p-vf',
      effective_on: '2026-12-02',
      terms: {
        service: 'Reddit + SEO/GEO',
        retainer_minor: 27_500_000,
        growth_opportunities: [{ target_service: 'AI Video Production', estimated_minor: 7_500_000, summary: 'High organic engagement ready for video amplification' }],
      },
    },
  ];
  const schedules = [
    { id: 's-aw', project_id: 'p-aw', service_on: '2026-12-01', base_minor: 12_500_000 },
    { id: 's-km', project_id: 'p-km', service_on: '2026-12-01', base_minor: 20_000_000 },
    { id: 's-ni', project_id: 'p-ni', service_on: '2026-12-01', base_minor: 25_000_000 },
    { id: 's-zf', project_id: 'p-zf', service_on: '2026-12-01', base_minor: 15_000_000 },
    { id: 's-vf', project_id: 'p-vf', service_on: '2026-12-01', base_minor: 27_500_000 },
  ];
  // Reference dataset totals: Invoiced ₹7,25,000, Collected ₹4,75,000, Outstanding ₹2,50,000, Overdue ₹1,50,000, Unbilled ₹2,75,000
  const invoices: any[] = [
    { id: 'inv-aw', project_id: 'p-aw', state: 'historical', external_no: 'INV-AW-01', invoice_on: '2026-12-01', due_on: '2026-12-10', base_minor: 12_500_000, gst_minor: 2_250_000, gross_minor: 14_750_000 },
    { id: 'inv-km', project_id: 'p-km', state: 'historical', external_no: 'INV-KM-01', invoice_on: '2026-12-05', due_on: '2026-12-25', base_minor: 20_000_000, gst_minor: 3_600_000, gross_minor: 23_600_000 },
    { id: 'inv-ni', project_id: 'p-ni', state: 'historical', external_no: 'INV-NI-01', invoice_on: '2026-12-02', due_on: '2026-12-15', base_minor: 25_000_000, gst_minor: 4_500_000, gross_minor: 29_500_000 },
    { id: 'inv-zf', project_id: 'p-zf', state: 'historical', external_no: 'INV-ZF-01', invoice_on: '2026-12-01', due_on: '2026-12-10', base_minor: 15_000_000, gst_minor: 2_700_000, gross_minor: 17_700_000 },
  ];
  const payments: any[] = [
    { id: 'pay-aw', invoice_id: 'inv-aw', paid_on: '2026-12-04', cash_minor: 13_275_000, tds_minor: 1_475_000, verified_at: '2026-12-04T10:00:00Z' }, // ₹1.25L net collected
    { id: 'pay-km', invoice_id: 'inv-km', paid_on: '2026-12-08', cash_minor: 10_620_000, tds_minor: 1_180_000, verified_at: '2026-12-08T10:00:00Z' }, // ₹1.00L net collected -> ₹1.00L open not overdue
    { id: 'pay-ni', invoice_id: 'inv-ni', paid_on: '2026-12-06', cash_minor: 26_550_000, tds_minor: 2_950_000, verified_at: '2026-12-06T10:00:00Z' }, // ₹2.50L net collected
  ];
  if (extra?.raiseVardaanInvoice) {
    invoices.push({
      id: 'inv-vf',
      project_id: 'p-vf',
      state: 'historical',
      external_no: 'INV-VF-01',
      invoice_on: '2026-12-17',
      due_on: '2026-12-30',
      base_minor: 27_500_000,
      gst_minor: 4_950_000,
      gross_minor: 32_450_000,
    });
  }
  if (extra?.recordZestoraPartialPay) {
    payments.push({
      id: 'pay-zf-part',
      invoice_id: 'inv-zf',
      paid_on: '2026-12-17',
      cash_minor: 8_850_000,
      tds_minor: 0,
      verified_at: '2026-12-17T12:00:00Z',
    });
  }
  const tasks = [
    { id: 't-aw-1', project_id: 'p-aw', kind: 'task', title: 'AW AMA', state: 'approved', due_on: '2026-12-10' },
    { id: 't-km-1', project_id: 'p-km', kind: 'task', title: 'KM Thread 1', state: 'approved', due_on: '2026-12-10' },
    { id: 't-km-2', project_id: 'p-km', kind: 'task', title: 'KM Thread 2', state: 'open', due_on: '2026-12-14' },
    { id: 't-ni-1', project_id: 'p-ni', kind: 'task', title: 'NI Audit', state: 'approved', due_on: '2026-12-10' },
    { id: 't-zf-1', project_id: 'p-zf', kind: 'task', title: 'ZF SEO', state: 'open', due_on: '2026-12-06' },
    { id: 't-zf-2', project_id: 'p-zf', kind: 'task', title: 'ZF GEO', state: 'rework', due_on: '2026-12-08' },
    { id: 't-vf-1', project_id: 'p-vf', kind: 'task', title: 'VF Strategy', state: 'approved', due_on: '2026-12-10' },
    { id: 't-vf-2', project_id: 'p-vf', kind: 'task', title: 'VF FAQ', state: 'complete', due_on: '2026-12-17', details: { workflow_stage: 'Awaiting Client Approval' } },
  ];
  return { clients, projects, contracts, schedules, invoices, payments, tasks };
}

test('Reference 5-client reconciliation, Indian currency formatting, and live invoice/payment updates match exact figures', () => {
  const ds = buildReference5ClientDataset();
  const snap = buildFounderReportSnapshot({
    agencyId: '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
    agencyName: 'Sutram Partner Agency',
    timeZone: 'Asia/Kolkata',
    userName: 'Digvijay Singh',
    preset: 'this_month',
    today: '2026-12-18',
    clients: ds.clients,
    projects: ds.projects,
    contracts: ds.contracts,
    schedules: ds.schedules,
    invoices: ds.invoices,
    payments: ds.payments,
    tasks: ds.tasks,
    employees: [{ id: 'e1', user_id: 'u1', name: 'Meera Iyer', designation: 'Account Manager', department: 'Client Success' }],
  });

  // Reference validation metrics (₹10L / ₹7.25L / ₹4.75L / ₹2.50L / ₹1.50L / ₹2.75L)
  assert.equal(snap.healthSummary.totalClients, 5);
  assert.equal(snap.financials.currentMrr, 100_000_000);
  assert.equal(snap.financials.expectedBilling, 100_000_000);
  assert.equal(snap.financials.invoiced, 72_500_000);
  assert.equal(snap.financials.collected, 47_500_000);
  assert.equal(snap.financials.outstanding, 25_000_000);
  assert.equal(snap.financials.overdue, 15_000_000);
  assert.equal(snap.financials.outstandingNotOverdue, 10_000_000);
  assert.equal(snap.financials.unbilled, 27_500_000);
  assert.equal(snap.financials.stackedCohortReconciled, true);
  assert.equal(snap.financials.billingCoveragePct, 73);
  assert.equal(snap.financials.collectionEfficiencyPct, 66);
  assert.equal(snap.financials.overdueShareOfOutstandingPct, 60);

  // Indian compact & full INR formatting
  assert.equal(formatFullInr(snap.financials.currentMrr), '₹10,00,000');
  assert.equal(formatCompactInr(15_000_000), '₹1.50L');
  assert.equal(formatCompactInr(27_500_000), '₹2.75L');
  assert.equal(formatCompactInr(100_000_000), '₹10.00L');

  // Dynamic filename uses agency name, never hardcoded Opositive
  assert.equal(
    buildFounderPdfFilename(snap, '4'),
    'Sutram_Sutram_Partner_Agency_Executive_Brief_2026-12-01_to_2026-12-31.pdf',
  );
  assert.equal(
    buildFounderPdfFilename(snap, '8'),
    'Sutram_Sutram_Partner_Agency_Leadership_Report_2026-12-01_to_2026-12-31.pdf',
  );

  // Dynamic mutation test: raise Vardaan invoice + partial pay Zestora
  const updatedDs = buildReference5ClientDataset({ raiseVardaanInvoice: true, recordZestoraPartialPay: true });
  const snapUpdated = buildFounderReportSnapshot({
    agencyId: '7313a46a-8a1c-424f-ab68-af4d18f0d05f',
    agencyName: 'Sutram Partner Agency',
    timeZone: 'Asia/Kolkata',
    userName: 'Digvijay Singh',
    preset: 'this_month',
    today: '2026-12-18',
    clients: updatedDs.clients,
    projects: updatedDs.projects,
    contracts: updatedDs.contracts,
    schedules: updatedDs.schedules,
    invoices: updatedDs.invoices,
    payments: updatedDs.payments,
    tasks: updatedDs.tasks,
    employees: [],
  });
  assert.equal(snapUpdated.financials.invoiced, 100_000_000);
  assert.equal(snapUpdated.financials.unbilled, 0);
  assert.ok(snapUpdated.financials.collected > snap.financials.collected);
  assert.ok(snapUpdated.financials.overdue < snap.financials.overdue);
});

test('Generated 4-page & 8-page PDFs embed Rupee ToUnicode glyphs cleanly and handle 22-client scalability', async () => {
  const ds = buildReference5ClientDataset();
  // Expand to 22 clients to test scalable aggregation rows
  const bigClients = Array.from({ length: 22 }, (_, i) => ({
    id: `c-${i}`,
    name: i < 5 ? ds.clients[i].name : `Enterprise Brand ${i + 1}`,
    status: 'Active',
  }));
  const bigProjects = bigClients.map((c, i) => ({ id: `p-${i}`, client_id: c.id, name: 'Retainer', status: 'active' }));
  const bigContracts = bigProjects.map((p) => ({ id: `ct-${p.id}`, project_id: p.id, effective_on: '2026-11-01', terms: { service: 'SEO', retainer_minor: 10_000_000 } }));
  const bigTasks = bigProjects.map((p, i) => ({ id: `t-${i}`, project_id: p.id, kind: 'task', title: 'Monthly', state: i < 3 ? 'open' : 'approved', due_on: '2026-12-10' }));

  const bigSnap = buildFounderReportSnapshot({
    agencyId: 'ag-big',
    agencyName: 'ScaleOne Digital',
    userName: 'Ananya',
    preset: 'last_28_days',
    today: '2026-12-18',
    clients: bigClients,
    projects: bigProjects,
    contracts: bigContracts,
    schedules: [],
    invoices: [],
    payments: [],
    tasks: bigTasks,
    employees: [],
  });

  const bytes4 = buildFounderPdfBytes(bigSnap, '4');
  const bytes8 = buildFounderPdfBytes(bigSnap, '8');

  const doc4 = await pdfjs.getDocument({ data: bytes4 }).promise;
  const doc8 = await pdfjs.getDocument({ data: bytes8 }).promise;
  assert.equal(doc4.numPages, 4);
  assert.equal(doc8.numPages, 8);

  const p1Text = (await (await doc4.getPage(1)).getTextContent()).items.map((x: any) => x.str).join('');
  assert.match(p1Text, /Founder's Business Intelligence/);
  assert.match(p1Text, /ScaleOne Digital/);
  assert.match(p1Text, /₹/);

  const p4Text8 = (await (await doc8.getPage(4)).getTextContent()).items.map((x: any) => x.str).join(' ');
  assert.match(p4Text8, /Others \(16 clients aggregated\)/);

  // Separate full register CSV includes all 22 clients
  const csv = buildFounderClientCsv(bigSnap);
  assert.equal(csv.trim().split(/\r?\n/).length, 23); // header + 22 rows
});

test('Founder Intelligence backend endpoints enforce Admin/Founder RBAC, AI fallback, and explicit task conversion', async () => {
  const agencyId = '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const amId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const clientId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  let insertedWork: any = null;
  const fetcher: typeof fetch = async (input, init) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith('/auth/v1/user')) {
      const tok = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '');
      if (tok === 'tok-admin') return Response.json({ id: adminId, email: 'founder@agency.in' });
      if (tok === 'tok-am') return Response.json({ id: amId, email: 'am@agency.in' });
      if (tok === 'tok-client') return Response.json({ id: clientId, email: 'client@brand.in' });
      return Response.json({}, { status: 401 });
    }
    if (u.pathname.includes('/rest/v1/platform_owners')) return Response.json([]);
    if (u.pathname.includes('/rest/v1/account_profiles')) return Response.json([{ active: true }]);
    if (u.pathname.includes('/rest/v1/agencies')) return Response.json([{ id: agencyId, status: 'Active' }]);
    if (u.pathname.includes('/rest/v1/agency_memberships')) {
      const uid = u.searchParams.get('user_id')?.replace('eq.', '');
      if (uid === adminId) return Response.json([{ role: 'super_admin' }]);
      if (uid === amId) return Response.json([{ role: 'account_manager' }]);
      return Response.json([]);
    }
    if (u.pathname.includes('/rest/v1/client_memberships')) {
      const uid = u.searchParams.get('user_id')?.replace('eq.', '');
      if (uid === clientId) return Response.json([{ role: 'client_admin' }]);
      return Response.json([]);
    }
    if (u.pathname.includes('/rest/v1/op_projects')) {
      return Response.json([{ id: '20000000-0000-4000-8000-000000000001', name: 'SEO / GEO' }]);
    }
    if (u.pathname.includes('/rest/v1/op_work') && init?.method === 'POST') {
      insertedWork = JSON.parse(String(init.body));
      return Response.json([{ id: 'work-new-1', ...insertedWork }], { status: 201 });
    }
    return Response.json([]);
  };

  const handler = createAccountHandler({
    SUTRAM_AUTH_MODE: 'production',
    SUTRAM_ENVIRONMENT: 'staging',
    SUTRAM_OPERATIONS: 'enabled',
    SUTRAM_WORKSPACE_ACCESS: 'approved',
    SUPABASE_URL: 'https://example.invalid',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
  }, fetcher);

  const post = (path: string, tok: string, body: unknown) => handler.handle(new Request(`https://example.invalid${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));

  // Account Manager & Client must receive 403 on consolidated Founder Intelligence
  assert.equal((await post('/api/accounts/founder-insights', 'tok-am', { agencyId })).status, 403);
  assert.equal((await post('/api/accounts/founder-insights', 'tok-client', { agencyId })).status, 403);
  assert.equal((await post('/api/accounts/founder-convert-action', 'tok-am', { agencyId, title: 'Test' })).status, 403);

  // Admin succeeds with graceful deterministic fallback when no LLM keys exist
  const okInsights = await post('/api/accounts/founder-insights', 'tok-admin', {
    agencyId,
    snapshotHash: 'hash-1',
    fallbackInsights: { revenueGapInsight: 'Collect ₹1,50,000 overdue from Zestora Foods.' },
  });
  assert.equal(okInsights.status, 200);
  const insightsJson = await okInsights.json();
  assert.equal(insightsJson.ok, true);
  assert.equal(insightsJson.insights.source, 'deterministic');

  // Admin can explicitly convert report action into op_work task
  const okConvert = await post('/api/accounts/founder-convert-action', 'tok-admin', {
    agencyId,
    clientId: '30000000-0000-4000-8000-000000000004',
    title: '[P1] Zestora Foods: Recover overdue deliverables',
    priority: 'P1',
    action: 'Recover overdue deliverables',
  });
  assert.equal(okConvert.status, 200);
  assert.equal(insertedWork?.details?.source, 'founder_intelligence_action');
  assert.equal(insertedWork?.details?.priority, 'P1');
});
