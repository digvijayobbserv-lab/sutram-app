import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canTransitionDeliverable,
  startWorkspacePreview,
  stopWorkspacePreview,
  getWorkspacePreview,
  getAuditLogs,
  emitNotification,
  listNotifications,
  markNotificationRead,
  searchWorkspaceRecords,
} from '../src/core/integrationBus.ts';
import { agencyPath } from '../src/core/workspaces.ts';

test('standardized deliverable status engine blocks bypassing mandatory QC and AM approvals', () => {
  assert.equal(canTransitionDeliverable('In Progress', 'Awaiting QC'), true);
  assert.equal(canTransitionDeliverable('Awaiting QC', 'Awaiting Account Manager Approval'), true);
  assert.equal(canTransitionDeliverable('In Progress', 'Released to Client'), false);
  assert.equal(canTransitionDeliverable('Awaiting QC', 'Completed'), false);
});

test('admin workspace switcher enforces super_admin permission and records audit trail', () => {
  assert.throws(() => {
    startWorkspacePreview({
      isSuperAdmin: false,
      initiatorUserId: 'user-exec',
      agencyId: 'ag-1',
      agencyName: 'Elevate Digital',
      targetWorkspace: 'finance',
    });
  }, /Super Admin/);

  const preview = startWorkspacePreview({
    isSuperAdmin: true,
    initiatorUserId: 'user-admin',
    agencyId: 'ag-1',
    agencyName: 'Elevate Digital',
    targetWorkspace: 'operations',
  });
  assert.equal(preview.active, true);
  assert.equal(preview.targetLabel, 'Operations Workspace');
  assert.equal(getWorkspacePreview()?.targetWorkspace, 'operations');

  stopWorkspacePreview('user-admin');
  assert.equal(getWorkspacePreview(), null);
  const logs = getAuditLogs('ag-1');
  assert.ok(logs.some((l) => l.action === 'workspace_switch'));
  assert.ok(logs.some((l) => l.action === 'workspace_switch_end'));
});

test('notification engine deduplicates identical unread alerts and supports mark-read', () => {
  const first = emitNotification({
    agencyId: 'ag-sync',
    category: 'approvals',
    title: 'AM Approval Pending',
    detail: 'Avenza Motors Reddit Thread #1',
    href: '#/agency/ag-sync/client-management/approvals',
    dedupeKey: 'am-app-1',
  });
  const dup = emitNotification({
    agencyId: 'ag-sync',
    category: 'approvals',
    title: 'AM Approval Pending',
    detail: 'Avenza Motors Reddit Thread #1',
    href: '#/agency/ag-sync/client-management/approvals',
    dedupeKey: 'am-app-1',
  });
  assert.ok(first);
  assert.equal(dup, null);
  assert.equal(listNotifications('ag-sync', 'approvals').length, 1);

  markNotificationRead('all', 'ag-sync');
  assert.equal(listNotifications('ag-sync').filter((n) => !n.read).length, 0);
});

test('global search enforces client isolation and hides internal employees from client users', () => {
  const clients = [
    { id: 'c1', name: 'Avenza Motors', industry: 'Automotive' },
    { id: 'c2', name: 'Other Brand', industry: 'Retail' },
  ];
  const employees = [{ id: 'e1', name: 'Avenza Strategist', department: 'Reddit', designation: 'Lead' }];
  const tasks = [
    { id: 't1', title: 'Avenza Thread #1', client_id: 'c1', state: 'Verified' },
    { id: 't2', title: 'Other Brand Task', client_id: 'c2', state: 'In Progress' },
  ];

  const clientHits = searchWorkspaceRecords({
    query: 'Avenza',
    agencyId: 'ag-1',
    isClientRole: true,
    clientId: 'c1',
    clients,
    employees,
    tasks,
    baseHref: '#/portal/ag-1/c1',
  });
  assert.equal(clientHits.some((h) => h.category === 'Team'), false);
  assert.equal(clientHits.some((h) => h.title === 'Other Brand Task'), false);
  assert.equal(clientHits.some((h) => h.title === 'Avenza Motors'), true);
});

test('role routing maps Operations and Content roles to dedicated workspaces', () => {
  assert.equal(agencyPath('ops_head'), 'operations');
  assert.equal(agencyPath('ops_manager'), 'operations');
  assert.equal(agencyPath('ops_exec'), 'operations');
  assert.equal(agencyPath('content_tl'), 'content');
  assert.equal(agencyPath('content_writer'), 'content');
  assert.equal(agencyPath('finance_lead'), 'finance');
});

import { buildFounderPdfBytes, classifyClientHealth, classifyDeliveryHealth, type FounderPdfData } from '../src/core/founderPdf.ts';

