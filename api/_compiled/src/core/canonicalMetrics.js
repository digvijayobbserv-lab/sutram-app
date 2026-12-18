// Canonical Single Source of Truth for Sutram operational, delivery, health, and financial metrics.
// Pure TypeScript (no DOM, no storage) so every workspace and server report computes identical facts.

                                      

                                         
                   
                      
                     
                     
                       
 

export const CANONICAL_HEALTH_WEIGHTS                         = {
  delivery: 35,
  performance: 25,
  engagement: 15,
  commercial: 15,
  dependencies: 10,
};

                                        
                                                                                    
                                           
                     
 

                                       
                       
                                                                                        
                                           
                      
                        
                    
 

                                           
                    
                         
                   
                         
                     
                 
                     
                  
                  
                          
                           
                                        
 

                                          
                   
                   
                       
                               
                            
                           
                             
                           
                             
                             
                            
                              
                               
                           
                           
                       
                        
 

export function resolveContractRetainerMinor(
  contract             ,
  schedules        = [],
  viewFee          ,
)         {
  const terms = contract?.terms || {};
  const fromMinor = Number(terms.retainer_minor ?? 0);
  if (Number.isFinite(fromMinor) && fromMinor > 0) return Math.round(fromMinor);

  const fromInr = Number(terms.monthly_retainer_inr ?? 0);
  if (Number.isFinite(fromInr) && fromInr > 0) return Math.round(fromInr * 100);

  const fromView = Number(viewFee ?? 0);
  if (Number.isFinite(fromView) && fromView > 0) return Math.round(fromView);

  if (schedules.length) {
    const latest = schedules[schedules.length - 1];
    const fromSched = Number(latest?.base_minor ?? latest?.amount_minor ?? 0);
    if (Number.isFinite(fromSched) && fromSched > 0) return Math.round(fromSched);
  }
  return 0;
}

export function resolvePurchasedServices(
  projects        = [],
  contracts        = [],
  viewPurchased           = [],
)           {
  const out = new Set        ();
  for (const s of viewPurchased) {
    const clean = String(s || '').trim();
    if (clean) out.add(clean);
  }
  for (const c of contracts) {
    const svc = String(c?.terms?.service || '').trim();
    if (svc) out.add(svc);
  }
  for (const p of projects) {
    const svc = String(p?.service || p?.category || p?.name || p?.title || '').trim();
    if (svc) out.add(svc);
  }
  return [...out];
}

export function isTaskVerified(t     )          {
  const st = String(t?.state || t?.status || '').toLowerCase();
  return ['approved', 'verified', 'done', 'completed', 'delivered'].includes(st);
}

export function isTaskAwaitingQc(t     )          {
  const st = String(t?.state || t?.status || '').toLowerCase();
  const stage = String(t?.details?.workflow_stage || '').toLowerCase();
  return st === 'complete' && !stage.includes('awaiting client');
}

export function isTaskAwaitingClientApproval(t     )          {
  const stage = String(t?.details?.workflow_stage || '').toLowerCase();
  return stage.includes('awaiting client');
}

export function isTaskRework(t     )          {
  const st = String(t?.state || t?.status || '').toLowerCase();
  return st === 'rework' || st === 'revision';
}

export function isTaskBlocked(t     )          {
  const st = String(t?.state || t?.status || '').toLowerCase();
  return t?.ready === false || ['blocked', 'waiting_client'].includes(st);
}

export function computeCanonicalDelivery(
  workRows       ,
  deliveryRows        = [],
  today         = new Date().toISOString().slice(0, 10),
)                           {
  const tasks = workRows.filter((w) => !w.kind || w.kind === 'task');
  const openDeps = workRows.filter((w) => w.kind === 'dependency' && !isTaskVerified(w));

  const dueOf = (r     ) => String(r.due_on || r.due || r.due_date || '').slice(0, 10);

  if (tasks.length > 0) {
    const committed = tasks.length;
    const dueTasks = tasks.filter((t) => !dueOf(t) || dueOf(t) <= today);
    const expectedToDate = dueTasks.length;
    const verified = tasks.filter(isTaskVerified).length;
    const verifiedToDate = dueTasks.filter(isTaskVerified).length;
    const awaitingQc = tasks.filter((t) => t.state === 'complete').length;
    const rework = tasks.filter(isTaskRework).length;
    const blockedTasks = tasks.filter((t) => t.state === 'open' && isTaskBlocked(t)).length;
    const inProgress = tasks.filter((t) => t.state === 'open' && !isTaskBlocked(t)).length;
    const overdue = tasks.filter((t) => !isTaskVerified(t) && Boolean(dueOf(t)) && dueOf(t) < today).length;
    const clientApprovals = Math.max(
      tasks.filter(isTaskAwaitingClientApproval).length,
      deliveryRows.filter((d) => d.verified && !d.accepted).length,
    );

    return {
      committed,
      expectedToDate,
      verified,
      verifiedToDate,
      awaitingQc,
      rework,
      inProgress,
      blocked: blockedTasks + openDeps.length,
      overdue,
      clientApprovals,
      openDependencies: openDeps.length,
      deliveryHealth: classifyCanonicalDeliveryHealth(verifiedToDate, expectedToDate),
    };
  }

  // Fallback to deliveryRows when only delivery summaries exist
  const committed = deliveryRows.reduce((s, d) => s + Number(d.quantity || 1), 0);
  const dueDeliv = deliveryRows.filter((d) => !dueOf(d) || dueOf(d) <= today);
  const expectedToDate = dueDeliv.reduce((s, d) => s + Number(d.quantity || 1), 0);
  const verified = deliveryRows.filter((d) => Boolean(d.verified)).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const verifiedToDate = dueDeliv.filter((d) => Boolean(d.verified)).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const overdue = deliveryRows.filter((d) => !d.verified && Boolean(dueOf(d)) && dueOf(d) < today).reduce((s, d) => s + Number(d.quantity || 1), 0);
  const clientApprovals = deliveryRows.filter((d) => d.verified && !d.accepted).length;

  return {
    committed,
    expectedToDate,
    verified,
    verifiedToDate,
    awaitingQc: 0,
    rework: 0,
    inProgress: Math.max(0, committed - verified),
    blocked: openDeps.length,
    overdue,
    clientApprovals,
    openDependencies: openDeps.length,
    deliveryHealth: classifyCanonicalDeliveryHealth(verifiedToDate, expectedToDate),
  };
}

