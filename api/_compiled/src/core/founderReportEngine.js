import {
  formatFreshnessTimestamp,
  resolveDateRange,
  todayInTimezone,
                  
                         
} from './dateRange.js';
import {
  computeCanonicalClientHealth,
  computeCanonicalDelivery,
  computeCanonicalFinance,
  resolveContractRetainerMinor,
  resolvePurchasedServices,
} from './canonicalMetrics.js';

                               

                                            

                               
              
                     
               
             
                        

                                       
                   
                      
                     
                     
                       
 

export const DEFAULT_FOUNDER_WEIGHTS                       = {
  delivery: 35,
  performance: 25,
  engagement: 15,
  commercial: 15,
  dependencies: 10,
};

export function classifyClientHealth(score               )   
                           
                                           
  {
  if (score === null) return { label: 'Insufficient Data', tone: 'gray' };
  if (score >= 80) return { label: 'On Track', tone: 'green' };
  if (score >= 65) return { label: 'Needs Attention', tone: 'amber' };
  if (score >= 50) return { label: 'Off Track', tone: 'amber' };
  return { label: 'At Risk', tone: 'red' };
}

export function classifyDeliveryHealth(
  verified        ,
  expected        ,
)                                                                                  {
  if (expected <= 0) return { label: 'Not Yet Due', tone: 'gray', pct: null };
  const pct = Math.round((verified / expected) * 100);
  if (pct >= 100) return { label: 'On Schedule', tone: 'green', pct };
  if (pct >= 80) return { label: 'On Track', tone: 'green', pct };
  if (pct >= 50) return { label: 'Needs Attention', tone: 'amber', pct };
  return { label: 'Off Track', tone: 'red', pct };
}

export function formatFullInr(minor                           )         {
  if (minor == null || !Number.isFinite(Number(minor))) return 'Unavailable';
  const r = Math.round(Number(minor) / 100);
  const sign = r < 0 ? '-' : '';
  return `${sign}₹${Math.abs(r).toLocaleString('en-IN')}`;
}

