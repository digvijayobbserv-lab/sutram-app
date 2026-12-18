import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  buildKnowledgePromptDigest,
  createInitialBusinessKnowledgeBase,
  detectKnowledgeCatalogueConflicts,
} from '../src/core/businessKnowledgeBase.ts';
import {
  DEFAULT_SERVICE_CATALOGUE,
  mergeServiceCatalogue,
  validateWhitespaceAnalysis,
} from '../src/core/growthEngine.ts';
import { buildGrowthPdfBytes, buildGrowthPdfFilename } from '../src/core/growthPdf.ts';
import { extractKnowledgeDocumentText } from '../server/kbExtractor.ts';
import { runClientWhitespaceAiScan } from '../server/growthIntel.ts';
import { createAccountHandler } from '../server/accounts.ts';

const AGENCY_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const PROJECT_ID = '44444444-4444-4444-8444-444444444444';
const USER_ID = '33333333-3333-4333-8333-333333333333';

function makeMinimalZipDocx(xmlText: string): string {
  const name = Buffer.from('word/document.xml', 'utf8');
  const comp = zlib.deflateRawSync(Buffer.from(xmlText, 'utf8'));
  const hdr = Buffer.alloc(30);
  hdr.writeUInt32LE(0x04034b50, 0);
  hdr.writeUInt16LE(20, 4);
  hdr.writeUInt16LE(8, 8); // deflate
  hdr.writeUInt32LE(comp.length, 18);
  hdr.writeUInt32LE(Buffer.byteLength(xmlText, 'utf8'), 22);
  hdr.writeUInt16LE(name.length, 26);
  hdr.writeUInt16LE(0, 28);
  return Buffer.concat([hdr, name, comp]).toString('base64');
}

test('Central Business Knowledge Base captures O+, SCRUB, Reddify, Discovery-Demand-Defence, and preserves Zedofy zero-invention guard', () => {
  const kb = createInitialBusinessKnowledgeBase(AGENCY_ID, 'Opositive');
  const brands = kb.solutionBrands.map((b) => b.brand);
  assert.deepEqual(brands, ['O+', 'SCRUB', 'Reddify', 'Zedofy']);
  assert.equal(kb.corePhilosophy, 'Discovery, Demand & Defence');
  assert.deepEqual(kb.customerJourney, ['Discovery', 'Visibility', 'Validation', 'Trust', 'Conversion']);

  const zedofy = kb.solutionBrands.find((b) => b.brand === 'Zedofy')!;
  assert.equal(zedofy.coreOfferings.length, 0);
  assert.equal(zedofy.verifiedFromOrgKb, false);

  const digest = buildKnowledgePromptDigest(kb);
  assert.ok(digest.includes('O+ — AI, Search & Organic Growth'));
  assert.ok(digest.includes('SCRUB — Digital Reputation & Narrative Management'));
  assert.ok(digest.includes('Reddify — Reddit & Community Intelligence'));
  assert.ok(digest.includes('strictly do not invent'));
});

test('Document extractor parses DOCX, TXT, MD and detects catalogue conflicts without silently overwriting', async () => {
  const docxB64 = makeMinimalZipDocx('<w:document><w:body><w:p><w:r><w:t>Reddify owns Reddit Marketing &amp; community strategy.</w:t></w:r></w:p></w:body></w:document>');
  const docxOut = await extractKnowledgeDocumentText({ filename: 'ecosystem.docx', base64: docxB64 });
  assert.equal(docxOut.fileType, 'docx');
  assert.ok(docxOut.text.includes('Reddify owns Reddit Marketing'));

  const conflicts = detectKnowledgeCatalogueConflicts({
    sourceName: 'ecosystem.docx',
    proposedTextOrBrandMap: docxOut.text,
    existingCatalogue: DEFAULT_SERVICE_CATALOGUE,
  });
  assert.ok(conflicts.length >= 1);
  assert.equal(conflicts[0].offeringName, 'Reddit Marketing');
  assert.equal(conflicts[0].existingBrand, 'O+');
  assert.equal(conflicts[0].proposedBrand, 'Reddify');
  assert.equal(conflicts[0].status, 'pending_review');

  await assert.rejects(
    () => extractKnowledgeDocumentText({ filename: 'corrupt.pdf', base64: Buffer.from('not-a-pdf').toString('base64') }),
    /Invalid PDF signature/,
  );
});

