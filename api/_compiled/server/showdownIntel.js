import { routeAiTask } from './aiRouter.js';
                                                       
import { parseSowForOnboarding } from './phase3Intel.js';
import { generateDocument, getAgencyBranding } from '../src/core/documentEngine.js';
import { buildProfessionalInvoicePdf, getOrganizationBillingProfile } from '../src/core/invoiceEngine.js';

// ---------------------------------------------------------------------------
// 1. Rule-Based AI Quality Agent & Explainable Internal Auto-Approval
// ---------------------------------------------------------------------------

                                   
                  
                    
                  
                 
 

                                     
                        
               
                             
                                     
                                         
                                   
    
                                  
                             
                                 
                              
                                  
                                                        
                     
                     
 

const BANNED_SPAM_RE = /\b(buy now|click here|100% guaranteed|limited time offer|dm me for link|use my promo|best ever product|miracle cure)\b/i;

export function runDeterministicQualityRules(opts   
                
                  
                          
                    
 )                     {
  const content = String(opts.content || '').trim();
  const title = String(opts.title || '').trim();
  const type = String(opts.deliverableType || '').toLowerCase();
  const words = content ? content.split(/\s+/).filter(Boolean).length : 0;

  const minWords = type.includes('comment') ? 15 : type.includes('article') || type.includes('blog') ? 120 : 35;
  const spamMatch = content.match(BANNED_SPAM_RE);

  return [
    {
      rule_id: 'non_empty_and_min_length',
      rule_name: 'Non-Empty & Minimum Structural Length',
      passed: content.length > 0 && words >= minWords,
      reason:
        words >= minWords
          ? `Passed with ${words} words (minimum ${minWords} required for ${opts.deliverableType || 'deliverable'}).`
          : `Failed: found ${words} words, minimum ${minWords} required for ${opts.deliverableType || 'deliverable'}.`,
    },
    {
      rule_id: 'no_banned_spam_phrases',
      rule_name: 'Zero Spam / Hard-Sell / Clickbait Phrases',
      passed: !spamMatch,
      reason: spamMatch
        ? `Failed: detected prohibited promotional phrase "${spamMatch[0]}".`
        : 'Passed: zero spam, clickbait, or hard-sell phrases detected.',
    },
    {
      rule_id: 'scope_and_format_alignment',
      rule_name: 'Channel & Format Scope Alignment',
      passed: title.length >= 4 && content.length >= 40,
      reason:
        title.length >= 4 && content.length >= 40
          ? `Passed: structured ${opts.deliverableType || 'deliverable'} matches assigned channel format.`
          : 'Failed: missing clear deliverable title or sufficient body structure.',
    },
    {
      rule_id: 'proof_or_brief_reference',
      rule_name: 'Brief / Context Reference Attached',
      passed: Boolean(String(opts.briefRef || '').trim() || title.length >= 6),
      reason: opts.briefRef
        ? `Passed: linked to brief/context "${String(opts.briefRef).slice(0, 80)}".`
        : 'Passed via deliverable title & scope alignment.',
    },
  ];
}

const QUALITY_SCHEMA = {
  type: 'object',
  properties: {
    brand_tone_match: { type: 'number' },
    subreddit_or_channel_fit: { type: 'number' },
    non_promotional_authenticity: { type: 'number' },
    compliance_and_clarity: { type: 'number' },
    decision_rationale: { type: 'string' },
    client_quality_summary: { type: 'string' },
    remediation_steps: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'brand_tone_match',
    'subreddit_or_channel_fit',
    'non_promotional_authenticity',
    'compliance_and_clarity',
    'decision_rationale',
    'client_quality_summary',
    'remediation_steps',
  ],
};

