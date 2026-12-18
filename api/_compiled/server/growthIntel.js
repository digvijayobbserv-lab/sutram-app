import { routeAiTask } from './aiRouter.js';
                                                       
                                                 
import {
  deterministicClientWhitespaceAnalysis,
  scoreOpportunity,
  validateWhitespaceAnalysis,
                           
                                
                     
                               
                             
} from '../src/core/growthEngine.js';

const WHITESPACE_AI_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    roadmap30_60_90: {
      type: 'object',
      properties: {
        days0to30: { type: 'array', items: { type: 'string' } },
        days31to60: { type: 'array', items: { type: 'string' } },
        days61to90: { type: 'array', items: { type: 'string' } },
      },
    },
    opportunities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          recommendedService: { type: 'string' },
          parentBrand: { type: 'string', enum: ['O+', 'Zedofy', 'SCRUB', 'Reddify'] },
          opportunityName: { type: 'string' },
          identifiedGap: { type: 'string' },
          supportingEvidence: { type: 'string' },
          expectedBusinessImpact: { type: 'string' },
          recommendedNextAction: { type: 'string' },
          impactScore: { type: 'number' },
          alignmentScore: { type: 'number' },
          evidenceScore: { type: 'number' },
          feasibilityScore: { type: 'number' },
          insufficientEvidence: { type: 'boolean' },
          evidenceGap: { type: 'string' },
          recommendedAssessment: { type: 'string' },
        },
        required: [
          'recommendedService',
          'parentBrand',
          'opportunityName',
          'identifiedGap',
          'supportingEvidence',
          'expectedBusinessImpact',
          'recommendedNextAction',
          'impactScore',
          'alignmentScore',
          'evidenceScore',
          'feasibilityScore',
          'insufficientEvidence',
        ],
      },
    },
  },
  required: ['opportunities'],
};

export function estimateAiCostUsd(modelUsed        , inputTokens        , outputTokens        )         {
  const m = String(modelUsed || '').toLowerCase();
  if (m.includes('claude')) {
    return Number(((inputTokens * 0.000003) + (outputTokens * 0.000015)).toFixed(6));
  }
  if (m.includes('gemini')) {
    return Number(((inputTokens * 0.0000003) + (outputTokens * 0.0000025)).toFixed(6));
  }
  return 0;
}