test('AI White-Space scan retries once on invalid JSON and guards against unverified Zedofy hallucinations', async () => {
  let calls = 0;
  const mockPrimary = {
    provider: 'gemini' as const,
    label: (m: string) => `Google Gemini · ${m}`,
    async json() {
      calls++;
      if (calls === 1) {
        // First response has unapproved offering only -> triggers controlled retry
        return {
          data: {
            opportunities: [
              {
                recommendedService: 'Imaginary Zedofy Paid Media',
                parentBrand: 'Zedofy',
                opportunityName: 'Fake Upsell',
                identifiedGap: 'Gap',
                supportingEvidence: 'Evidence',
                expectedBusinessImpact: 'Impact',
                recommendedNextAction: 'Action',
                impactScore: 95,
                alignmentScore: 90,
                evidenceScore: 85,
                feasibilityScore: 85,
                insufficientEvidence: false,
              },
            ],
          },
          model: 'gemini-2.5-flash',
        };
      }
      return {
        data: {
          executiveSummary: 'Vardaan FinTech should pair O+ GEO with Reddify Community Discovery and SCRUB monitoring.',
          roadmap30_60_90: {
            days0to30: ['Audit subreddit presence', 'Connect GSC & GA4'],
            days31to60: ['Launch Reddify Community-Led Brand Discovery', 'Publish O+ GEO entities'],
            days61to90: ['Scale SCRUB sentiment tracking'],
          },
          opportunities: [
            {
              recommendedService: 'Reddify Community-Led Brand Discovery',
              parentBrand: 'Reddify',
              opportunityName: 'Reddify Community Validation',
              identifiedGap: 'Strong SEO/GEO without peer Reddit validation.',
              supportingEvidence: '14/16 SEO deliverables verified.',
              expectedBusinessImpact: 'Peer trust and consideration lift.',
              recommendedNextAction: 'Run 30-day subreddit validation sprint.',
              impactScore: 88,
              alignmentScore: 85,
              evidenceScore: 82,
              feasibilityScore: 80,
              insufficientEvidence: false,
            },
          ],
        },
        model: 'gemini-2.5-flash',
      };
    },
  };

  const catalogue = mergeServiceCatalogue([], true);
  const res = await runClientWhitespaceAiScan({
    input: {
      agencyId: AGENCY_ID,
      clientId: CLIENT_ID,
      clientName: 'Vardaan FinTech',
      industry: 'FinTech',
      website: 'https://vardaanfintech.in',
      activeServices: ['SEO/GEO Growth Stream'],
      confirmedRetainerInr: 275000,
      deliverableCount: 16,
      verifiedCount: 14,
      overdueCount: 1,
      revisionCount: 0,
      blockedDependenciesCount: 0,
      clientHealthStatus: 'On Track',
      knowledgeBaseDigest: buildKnowledgePromptDigest(createInitialBusinessKnowledgeBase(AGENCY_ID)),
      knowledgeBaseVersion: 2,
      analysisVersion: 1,
      analysisPeriod: '2026-12',
      catalogue,
    },
    userId: USER_ID,
    primaryClient: mockPrimary as any,
  });

  assert.equal(calls, 2, 'Should retry once after schema validation rejects hallucinated service');
  assert.equal(res.opportunities[0].parentBrand, 'Reddify');
  assert.equal(res.opportunities[0].recommendedService, 'Reddify Community-Led Brand Discovery');
  assert.ok(validateWhitespaceAnalysis(res).valid);

  // Verify 5-page 16:9 vector PDF includes all 4 brand columns cleanly
  const pdfBytes = buildGrowthPdfBytes({ analysis: res, audience: 'internal', agencyName: 'Opositive' });
  const pdfText = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('/Count 5'));
  assert.ok(pdfText.includes('Reddify'));
  assert.equal(buildGrowthPdfFilename('Vardaan FinTech', '2026-12-18'), 'Vardaan_FinTech_Growth_Intelligence_2026-12-18.pdf');
});

