import { routeAiTask } from './aiRouter.js';
                                                       
                                                 
import {
  deterministicClientWhitespaceAnalysis,
  scoreOpportunity,
                           
                                
                     
                               
                             
} from '../src/core/growthEngine.js';

const WHITESPACE_AI_SCHEMA = {
  type: 'object',
  properties: {
    opportunities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          recommendedService: { type: 'string' },
          parentBrand: { type: 'string', enum: ['O+', 'Zedofy', 'SCRUB'] },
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
  // Conservative public API pricing estimates for internal telemetry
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

  // Build strict client-scoped digest + active catalogue context (NEVER send whole agency DB)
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
    analytics: {
      ga4Connected: Boolean(params.input.ga4Connected),
      gscConnected: Boolean(params.input.gscConnected),
      ga4Summary: params.input.ga4Summary || null,
      gscSummary: params.input.gscSummary || null,
    },
    evidenceGaps: baseAnalysis.evidenceGaps,
  };

  try {
    let capturedTelemetry                                                                                                             = {
      inputTokens: 0,
      outputTokens: 0,
      modelUsed: 'gemini-2.5-flash',
      status: 'success',
    };

    const res = await routeAiTask                                               ({
      taskType: 'founder_bi_insights',
      agencyId: params.input.agencyId,
      clientId: params.input.clientId,
      userId: params.userId,
      env: params.env,
      primaryClient: params.primaryClient,
      fallbackClient: params.fallbackClient,
      onTelemetry: async (rec) => {
        capturedTelemetry = {
          inputTokens: rec.input_tokens,
          outputTokens: rec.output_tokens,
          modelUsed: rec.model_used,
          status: rec.status,
        };
        if (params.onTelemetry) await params.onTelemetry(rec);
      },
      system:
        'You are Sutram Growth Intelligence. Analyze ONLY the provided single client data against the Group Service Catalogue (O+, Zedofy, SCRUB). ' +
        'STRICT RULES: 1) Never propose services absent from the active catalogue (never invent Zedofy offerings). ' +
        '2) Never interpret missing analytics/GSC/GA4 data as proof of a gap—set insufficientEvidence=true and specify the assessment needed instead of guessing scores. ' +
        '3) For SCRUB services, strictly recommend ethical, lawful reputation practices with zero review manipulation. ' +
        '4) Return 3 to 5 client-specific opportunities with clear evidence references.',
      docs: [
        { title: 'Group Approved Service Catalogue', text: JSON.stringify(activeCatalogue).slice(0, 14000) },
        { title: 'Scoped Client Data & Evidence', text: JSON.stringify(clientScopedPayload).slice(0, 12000) },
      ],
      prompt: 'Identify the top 3-5 growth opportunities grounded strictly in this client evidence.',
      schema: WHITESPACE_AI_SCHEMA,
    });

    const catByName = new Map                               (
      params.input.catalogue.filter((c) => c.active).map((c) => [c.offeringName.toLowerCase(), c]),
    );

    const validatedAiOpps                            = [];
    for (const raw of (res.data?.opportunities || []).slice(0, 5)) {
      const svcMatch = catByName.get(String(raw.recommendedService || '').toLowerCase());
      if (!svcMatch) continue; // Guard against hallucinated or unapproved offerings (e.g. unconfirmed Zedofy)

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
        identifiedGap: String(raw.identifiedGap || ''),
        supportingEvidence: String(raw.supportingEvidence || ''),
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

    if (validatedAiOpps.length > 0) {
      validatedAiOpps.sort((a, b) => (b.score.weightedTotal ?? -1) - (a.score.weightedTotal ?? -1));
      baseAnalysis.opportunities = validatedAiOpps;
    }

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
}


//# sourceURL=server\growthIntel.ts