import { routeAiTask } from './aiRouter.js';
                                                       
import { sendResendEmail, sendTeamsWebhook } from './integrations.js';
import {
  buildRoleDigestPayload,
  buildTeamsAdaptiveCard,
  defaultTeamsScheduleConfig,
  evaluateDueSchedules,
  getLocalZonedClock,
                         
                         
                            
                             
                       
                                
                           
} from '../src/core/teamsDigestEngine.js';
                                                                    

export async function sendTeamsAdaptiveCard(opts   
                     
                             
                         
 )                                        {
  const url = String(opts.webhookUrl || '').trim();
  if (!/^https:\/\/.+/i.test(url)) {
    throw new Error('Teams webhook must be a valid https:// URL.');
  }
  const doFetch = opts.fetcher || fetch;
  const cardBody = buildTeamsAdaptiveCard(opts.payload);
  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cardBody),
    signal: AbortSignal.timeout(10000),
  });
  if (res.ok) return { ok: true, status: res.status };

  // Some legacy Office 365 incoming webhooks reject AdaptiveCard attachments with 400; fall back gracefully to MessageCard.
  if (res.status === 400) {
    const legacyText =
      `${opts.payload.greeting} ${opts.payload.summaryText}\n\n` +
      opts.payload.facts.map((f) => `• **${f.title}**: ${f.value}`).join('\n') +
      (opts.payload.priorities.length
        ? '\n\n**Priority Actions:**\n' + opts.payload.priorities.map((p) => `• ${p.title}${p.dueOn ? ` (Due ${p.dueOn})` : ''}`).join('\n')
        : '') +
      (opts.payload.actions[0] ? `\n\n[${opts.payload.actions[0].label}](${opts.payload.actions[0].url})` : '');
    return sendTeamsWebhook({
      webhookUrl: url,
      title: opts.payload.title,
      text: legacyText,
      fetcher: doFetch,
    });
  }

  const errText = await res.text().catch(() => '');
  throw new Error(`Teams delivery failed (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
}

export async function maybeSynthesizeComplexSummary(opts   
                                    
                                                   
                                           
                                                               
 )                              {
  const overdueCount = opts.payloadData.tasks.filter((t) => t.dueOn && t.dueOn < opts.payloadData.todayIso && t.state !== 'approved').length;
  const blockedCount = opts.payloadData.tasks.filter((t) => Boolean(t.blockedReason)).length;

  // Optimization Rule: Only invoke AI for complex cross-client/dependency prioritization; NEVER for standard reminders!
  if ((overdueCount < 3 && blockedCount < 2) || opts.kind === 'daily') return undefined;
  if (!opts.env?.GEMINI_API_KEY && !opts.env?.ANTHROPIC_API_KEY) return undefined;

  try {
    const res = await routeAiTask                     ({
      taskType: 'quick_summary',
      agencyId: opts.payloadData.agencyId,
      userId: opts.payloadData.recipient.userId,
      env: opts.env,
      onTelemetry: opts.onTelemetry,
      system: 'Write a concise 1-sentence executive risk & priority insight referencing only the provided numbers and blockers.',
      docs: [
        {
          title: 'Digest Snapshot',
          text: JSON.stringify({
            role: opts.payloadData.recipient.role,
            overdueCount,
            blockedCount,
            atRiskClients: opts.payloadData.clients.filter((c) => /risk|attention/i.test(c.health)).map((c) => c.name),
          }),
        },
      ],
      prompt: 'Summarize top immediate action priority in 1 crisp sentence (max 160 chars).',
      schema: {
        type: 'object',
        properties: { summary: { type: 'string' } },
        required: ['summary'],
      },
    });
    return String(res.data?.summary || '').trim().slice(0, 180) || undefined;
  } catch {
    return undefined;
  }
}

export async function dispatchTeamsPayload(opts   
                             
                              
                                      
                                        
                            
                        
                  
                         
 )                                                                       {
  const { payload, config, recipient, existingLogs } = opts;

  if (!opts.force) {
    const dup = existingLogs.find(
      (l) => l.dedupeKey === payload.dedupeKey && (l.status === 'delivered' || l.status === 'suppressed'),
    );
    if (dup) {
      return { entry: dup, skippedDuplicate: true };
    }
  }

  const nowIso = new Date().toISOString();
  const baseEntry                        = {
    id: `tlog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    agencyId: payload.agencyId,
    recipientUserId: recipient.userId,
    recipientName: recipient.name,
    recipientRole: recipient.role,
    kind: payload.kind,
    eventType: payload.eventType,
    title: payload.title,
    deliveryChannel: 'suppressed',
    status: 'suppressed',
    attempts: 1,
    dedupeKey: payload.dedupeKey,
    createdAt: nowIso,
    lastAttemptAt: nowIso,
  };

  if (payload.suppressDelivery && !opts.force) {
    return { entry: baseEntry, skippedDuplicate: false };
  }

  // Strictly route confidential content to recipient's private webhook (or Resend email fallback),
  // NEVER to an unrestricted shared channel unless Admin explicitly allowed it!
  const privateUrl = String(recipient.privateWebhookUrl || '').trim();
  const sharedUrl = String(opts.sharedWebhookUrl || '').trim();

  if (/^https:\/\/.+/i.test(privateUrl)) {
    try {
      await sendTeamsAdaptiveCard({ webhookUrl: privateUrl, payload, fetcher: opts.fetcher });
      return {
        entry: { ...baseEntry, deliveryChannel: 'private_webhook', status: 'delivered' },
        skippedDuplicate: false,
      };
    } catch (e) {
      return {
        entry: {
          ...baseEntry,
          deliveryChannel: 'private_webhook',
          status: 'failed',
          nextRetryAt: new Date(Date.now() + 300_000).toISOString(),
          errorMessage: e instanceof Error ? e.message : 'Private webhook delivery failed',
          payloadSnapshot: payload,
        },
        skippedDuplicate: false,
      };
    }
  }

  if (payload.confidential && !config.allowConfidentialOnSharedChannel) {
    // Attempt authorized private email delivery if Resend is configured & allowed for this user
    if (recipient.allowEmailFallback && opts.resendApiKey && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email)) {
      try {
        const htmlBody =
          `<div style="font-family:Inter,Arial,sans-serif;max-width:600px">` +
          `<p style="color:#E60000;font-weight:700;margin:0 0 4px">SUTRAM · SMART DIGEST (PRIVATE DELIVERY)</p>` +
          `<h2 style="margin:0 0 8px">${payload.title}</h2>` +
          `<p>${payload.greeting} ${payload.summaryText}</p>` +
          `<ul>${payload.facts.map((f) => `<li><strong>${f.title}:</strong> ${f.value}</li>`).join('')}</ul>` +
          (payload.priorities.length ? `<p><strong>Priorities:</strong><br/>${payload.priorities.map((p) => `• ${p.title}${p.dueOn ? ` (Due ${p.dueOn})` : ''}`).join('<br/>')}</p>` : '') +
          `<p>${payload.actions.map((a) => `<a href="${a.url}" style="display:inline-block;padding:8px 14px;background:#E60000;color:#fff;text-decoration:none;border-radius:6px;margin-right:8px">${a.label}</a>`).join('')}</p>` +
          `</div>`;
        await sendResendEmail({
          apiKey: opts.resendApiKey,
          to: recipient.email,
          subject: payload.title,
          html: htmlBody,
          fetcher: opts.fetcher,
        });
        return {
          entry: { ...baseEntry, deliveryChannel: 'resend_email_fallback', status: 'delivered' },
          skippedDuplicate: false,
        };
      } catch (e) {
        return {
          entry: {
            ...baseEntry,
            deliveryChannel: 'resend_email_fallback',
            status: 'failed',
            nextRetryAt: new Date(Date.now() + 300_000).toISOString(),
            errorMessage: e instanceof Error ? e.message : 'Private email fallback failed',
            payloadSnapshot: payload,
          },
          skippedDuplicate: false,
        };
      }
    }

    return {
      entry: {
        ...baseEntry,
        deliveryChannel: 'blocked_confidential',
        status: 'blocked_confidential',
        errorMessage:
          'Confidential financial/client details withheld from shared channel. Configure a private Teams webhook for this recipient or enable Resend private email delivery.',
      },
      skippedDuplicate: false,
    };
  }

  if (!/^https:\/\/.+/i.test(sharedUrl)) {
    return {
      entry: {
        ...baseEntry,
        deliveryChannel: 'shared_webhook',
        status: 'failed',
        nextRetryAt: new Date(Date.now() + 300_000).toISOString(),
        errorMessage: 'TEAMS_WEBHOOK_URL is not configured.',
        payloadSnapshot: payload,
      },
      skippedDuplicate: false,
    };
  }

  try {
    await sendTeamsAdaptiveCard({ webhookUrl: sharedUrl, payload, fetcher: opts.fetcher });
    return {
      entry: { ...baseEntry, deliveryChannel: 'shared_webhook', status: 'delivered' },
      skippedDuplicate: false,
    };
  } catch (e) {
    return {
      entry: {
        ...baseEntry,
        deliveryChannel: 'shared_webhook',
        status: 'failed',
        nextRetryAt: new Date(Date.now() + 300_000).toISOString(),
        errorMessage: e instanceof Error ? e.message : 'Shared Teams webhook failed',
        payloadSnapshot: payload,
      },
      skippedDuplicate: false,
    };
  }
}