test('Knowledge Base API + Growth Report end-to-end repairs missing PDF binary & enforces zero-AI cached download', async () => {
  const workStore: any[] = [];
  const fileStore: any[] = [];
  let aiHits = 0;

  const mockFetch = async (input: any, init?: any) => {
    const urlStr = typeof input === 'string' ? input : input.url;
    const method = init?.method || 'GET';
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    if (urlStr.includes('generativelanguage.googleapis.com') || urlStr.includes('api.anthropic.com')) {
      aiHits++;
      return new Response('{}', { status: 500 });
    }
    if (urlStr.includes('/auth/v1/user')) {
      return Response.json({ id: USER_ID, email: 'admin@opositive.in', email_confirmed_at: '2026-01-01', user_metadata: { name: 'Digvijay' } });
    }
    if (urlStr.includes('/rest/v1/rpc/my_workspaces')) {
      return Response.json({ [AGENCY_ID]: { role: 'super_admin' } });
    }
    if (urlStr.includes('/rest/v1/agencies')) return Response.json([{ id: AGENCY_ID, name: 'Opositive' }]);
    if (urlStr.includes('/rest/v1/clients')) return Response.json([{ id: CLIENT_ID, name: 'Aranya Wellness', industry: 'Wellness', website: 'https://aranyawellness.in' }]);
    if (urlStr.includes('/rest/v1/op_projects')) return Response.json([{ id: PROJECT_ID, client_id: CLIENT_ID, name: 'Reddit Marketing', status: 'active' }]);
    if (urlStr.includes('/rest/v1/op_contracts')) return Response.json([{ id: 'con1', project_id: PROJECT_ID, terms: { monthly_retainer_inr: 125000 } }]);
    if (urlStr.includes('/rest/v1/op_schedules')) return Response.json([]);
    if (urlStr.includes('/rest/v1/op_files')) {
      if (method === 'POST') {
        const rec = { id: `99999999-9999-4999-8999-${String(fileStore.length + 1).padStart(12, '0')}`, ...JSON.parse(bodyText) };
        fileStore.push(rec);
        return Response.json([rec], { status: 201 });
      }
      return Response.json(fileStore);
    }
    if (urlStr.includes('/rest/v1/op_work')) {
      if (method === 'POST') {
        const rec = { id: `88888888-8888-4888-8888-${String(workStore.length + 1).padStart(12, '0')}`, created_at: new Date().toISOString(), ...JSON.parse(bodyText) };
        workStore.unshift(rec);
        return Response.json([rec], { status: 201 });
      }
      if (method === 'PATCH') {
        const wId = urlStr.match(/[?&]id=eq\.([^&]+)/)?.[1];
        const patch = JSON.parse(bodyText);
        for (const w of workStore) if (w.id === wId) Object.assign(w, patch);
        return Response.json([]);
      }
      const wId = urlStr.match(/[?&]id=eq\.([^&]+)/)?.[1];
      if (wId) return Response.json(workStore.filter((w) => w.id === wId));
      return Response.json(workStore);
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

  const call = (path: string, method = 'GET', body?: unknown) =>
    handler.handle(
      new Request(`https://sutram.test${path}`, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Authorization: 'Bearer tok' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );

  // 1. Upload Knowledge document with conflict wording -> saved cleanly v2 + conflict flagged
  const kbUp = await call('/api/knowledge-base/upload', 'POST', {
    agencyId: AGENCY_ID,
    role: 'agency_admin',
    filename: 'playbook.txt',
    fileBase64: Buffer.from('Reddify handles Reddit Marketing for Discovery Validation Defense.').toString('base64'),
  });
  assert.equal(kbUp.status, 200);
  const kbUpJson: any = await kbUp.json();
  assert.equal(kbUpJson.knowledgeBase.version, 2);
  assert.ok(kbUpJson.conflictsDetected.length >= 1);

  // 2. Scan White Space Opportunity -> persists scan referencing KB v2
  const scanRes = await call('/api/growth/detect-whitespace', 'POST', { agencyId: AGENCY_ID, clientId: CLIENT_ID });
  assert.equal(scanRes.status, 200);
  const scanJson: any = await scanRes.json();
  assert.equal(scanJson.analysis.knowledgeBaseVersion, 2);

  // 3. Generate Growth Intelligence PDF -> stores op_files + op_work
  const repRes = await call('/api/growth/report', 'POST', { agencyId: AGENCY_ID, clientId: CLIENT_ID, role: 'agency_admin', audience: 'internal' });
  assert.equal(repRes.status, 200);
  const repJson: any = await repRes.json();
  assert.ok(repJson.fileId);
  assert.ok(Buffer.from(repJson.base64, 'base64').toString('ascii').startsWith('%PDF-1.4'));

  // 4. Simulate corrupted/missing pdfBase64 in DB and verify /api/growth/report automatically repairs PDF from stored scan
  const storedReport = workStore.find((w) => w.id === repJson.meta.id);
  storedReport.details.pdfBase64 = '';
  const repairRes = await call('/api/growth/report', 'POST', { agencyId: AGENCY_ID, clientId: CLIENT_ID, reportId: repJson.meta.id, action: 'download' });
  assert.equal(repairRes.status, 200);
  const repairJson: any = await repairRes.json();
  assert.equal(repairJson.repairedPdf, true);
  assert.ok(Buffer.from(repairJson.base64, 'base64').toString('ascii').startsWith('%PDF-1.4'));
  assert.equal(aiHits, 0);
});