export function formatCompactInr(minor                           )         {
  if (minor == null || !Number.isFinite(Number(minor))) return 'Unavailable';
  const r = Number(minor) / 100;
  const abs = Math.abs(r);
  const sign = r < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(2)}L`;
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

export function formatDisplayDate(iso                )         {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '—';
  const dt = new Date(iso.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

                                   
             
               
                  
             
                   
                          
                   
                    
                      
                  
                   
                        
                        
                        
                       
                           
                       
                             
                        
                                                   
                             
                                 
                                                 
                 
                     
                           
                       
 

                                    
                   
                     
                        
                
                                       
                   
                     
 

                                    
             
                    
                               
                 
                
                 
                 
                
               
              
                                             
 

                                    
                                 
                            
                                  
                              
                               
                                 
                                    
                                
                                 
                   
                  
                   
                   
                   
                 
     
 

                                 
                
                   
                     
                         
                   
                           
                      
                     
                   
                   
                            
                               
                      
                 
                       
                             
               
                              
                   
                         
                           
                     
                      
                       
                             
                                   
                            
                     
                      
                        
                    
                                  
                     
                                      
                                           
                                                
                                     
                           
    
                  
                         
                    
                           
                     
                   
                         
                       
                              
                        
                      
                            
                            
    
                    
                          
                          
                         
                          
                              
                         
                             
    
                     
                                
                              
                                           
                               
 

export function buildDeterministicFounderInsights(data                                                 )                    {
  const f = data.financials;
  const h = data.healthSummary;
  const topOverdue = [...data.clients].filter((c) => c.overdue > 0).sort((a, b) => b.overdue - a.overdue);
  const topUnbilled = [...data.clients].filter((c) => c.unbilled > 0).sort((a, b) => b.unbilled - a.unbilled);
  const topExposure = [...data.clients].filter((c) => c.healthLabel === 'At Risk' || c.healthLabel === 'Off Track');
  const sortedByMrr = [...data.clients].sort((a, b) => b.retainer - a.retainer);
  const topTwoMrr = sortedByMrr.slice(0, 2).reduce((s, c) => s + c.retainer, 0);
  const topTwoShare = f.currentMrr > 0 ? Math.round((topTwoMrr / f.currentMrr) * 100) : 0;

  const revenueGapInsight = f.overdue > 0 && f.unbilled > 0
    ? `Prioritize ${formatFullInr(f.overdue)} overdue collection from ${topOverdue.map((c) => c.name).slice(0, 2).join(' & ')} and issue ${formatFullInr(f.unbilled)} pending retainer billing for ${topUnbilled.map((c) => c.name).slice(0, 2).join(' & ')}.`
    : f.overdue > 0
      ? `Validate and escalate ${formatFullInr(f.overdue)} in overdue receivables (${f.overdueShareOfOutstandingPct ?? 0}% of total outstanding) across ${topOverdue.map((c) => c.name).slice(0, 2).join(', ')}.`
      : f.unbilled > 0
        ? `Release ${formatFullInr(f.unbilled)} in unbilled contractual commitments across ${topUnbilled.map((c) => c.name).slice(0, 2).join(', ')} to tighten billing coverage.`
        : `Billing coverage (${f.billingCoveragePct ?? 0}%) and collections are tracking cleanly against expected commitments for this period.`;

  const retainerMovementInsight = sortedByMrr.length >= 2
    ? `Top 2 accounts (${sortedByMrr.slice(0, 2).map((c) => c.name).join(' + ')}) contribute ${topTwoShare}% of confirmed MRR (${formatFullInr(topTwoMrr)}).${f.hasHistoricalMovement ? ` Net MRR movement is ${formatFullInr(f.netNewMrr)}.` : ' Historical prior-period baseline is not yet recorded for automatic churn trending.'}`
    : `Confirmed active recurring base is ${formatFullInr(f.currentMrr)} across ${data.clients.length} client(s).`;

  const clientHealthInsight = topExposure.length > 0
    ? `${topExposure.length} account(s) (${topExposure.map((c) => c.name).join(', ')}) carry ${formatFullInr(h.atRiskMrr + h.offTrackMrr)} MRR in Off-Track/At-Risk exposure requiring immediate delivery recovery.`
    : h.needsAttention > 0
      ? `${h.needsAttention} client(s) require proactive attention (${formatFullInr(h.needsAttentionMrr)} MRR) while ${h.onTrack} remain On Track.`
      : `All ${h.onTrack} measured accounts are currently On Track with zero critical retention alerts.`;

  const retentionRiskInsight = h.interventionMrr > 0
    ? `${formatFullInr(h.interventionMrr)} monthly retainer falls inside non-green accounts; protecting renewal requires clearing ${data.deliverySummary.totalOverdue} overdue deliverable(s) and overdue collections.`
    : `Zero monthly recurring revenue currently sits in Off-Track or At-Risk tiers.`;

  const growthReadinessInsight = data.growthOpportunities.length > 0
    ? `${data.growthOpportunities.length} qualified expansion opportunity(ies) tracked separately from confirmed MRR (${data.growthOpportunities.slice(0, 2).map((g) => `${g.clientName}: ${g.targetService}`).join('; ')}).`
    : `No uncontracted expansion proposals are currently logged; stabilize Needs Attention accounts before pitching cross-sell scope.`;

  return {
    source: 'deterministic',
    revenueGapInsight,
    retainerMovementInsight,
    clientHealthInsight,
    retentionRiskInsight,
    growthReadinessInsight,
    executiveSummaryBullets: [
      `Confirmed MRR: ${formatFullInr(f.currentMrr)} across ${h.totalClients} active client(s) (${data.periodLabel}).`,
      revenueGapInsight,
      clientHealthInsight,
    ],
  };
}

export function buildFounderReportSnapshot(params   
                   
                     
                         
                    
                   
                       
                 
                     
                      
                    
                     
                 
                 
                  
                   
                   
                  
                   
                  
               
                   
                                             
                        
                         
                                          
                                 
 )                 {
  const tz = params.timeZone || 'Asia/Kolkata';
  const todayIso = params.today || todayInTimezone(tz);
  const range                    = resolveDateRange(
    params.preset || 'this_month',
    params.customFrom || '',
    params.customTo || '',
    todayIso,
  );
  const asOf = range.to < todayIso ? range.to : todayIso;
  const activeClients = (params.clients || []).filter((c) => !c.status || String(c.status).toLowerCase() === 'active');

  const isSampleContract = (c      ) => String(c?.terms?.classification || '').toLowerCase() === 'sample';
  const hasActual = activeClients.some((c) => {
    const cProjs = new Set((params.projects || []).filter((p) => p.client_id === c.id).map((p) => p.id));
    const ctr = (params.contracts || []).find((ct) => cProjs.has(ct.project_id));
    return ctr && !isSampleContract(ctr);
  });

  const acctClass = params.acctClass || 'all';
  const scopedClients = activeClients.filter((c) => {
    if (params.clientFilter && c.id !== params.clientFilter) return false;
    const cProjs = new Set((params.projects || []).filter((p) => p.client_id === c.id).map((p) => p.id));
    const ctr = (params.contracts || []).find((ct) => cProjs.has(ct.project_id));
    const sample = isSampleContract(ctr);
    if (acctClass === 'actual' && sample) return false;
    if (acctClass === 'sample' && !sample) return false;
    if (acctClass === 'all' && hasActual && sample) return false;
    if (params.serviceFilter && !resolvePurchasedServices((params.projects || []).filter((p) => p.client_id === c.id), (params.contracts || []).filter((ct) => cProjs.has(ct.project_id))).includes(params.serviceFilter)) return false;
    return true;
  });

  const empName = (id         , fallbackName         ) => {
    if (fallbackName) return fallbackName;
    if (!id) return 'Account Manager';
    const e = (params.employees || []).find((x) => x.id === id || x.user_id === id);
    return e?.full_name || e?.name || 'Account Manager';
  };
  const defaultAm =
    (params.employees || []).find((e) => /account/i.test(String(e.role || e.designation || e.department || '')))?.full_name ||
    (params.employees || []).find((e) => /account/i.test(String(e.role || e.designation || e.department || '')))?.name ||
    'Account Manager';

  const weights = params.weights || DEFAULT_FOUNDER_WEIGHTS;
  const viewByProj = new Map((params.views || []).map((v) => [String(v.project?.id || ''), v.view]));
  const rawGrowthOpportunities                      = [];

  const preliminaryRows = scopedClients.map((c) => {
    const cProjs = (params.projects || []).filter((p) => p.client_id === c.id && p.status !== 'archived');
    const pids = new Set(cProjs.map((p) => p.id));
    const cContracts = (params.contracts || []).filter((ct) => pids.has(ct.project_id) && (!ct.effective_on || String(ct.effective_on).slice(0, 10) <= asOf));
    const cScheds = (params.schedules || []).filter((s) => pids.has(s.project_id) && (!s.service_on || String(s.service_on).slice(0, 10) <= range.to));

    // Invoices in active period OR open prior balances relevant as of range.to
    const allClientInvoices = (params.invoices || []).filter((i) => pids.has(i.project_id) && i.state !== 'draft');
    const periodInvoices = allClientInvoices.filter((i) => {
      const invOn = String(i.invoice_on || '').slice(0, 10);
      if (!invOn) return true;
      return invOn >= range.from && invOn <= range.to;
    });
    const invScope = periodInvoices.length > 0 || range.preset !== 'this_month' ? periodInvoices : allClientInvoices.filter((i) => String(i.invoice_on || '').slice(0, 10) <= asOf);
    const invIds = new Set(invScope.map((i) => i.id));
    const cPayments = (params.payments || []).filter((p) => invIds.has(p.invoice_id) && (!p.paid_on || String(p.paid_on).slice(0, 10) <= range.to));
    const cBalances = (params.balances || []).filter((b) => invIds.has(b.invoice_id || b.id));

    const fin = computeCanonicalFinance({
      contracts: cContracts,
      schedules: cScheds,
      invoices: invScope,
      payments: cPayments,
      balances: cBalances,
      today: asOf,
    });
    const retainer = fin.mrrMinor || cContracts.reduce((a, ct) => a + resolveContractRetainerMinor(ct, cScheds), 0);
    const expectedBilling = fin.expectedBillingMinor > 0 ? fin.expectedBillingMinor : retainer;
    const service = resolvePurchasedServices(cProjs, cContracts).join(' + ') || 'Retainer';

    const cWork = (params.tasks || []).filter((t) => pids.has(t.project_id));
    const delivMetrics = computeCanonicalDelivery(cWork, [], asOf);
    const deliv = delivMetrics.deliveryHealth;

    const healthCalc = computeCanonicalClientHealth({
      delivery: delivMetrics,
      retainerMinor: retainer,
      overdueMinor: fin.overdueBaseMinor,
      invoicedGrossMinor: fin.invoicedGrossMinor,
      weights,
    });
    const overall = classifyClientHealth(healthCalc.score);

    const urgentTask = cWork
      .filter((t) => (!t.kind || t.kind === 'task') && t.state !== 'approved')
      .sort((a, b) => String(a.due_on || '9999').localeCompare(String(b.due_on || '9999')))[0];

    const amName = empName(c.account_manager_id, urgentTask?.details?.account_manager_name) || defaultAm;

    let reason = healthCalc.drivers[0] || 'Progressing within agreed SLA cadence';
    let nextAction = 'Maintain monthly delivery cadence';
    if (overall.label === 'At Risk') {
      reason = healthCalc.drivers.join(' · ') || `${delivMetrics.overdue} overdue task(s) & billing exposure`;
      nextAction = fin.overdueBaseMinor > 0 ? 'Recover overdue deliverables & collect overdue balance' : 'Immediate delivery recovery plan';
    } else if (overall.label === 'Off Track') {
      reason = healthCalc.drivers.join(' · ') || 'Delivery attainment below SLA threshold';
      nextAction = 'Assign Lead recovery sprint';
    } else if (overall.label === 'Needs Attention') {
      reason = fin.overdueBaseMinor > 0
        ? `Overdue invoice (${formatFullInr(fin.overdueBaseMinor)}) · ${delivMetrics.overdue} overdue deliverables`
        : healthCalc.drivers.join(' · ') || 'Pending approvals or pacing watch';
      nextAction = fin.overdueBaseMinor > 0 ? 'Finance + AM collection follow-up' : 'Clear pending client approvals';
    }

    // Extract recorded growth opportunities cleanly (never invent pipeline)
    for (const ct of cContracts) {
      const opps = Array.isArray(ct.terms?.growth_opportunities) ? ct.terms.growth_opportunities : [];
      for (const g of opps) {
        rawGrowthOpportunities.push({
          clientId: String(c.id),
          clientName: String(c.name),
          targetService: String(g.target_service || g.service || g.title || 'Service Expansion'),
          stage: String(g.stage || g.state || 'Qualified'),
          potentialMonthlyMinor: typeof g.estimated_minor === 'number' && g.estimated_minor > 0 ? g.estimated_minor : (typeof g.monthly_inr === 'number' ? g.monthly_inr * 100 : null),
          evidence: String(g.summary || g.evidence || g.finding || 'Verified operational readiness signal'),
          nextAction: String(g.next_action || `Schedule expansion review with ${c.name}`),
        });
      }
    }
    for (const p of cProjs) {
      const pv = viewByProj.get(String(p.id));
      for (const g of Array.isArray(pv?.pipeline) ? pv.pipeline : []) {
        if (['won', 'lost'].includes(String(g.state || ''))) continue;
        if (rawGrowthOpportunities.some((x) => x.clientId === c.id && x.targetService === String(g.target_service || ''))) continue;
        rawGrowthOpportunities.push({
          clientId: String(c.id),
          clientName: String(c.name),
          targetService: String(g.target_service || 'Expansion Service'),
          stage: String(g.state || 'Identified'),
          potentialMonthlyMinor: typeof g.contribution_minor === 'number' && g.contribution_minor > 0 ? g.contribution_minor : null,
          evidence: String(g.finding || 'Identified in workspace growth intelligence'),
          nextAction: `Prepare ${String(g.target_service || 'expansion')} pitch for ${c.name}`,
        });
      }
    }

    const publishedReport = (params.tasks || []).find((w) => pids.has(w.project_id) && w.kind === 'report' && w.state === 'published');

    return {
      id: String(c.id),
      name: String(c.name),
      service,
      am: amName,
      retainer,
      expectedBilling,
      invoiced: fin.invoicedBaseMinor,
      collected: fin.collectedBaseMinor,
      outstanding: fin.outstandingBaseMinor,
      overdue: fin.overdueBaseMinor,
      unbilled: fin.unbilledMinor,
      shareOfMrrPct: 0,
      verifiedUnits: delivMetrics.verifiedToDate,
      expectedUnits: delivMetrics.expectedToDate,
      overdueUnits: delivMetrics.overdue,
      pendingApprovals: delivMetrics.clientApprovals,
      blockedUnits: delivMetrics.blocked,
      deliveryPct: deliv.pct,
      deliveryLabel: deliv.label,
      deliveryTone: deliv.tone,
      healthScore: healthCalc.score,
      healthLabel: overall.label,
      healthTone: overall.tone,
      reason,
      nextAction,
      hasOutcomesData: Boolean(publishedReport),
      outcomesNote: publishedReport ? `Published report: ${publishedReport.title}` : 'Outcome integrations / published client report pending',
    };
  });

  const currentMrr = preliminaryRows.reduce((s, r) => s + r.retainer, 0);
  const clientRows                     = preliminaryRows
    .map((r) => ({
      ...r,
      shareOfMrrPct: currentMrr > 0 ? Math.round((r.retainer / currentMrr) * 100) : 0,
    }))
    .sort((a, b) => {
      const rank                                    = {
        'At Risk': 0,
        'Off Track': 1,
        'Needs Attention': 2,
        'Insufficient Data': 3,
        'On Track': 4,
      };
      if (rank[a.healthLabel] !== rank[b.healthLabel]) return rank[a.healthLabel] - rank[b.healthLabel];
      if (b.overdue !== a.overdue) return b.overdue - a.overdue;
      return b.retainer - a.retainer;
    });

  const expectedBilling = clientRows.reduce((s, r) => s + r.expectedBilling, 0);
  const invoiced = clientRows.reduce((s, r) => s + r.invoiced, 0);
  const collected = clientRows.reduce((s, r) => s + r.collected, 0);
  const outstanding = clientRows.reduce((s, r) => s + r.outstanding, 0);
  const overdue = Math.min(outstanding, clientRows.reduce((s, r) => s + r.overdue, 0));
  const unbilled = clientRows.reduce((s, r) => s + r.unbilled, 0);
  const outstandingNotOverdue = Math.max(0, outstanding - overdue);

  const stackedCohortReconciled =
    expectedBilling > 0 &&
    Math.abs((collected + outstandingNotOverdue + overdue + unbilled) - expectedBilling) <= 500;

  const billingCoveragePct = expectedBilling > 0 ? Math.round((invoiced / expectedBilling) * 100) : null;
  const collectionEfficiencyPct = invoiced > 0 ? Math.round((collected / invoiced) * 100) : null;
  const overdueShareOfOutstandingPct = outstanding > 0 ? Math.round((overdue / outstanding) * 100) : null;

  // Derive MRR movement strictly from contracts whose effective_on falls before vs within period (never invent churn)
  const scopedProjIds = new Set((params.projects || []).filter((p) => scopedClients.some((c) => c.id === p.client_id)).map((p) => p.id));
  const activeContracts = (params.contracts || []).filter((ct) => scopedProjIds.has(ct.project_id) && (!ct.effective_on || String(ct.effective_on).slice(0, 10) <= asOf));
  const contractsBeforePeriod = activeContracts.filter((ct) => ct.effective_on && String(ct.effective_on).slice(0, 10) < range.from);
  const contractsInPeriod = activeContracts.filter((ct) => ct.effective_on && String(ct.effective_on).slice(0, 10) >= range.from && String(ct.effective_on).slice(0, 10) <= range.to);
  const hasHistoricalMovement = contractsBeforePeriod.length > 0 && contractsInPeriod.length > 0;
  const newMrr = contractsInPeriod.reduce((s, ct) => s + resolveContractRetainerMinor(ct, []), 0);
  const openingMrr = hasHistoricalMovement ? Math.max(0, currentMrr - newMrr) : null;
  const netNewMrr = hasHistoricalMovement ? newMrr : 0;
  const growthPct = openingMrr && openingMrr > 0 ? Math.round((netNewMrr / openingMrr) * 100) : null;

  const onTrackRows = clientRows.filter((r) => r.healthLabel === 'On Track');
  const attentionRows = clientRows.filter((r) => r.healthLabel === 'Needs Attention');
  const offTrackRows = clientRows.filter((r) => r.healthLabel === 'Off Track');
  const atRiskRows = clientRows.filter((r) => r.healthLabel === 'At Risk');
  const insufRows = clientRows.filter((r) => r.healthLabel === 'Insufficient Data');

  const onTrackMrr = onTrackRows.reduce((s, r) => s + r.retainer, 0);
  const needsAttentionMrr = attentionRows.reduce((s, r) => s + r.retainer, 0);
  const offTrackMrr = offTrackRows.reduce((s, r) => s + r.retainer, 0);
  const atRiskMrr = atRiskRows.reduce((s, r) => s + r.retainer, 0);
  const insufficientMrr = insufRows.reduce((s, r) => s + r.retainer, 0);

  const measuredDelivery = clientRows.filter((r) => r.deliveryPct !== null).sort((a, b) => (b.deliveryPct ?? 0) - (a.deliveryPct ?? 0));
  const highest = measuredDelivery[0];
  const lowest = measuredDelivery[measuredDelivery.length - 1];

  const actions                      = [
    ...atRiskRows.map((r, i) => ({
      id: `act-risk-${r.id}-${i}`,
      clientId: r.id,
      priority: 'P1'         ,
      target: r.name,
      issue: r.reason,
      impact: `${formatCompactInr(r.retainer)} MRR exposure`,
      action: r.nextAction,
      owner: r.am,
      dept: 'Account Mgmt / Delivery',
      due: r.overdueUnits > 0 ? formatDisplayDate(asOf) : 'Set Target Date',
      origin: 'AI Recommended'         ,
    })),
    ...clientRows.filter((r) => r.overdue > 0).map((r, i) => ({
      id: `act-ovd-${r.id}-${i}`,
      clientId: r.id,
      priority: 'P1'         ,
      target: r.name,
      issue: `Overdue receivable (${formatCompactInr(r.overdue)})`,
      impact: `${formatCompactInr(r.overdue)} cashflow delayed`,
      action: 'Finance + AM escalation and payment collection follow-up',
      owner: 'Finance Lead',
      dept: 'Finance',
      due: formatDisplayDate(asOf),
      origin: 'AI Recommended'         ,
    })),
    ...clientRows.filter((r) => r.unbilled > 0).map((r, i) => ({
      id: `act-unb-${r.id}-${i}`,
      clientId: r.id,
      priority: 'P2'         ,
      target: r.name,
      issue: `Unbilled monthly commitment (${formatCompactInr(r.unbilled)})`,
      impact: 'Billing realization lag',
      action: 'Validate timesheets/deliverables & issue monthly invoice',
      owner: 'Finance & Operations',
      dept: 'Finance',
      due: formatDisplayDate(asOf),
      origin: 'Assigned Task'         ,
    })),
    ...attentionRows.filter((r) => r.overdue === 0).map((r, i) => ({
      id: `act-att-${r.id}-${i}`,
      clientId: r.id,
      priority: 'P2'         ,
      target: r.name,
      issue: r.reason,
      impact: `${formatCompactInr(r.retainer)} MRR`,
      action: r.nextAction,
      owner: r.am,
      dept: 'Account Mgmt',
      due: r.pendingApprovals > 0 ? formatDisplayDate(asOf) : 'Set Target Date',
      origin: 'AI Recommended'         ,
    })),
    ...rawGrowthOpportunities.slice(0, 2).map((g, i) => ({
      id: `act-grw-${g.clientId}-${i}`,
      clientId: g.clientId,
      priority: 'P3'         ,
      target: g.clientName,
      issue: `Expansion signal: ${g.targetService}`,
      impact: g.potentialMonthlyMinor ? `+${formatCompactInr(g.potentialMonthlyMinor)}/mo potential` : 'Account growth readiness',
      action: g.nextAction,
      owner: defaultAm,
      dept: 'Growth & AM',
      due: 'Set Target Date',
      origin: 'AI Recommended'         ,
    })),
  ];

  const dataAsOfIso = params.fetchedAt || new Date().toISOString();
  const generatedIso = new Date().toISOString();
  const growthPipeline = rawGrowthOpportunities.reduce((s, g) => s + Number(g.potentialMonthlyMinor || 0), 0);

  const partialSnapshot                                                  = {
    title: params.reportTitle || `${params.agencyName} — Founder's Business Intelligence`,
    agencyId: params.agencyId,
    agencyName: params.agencyName,
    agencyLogoUrl: params.agencyLogoUrl,
    timeZone: tz,
    periodPreset: range.preset,
    periodLabel: `${range.label} (${formatDisplayDate(range.from)} – ${formatDisplayDate(range.to)})`,
    periodFrom: range.from,
    periodTo: range.to,
    asOfDate: asOf,
    dataAsOfTimestamp: formatFreshnessTimestamp(dataAsOfIso, tz),
    generatedAtTimestamp: formatFreshnessTimestamp(generatedIso, tz),
    generatedBy: params.userName,
    notes: params.notes,
    snapshotHash: `${params.agencyId}:${range.from}:${range.to}:${currentMrr}:${invoiced}:${collected}:${overdue}:${clientRows.length}`,
    financialBasisNote: 'All recurring retainers, billing, collections, outstanding, overdue, and unbilled KPIs reflect before-tax INR contract values unless GST/gross is explicitly noted.',
    financials: {
      openingMrr,
      newMrr,
      expansionMrr: 0,
      contractionMrr: 0,
      churnMrr: 0,
      netNewMrr,
      currentMrr,
      growthPct,
      hasHistoricalMovement,
      expectedBilling,
      invoiced,
      collected,
      outstanding,
      overdue,
      outstandingNotOverdue,
      unbilled,
      billingCoveragePct,
      collectionEfficiencyPct,
      overdueShareOfOutstandingPct,
      stackedCohortReconciled,
      growthPipeline,
    },
    healthSummary: {
      totalClients: clientRows.length,
      onTrack: onTrackRows.length,
      needsAttention: attentionRows.length,
      offTrack: offTrackRows.length,
      atRisk: atRiskRows.length,
      insufficient: insufRows.length,
      onTrackMrr,
      needsAttentionMrr,
      offTrackMrr,
      atRiskMrr,
      insufficientMrr,
      interventionMrr: needsAttentionMrr + offTrackMrr + atRiskMrr,
    },
    deliverySummary: {
      totalVerified: clientRows.reduce((s, r) => s + r.verifiedUnits, 0),
      totalExpected: clientRows.reduce((s, r) => s + r.expectedUnits, 0),
      totalOverdue: clientRows.reduce((s, r) => s + r.overdueUnits, 0),
      highestClient: highest?.name || 'Unavailable',
      highestPct: highest?.deliveryPct ?? null,
      lowestClient: lowest?.name || 'Unavailable',
      lowestPct: lowest?.deliveryPct ?? null,
    },
    clients: clientRows,
    growthOpportunities: rawGrowthOpportunities,
    actions: actions.slice(0, 8),
  };

  const aiInsights = buildDeterministicFounderInsights(partialSnapshot);
  return {
    ...partialSnapshot,
    aiInsights,
    insights: aiInsights.executiveSummaryBullets,
  };
}

export function buildFounderClientCsv(data                )         {
  const esc = (v         ) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Client', 'Services', 'Account Manager', 'Monthly Retainer (INR)', 'Invoiced (INR)', 'Collected (INR)', 'Outstanding (INR)', 'Overdue (INR)', 'Unbilled (INR)', 'Delivery %', 'Overall Health', 'Next Action'].map(esc).join(','),
    ...data.clients.map((c) => [
      c.name,
      c.service,
      c.am,
      Math.round(c.retainer / 100),
      Math.round(c.invoiced / 100),
      Math.round(c.collected / 100),
      Math.round(c.outstanding / 100),
      Math.round(c.overdue / 100),
      Math.round(c.unbilled / 100),
      c.deliveryPct ?? 'N/A',
      c.healthLabel,
      c.nextAction,
    ].map(esc).join(',')),
  ];
  return lines.join('\r\n');
}


//# sourceURL=src\core\founderReportEngine.ts