test('founderPdf generates valid 5-page and 7-page landscape 16:9 executive PDFs', () => {
  const sample: FounderPdfData = {
    title: "Opositive — Founder's Business Intelligence Report",
    agencyName: 'Opositive',
    periodLabel: 'CURRENT MONTH',
    asOfDate: '2026-12-15',
    generatedBy: 'Digvijay Singh',
    financials: {
      openingMrr: 115000000, currentMrr: 115000000, netNewMrr: 0, growthPct: 0,
      expectedBilling: 115000000, invoiced: 90000000, collected: 70000000,
      outstanding: 20000000, overdue: 10000000, unbilled: 25000000, growthPipeline: 40000000,
    },
    healthSummary: { totalClients: 5, onTrack: 3, needsAttention: 1, offTrack: 0, atRisk: 1, insufficient: 0, atRiskMrr: 25000000 },
    insights: ['Current recurring revenue stands at INR 11,50,000 across 5 active clients.'],
    clients: [
      { name: 'UrbanNest Living', service: 'SEO + GEO', am: 'Kabir Mehta', retainer: 25000000, expectedBilling: 25000000, invoiced: 0, collected: 0, outstanding: 0, overdue: 0, unbilled: 25000000, deliveryPct: 40, deliveryLabel: 'Off Track', healthScore: 44, healthLabel: 'At Risk', reason: 'Unbilled + delayed deliverables', nextAction: 'Immediate recovery' },
      { name: 'Avenza Motors', service: 'Reddit Marketing', am: 'Ananya Verma', retainer: 25000000, expectedBilling: 25000000, invoiced: 25000000, collected: 25000000, outstanding: 0, overdue: 0, unbilled: 0, deliveryPct: 90, deliveryLabel: 'On Track', healthScore: 88, healthLabel: 'On Track', reason: 'Progressing well', nextAction: 'Maintain cadence' },
    ],
    actions: [
      { priority: 'P1', target: 'UrbanNest Living', issue: 'Unbilled + delayed', impact: 'INR 2,50,000 MRR', action: 'Issue invoice & recover delivery', owner: 'Kabir Mehta', dept: 'Account Mgmt', due: '2026-12-15' },
    ],
  };

  const pdf7 = new TextDecoder().decode(buildFounderPdfBytes(sample, '7'));
  assert.ok(pdf7.startsWith('%PDF-1.4'));
  assert.ok(pdf7.includes('/MediaBox [0 0 960 540]'));
  assert.ok(pdf7.includes('/Count 7'));
  assert.ok(pdf7.includes('Page 7 of 7'));
  assert.ok(pdf7.includes('UrbanNest Living'));

  const pdf5 = new TextDecoder().decode(buildFounderPdfBytes(sample, '5'));
  assert.ok(pdf5.startsWith('%PDF-1.4'));
  assert.ok(pdf5.includes('/Count 5'));
  assert.ok(pdf5.includes('Page 5 of 5'));
});

test('client health and delivery health remain separate and handle missing data', () => {
  assert.equal(classifyClientHealth(null).label, 'Insufficient Data');
  assert.equal(classifyClientHealth(85).label, 'On Track');
  assert.equal(classifyClientHealth(70).label, 'Needs Attention');
  assert.equal(classifyClientHealth(55).label, 'Off Track');
  assert.equal(classifyClientHealth(40).label, 'At Risk');
  assert.equal(classifyDeliveryHealth(0, 0).label, 'Not Yet Due');
  assert.equal(classifyDeliveryHealth(9, 10).label, 'On Track');
});

import { generateDocument, getAgencyBranding, DOCUMENT_TEMPLATES, listGeneratedDocuments } from '../src/core/documentEngine.ts';

test('centralized documentEngine generates valid PDF, OOXML DOCX, CSV and enforces client isolation', () => {
  assert.ok(DOCUMENT_TEMPLATES.length >= 12);
  const branding = getAgencyBranding('ag-doc', 'Opositive');

  const pdfDoc = generateDocument({
    templateId: 'tax_invoice',
    agencyId: 'ag-doc',
    branding,
    clientId: 'cli-avenza',
    clientName: 'Avenza Motors',
    generatedBy: 'Finance Lead',
    role: 'finance_lead',
    audience: 'finance',
    format: 'pdf',
    isSample: true,
    refNo: 'SMP-2026-101',
    title: 'Tax Invoice SMP-2026-101',
    sections: [{ heading: 'Line Items', table: { headers: ['Service', 'Base', 'GST'], rows: [['Reddit Marketing', 'INR 2,50,000', '18%']] } }],
  });
  assert.equal(pdfDoc.mimeType, 'application/pdf');
  assert.ok(pdfDoc.filename.endsWith('.pdf'));
  const pdfText = new TextDecoder().decode(pdfDoc.bytes);
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('/MediaBox [0 0 595 842]'));

  const docxDoc = generateDocument({
    templateId: 'content_brief',
    agencyId: 'ag-doc',
    branding,
    clientId: 'cli-avenza',
    clientName: 'Avenza Motors',
    generatedBy: 'Content Lead',
    role: 'content_tl',
    audience: 'internal',
    format: 'docx',
    title: 'Reddit Content Brief',
    sections: [{ heading: 'Brief', body: ['Write authentic community-first thread.'] }],
  });
  assert.equal(docxDoc.mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.ok(docxDoc.filename.endsWith('.docx'));
  assert.equal(docxDoc.bytes[0], 0x50); // 'P'
  assert.equal(docxDoc.bytes[1], 0x4b); // 'K' (valid PKZIP OOXML)

  // Client user cannot generate internal-only document
  assert.throws(() => {
    generateDocument({
      templateId: 'gap_analysis',
      agencyId: 'ag-doc',
      branding,
      clientId: 'cli-avenza',
      generatedBy: 'Client User',
      role: 'client_admin',
      audience: 'internal',
      format: 'pdf',
      title: 'Internal Gap Analysis',
      sections: [],
    });
  }, /Unauthorized/);

  assert.ok(listGeneratedDocuments('ag-doc', 'cli-avenza').length >= 2);
});