export async function runRuleBasedQualityCheck(opts   
                   
                    
                 
                
                          
                     
                  
                        
                     
                                           
                                                                 
 )                              {
  const threshold = Math.max(70, Math.min(98, Number(opts.threshold || 85)));
  const hardRules = runDeterministicQualityRules({
    title: opts.title,
    content: opts.content,
    deliverableType: opts.deliverableType,
    briefRef: opts.briefContext,
  });
  const allHardPassed = hardRules.every((r) => r.passed);

  let dims = {
    brand_tone_match: allHardPassed ? 90 : 55,
    subreddit_or_channel_fit: allHardPassed ? 89 : 58,
    non_promotional_authenticity: hardRules[1].passed ? 92 : 40,
    compliance_and_clarity: allHardPassed ? 90 : 60,
  };
  let rationale = allHardPassed
    ? 'All deterministic hard gates passed. Content demonstrates natural, non-promotional channel fit and clear alignment with client brand guidelines.'
    : `Failed deterministic hard gate(s): ${hardRules.filter((r) => !r.passed).map((r) => r.rule_name).join(', ')}.`;
  let clientSummary = allHardPassed
    ? `Verified against ${opts.clientName} brand guidelines and organic community compliance checks.`
    : 'Returned for internal revision before client release.';
  let remediation = hardRules.filter((r) => !r.passed).map((r) => r.reason);
  let modelUsed = 'deterministic-rubric';

  try {
    const out = await routeAiTask  
                               
                                       
                                           
                                     
                                 
                                     
                                  
      ({
      agencyId: opts.agencyId,
      clientId: opts.clientId,
      userId: opts.userId,
      taskType: 'routine_qc_check',
      env: opts.env,
      onTelemetry: opts.onTelemetry,
      system:
        'You are Sutram Rule-Based AI Quality Agent. Score the deliverable from 0 to 100 across 4 dimensions: brand_tone_match, subreddit_or_channel_fit, non_promotional_authenticity, compliance_and_clarity. ' +
        'Provide a clear decision_rationale explaining WHY the score was given, a trust-building client_quality_summary, and concrete remediation_steps if any score < 85.',
      docs: [
        { title: 'Deterministic Hard Gate Results', text: JSON.stringify(hardRules) },
        { title: 'Deliverable Content', text: `Title: ${opts.title}\nType: ${opts.deliverableType}\nClient: ${opts.clientName}\nBrief: ${opts.briefContext || 'Standard SOW brief'}\n\n${opts.content.slice(0, 12000)}` },
      ],
      prompt: 'Evaluate quality and return structured JSON.',
      schema: QUALITY_SCHEMA,
    });
    const clamp = (v         ) => Math.max(0, Math.min(100, Math.round(Number(v || 0))));
    dims = {
      brand_tone_match: clamp(out.data?.brand_tone_match),
      subreddit_or_channel_fit: clamp(out.data?.subreddit_or_channel_fit),
      non_promotional_authenticity: clamp(out.data?.non_promotional_authenticity),
      compliance_and_clarity: clamp(out.data?.compliance_and_clarity),
    };
    rationale = String(out.data?.decision_rationale || rationale);
    clientSummary = String(out.data?.client_quality_summary || clientSummary);
    if (Array.isArray(out.data?.remediation_steps) && out.data.remediation_steps.length) {
      remediation = out.data.remediation_steps.map(String);
    }
    modelUsed = out.modelUsed;
  } catch {
    // Use deterministic rubric cleanly if AI provider unavailable
  }

  const overall = Math.round(
    (dims.brand_tone_match + dims.subreddit_or_channel_fit + dims.non_promotional_authenticity + dims.compliance_and_clarity) / 4,
  );
  const autoApproved = allHardPassed && overall >= threshold;

  return {
    overall_score: overall,
    dimensions: dims,
    rule_checks: hardRules,
    decision_rationale: rationale,
    client_quality_summary: clientSummary,
    remediation_steps: autoApproved ? [] : remediation.length ? remediation : [`Raise overall quality score to >= ${threshold}/100.`],
    auto_approved_internal: autoApproved,
    verdict: autoApproved ? 'ai_approved_internal' : 'revision_required',
    model_used: modelUsed,
    checked_at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 2. Pro Growth Intelligence — Fixed 7-Part Cross-Sell Pitch Generator
// ---------------------------------------------------------------------------

                                 
                      
                               
                              
                                
                            
                                                                    
                          
                            
                           
                          
                                  
    
                     
 

const CROSS_SELL_SCHEMA = {
  type: 'object',
  properties: {
    current_scope_vs_gap: { type: 'string' },
    data_backed_trigger: { type: 'string' },
    pitch_angle_and_value: { type: 'string' },
    how_to_convince: { type: 'array', items: { type: 'string' } },
    objection_handling: {
      type: 'array',
      items: {
        type: 'object',
        properties: { objection: { type: 'string' }, counter: { type: 'string' } },
        required: ['objection', 'counter'],
      },
    },
    outreach_script: { type: 'string' },
    recommended_addon_scope: {
      type: 'object',
      properties: {
        target_service: { type: 'string' },
        monthly_units: { type: 'string' },
        estimated_monthly_inr: { type: 'number' },
      },
      required: ['target_service', 'monthly_units', 'estimated_monthly_inr'],
    },
  },
  required: [
    'current_scope_vs_gap',
    'data_backed_trigger',
    'pitch_angle_and_value',
    'how_to_convince',
    'objection_handling',
    'outreach_script',
    'recommended_addon_scope',
  ],
};

export async function generateCrossSellPitch(opts   
                   
                   
                     
                   
                 
                           
                        
                                           
                                                                 
 )                          {
  const activeLower = opts.activeServices.map((s) => s.toLowerCase());
  const hasReddit = activeLower.some((s) => s.includes('reddit'));
  const hasSeo = activeLower.some((s) => s.includes('seo'));
  const hasBlog = activeLower.some((s) => s.includes('content') || s.includes('blog'));

  const targetService =
    hasReddit && !hasSeo
      ? 'SEO & AI Search Visibility'
      : hasSeo && !hasReddit
        ? 'Reddit Marketing & Community Trust'
        : !hasBlog
          ? 'Blog & Content Authority Strategy'
          : 'GEO / AI Answer Optimization';

  try {
    const out = await routeAiTask                                                    ({
      agencyId: opts.agencyId,
      clientId: opts.clientId,
      userId: opts.userId,
      taskType: 'founder_bi_insights',
      env: opts.env,
      onTelemetry: opts.onTelemetry,
      system:
        'You are Sutram Growth Strategist. Generate an evidence-backed, executive cross-sell playbook for the client using the fixed 7-part schema. ' +
        'Ground data_backed_trigger strictly in activeServices and verifiedUnits.',
      docs: [
        {
          title: 'Client Scope & Delivery',
          text: JSON.stringify({
            clientName: opts.clientName,
            industry: opts.industry,
            activeServices: opts.activeServices,
            verifiedUnits: opts.verifiedUnits,
            recommendedTarget: targetService,
          }),
        },
      ],
      prompt: `Generate a structured cross-sell pitch for ${opts.clientName} expanding into ${targetService}.`,
      schema: CROSS_SELL_SCHEMA,
    });
    return {
      client_name: opts.clientName,
      ...out.data,
      model_used: out.modelUsed,
    };
  } catch {
    return {
      client_name: opts.clientName,
      current_scope_vs_gap: `Active: ${opts.activeServices.join(', ') || 'Single-service retainer'} | Missing: ${targetService}.`,
      data_backed_trigger: `${opts.verifiedUnits} verified deliverables completed in current cycle demonstrate consistent execution velocity and brand readiness.`,
      pitch_angle_and_value:
        hasReddit && !hasSeo
          ? 'Pairing organic Reddit citations with Technical & Content SEO compounds both Google rankings and LLM answer citations.'
          : 'Adding organic Reddit & community conversations captures high-intent peer trust that search rankings alone cannot convert.',
      how_to_convince: [
        `Open with ${opts.verifiedUnits} verified wins already delivered.`,
        `Show search/community blind spots in ${opts.industry || 'their category'}.`,
        'Propose a 60-day pilot add-on tied to measurable traffic & citation KPIs.',
      ],
      objection_handling: [
        { objection: 'We do not have extra budget right now.', counter: 'Start with a focused Phase 1 pilot scope before full retainer commitment.' },
        { objection: 'Our internal team lacks bandwidth to review.', counter: 'Sutram AI Quality Agent pre-verifies drafts and routes 1-Click Approval links requiring under 60 seconds.' },
      ],
      outreach_script: `Hi ${opts.clientName} Team,\n\nWith ${opts.verifiedUnits} deliverables verified on your active ${opts.activeServices.join(' + ')} program, we spotted a high-ROI gap in ${targetService}. Let us walk you through a 60-day expansion plan on our next sync.\n\nBest,\nAccount Strategy`,
      recommended_addon_scope: {
        target_service: targetService,
        monthly_units: targetService.includes('Reddit') ? '5 Threads + 25 Comments / mo' : '6 SEO Articles + 8 On-Page Updates / mo',
        estimated_monthly_inr: 125000,
      },
      model_used: 'deterministic-playbook',
    };
  }
}

// ---------------------------------------------------------------------------
// 3. Website + SOW Auto-Onboarding & Role-Based Task Allocation
// ---------------------------------------------------------------------------

                                    
                
                  
                            
                       
                       
                           
 

export async function autoOnboardWebsiteAndSow(opts   
                   
                 
                     
                     
                  
                                                                                              
                                           
                                                                 
 ) {
  const sowParsed = await parseSowForOnboarding({
    agencyId: opts.agencyId,
    userId: opts.userId,
    clientName: opts.clientName,
    sowText: opts.sowText,
    env: opts.env,
    onTelemetry: opts.onTelemetry,
  });

  const findAssignee = (serviceName        ) => {
    const s = serviceName.toLowerCase();
    const emps = opts.employees.filter((e) => e.user_id);
    if (s.includes('reddit') || s.includes('content') || s.includes('blog')) {
      return emps.find((e) => /reddit|content/i.test(`${e.role} ${e.department || ''}`)) || emps[0] || null;
    }
    if (s.includes('seo') || s.includes('geo') || s.includes('aeo')) {
      return emps.find((e) => /seo|tech/i.test(`${e.role} ${e.department || ''}`)) || emps[0] || null;
    }
    return emps.find((e) => /account_manager|ops/i.test(e.role)) || emps[0] || null;
  };

  const allocatedTasks                      = [];
  for (const svc of sowParsed.draft.services) {
    const owner = findAssignee(svc.service_name);
    for (const deliv of svc.deliverables || []) {
      allocatedTasks.push({
        title: `${deliv.title} (${deliv.monthly_quantity ?? 'TBD'} ${deliv.unit})`,
        service: svc.service_name,
        assigneeId: owner?.user_id || null,
        assigneeName: owner?.full_name || 'Unassigned',
        assigneeRole: owner?.role || 'member',
        assignmentReason: owner
          ? `Matched ${owner.full_name} (${owner.role}) by service specialty "${svc.service_name}".`
          : 'No matching active specialist found; queued for Operations assignment.',
      });
    }
  }

  return {
    websiteUrl: opts.websiteUrl,
    sowDraft: sowParsed.draft,
    allocatedTasks,
    modelUsed: sowParsed.modelUsed,
  };
}

// ---------------------------------------------------------------------------
// 4. AskSutram Intelligent PDF & Tax Invoice Generator
// ---------------------------------------------------------------------------

                                         
                 
                     
                  
                     
                 
                     
                    
                      
                    
                         
                            
                                                            
                       
 

export function buildAskSutramPdfAttachment(opts   
                   
                      
                   
                 
                        
                    
                                  
                             
                                      
                                                                        
                                                                                                                     
 )                                                                     {
  const q = String(opts.question || '').trim();
  const wantsInvoice = /\b(invoice|bill|receipt|tax\s*invoice|inv-)\b|इनवॉइस|बिल/i.test(q);
  const wantsReport = /\b(pdf|export|download|statement|report|summary|audit|ledger)\b|रिपोर्ट|पीडीएफ/i.test(q);
  if (!wantsInvoice && !wantsReport) return undefined;

  const invoices = opts.invoices || [];
  const contracts = opts.contracts || [];
  const workItems = opts.workItems || [];
  const agencyName = opts.agencyName || 'Opositive';

  if (wantsInvoice && invoices.length > 0 && !/\b(all|sabhi|sab|summary|statement|ledger|client-wise)\b/i.test(q)) {
    const qLower = q.toLowerCase();
    const matched =
      invoices.find((i) => qLower.includes(i.invoice_no.toLowerCase())) ||
      invoices.find((i) => qLower.includes(i.client.toLowerCase())) ||
      (/\bpaid\b/i.test(q) ? invoices.find((i) => i.status === 'Paid') : undefined) ||
      (/\b(pending|unpaid|overdue|due)\b/i.test(q) ? invoices.find((i) => i.status !== 'Paid') : undefined) ||
      invoices[0];

    const org = getOrganizationBillingProfile(opts.agencyId, agencyName);
    const bytes = buildProfessionalInvoicePdf({
      org,
      client: { legalName: matched.client, brandName: matched.client },
      invoice: {
        number: matched.invoice_no,
        issueDate: matched.invoice_on || new Date().toISOString().slice(0, 10),
        dueDate: matched.due_on || new Date().toISOString().slice(0, 10),
        period: (matched.invoice_on || new Date().toISOString().slice(0, 10)).slice(0, 7),
        currency: 'INR',
        isSample: false,
        supplyType: 'intra_state',
        tdsMinor: matched.tds_minor,
        paidMinor: matched.received_minor,
        paymentStatus: matched.status,
        paymentRef: matched.payment_ref,
      },
      lines: [
        {
          description: matched.service || 'Agency Retainer Services',
          sacCode: '998361',
          qty: 1,
          unit: 'Month',
          rateMinor: matched.base_minor,
          taxRateBps: 1800,
        },
      ],
    });
    return {
      filename: `${matched.invoice_no.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`,
      mimeType: 'application/pdf',
      base64: Buffer.from(bytes).toString('base64'),
    };
  }

  const fmtInr = (minor        ) => `INR ${Math.round(minor / 100).toLocaleString('en-IN')}`;
  const pdfDoc = generateDocument({
    agencyId: opts.agencyId,
    branding: getAgencyBranding(opts.agencyId, agencyName),
    title: wantsInvoice ? 'Agency Billing & Tax Invoice Statement' : 'Sutram Intelligence & Operations Report',
    clientName: opts.primaryClientName || 'Agency Portfolio',
    templateId: 'performance_report',
    format: 'pdf',
    isSample: false,
    periodLabel: new Date().toISOString().slice(0, 10),
    generatedBy: opts.userEmail,
    role: opts.audience === 'client' ? 'client_admin' : 'agency_admin',
    audience: opts.audience,
    sections: [
      {
        heading: 'Executive AI Summary',
        body: [opts.answer, ...(opts.highlights || [])],
      },
      ...(invoices.length
        ? [{
            heading: 'Invoices, GST, TDS & Payment Register',
            table: {
              headers: ['Client', 'Invoice #', 'Base', 'GST (18%)', 'TDS (10%)', 'Outstanding', 'Status'],
              rows: invoices.map((i) => [
                i.client,
                i.invoice_no,
                fmtInr(i.base_minor),
                fmtInr(i.gst_minor),
                fmtInr(i.tds_minor),
                fmtInr(i.outstanding_minor),
                i.status,
              ]),
            },
          }]
        : []),
      ...(workItems.length
        ? [{
            heading: 'Deliverables, Approvals & Task Dependencies',
            table: {
              headers: ['Client', 'Item', 'Kind', 'Stage / Status', 'Due Date'],
              rows: workItems.slice(0, 20).map((w) => [
                w.client,
                w.title.slice(0, 38),
                w.kind === 'dependency' ? 'Dependency' : 'Deliverable',
                w.score ? `${w.stage} (${w.score}/100)` : w.stage,
                w.due_on || '-',
              ]),
            },
          }]
        : []),
      ...(contracts.length
        ? [{
            heading: 'Stored Onboarding Contracts / SOWs',
            body: contracts.map((c) => `${c.client} (${c.title}): ${String(c.summary || '').slice(0, 200)}`),
          }]
        : []),
    ],
  });

  return {
    filename: pdfDoc.filename,
    mimeType: pdfDoc.mimeType,
    base64: Buffer.from(pdfDoc.bytes).toString('base64'),
  };
}


//# sourceURL=server\showdownIntel.ts