export async function runClientWhitespaceAiScan(params   
                             
                 
                                           
                                   
                                    
                                                               
 )                                    {
  const startedAt = Date.now();
  const baseAnalysis = deterministicClientWhitespaceAnalysis(params.input);

  const hasAiKey = Boolean(
    params.primaryClient ||
      params.fallbackClient ||
      params.env?.GEMINI_API_KEY ||
      params.env?.ANTHROPIC_API_KEY,
  );
  if (!hasAiKey) {
    baseAnalysis.telemetry = {
      inputTokens: 0,
      outputTokens: 0,
      modelUsed: 'deterministic-rules',
      estimatedCostUsd: 0,
      processingTimeMs: Date.now() - startedAt,
      generatedAt: new Date().toISOString(),
      status: 'fallback',
    };
    return baseAnalysis;
  }

  const activeCatalogue = params.input.catalogue
    .filter((c) => c.active)
    .map((c) => ({
      offeringName: c.offeringName,
      parentBrand: c.parentBrand,
      challenges: c.businessChallenges,
      outcomes: c.expectedOutcomes,
      signals: c.identificationSignals,
      approvedMonthlyPriceInr: c.approvedMonthlyPriceInr,
      ...(c.ethicalConstraint ? { ethicalRule: c.ethicalConstraint } : {}),
    }));

  const clientScopedPayload = {
    clientName: params.input.clientName,
    industry: params.input.industry,
    website: params.input.website,
    existingServices: params.input.activeServices,
    deliverables: {
      total: params.input.deliverableCount,
      verified: params.input.verifiedCount,
      overdue: params.input.overdueCount,
      revisions: params.input.revisionCount,
      blockedDependencies: params.input.blockedDependenciesCount,
    },
    clientHealthStatus: params.input.clientHealthStatus,
    contractSummary: params.input.contractSummary || '',
    businessObjectives: params.input.businessObjectives || '',
    meetingNotes: (params.input.meetingNotes || []).slice(0, 6),
    feedbackNotes: (params.input.feedbackNotes || []).slice(0, 6),
    reports: (params.input.reportTitles || []).slice(0, 6),
    documents: (params.input.documentNames || []).slice(0, 8),
    previousAnalysisSummary: params.input.previousAnalysisSummary || '',
    analytics: {
      ga4Connected: Boolean(params.input.ga4Connected),
      gscConnected: Boolean(params.input.gscConnected),
      ga4Summary: params.input.ga4Summary || null,
      gscSummary: params.input.gscSummary || null,
    },
    evidenceGaps: baseAnalysis.evidenceGaps,
  };

  const catByName = new Map                               (
    params.input.catalogue.filter((c) => c.active).map((c) => [c.offeringName.toLowerCase(), c]),
  );

  let capturedTelemetry                                                                                                             = {
    inputTokens: 0,
    outputTokens: 0,
    modelUsed: 'gemini-2.5-flash',
    status: 'success',
  };

  const docs                                         = [
    ...(params.input.knowledgeBaseDigest
      ? [{ title: 'Central Business Knowledge Base (O+, SCRUB, Reddify, Zedofy)', text: params.input.knowledgeBaseDigest.slice(0, 12000) }]
      : []),
    { title: 'Group Approved Service Catalogue', text: JSON.stringify(activeCatalogue).slice(0, 14000) },
    { title: 'Scoped Client Data & Evidence', text: JSON.stringify(clientScopedPayload).slice(0, 12000) },
  ];

  // Controlled attempt + max 1 schema-repair retry if invalid/empty
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await routeAiTask  
                                  
                                                                                                 
                                                  
        ({
        taskType: 'founder_bi_insights',
        agencyId: params.input.agencyId,
        clientId: params.input.clientId,
        userId: params.userId,
        env: params.env,
        primaryClient: params.primaryClient,
        fallbackClient: params.fallbackClient,
        onTelemetry: async (rec) => {
          capturedTelemetry = {
            inputTokens: capturedTelemetry.inputTokens + rec.input_tokens,
            outputTokens: capturedTelemetry.outputTokens + rec.output_tokens,
            modelUsed: rec.model_used,
            status: rec.status,
          };
          if (params.onTelemetry) await params.onTelemetry(rec);
        },
        system:
          'You are Sutram Growth Intelligence. Analyze ONLY the provided single client data against the Central Business Knowledge Base and Approved Service Catalogue (O+, SCRUB, Reddify, Zedofy). ' +
          'STRICT RULES: 1) Never propose services absent from the active catalogue (never invent Zedofy offerings or corporate structure). ' +
          '2) Follow Discovery -> Visibility -> Validation -> Trust -> Conversion across O+ (Discovery), Reddify (Validation), and SCRUB (Defence). ' +
          '3) Never interpret missing analytics/GSC/GA4/sentiment data as proof of a gap—set insufficientEvidence=true and specify the assessment needed instead of inventing scores. ' +
          '4) For SCRUB services, strictly recommend ethical, lawful reputation practices with zero review manipulation. ' +
          '5) Return 3 to 5 client-specific opportunities (or fewer if evidence does not support them) grounded in evidence.',
        docs,
        prompt:
          attempt === 1
            ? 'Identify the top 3-5 growth opportunities grounded strictly in this client evidence and Central Business Knowledge Base.'
            : 'Previous output failed validation. Ensure every opportunity uses an exact recommendedService from the Group Approved Service Catalogue, includes executiveSummary, identifiedGap, supportingEvidence, and numeric scores.',
        schema: WHITESPACE_AI_SCHEMA,
      });

      const validatedAiOpps                            = [];
      for (const raw of (res.data?.opportunities || []).slice(0, 5)) {
        const svcMatch = catByName.get(String(raw.recommendedService || '').toLowerCase());
        if (!svcMatch) continue;

        const insufficient = Boolean(raw.insufficientEvidence);
        const scored = scoreOpportunity({
          impact: Number(raw.impactScore || 70),
          alignment: Number(raw.alignmentScore || 70),
          evidence: Number(raw.evidenceScore || 70),
          feasibility: Number(raw.feasibilityScore || 70),
          insufficientEvidence: insufficient,
        });

        const approvedPrice =
          !insufficient && svcMatch.approvedMonthlyPriceInr != null ? Number(svcMatch.approvedMonthlyPriceInr) : null;

        validatedAiOpps.push({
          id: `opp_${params.input.clientId.slice(0, 8)}_${svcMatch.id}`,
          clientId: params.input.clientId,
          clientName: params.input.clientName,
          opportunityName: String(raw.opportunityName || `${svcMatch.parentBrand} ${svcMatch.offeringName}`).slice(0, 140),
          identifiedGap: String(raw.identifiedGap || '').trim(),
          supportingEvidence: String(raw.supportingEvidence || '').trim(),
          recommendedService: svcMatch.offeringName,
          parentBrand: (svcMatch.parentBrand || raw.parentBrand || 'O+')                 ,
          coverageType: insufficient ? 'needs_assessment' : 'untapped_opportunity',
          expectedBusinessImpact: String(raw.expectedBusinessImpact || svcMatch.expectedOutcomes.join(', ')),
          recommendedNextAction: String(raw.recommendedNextAction || 'Validate KPIs with Account Manager.'),
          priority: scored.priority,
          confidenceLevel: scored.confidenceLevel,
          score: scored.score,
          quadrant: scored.quadrant,
          approvedMonthlyPotentialInr: approvedPrice,
          commercialNote:
            approvedPrice != null
              ? `₹${approvedPrice.toLocaleString('en-IN')}/mo (approved catalogue rate)`
              : 'Commercial assessment required.',
          evidenceGap: raw.evidenceGap ? String(raw.evidenceGap) : undefined,
          recommendedAssessment: raw.recommendedAssessment ? String(raw.recommendedAssessment) : undefined,
        });
      }

      if (validatedAiOpps.length === 0 && attempt === 1) {
        continue; // Controlled retry once on invalid/unmapped schema response
      }

      if (validatedAiOpps.length > 0) {
        validatedAiOpps.sort((a, b) => (b.score.weightedTotal ?? -1) - (a.score.weightedTotal ?? -1));
        baseAnalysis.opportunities = validatedAiOpps;
        baseAnalysis.identifiedBusinessGaps = validatedAiOpps.map((o) => o.identifiedGap);
        baseAnalysis.recommendedSolutionBrands = Array.from(new Set(validatedAiOpps.map((o) => o.parentBrand)));
        baseAnalysis.recommendedNextActions = validatedAiOpps.map((o) => o.recommendedNextAction);
        const pot = validatedAiOpps
          .filter((o) => o.priority !== 'Needs Assessment' && o.approvedMonthlyPotentialInr != null)
          .reduce((s, o) => s + Number(o.approvedMonthlyPotentialInr || 0), 0);
        baseAnalysis.approvedCommercialPotentialInr = pot > 0 ? pot : null;
      }

      if (res.data?.executiveSummary) {
        baseAnalysis.executiveSummary = String(res.data.executiveSummary).slice(0, 600);
      }
      if (res.data?.roadmap30_60_90) {
        const rm = res.data.roadmap30_60_90;
        baseAnalysis.roadmap30_60_90 = {
          days0to30: Array.isArray(rm.days0to30) && rm.days0to30.length ? rm.days0to30.slice(0, 4).map(String) : baseAnalysis.roadmap30_60_90?.days0to30 || [],
          days31to60: Array.isArray(rm.days31to60) && rm.days31to60.length ? rm.days31to60.slice(0, 4).map(String) : baseAnalysis.roadmap30_60_90?.days31to60 || [],
          days61to90: Array.isArray(rm.days61to90) && rm.days61to90.length ? rm.days61to90.slice(0, 4).map(String) : baseAnalysis.roadmap30_60_90?.days61to90 || [],
        };
      }

      const check = validateWhitespaceAnalysis(baseAnalysis);
      if (!check.valid && attempt === 1) continue;

      baseAnalysis.telemetry = {
        inputTokens: capturedTelemetry.inputTokens,
        outputTokens: capturedTelemetry.outputTokens,
        modelUsed: res.modelUsed || capturedTelemetry.modelUsed,
        estimatedCostUsd: estimateAiCostUsd(res.modelUsed || capturedTelemetry.modelUsed, capturedTelemetry.inputTokens, capturedTelemetry.outputTokens),
        processingTimeMs: Date.now() - startedAt,
        generatedAt: new Date().toISOString(),
        status: capturedTelemetry.status,
      };
      return baseAnalysis;
    } catch {
      if (attempt === 1) continue;
    }
  }

  baseAnalysis.telemetry = {
    inputTokens: capturedTelemetry.inputTokens,
    outputTokens: capturedTelemetry.outputTokens,
    modelUsed: 'deterministic-rules',
    estimatedCostUsd: 0,
    processingTimeMs: Date.now() - startedAt,
    generatedAt: new Date().toISOString(),
    status: 'fallback',
  };
  return baseAnalysis;
}


//# sourceURL=server\growthIntel.ts