export function classifyCanonicalDeliveryHealth(verified        , expected        )                        {
  if (expected <= 0) return { label: 'Not Yet Due', tone: 'gray', pct: null };
  const pct = Math.round((verified / expected) * 100);
  if (pct >= 100) return { label: 'On Schedule', tone: 'green', pct };
  if (pct >= 80) return { label: 'On Track', tone: 'green', pct };
  if (pct >= 50) return { label: 'Needs Attention', tone: 'amber', pct };
  return { label: 'At Risk', tone: 'red', pct };
}

export function computeCanonicalClientHealth(opts   
                                     
                        
                       
                             
                               
                                   
                            
                                
                                   
 )                       {
  const w = opts.weights || CANONICAL_HEALTH_WEIGHTS;
  const { delivery, retainerMinor, overdueMinor, invoicedGrossMinor } = opts;
  const missingData           = [];
  const drivers           = [];

  if (delivery.committed === 0 && retainerMinor === 0) {
    return {
      score: null,
      label: 'Insufficient Data',
      tone: 'gray',
      coveragePct: 0,
      missingData: ['Active scope & deliverables', 'Commercial retainer schedule'],
      drivers: ['Awaiting scope and billing configuration'],
    };
  }

  let availableWeight = 0;
  let weightedSum = 0;

  // 1. Scope delivery & timelines (35%)
  if (delivery.deliveryHealth.pct !== null) {
    const delScore = Math.max(0, Math.min(100, delivery.deliveryHealth.pct - delivery.overdue * 8));
    weightedSum += delScore * w.delivery;
    availableWeight += w.delivery;
    if (delivery.overdue > 0) drivers.push(`${delivery.overdue} overdue deliverable(s)`);
    if (delivery.rework > 0) drivers.push(`${delivery.rework} item(s) in revision loop`);
  } else {
    missingData.push('Due deliverables in current period');
  }

  // 2. Brand performance & growth (25%)
  if (opts.hasPerformanceData && opts.performanceScore != null) {
    weightedSum += Math.max(0, Math.min(100, opts.performanceScore)) * w.performance;
    availableWeight += w.performance;
  } else {
    missingData.push('GA4 / GSC brand performance sync');
  }

  // 3. Client feedback & relationship (15%)
  if (opts.hasFeedbackData && opts.feedbackScore != null) {
    weightedSum += Math.max(0, Math.min(100, opts.feedbackScore)) * w.engagement;
    availableWeight += w.engagement;
  } else {
    missingData.push('Client CSAT / meeting feedback');
  }

  // 4. Billing & collections (15%)
  if (invoicedGrossMinor > 0 || retainerMinor > 0) {
    const overdueRatio = invoicedGrossMinor > 0 ? overdueMinor / invoicedGrossMinor : 0;
    const comScore = overdueMinor > 0 ? Math.max(25, Math.round(90 - overdueRatio * 65)) : 95;
    weightedSum += comScore * w.commercial;
    availableWeight += w.commercial;
    if (overdueMinor > 0) drivers.push('Overdue invoice balance');
  } else {
    missingData.push('Billing & invoice records');
  }

  // 5. Dependencies & approvals (10%)
  const depPenalty = delivery.openDependencies * 18 + delivery.clientApprovals * 5;
  const depScore = Math.max(25, 100 - depPenalty);
  weightedSum += depScore * w.dependencies;
  availableWeight += w.dependencies;
  if (delivery.openDependencies > 0) drivers.push(`${delivery.openDependencies} open client dependency(ies)`);

  const score = availableWeight > 0 ? Math.round(weightedSum / availableWeight) : null;
  const totalWeight = w.delivery + w.performance + w.engagement + w.commercial + w.dependencies;
  const coveragePct = totalWeight > 0 ? Math.round((availableWeight / totalWeight) * 100) : 0;

  if (score === null) {
    return { score: null, label: 'Insufficient Data', tone: 'gray', coveragePct, missingData, drivers };
  }
  const label                                =
    score >= 80 ? 'On Track' : score >= 65 ? 'Needs Attention' : score >= 50 ? 'Off Track' : 'At Risk';
  const tone                               =
    label === 'On Track' ? 'green' : label === 'At Risk' ? 'red' : 'amber';

  return {
    score,
    label,
    tone,
    coveragePct,
    missingData,
    drivers: drivers.length ? drivers : ['Progressing within agreed SLA'],
  };
}

