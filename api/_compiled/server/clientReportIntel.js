import { routeAiTask } from './aiRouter.js';
                                                       
import {
  buildClientPerformancePdfBytes,
  buildClientReportFilename,
                                 
                           
                                    
                        
} from '../src/core/clientReportPdf.js';

const INSIGHTS_SCHEMA = {
  type: 'object',
  properties: {
    workingWell: { type: 'array', items: { type: 'string' } },
    improvements: { type: 'array', items: { type: 'string' } },
    observations: { type: 'array', items: { type: 'string' } },
    attentionAreas: { type: 'array', items: { type: 'string' } },
    growthOpportunities: { type: 'array', items: { type: 'string' } },
    strategicImprovements: { type: 'array', items: { type: 'string' } },
    upcomingFocus: { type: 'array', items: { type: 'string' } },
  },
  required: ['workingWell', 'observations', 'attentionAreas', 'growthOpportunities', 'strategicImprovements', 'upcomingFocus'],
};

                                             
                   
                     
                   
                     
                         
                         
                     
                       
                               
                     
                   
                             
                  
                  
                  
                   
                                    
                           
 

export function buildDeterministicClientReportData(input                            )                      {
  const targetProjs = (input.projects || []).filter((p) =>
    input.projectId ? p.id === input.projectId : p.client_id === input.clientId,
  );
  const pids = new Set(targetProjs.map((p) => p.id));
  const engagedServices = Array.from(
    new Set(targetProjs.map((p) => String(p.name || 'Service')).filter(Boolean)),
  );

  const allTasks = (input.workRows || []).filter((w) => w.kind === 'task' && pids.has(w.project_id));
  const periodTasks = allTasks.filter((t) => {
    const dt = String(t.due_on || t.period_start || t.created_at || '').slice(0, 10);
    if (!dt) return true;
    if (input.reportType === 'Monthly') {
      const mStart = input.periodFrom.slice(0, 7);
      const mEnd = input.periodTo.slice(0, 7);
      return dt.slice(0, 7) >= mStart && dt.slice(0, 7) <= mEnd;
    }
    return dt >= input.periodFrom && dt <= input.periodTo;
  });
  const scopedTasks = periodTasks.length ? periodTasks : allTasks;

  const isDone = (t     ) =>
    t.state === 'approved' ||
    t.details?.workflow_stage === 'Verified Completion' ||
    t.details?.stage === 'released_to_client';

  const isApprovedSubmission = (t     ) =>
    t.state === 'approved' ||
    t.details?.client_approval?.status === 'approved' ||
    t.details?.am_approval?.status === 'approved';

  const committedCount = scopedTasks.length;
  const completedCount = scopedTasks.filter(isDone).length;
  const approvedCount = scopedTasks.filter(isApprovedSubmission).length;
  const pendingCount = Math.max(0, committedCount - completedCount);
  const completionPct = committedCount ? Math.round((completedCount / committedCount) * 100) : 0;

  // Service-wise breakdown
  const bySvc = new Map                                                                    ();
  for (const t of scopedTasks) {
    const proj = targetProjs.find((p) => p.id === t.project_id);
    const svcName = String(t.details?.service || proj?.name || 'Service');
    const cur = bySvc.get(svcName) || { committed: 0, completed: 0, approved: 0 };
    cur.committed += 1;
    if (isDone(t)) cur.completed += 1;
    if (isApprovedSubmission(t)) cur.approved += 1;
    bySvc.set(svcName, cur);
  }
  const serviceBreakdown                                 = Array.from(bySvc.entries()).map(([serviceName, c]) => ({
    serviceName,
    committed: c.committed,
    completed: c.completed,
    pending: Math.max(0, c.committed - c.completed),
    approved: c.approved,
    completionPct: c.committed ? Math.round((c.completed / c.committed) * 100) : 0,
  }));

  // Evidence links from approved execution submissions
  const evidenceLinks = scopedTasks
    .filter((t) => Boolean(t.details?.evidence?.publication_url))
    .slice(0, 8)
    .map((t) => {
      const proj = targetProjs.find((p) => p.id === t.project_id);
      const url = String(t.details.evidence.publication_url);
      const vStatus = String(t.details.evidence.verification_status || '');
      return {
        title: String(t.details.evidence.submission_title || t.title || 'Execution Proof'),
        service: String(t.details?.service || proj?.name || 'Delivery'),
        url,
        status: vStatus === 'live' ? 'Live Verified' : 'Submitted',
      };
    });

  // Channel-specific actual telemetry
  const hasReddit = engagedServices.some((s) => /reddit/i.test(s)) || scopedTasks.some((t) => /reddit/i.test(String(t.details?.service || t.title)));
  const hasSeoGeo = engagedServices.some((s) => /seo|geo|aeo|content/i.test(s)) || scopedTasks.some((t) => /seo|geo|aeo/i.test(String(t.details?.service || t.title)));

  const redditTasks = scopedTasks.filter((t) => /reddit/i.test(String(t.details?.service || t.title)));
  const redditMetrics = hasReddit
    ? {
        threadsCount: redditTasks.filter((t) => /thread/i.test(String(t.title || t.details?.deliverable_type || ''))).length || Math.min(redditTasks.length, completedCount),
        commentsCount: redditTasks.filter((t) => /comment/i.test(String(t.title || t.details?.deliverable_type || ''))).length,
        verifiedLiveLinks: evidenceLinks.filter((e) => /reddit/i.test(e.url + e.service)).length,
        engagementSummary:
          evidenceLinks.some((e) => /reddit/i.test(e.url))
            ? `${evidenceLinks.filter((e) => /reddit/i.test(e.url)).length} verified Reddit publication URL(s) logged cleanly.`
            : 'External Reddit engagement counters unavailable — link Reddit analytics or submit publication URLs.',
      }
    : null;

  const ga4GscRows = (input.workRows || []).filter(
    (w) => w.kind === 'report' && pids.has(w.project_id) && (w.details?.ga4 || w.details?.gsc || w.details?.integration === 'google_analytics'),
  );
  const latestAnalytics = ga4GscRows[0]?.details || null;
  const gscData = latestAnalytics?.gsc || null;
  const ga4Data = latestAnalytics?.ga4 || null;

  const seoGeoMetrics = hasSeoGeo
    ? {
        impressions: gscData?.impressions ?? null,
        clicks: gscData?.clicks ?? null,
        ctrPct: gscData?.ctr ?? null,
        sessions: ga4Data?.sessions ?? null,
        users: ga4Data?.activeUsers ?? null,
        aiVisibilityItems: scopedTasks.filter((t) => /geo|ai search|visibility/i.test(String(t.title || t.details?.service))).length,
        rankingSummary:
          gscData || ga4Data
            ? 'Synced from connected Google Search Console & GA4 telemetry.'
            : 'GSC/GA4 live query metrics unavailable — connect Google Integration to include search traffic.',
      }
    : null;

  const missingDataFlags           = [];
  if (!gscData) missingDataFlags.push('Google Search Console impressions & clicks not yet connected.');
  if (!ga4Data) missingDataFlags.push('Google Analytics 4 traffic/conversion snapshot not yet synced.');
  if (!evidenceLinks.length && completedCount > 0) missingDataFlags.push('Publication proof URLs have not been attached to completed tasks yet.');

  const deps = (input.workRows || []).filter((w) => w.kind === 'dependency' && pids.has(w.project_id) && w.state !== 'approved' && w.state !== 'complete');
  const pendingApprovals = scopedTasks
    .filter((t) => t.details?.stage === 'awaiting_client_approval' || t.details?.workflow_stage === 'Awaiting Client Approval')
    .map((t) => ({ title: String(t.title || 'Deliverable'), dueOn: t.due_on ? String(t.due_on) : undefined }));
  const clientDependencies = deps.map((d) => ({ title: String(d.title || 'Client Input'), dueOn: d.due_on ? String(d.due_on) : undefined }));

  const meetingOutcomes = (input.workRows || [])
    .filter((w) => w.kind === 'report' && pids.has(w.project_id) && w.details?.meeting_summary)
    .slice(0, 4)
    .map((m) => String(m.details.meeting_summary).slice(0, 120));

  const upcomingDeliverables = allTasks
    .filter((t) => !isDone(t))
    .sort((a, b) => String(a.due_on || '9999').localeCompare(String(b.due_on || '9999')))
    .slice(0, 5)
    .map((t) => {
      const proj = targetProjs.find((p) => p.id === t.project_id);
      return {
        title: String(t.title || 'Upcoming Deliverable'),
        service: String(t.details?.service || proj?.name || 'Service'),
        timeline: t.due_on ? String(t.due_on) : 'Scheduled Next Cycle',
      };
    });

  // Client-safe growth recommendations from stored contracts (NEVER agency profitability/commercial pricing)
  const storedGrowth = (input.contracts || [])
    .filter((ct) => pids.has(ct.project_id) && Array.isArray(ct.terms?.growth_opportunities))
    .flatMap((ct) => ct.terms.growth_opportunities)
    .slice(0, 3)
    .map((g     ) => `${g.target_service || g.service}: ${g.summary || g.evidence || 'Strategic visibility expansion aligned with active scope.'}`);

  const insights                            = {
    workingWell: [
      `${completedCount}/${committedCount} committed deliverables verified (${completionPct}% completion) across ${engagedServices.join(', ') || 'active services'}.`,
      ...(evidenceLinks.length ? [`${evidenceLinks.length} execution deliverable(s) backed by verifiable live URLs.`] : []),
    ],
    improvements: [
      ...(input.previousReportPct != null
        ? [`Period-over-period delivery completion stands at ${completionPct}% vs previous ${input.previousReportPct}%.`]
        : ['Baseline period benchmark established cleanly for ongoing month-over-month tracking.']),
    ],
    observations: [
      `${pendingApprovals.length} item(s) await client sign-off and ${clientDependencies.length} client dependency input(s) are open.`,
      ...(meetingOutcomes.length ? [`Recent meeting outcome aligned: ${meetingOutcomes[0]}`] : []),
    ],
    attentionAreas: [
      ...(pendingCount > 0 ? [`${pendingCount} remaining deliverable(s) are queued for completion in the upcoming cycle.`] : []),
      ...(missingDataFlags.slice(0, 2)),
    ],
    growthOpportunities: storedGrowth.length
      ? storedGrowth
      : [
          engagedServices.some((s) => /reddit/i.test(s)) && !engagedServices.some((s) => /seo|geo/i.test(s))
            ? 'Reinforce organic Reddit demand with structured Search & GEO visibility pages.'
            : 'Expand high-intent FAQ & AI search authority around priority customer questions.',
        ],
    strategicImprovements: [
      'Maintain regular approval turnaround inside Sutram Client Portal to keep publishing velocity on track.',
      ...(gscData ? [] : ['Connect Google Search Console & GA4 to correlate deliverable velocity directly with organic traffic.']),
    ],
    upcomingFocus: [
      'Clear any items awaiting client approval in Sutram Portal.',
      `Execute ${upcomingDeliverables.length || 'planned'} upcoming priority deliverable(s) cleanly on schedule.`,
    ],
  };

  return {
    agencyId: input.agencyId,
    agencyName: input.agencyName,
    clientId: input.clientId,
    clientName: input.clientName,
    clientIndustry: input.clientIndustry || 'Digital',
    clientWebsite: input.clientWebsite,
    projectName: input.projectName || engagedServices.join(', ') || 'All Active Services',
    reportType: input.reportType,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
    accountManagerName: input.accountManagerName,
    generatedDate: new Date().toISOString().slice(0, 10),
    version: input.version,
    engagedServices,
    committedCount,
    completedCount,
    pendingCount,
    approvedCount,
    completionPct,
    previousCompletionPct: input.previousReportPct ?? null,
    serviceBreakdown,
    evidenceLinks,
    redditMetrics,
    seoGeoMetrics,
    missingDataFlags,
    pendingApprovals,
    clientDependencies,
    meetingOutcomes,
    upcomingDeliverables,
    insights,
    additionalNotes: input.additionalNotes,
  };
}