export function normalizeRecipientRole(rawRole         , department         )                   {
  const r = String(rawRole || '').toLowerCase();
  const d = String(department || '').toLowerCase();
  if (r === 'super_admin' || r === 'agency_admin') return 'agency_admin';
  if (r === 'account_manager' || d.includes('client servicing')) return 'account_manager';
  if (r.startsWith('ops') || r.startsWith('operations') || d.includes('operation')) return 'operations';
  if (r.startsWith('finance') || d.includes('finance')) return 'finance';
  if (r.startsWith('content') || d.includes('content')) return 'content';
  if (r.startsWith('client')) return 'client';
  return 'execution';
}

export function buildRecipientScopedData(opts   
                   
                     
                     
                                      
            
                   
                 
                  
                   
                   
                  
                  
                  
                                                                                                                         
 )                       {
  const clock = getLocalZonedClock(opts.now, opts.timeZone);
  const todayIso = clock.dateIso;

  // Week Monday..Sunday window
  const d = new Date(Date.UTC(clock.year, clock.month - 1, clock.day));
  const dayOfWeek = d.getUTCDay() || 7;
  const mon = new Date(d.getTime() - (dayOfWeek - 1) * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  const weekStartIso = mon.toISOString().slice(0, 10);
  const weekEndIso = sun.toISOString().slice(0, 10);
  const prevMonthDate = new Date(Date.UTC(clock.year, clock.month - 2, 1));
  const previousMonthLabel = prevMonthDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const nextMonthLabel = new Date(Date.UTC(clock.year, clock.month - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

  const projById = new Map((opts.projects || []).map((p     ) => [p.id, p]));
  const clientById = new Map((opts.clients || []).map((c     ) => [c.id, c]));
  const balByInv = new Map((opts.balances || []).map((b     ) => [b.invoice_id || b.id, b]));

  const clientRows = (opts.clients || []).map((c     ) => {
    const cProjs = (opts.projects || []).filter((p     ) => p.client_id === c.id && p.status === 'active');
    const pids = new Set(cProjs.map((p     ) => p.id));
    const cTasks = (opts.workRows || []).filter((w     ) => pids.has(w.project_id) && w.kind === 'task');
    const expectedCount = cTasks.filter((t     ) => !t.due_on || t.due_on <= todayIso).length;
    const verifiedCount = cTasks.filter((t     ) => t.state === 'approved' || t.details?.workflow_stage === 'Verified Completion').length;
    const pendingCount = cTasks.length - verifiedCount;
    const missingEvidenceCount = cTasks.filter((t     ) => t.state !== 'approved' && !t.details?.evidence?.publication_url && !t.details?.evidence?.submission_title).length;
    const pendingQcCount = cTasks.filter((t     ) => ['awaiting_qc', 'complete', 'awaiting_final_qc'].includes(String(t.details?.stage || t.state))).length;
    const pendingApprovalsCount = cTasks.filter((t     ) => ['awaiting_am_approval', 'awaiting_client_approval', 'awaiting_final_am_release'].includes(String(t.details?.stage || ''))).length;
    const ratio = expectedCount ? verifiedCount / expectedCount : 1;
    const overdueClient = cTasks.filter((t     ) => t.state !== 'approved' && t.due_on && t.due_on < todayIso).length;
    const health = overdueClient >= 5 || ratio < 0.4 ? 'At Risk' : overdueClient > 0 || ratio < 0.75 ? 'Needs Attention' : 'On Track';
    const cCons = (opts.contracts || []).filter((ct     ) => pids.has(ct.project_id));
    const retainerInr = cCons.reduce((s        , ct     ) => s + Number(ct.terms?.monthly_retainer_inr || 0), 0);

    return {
      id: c.id,
      name: c.name,
      health,
      retainerInr,
      expectedCount,
      verifiedCount,
      pendingCount,
      missingEvidenceCount,
      pendingQcCount,
      pendingApprovalsCount,
    };
  });

  const tasks = (opts.workRows || [])
    .filter((w     ) => w.kind === 'task')
    .map((w     ) => {
      const p      = projById.get(w.project_id);
      const c      = p ? clientById.get(p.client_id) : null;
      const stage = String(w.details?.stage || w.state || 'open');
      return {
        id: w.id,
        title: String(w.title || 'Deliverable'),
        clientId: c?.id || '',
        clientName: c?.name || 'Agency',
        department: String(w.details?.service || p?.name || 'Operations'),
        stage,
        state: String(w.state || 'open'),
        dueOn: w.due_on ? String(w.due_on).slice(0, 10) : undefined,
        assigneeId: w.assignee ? String(w.assignee) : undefined,
        priority: (w.details?.priority === 'High' || (w.due_on && w.due_on < todayIso) ? 'High' : 'Normal')                     ,
        blockedReason: w.details?.blocked_by_dependency ? 'Blocked by dependency' : undefined,
        carriedForward: Boolean(w.due_on && w.due_on < `${todayIso.slice(0, 7)}-01` && w.state !== 'approved'),
        needsBrief: stage === 'content_brief_pending',
        needsEvidence: stage === 'execution_in_progress' || stage === 'assigned',
        needsQc: ['awaiting_qc', 'complete', 'awaiting_final_qc'].includes(stage),
        needsAmApproval: ['awaiting_am_approval', 'awaiting_final_am_release'].includes(stage),
        needsClientApproval: stage === 'awaiting_client_approval',
        needsRevision: w.state === 'rework' || stage === 'revision_required',
      };
    });

  const dependencies = (opts.workRows || [])
    .filter((w     ) => w.kind === 'dependency' && w.state !== 'approved' && w.state !== 'complete')
    .map((dRow     ) => {
      const p      = projById.get(dRow.project_id);
      const c      = p ? clientById.get(p.client_id) : null;
      return { id: dRow.id, title: String(dRow.title || ''), clientName: c?.name || 'Client', dueOn: dRow.due_on };
    });

  const meetings = (opts.workRows || [])
    .filter((w     ) => w.kind === 'report' && w.details?.meeting_summary)
    .slice(0, 6)
    .map((mRow     ) => {
      const p      = projById.get(mRow.project_id);
      const c      = p ? clientById.get(p.client_id) : null;
      return { id: mRow.id, title: String(mRow.title || 'Client Sync'), clientName: c?.name || 'Client', date: String(mRow.period_start || todayIso) };
    });

  const canSeeFinance = ['agency_admin', 'finance', 'client'].includes(opts.recipient.role);
  let finance                                             ;
  if (canSeeFinance) {
    const allowedPids =
      opts.recipient.role === 'client'
        ? new Set((opts.projects || []).filter((p     ) => opts.recipient.assignedClientIds.includes(p.client_id)).map((p     ) => p.id))
        : null;
    const scInvs = (opts.invoices || []).filter((i     ) => i.state !== 'draft' && (!allowedPids || allowedPids.has(i.project_id)));
    const totalRetainerInr = clientRows
      .filter((c) => opts.recipient.role !== 'client' || opts.recipient.assignedClientIds.includes(c.id))
      .reduce((s, c) => s + c.retainerInr, 0);
    let invoicedInr = 0;
    let collectedInr = 0;
    let outstandingInr = 0;
    let overdueInr = 0;
    let overdueInvoicesCount = 0;
    for (const inv of scInvs) {
      const net = Math.round(Number(inv.base_minor || 0) / 100);
      const gross = Math.round(Number(inv.gross_minor || Number(inv.base_minor || 0) + Number(inv.gst_minor || 0)) / 100);
      const bal = balByInv.get(inv.id);
      const out = Math.round(Number(bal?.outstanding_minor ?? (gross * 100)) / 100);
      const col = Math.round((Number(bal?.received_minor || 0) + Number(bal?.tds_minor || 0)) / 100);
      invoicedInr += net;
      collectedInr += col;
      outstandingInr += out;
      if (out > 0 && inv.due_on && inv.due_on < todayIso) {
        overdueInr += out;
        overdueInvoicesCount += 1;
      }
    }
    finance = {
      totalRetainerInr,
      newRetainerInr: 0,
      churnedRetainerInr: 0,
      expansionRetainerInr: (opts.contracts || [])
        .filter((ct     ) => ct.terms?.converted_from_opportunity && (!allowedPids || allowedPids.has(ct.project_id)))
        .reduce((s        , ct     ) => s + Number(ct.terms?.monthly_retainer_inr || 0), 0),
      invoicedInr,
      collectedInr,
      outstandingInr,
      overdueInr,
      unbilledInr: Math.max(0, totalRetainerInr - invoicedInr),
      overdueInvoicesCount,
      pendingOpsInputsCount: tasks.filter((t) => t.needsQc || t.needsAmApproval).length,
      retainerChangesCount: (opts.contracts || []).filter((ct     ) => Boolean(ct.terms?.converted_from_opportunity)).length,
      founderReportReady: true,
    };
  }

  const approvedClientReportsCount = (opts.workRows || []).filter(
    (w     ) => w.kind === 'report' && w.state === 'published' && (w.details?.report_kind !== 'growth_intelligence_pdf' || w.details?.meta?.clientApproved),
  ).length;

  return {
    todayIso,
    weekStartIso,
    weekEndIso,
    previousMonthLabel,
    nextMonthLabel,
    agencyName: opts.agencyName,
    agencyId: opts.agencyId,
    appBaseUrl: opts.appBaseUrl,
    recipient: opts.recipient,
    clients: clientRows,
    tasks,
    dependencies,
    meetings,
    finance,
    growthOpportunities: opts.recipient.role === 'client' ? [] : opts.growthOpportunities,
    approvedClientReportsCount,
  };
}


//# sourceURL=server\teamsIntel.ts