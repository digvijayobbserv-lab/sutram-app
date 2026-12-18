import test from 'node:test';
import assert from 'node:assert/strict';
import { collectClientDocuments, CLIENT_DOC_CATEGORIES } from '../server/clientDocuments.ts';
import { createAccountHandler } from '../server/accounts.ts';

const AGENCY_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_A_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_B_ID = '99999999-9999-4999-9999-999999999999';
const PROJ_A_ID = '44444444-4444-4444-8444-444444444444';
const PROJ_B_ID = '55555555-5555-4555-8555-555555555555';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const CONTRACT_FILE_ID = '66666666-6666-4666-8666-666666666666';
const INV_READY_ID = '77777777-7777-4777-8777-777777777777';
const INV_MISSING_ID = '88888888-8888-4888-8888-888888888888';
const INV_FILE_READY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('collectClientDocuments categorizes all 5 modules, omits internal items, and flags missing files honestly', () => {
  const samplePdfB64 = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');

  const res = collectClientDocuments({
    agencyId: AGENCY_ID,
    clientId: CLIENT_A_ID,
    clientName: 'Aranya Wellness',
    projects: [
      { id: PROJ_A_ID, client_id: CLIENT_A_ID, name: 'Reddit Marketing', status: 'active' },
      { id: PROJ_B_ID, client_id: CLIENT_B_ID, name: 'Other Client Project', status: 'active' },
    ],
    contracts: [
      {
        id: 'con-1',
        project_id: PROJ_A_ID,
        effective_on: '2026-09-01',
        ends_on: '2027-08-31',
        terms: { service: 'Reddit Marketing', file_id: CONTRACT_FILE_ID, document_name: 'Aranya MSA & Scope 2026' },
      },
      {
        id: 'con-other',
        project_id: PROJ_B_ID,
        effective_on: '2026-09-01',
        terms: { document_name: 'Confidential Client B MSA' },
      },
    ],
    invoices: [
      {
        id: INV_READY_ID,
        project_id: PROJ_A_ID,
        state: 'historical',
        external_no: 'INV-AW-2026-12',
        invoice_on: '2026-12-05',
        due_on: '2026-12-20',
        base_minor: 12500000,
        gst_minor: 2250000,
        gross_minor: 14750000,
        file_id: INV_FILE_READY_ID,
      },
      {
        id: INV_MISSING_ID,
        project_id: PROJ_A_ID,
        state: 'issued',
        external_no: 'INV-AW-2026-11',
        invoice_on: '2026-11-05',
        due_on: '2026-11-20',
        gross_minor: 14750000,
        file_id: null,
      },
      {
        id: 'inv-draft',
        project_id: PROJ_A_ID,
        state: 'draft',
        external_no: 'DRAFT-001',
      },
    ],
    payments: [
      {
        id: 'pay-1',
        project_id: PROJ_A_ID,
        invoice_id: INV_READY_ID,
        reference: 'UTR-998877',
        paid_on: '2026-12-10',
        cash_minor: 13500000,
        tds_minor: 1250000,
        verified_at: '2026-12-10T10:00:00Z',
        file_id: null,
      },
    ],
    workItems: [
      {
        id: 'rep-perf',
        project_id: PROJ_A_ID,
        kind: 'report',
        state: 'published',
        title: 'Aranya Wellness Monthly Performance Report (Dec 2026)',
        period_start: '2026-12-01',
        period_end: '2026-12-18',
        details: {
          report_kind: 'client_performance_pdf',
          pdfBase64: samplePdfB64,
          meta: { filename: 'Aranya_Dec_2026_Report.pdf', publishedAt: '2026-12-18T09:00:00Z', publishedBy: 'Ananya Verma', status: 'Published' },
        },
      },
      {
        id: 'rep-internal-whitespace',
        project_id: PROJ_A_ID,
        kind: 'report',
        state: 'published',
        title: 'Internal AI White-Space Scan',
        details: { report_kind: 'growth_whitespace_scan' },
      },
      {
        id: 'rep-growth-approved',
        project_id: PROJ_A_ID,
        kind: 'report',
        state: 'published',
        title: 'Aranya Wellness · Growth Intelligence Report (v1 · Client Edition)',
        details: {
          report_kind: 'growth_intelligence_pdf',
          pdfBase64: samplePdfB64,
          meta: {
            audience: 'client',
            clientApproved: true,
            clientApprovedBy: 'Ananya Verma',
            clientApprovedAt: '2026-12-18T09:30:00Z',
            version: 1,
            filename: 'Aranya_Wellness_Growth_Intelligence_2026-12-18.pdf',
          },
        },
      },
      {
        id: 'rep-internal-commercial',
        project_id: PROJ_A_ID,
        kind: 'report',
        state: 'published',
        title: 'Internal Upsell Pitch Deck',
        details: { report_kind: 'growth_intelligence_pdf', pdfBase64: samplePdfB64, meta: { audience: 'internal', clientApproved: false } },
      },
      {
        id: 'work-strategy',
        project_id: PROJ_A_ID,
        kind: 'task',
        state: 'published',
        title: 'Q1 Community Playbook',
        details: {
          doc_category: 'Strategy & Deliverables',
          client_shared: true,
          filename: 'Q1_Community_Playbook.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          fileBase64: Buffer.from('PK\x03\x04mock-docx').toString('base64'),
          sharedOn: '2026-12-12',
          sharedBy: 'Rohan Mehta',
        },
      },
      {
        id: 'work-draft-internal',
        project_id: PROJ_A_ID,
        kind: 'task',
        state: 'ai_checked',
        title: 'Internal QC Rejected Draft',
        details: { published_url: 'https://example.com/internal-draft' },
      },
      {
        id: 'meet-1',
        project_id: PROJ_A_ID,
        kind: 'report',
        state: 'published',
        title: 'Monthly Steering Committee MOM',
        details: {
          report_kind: 'meeting_summary',
          client_shared: true,
          filename: 'Steering_MOM_Dec_2026.pdf',
          pdfBase64: samplePdfB64,
          sharedOn: '2026-12-14',
          sharedBy: 'Ananya Verma',
        },
      },
      {
        id: 'inv-pdf-work',
        project_id: PROJ_A_ID,
        kind: 'report',
        state: 'published',
        title: 'INV-AW-2026-12 Tax Invoice',
        file_id: INV_FILE_READY_ID,
        details: { report_kind: 'invoice_pdf', invoice_pdf_for: INV_READY_ID, pdfBase64: samplePdfB64 },
      },
    ],
    files: [
      { id: CONTRACT_FILE_ID, project_id: PROJ_A_ID, category: 'contract', object_key: `${AGENCY_ID}/${PROJ_A_ID}/contract/${CONTRACT_FILE_ID}` },
      { id: INV_FILE_READY_ID, project_id: PROJ_A_ID, category: 'invoice', object_key: 'invoices/inv-aw-2026-12.pdf' },
    ],
  });

  // Assert strict client & internal filtering
  const names = res.documents.map((d) => d.name);
  assert.ok(!names.some((n) => n.includes('Confidential Client B')));
  assert.ok(!names.some((n) => n.includes('DRAFT-001')));
  assert.ok(!names.some((n) => n.includes('Internal AI White-Space Scan')));
  assert.ok(!names.some((n) => n.includes('Internal Upsell Pitch Deck')));
  assert.ok(!names.some((n) => n.includes('Internal QC Rejected Draft')));

  // Verify all 5 categories populated accurately
  for (const cat of CLIENT_DOC_CATEGORIES) {
    assert.ok(res.summary.byCategory[cat] >= 1, `Missing documents in category: ${cat}`);
  }

  // Verify missing-file items are flagged rather than faked
  const missingInv = res.documents.find((d) => d.id === `invoice:${INV_MISSING_ID}`);
  assert.equal(missingInv?.fileStatus, 'missing');
  assert.ok(res.recoveryFlags.some((f) => f.recordId === INV_MISSING_ID));
});