import { WORKSPACE_ROLES, resolveWorkspaceRoleSpec } from '../src/core/roleRegistry.ts';
import {
  getOrganizationBillingProfile,
  setOrganizationBillingProfile,
  calculateInvoiceTotals,
  amountInWordsInr,
  buildProfessionalInvoicePdf,
} from '../src/core/invoiceEngine.ts';

test('roleRegistry provides exactly 7 workspace roles and resolves backend roles automatically', () => {
  assert.equal(WORKSPACE_ROLES.length, 7);
  assert.equal(WORKSPACE_ROLES.some((r) => r.key === ('platform_owner' as any)), false);

  const clientSpec = resolveWorkspaceRoleSpec('client', 'client_admin');
  assert.equal(clientSpec.inviteType, 'client');
  assert.equal(clientSpec.backendRole, 'client_admin');
  assert.equal(clientSpec.spec.modules.length, 10);

  const opsSpec = resolveWorkspaceRoleSpec('operations', 'ops_head');
  assert.equal(opsSpec.inviteType, 'employee');
  assert.equal(opsSpec.backendRole, 'ops_head');

  const finSpec = resolveWorkspaceRoleSpec('finance', 'finance_lead');
  assert.equal(finSpec.backendRole, 'finance_lead');
});

test('invoiceEngine calculates GST/non-GST, Indian amount in words, and conditional CIN/GSTIN PDFs', () => {
  assert.equal(amountInWordsInr(29500000), 'Indian Rupees Two Lakh Ninety Five Thousand Only');

  const gstCalc = calculateInvoiceTotals(
    [{ description: 'Reddit Marketing', qty: 1, unit: 'Month', rateMinor: 25000000, taxRateBps: 1800 }],
    { gstStatus: 'Registered', supplyType: 'intra_state', currency: 'INR' },
  );
  assert.equal(gstCalc.docTitle, 'Tax Invoice');
  assert.equal(gstCalc.cgstMinor, 2250000);
  assert.equal(gstCalc.sgstMinor, 2250000);
  assert.equal(gstCalc.totalMinor, 29500000);

  const nonGstCalc = calculateInvoiceTotals(
    [{ description: 'Reddit Marketing', qty: 1, unit: 'Month', rateMinor: 25000000, taxRateBps: 1800 }],
    { gstStatus: 'Unregistered', supplyType: 'non_gst', currency: 'INR' },
  );
  assert.equal(nonGstCalc.docTitle, 'Invoice');
  assert.equal(nonGstCalc.taxTotalMinor, 0);
  assert.equal(nonGstCalc.totalMinor, 25000000);

  const org = {
    ...getOrganizationBillingProfile('ag-inv', 'Opositive'),
    legalName: 'Opositive Digital Pvt Ltd',
    orgType: 'Private Limited' as const,
    gstStatus: 'Registered' as const,
    gstin: '27AABCU9603R1ZM',
    cin: 'U74999MH2020PTC123456',
    address: '101 Trade Tower',
    city: 'Mumbai',
  };
  setOrganizationBillingProfile('ag-inv', org);

  const pdfBytes = buildProfessionalInvoicePdf({
    org,
    client: { legalName: 'Avenza Motors Pvt Ltd', address: 'Pune, India' },
    invoice: { number: 'INV-2026-101', issueDate: '2026-12-16', dueDate: '2026-12-31', period: '2026-12', currency: 'INR', isSample: true, supplyType: 'intra_state' },
    lines: [{ description: 'Reddit Marketing — Monthly Retainer', sacCode: '998361', qty: 1, unit: 'Month', rateMinor: 25000000, taxRateBps: 1800 }],
  });
  const pdfStr = new TextDecoder().decode(pdfBytes);
  assert.ok(pdfStr.startsWith('%PDF-1.4'));
  assert.ok(pdfStr.includes('Opositive Digital Pvt Ltd'));
  assert.ok(pdfStr.includes('GSTIN: 27AABCU9603R1ZM'));
  assert.ok(pdfStr.includes('CIN: U74999MH2020PTC123456'));
  assert.ok(pdfStr.includes('TAX INVOICE'));
});