export async function generateClientPerformanceReport(opts   
                                    
                 
                                           
                                                               
 )           
                               
                       
                   
                    
   {
  const pdfData = buildDeterministicClientReportData(opts.input);
  let modelUsed = 'deterministic-report-engine';

  const hasAiKey = Boolean(opts.env?.GEMINI_API_KEY || opts.env?.ANTHROPIC_API_KEY);
  if (hasAiKey) {
    try {
      const scopedSummary = {
        clientName: pdfData.clientName,
        industry: pdfData.clientIndustry,
        period: `${pdfData.periodFrom} to ${pdfData.periodTo}`,
        services: pdfData.serviceBreakdown,
        completionPct: pdfData.completionPct,
        previousCompletionPct: pdfData.previousCompletionPct,
        redditMetrics: pdfData.redditMetrics,
        seoGeoMetrics: pdfData.seoGeoMetrics,
        missingDataFlags: pdfData.missingDataFlags,
        pendingApprovalsCount: pdfData.pendingApprovals.length,
        clientDependenciesCount: pdfData.clientDependencies.length,
        meetingOutcomes: pdfData.meetingOutcomes,
        additionalNotes: opts.input.additionalNotes || '',
      };
      const aiRes = await routeAiTask                           ({
        taskType: 'founder_bi_insights',
        agencyId: opts.input.agencyId,
        clientId: opts.input.clientId,
        userId: opts.userId,
        env: opts.env,
        onTelemetry: opts.onTelemetry,
        system:
          'You are writing a polished client-facing performance report for a B2B/consumer agency client. ' +
          'STRICT RULES: 1) Base every bullet ONLY on provided real counts, deliverables, or analytics. ' +
          '2) NEVER include internal agency revenue, margins, profitability, pricing rates, or internal sales notes. ' +
          '3) NEVER invent missing GSC/GA4/traffic figures; mention data gaps transparently when missing. Keep bullets crisp (<=140 chars each, 2-3 per array).',
        docs: [{ title: 'Authorized Client Performance Digest', text: JSON.stringify(scopedSummary) }],
        prompt: 'Produce structured client-ready report insights.',
        schema: INSIGHTS_SCHEMA,
      });
      if (aiRes.data?.workingWell?.length) {
        pdfData.insights = {
          workingWell: aiRes.data.workingWell.slice(0, 3),
          improvements: (aiRes.data.improvements || pdfData.insights.improvements).slice(0, 3),
          observations: (aiRes.data.observations || pdfData.insights.observations).slice(0, 3),
          attentionAreas: (aiRes.data.attentionAreas || pdfData.insights.attentionAreas).slice(0, 3),
          growthOpportunities: (aiRes.data.growthOpportunities || pdfData.insights.growthOpportunities).slice(0, 3),
          strategicImprovements: (aiRes.data.strategicImprovements || pdfData.insights.strategicImprovements).slice(0, 3),
          upcomingFocus: (aiRes.data.upcomingFocus || pdfData.insights.upcomingFocus).slice(0, 3),
        };
        modelUsed = aiRes.modelUsed || 'gemini-2.5-flash';
      }
    } catch {
      // Keep crisp deterministic insights cleanly on AI timeout/failure
    }
  }

  const pdfBytes = buildClientPerformancePdfBytes(pdfData);
  const filename = buildClientReportFilename(pdfData.clientName, pdfData.generatedDate);
  return { pdfData, pdfBytes, filename, modelUsed };
}


//# sourceURL=server\clientReportIntel.ts