export function computeCanonicalFinance(opts   
                    
                    
                   
                   
                   
                      
                 
 )                          {
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const contracts = opts.contracts || [];
  const schedules = opts.schedules || [];
  const invoices = (opts.invoices || []).filter((i) => i.state !== 'draft');
  const payments = opts.payments || [];
  const balances = opts.balances || [];

  const currency = balances[0]?.currency || invoices[0]?.currency || schedules[0]?.currency || 'INR';

  // MRR from active contracts, falling back to schedules or view fees
  const projectMap = new Map                ();
  for (const c of contracts) {
    const pid = String(c.project_id || '');
    const m = resolveContractRetainerMinor(c, schedules.filter((s) => s.project_id === pid));
    if (pid && m > 0) projectMap.set(pid, m);
  }
  for (const s of schedules) {
    const pid = String(s.project_id || '');
    if (pid && !projectMap.has(pid)) {
      const m = Number(s.base_minor ?? s.amount_minor ?? 0);
      if (m > 0) projectMap.set(pid, m);
    }
  }
  let mrrMinor = [...projectMap.values()].reduce((a, b) => a + b, 0);
  if (mrrMinor === 0 && opts.viewFees?.length) {
    mrrMinor = opts.viewFees.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  }

  const oneTimeMinor = schedules
    .filter((s) => s.phase === 'setup' || s.phase === 'one_time')
    .reduce((a, s) => a + Number(s.base_minor ?? 0), 0);

  const expectedBillingMinor =
    schedules.reduce((a, s) => a + Number(s.base_minor ?? s.amount_minor ?? 0), 0) || mrrMinor;

  const balByInv = new Map(balances.map((b) => [b.id || b.invoice_id, b]));
  let invoicedBaseMinor = 0;
  let invoicedGstMinor = 0;
  let invoicedGrossMinor = 0;
  let expectedTdsMinor = 0;
  let collectedBaseMinor = 0;
  let collectedCashMinor = 0;
  let collectedTdsMinor = 0;
  let outstandingBaseMinor = 0;
  let outstandingMinor = 0;
  let overdueBaseMinor = 0;
  let overdueMinor = 0;

  for (const inv of invoices) {
    const base = Number(inv.base_minor || 0);
    const gst = Number(inv.gst_minor || 0);
    const gross = Number(inv.gross_minor || base + gst);
    const expTds = Number(inv.expected_tds_minor || 0);

    invoicedBaseMinor += base;
    invoicedGstMinor += gst;
    invoicedGrossMinor += gross;
    expectedTdsMinor += expTds;

    const bal = balByInv.get(inv.id);
    let recCash = 0;
    let recTds = 0;
    let out = gross;

    if (bal && bal.outstanding_minor != null) {
      recCash = Number(bal.received_minor || 0);
      recTds = Number(bal.withheld_minor ?? bal.tds_minor ?? 0);
      out = Math.max(0, Number(bal.outstanding_minor));
    } else {
      const invPays = payments.filter((p) => p.invoice_id === inv.id);
      recCash = invPays.reduce((a, p) => a + Number(p.cash_minor || 0), 0);
      recTds = invPays.reduce((a, p) => a + Number(p.tds_minor || 0), 0);
      out = Math.max(0, gross - (recCash + recTds));
    }

    const totalRec = recCash + recTds;
    const paidRatio = gross > 0 ? Math.min(1, totalRec / gross) : 0;
    const colBase = out === 0 ? base : Math.round(base * paidRatio);
    const outBase = Math.max(0, base - colBase);

    collectedBaseMinor += colBase;
    collectedCashMinor += recCash;
    collectedTdsMinor += recTds;
    outstandingBaseMinor += outBase;
    outstandingMinor += out;
    if (out > 0 && inv.due_on && String(inv.due_on).slice(0, 10) < today) {
      overdueBaseMinor += outBase;
      overdueMinor += out;
    }
  }

  return {
    currency,
    mrrMinor,
    oneTimeMinor,
    expectedBillingMinor,
    invoicedBaseMinor,
    invoicedGstMinor,
    invoicedGrossMinor,
    expectedTdsMinor,
    collectedBaseMinor,
    collectedCashMinor,
    collectedTdsMinor,
    collectedTotalMinor: collectedCashMinor + collectedTdsMinor,
    outstandingBaseMinor,
    outstandingMinor,
    overdueBaseMinor,
    overdueMinor,
    unbilledMinor: Math.max(0, expectedBillingMinor - invoicedBaseMinor),
  };
}


//# sourceURL=src\core\canonicalMetrics.ts