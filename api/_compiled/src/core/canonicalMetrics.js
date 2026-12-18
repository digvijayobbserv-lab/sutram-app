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
  const pFrom = opts.periodFrom ? String(opts.periodFrom).slice(0, 10) : '';
  const pTo = opts.periodTo ? String(opts.periodTo).slice(0, 10) : '';
  const hasPeriod = Boolean(pFrom && pTo);
  const asOf = pTo && pTo < today ? pTo : today;

  const contracts = opts.contracts || [];
  const allSchedules = opts.schedules || [];
  const periodSchedules = hasPeriod
    ? allSchedules.filter((s) => {
        const svcOn = String(s.service_on || '').slice(0, 10);
        return !svcOn || (svcOn >= pFrom && svcOn <= pTo);
      })
    : allSchedules;

  // Exclude Draft, Cancelled, and Void invoices permanently from raised/collected/outstanding/overdue
  const validInvoices = (opts.invoices || []).filter(
    (i) => !['draft', 'cancelled', 'void'].includes(String(i.state || '').toLowerCase()),
  );
  const allPayments = opts.payments || [];
  const balances = opts.balances || [];

  const currency = balances[0]?.currency || validInvoices[0]?.currency || allSchedules[0]?.currency || 'INR';

  // Active recurring MRR from non-expired contracts effective on/before asOf
  const projectMap = new Map                ();
  let newRetainerMinor = 0;
  for (const c of contracts) {
    const pid = String(c.project_id || '');
    const effOn = String(c.effective_on || '').slice(0, 10);
    const endsOn = String(c.ends_on || '').slice(0, 10);
    if (effOn && effOn > asOf) continue;
    if (endsOn && endsOn < (pFrom || today)) continue;
    const m = resolveContractRetainerMinor(c, allSchedules.filter((s) => s.project_id === pid));
    if (pid && m > 0 && !projectMap.has(pid)) {
      projectMap.set(pid, m);
      if (hasPeriod && effOn && effOn >= pFrom && effOn <= pTo) newRetainerMinor += m;
    }
  }
  for (const s of periodSchedules) {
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

  const oneTimeMinor = periodSchedules
    .filter((s) => s.phase === 'setup' || s.phase === 'one_time')
    .reduce((a, s) => a + Number(s.base_minor ?? 0), 0);

  const expectedBillingMinor = allSchedules.length > 0
    ? periodSchedules.reduce((a, s) => a + Number(s.base_minor ?? s.amount_minor ?? 0), 0)
    : mrrMinor;

  const balByInv = new Map(balances.map((b) => [b.id || b.invoice_id, b]));
  const invById = new Map(validInvoices.map((i) => [i.id, i]));

  let invoicedBaseMinor = 0;
  let invoicedGstMinor = 0;
  let invoicedGrossMinor = 0;
  let expectedTdsMinor = 0;
  let servicePeriodInvoicedBaseMinor = 0;
  let collectedBaseMinor = 0;
  let collectedCashMinor = 0;
  let collectedTdsMinor = 0;
  let creditNoteMinor = 0;
  let outstandingBaseMinor = 0;
  let outstandingMinor = 0;
  let overdueBaseMinor = 0;
  let overdueMinor = 0;

  // 1. Invoices Raised + Unbilled Revenue + Point-in-Time Open Receivables (Outstanding & Overdue)
  for (const inv of validInvoices) {
    const base = Number(inv.base_minor || 0);
    const gst = Number(inv.gst_minor || 0);
    const gross = Number(inv.gross_minor || base + gst);
    const expTds = Number(inv.expected_tds_minor || 0);
    const creditNote = Number(inv.credit_note_minor || 0);
    const adjustments = Number(inv.adjustment_minor || 0);
    creditNoteMinor += creditNote;

    const invOn = String(inv.invoice_on || inv.created_at || '').slice(0, 10);
    const svcOn = String(inv.service_on || invOn).slice(0, 10);
    const inPeriodIssue = !hasPeriod || !invOn || (invOn >= pFrom && invOn <= pTo);
    const inPeriodService = !hasPeriod || !svcOn || (svcOn >= pFrom && svcOn <= pTo);

    if (inPeriodIssue) {
      invoicedBaseMinor += base;
      invoicedGstMinor += gst;
      invoicedGrossMinor += gross;
      expectedTdsMinor += expTds;
    }
    if (inPeriodService) {
      servicePeriodInvoicedBaseMinor += base;
    }

    // Open receivable calculation across ALL valid issued invoices as of cutoff
    if (invOn && hasPeriod && invOn > asOf) continue;
    const bal = balByInv.get(inv.id);
    const invPaysToAsOf = allPayments.filter((p) => p.invoice_id === inv.id && (!hasPeriod || !p.paid_on || String(p.paid_on).slice(0, 10) <= asOf));
    let recCashAll = 0;
    let recTdsAll = 0;
    let out = gross;

    if (invPaysToAsOf.length > 0 || !bal || bal.outstanding_minor == null) {
      recCashAll = invPaysToAsOf.reduce((a, p) => a + Number(p.cash_minor || 0), 0);
      recTdsAll = invPaysToAsOf.reduce((a, p) => a + Number(p.tds_minor || 0), 0);
      // Fallback to bal only when payment rows are absent
      if (!invPaysToAsOf.length && bal && bal.outstanding_minor != null) {
        recCashAll = Number(bal.received_minor || 0);
        recTdsAll = Number(bal.withheld_minor ?? bal.tds_minor ?? 0);
        out = Math.max(0, Number(bal.outstanding_minor));
      } else {
        out = Math.max(0, gross - recCashAll - recTdsAll - creditNote - adjustments);
      }
    } else {
      recCashAll = Number(bal.received_minor || 0);
      recTdsAll = Number(bal.withheld_minor ?? bal.tds_minor ?? 0);
      out = Math.max(0, Number(bal.outstanding_minor));
    }

    const totalSettled = recCashAll + recTdsAll + creditNote + adjustments;
    const paidRatio = gross > 0 ? Math.min(1, totalSettled / gross) : 0;
    const settledBase = out === 0 ? base : Math.round(base * paidRatio);
    const outBase = Math.max(0, base - settledBase);

    outstandingBaseMinor += outBase;
    outstandingMinor += out;
    if (out > 0 && inv.due_on && String(inv.due_on).slice(0, 10) < today) {
      overdueBaseMinor += outBase;
      overdueMinor += out;
    }

    // Period collections fallback if payments array is omitted (balances-only caller)
    if (allPayments.length === 0 && inPeriodIssue) {
      collectedCashMinor += recCashAll;
      collectedTdsMinor += recTdsAll;
      collectedBaseMinor += settledBase;
    }
  }

  // 2. Collections strictly by payment receipt date within [periodFrom, periodTo]
  if (allPayments.length > 0) {
    const periodPays = hasPeriod
      ? allPayments.filter((p) => {
          const dt = String(p.paid_on || p.created_at || '').slice(0, 10);
          return dt >= pFrom && dt <= pTo;
        })
      : allPayments;
    for (const p of periodPays) {
      const inv = invById.get(p.invoice_id);
      if (!inv) continue; // Never count payments against draft/cancelled/voided invoices
      const cash = Number(p.cash_minor || 0);
      const tds = Number(p.tds_minor || 0);
      const invBase = Number(inv.base_minor || 0);
      const invGross = Number(inv.gross_minor || invBase + Number(inv.gst_minor || 0));
      const invExpTds = Number(inv.expected_tds_minor || 0);
      const settled = cash + tds;
      const netRatio = invGross > 0 ? Math.min(1, settled / invGross) : 1;
      const colBase = settled > 0 && invGross > 0 && Math.abs(settled - (invGross - invExpTds)) <= 100 && tds === 0
        ? invBase
        : invGross > 0
          ? Math.round(invBase * netRatio)
          : settled;
      collectedCashMinor += cash;
      collectedTdsMinor += tds;
      collectedBaseMinor += colBase;
    }
  }

  return {
    currency,
    mrrMinor,
    newRetainerMinor,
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
    creditNoteMinor,
    outstandingBaseMinor,
    outstandingMinor,
    overdueBaseMinor,
    overdueMinor,
    unbilledMinor: Math.max(0, expectedBillingMinor - servicePeriodInvoicedBaseMinor),
  };
}


//# sourceURL=src\core\canonicalMetrics.ts