test('Client Document Centre API enforces tenant isolation, lazy binary retrieval, missing-file recovery & invoice sync', async () => {
  const samplePdfBytes = Buffer.from('%PDF-1.4\n%SutramTest\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const samplePdfB64 = samplePdfBytes.toString('base64');

  const workStore: any[] = [
    {
      id: 'aaaaaaaa-1111-4111-8111-111111111111',
      agency_id: AGENCY_ID,
      project_id: PROJ_A_ID,
      kind: 'report',
      state: 'published',
      title: 'Aranya Dec 2026 Performance Report',
      period_start: '2026-12-01',
      period_end: '2026-12-18',
      details: {
        report_kind: 'client_performance_pdf',
        pdfBase64: samplePdfB64,
        meta: { filename: 'Aranya_Perf_Dec2026.pdf', status: 'Published', publishedAt: '2026-12-18', publishedBy: 'Ananya Verma' },
      },
    },
  ];
  const fileStore: any[] = [
    {
      id: CONTRACT_FILE_ID,
      agency_id: AGENCY_ID,
      project_id: PROJ_A_ID,
      category: 'contract',
      object_key: `${AGENCY_ID}/${PROJ_A_ID}/contract/${CONTRACT_FILE_ID}`,
      created_at: '2026-09-01T10:00:00Z',
    },
  ];
  const invoiceStore: any[] = [
    {
      id: INV_MISSING_ID,
      agency_id: AGENCY_ID,
      project_id: PROJ_A_ID,
      state: 'issued',
      external_no: 'INV-AW-2026-11',
      phase: 'Nov 2026',
      invoice_on: '2026-11-05',
      due_on: '2026-11-20',
      base_minor: 12500000,
      gst_minor: 2250000,
      gross_minor: 14750000,
      file_id: null,
    },
  ];

  let activeMode: 'agency_admin' | 'client_a' | 'client_b' | 'client_viewer' = 'client_a';
  let aiCalled = false;

  const mockFetch = async (input: any, init?: any) => {
    const urlStr = typeof input === 'string' ? input : input.url;
    if (urlStr.includes('generativelanguage.googleapis.com') || urlStr.includes('api.anthropic.com')) {
      aiCalled = true;
      return new Response('{}', { status: 500 });
    }
    if (urlStr.includes('/auth/v1/user')) {
      return Response.json({ id: USER_ID, email: 'user@sutram.test', email_confirmed_at: '2026-01-01', user_metadata: { name: 'Tester' } });
    }
    if (urlStr.includes('/rest/v1/agencies')) {
      return Response.json([{ id: AGENCY_ID, name: 'Opositive' }]);
    }
    if (urlStr.includes('/rest/v1/rpc/my_workspaces')) {
      return Response.json(activeMode === 'agency_admin' ? { [AGENCY_ID]: { role: 'super_admin' } } : {});
    }
    if (urlStr.includes('/rest/v1/agency_memberships')) {
      return Response.json(activeMode === 'agency_admin' ? [{ agency_id: AGENCY_ID, role: 'super_admin' }] : []);
    }
    if (urlStr.includes('/rest/v1/platform_owners')) {
      return Response.json([]);
    }
    if (urlStr.includes('/rest/v1/client_memberships')) {
      const mClient = urlStr.match(/client_id=eq\.([0-9a-f-]+)/i)?.[1];
      if (activeMode === 'client_a' && mClient === CLIENT_A_ID) return Response.json([{ id: 'cm1', role: 'client_admin' }]);
      if (activeMode === 'client_viewer' && mClient === CLIENT_A_ID) return Response.json([{ id: 'cm2', role: 'client_viewer' }]);
      if (activeMode === 'client_b' && mClient === CLIENT_B_ID) return Response.json([{ id: 'cm3', role: 'client_admin' }]);
      return Response.json([]);
    }
    if (urlStr.includes('/rest/v1/clients')) {
      const mClient = urlStr.match(/[?&]id=eq\.([0-9a-f-]+)/i)?.[1];
      if (mClient === CLIENT_A_ID) return Response.json([{ id: CLIENT_A_ID, name: 'Aranya Wellness', industry: 'Wellness' }]);
      if (mClient === CLIENT_B_ID) return Response.json([{ id: CLIENT_B_ID, name: 'Zestora Foods', industry: 'FMCG' }]);
      return Response.json([]);
    }
    if (urlStr.includes('/rest/v1/op_projects')) {
      return Response.json([{ id: PROJ_A_ID, client_id: CLIENT_A_ID, name: 'Reddit Marketing', status: 'active' }]);
    }
    if (urlStr.includes('/rest/v1/op_contracts')) {
      return Response.json([
        {
          id: 'con-1',
          project_id: PROJ_A_ID,
          effective_on: '2026-09-01',
          terms: { service: 'Reddit Marketing', file_id: CONTRACT_FILE_ID, document_name: 'Aranya MSA 2026' },
        },
      ]);
    }
    if (urlStr.includes('/rest/v1/op_invoices')) {
      const method = init?.method || 'GET';
      const invId = urlStr.match(/[?&]id=eq\.([0-9a-f-]+)/i)?.[1];
      if (method === 'PATCH' && invId) {
        const patch = JSON.parse(String(init.body || '{}'));
        const target = invoiceStore.find((i) => i.id === invId);
        if (target) Object.assign(target, patch);
        return Response.json(target ? [target] : []);
      }
      if (invId) return Response.json(invoiceStore.filter((i) => i.id === invId));
      return Response.json(invoiceStore);
    }
    if (urlStr.includes('/rest/v1/op_payments')) {
      return Response.json([]);
    }
    if (urlStr.includes('/rest/v1/op_files')) {
      if ((init?.method || 'GET') === 'POST') {
        const payload = JSON.parse(String(init.body || '{}'));
        const created = { id: INV_FILE_READY_ID, ...payload, created_at: new Date().toISOString() };
        fileStore.push(created);
        return Response.json([created]);
      }
      return Response.json(fileStore);
    }
    if (urlStr.includes('/rest/v1/op_work')) {
      const method = init?.method || 'GET';
      if (method === 'POST') {
        const payload = JSON.parse(String(init.body || '{}'));
        const created = { id: `bbbbbbbb-1111-4111-8111-${String(workStore.length + 10).padStart(12, '0')}`, ...payload };
        workStore.push(created);
        return Response.json([created]);
      }
      const wId = urlStr.match(/[?&]id=eq\.([0-9a-f-]+)/i)?.[1];
      if (wId) return Response.json(workStore.filter((w) => w.id === wId));
      return Response.json(workStore);
    }
    if (urlStr.includes(`/storage/v1/object/authenticated/sutram-operations/${AGENCY_ID}/${PROJ_A_ID}/contract/${CONTRACT_FILE_ID}`)) {
      return new Response(samplePdfBytes, { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    }
    if (urlStr.includes('/storage/v1/object/authenticated/sutram-operations/')) {
      return new Response('Not found', { status: 404 });
    }
    return Response.json([]);
  };

  const handler = createAccountHandler(
    {
      SUPABASE_URL: 'https://supabase.test',
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'srv',
      SUTRAM_AUTH_MODE: 'production',
      SUTRAM_ENVIRONMENT: 'staging',
      SUTRAM_OPERATIONS: 'enabled',
      SUTRAM_WORKSPACE_ACCESS: 'approved',
    },
    mockFetch as any,
  );

  const getDocs = (clientId: string, role = 'client_admin') =>
    handler.handle(
      new Request(`https://sutram.test/api/client/documents?agencyId=${AGENCY_ID}&clientId=${clientId}&role=${role}`, {
        method: 'GET',
        headers: { Authorization: 'Bearer tok' },
      }),
    );

  const post = (path: string, body: unknown) =>
    handler.handle(
      new Request(`https://sutram.test${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify(body),
      }),
    );

  // 1. Cross-client isolation: Client B cannot view Client A's documents
  activeMode = 'client_b';
  const crossRes = await getDocs(CLIENT_A_ID, 'client_admin');
  assert.equal(crossRes.status, 403);

  // 2. client_viewer cannot see Billing & Invoices or download invoices
  activeMode = 'client_viewer';
  const viewerRes = await getDocs(CLIENT_A_ID, 'client_viewer');
  assert.equal(viewerRes.status, 200);
  const viewerJson: any = await viewerRes.json();
  assert.ok(!viewerJson.documents.some((d: any) => d.category === 'Billing & Invoices'));
  assert.equal(viewerJson.recoveryFlags.length, 0); // Admin flags are never leaked to clients!
  const blockedInvDl = await post('/api/client/documents/download', { agencyId: AGENCY_ID, clientId: CLIENT_A_ID, documentId: `invoice:${INV_MISSING_ID}` });
  assert.equal(blockedInvDl.status, 403);

  // 3. client_admin list payload contains NO base64 binaries and includes Storage contract + Performance report + flagged missing invoice
  activeMode = 'client_a';
  const listRes = await getDocs(CLIENT_A_ID, 'client_admin');
  assert.equal(listRes.status, 200);
  const rawText = await listRes.text();
  assert.ok(!rawText.includes(samplePdfB64), 'List API must stay lightweight and never return PDF base64');
  const listJson = JSON.parse(rawText);
  assert.ok(listJson.documents.some((d: any) => d.id === 'contract:con-1' && d.fileStatus === 'ready'));
  assert.ok(listJson.documents.some((d: any) => d.id === `invoice:${INV_MISSING_ID}` && d.fileStatus === 'missing'));

  // 4. Download Storage-backed Contract PDF lazily
  const conDl = await post('/api/client/documents/download', { agencyId: AGENCY_ID, clientId: CLIENT_A_ID, documentId: 'contract:con-1' });
  assert.equal(conDl.status, 200);
  const conJson: any = await conDl.json();
  assert.equal(conJson.mimeType, 'application/pdf');
  assert.ok(Buffer.from(conJson.base64, 'base64').toString('ascii').startsWith('%PDF-1.4'));

  // 5. Missing-file invoice returns honest 404 (missingFile: true) instead of fabricating a fake PDF
  const missDl = await post('/api/client/documents/download', { agencyId: AGENCY_ID, clientId: CLIENT_A_ID, documentId: `invoice:${INV_MISSING_ID}` });
  assert.equal(missDl.status, 404);
  const missJson: any = await missDl.json();
  assert.equal(missJson.missingFile, true);

  // 6. Agency Admin sees recoveryFlag & attaches missing file -> immediately downloadable by Client
  activeMode = 'agency_admin';
  const adminListRes = await getDocs(CLIENT_A_ID, 'agency_admin');
  assert.equal(adminListRes.status, 200);
  const adminList: any = await adminListRes.json();
  assert.equal(adminList.recoveryFlags.length, 1);

  const shareRes = await post('/api/client/documents/share', {
    agencyId: AGENCY_ID,
    clientId: CLIENT_A_ID,
    projectId: PROJ_A_ID,
    category: 'Billing & Invoices',
    title: 'INV-AW-2026-11 — Tax Invoice',
    filename: 'INV-AW-2026-11.pdf',
    mimeType: 'application/pdf',
    fileBase64: samplePdfB64,
    recoveryInvoiceId: INV_MISSING_ID,
  });
  assert.equal(shareRes.status, 200);

  // 7. Also Finance raise-invoice generates & attaches real PDF bytes automatically
  const raiseRes = await post('/api/finance/raise-invoice', {
    agencyId: AGENCY_ID,
    invoiceId: INV_MISSING_ID,
    externalNo: 'INV-AW-2026-11',
    gstBps: 1800,
    tdsBps: 1000,
  });
  assert.equal(raiseRes.status, 200);

  activeMode = 'client_a';
  const fixedDl = await post('/api/client/documents/download', { agencyId: AGENCY_ID, clientId: CLIENT_A_ID, documentId: `invoice:${INV_MISSING_ID}` });
  assert.equal(fixedDl.status, 200);
  const fixedJson: any = await fixedDl.json();
  assert.ok(Buffer.from(fixedJson.base64, 'base64').toString('ascii').startsWith('%PDF-1.4'));

  // Zero AI calls on list or download
  assert.equal(aiCalled, false);
});
