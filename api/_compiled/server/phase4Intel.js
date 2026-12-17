import { createHash, randomBytes } from 'node:crypto';
import { sendTeamsWebhook, sendResendEmail, buildGoogleOAuthUrl } from './integrations.js';

// ---------------------------------------------------------------------------
// 1. Microsoft Teams Notification & Daily Digest
// ---------------------------------------------------------------------------

                                      
                      
                     
                  
                  
                  
 

export async function sendTeamsNotification(opts   
                      
                
               
                         
 )                               {
  const url = String(opts.webhookUrl || '').trim();
  if (!url) {
    return { configured: false, delivered: false, reason: 'TEAMS_WEBHOOK_URL not configured' };
  }
  try {
    const res = await sendTeamsWebhook({
      webhookUrl: url,
      title: opts.title,
      text: opts.text,
      fetcher: opts.fetcher,
    });
    return { configured: true, delivered: true, status: res.status, sentAt: new Date().toISOString() };
  } catch (e) {
    return {
      configured: true,
      delivered: false,
      reason: e instanceof Error ? e.message : 'Teams delivery failed',
    };
  }
}

export function buildTeamsDigestPayload(opts   
                     
                
                       
                                
                             
                                   
 )                                  {
  return {
    title: `${opts.agencyName} — Daily Agency Digest (${opts.today})`,
    text:
      `• Overdue Deliverables: **${opts.overdueCount}**\n` +
      `• Pending Client Approvals: **${opts.pendingApprovalsCount}**\n` +
      `• At-Risk / Attention Clients: **${opts.atRiskClientsCount}**\n` +
      `• Open Receivables: **${opts.openReceivablesFormatted}**`,
  };
}

// ---------------------------------------------------------------------------
// 2. 1-Click Tokenized Client Approval Link + 48h Auto-Nudge
// ---------------------------------------------------------------------------

                                      
                     
                     
                     
                             
                      
                         
                           
                        
                                           
 

export function hashApprovalToken(rawToken        )         {
  return createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function createApprovalShareToken(opts    
                   
                          
 )                                                    {
  const rawToken = randomBytes(24).toString('hex');
  const now = Date.now();
  const ttlMs = Math.max(1, opts?.ttlDays || 7) * 86400000;
  return {
    rawToken,
    record: {
      token_hash: hashApprovalToken(rawToken),
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + ttlMs).toISOString(),
      status: 'pending',
      nudge_count: 0,
      ...(opts?.recipientEmail ? { recipient_email: opts.recipientEmail } : {}),
    },
  };
}

export function isApprovalTokenValid(record                                        , nowMs = Date.now())   
              
                  
  {
  if (!record || !record.token_hash) return { ok: false, reason: 'Invalid approval link.' };
  if (record.status !== 'pending') return { ok: false, reason: 'This approval link has already been used.' };
  const exp = Date.parse(record.expires_at);
  if (Number.isNaN(exp) || nowMs > exp) return { ok: false, reason: 'This approval link has expired.' };
  return { ok: true };
}

export function isEligibleFor48hNudge(
  share                                        ,
  submittedAtIso         ,
  nowMs = Date.now(),
)          {
  if (!share || share.status !== 'pending') return false;
  const ageAnchor = Date.parse(share.last_nudge_at || share.created_at || submittedAtIso || '');
  if (Number.isNaN(ageAnchor)) return false;
  return nowMs - ageAnchor >= 48 * 3600 * 1000;
}

export async function dispatchApprovalEmail(opts   
                        
              
                     
                           
                      
                    
                         
 )                                              {
  const key = String(opts.resendApiKey || '').trim();
  const to = String(opts.to || '').trim();
  if (!key || !to) return { sent: false, reason: !key ? 'RESEND_API_KEY not configured' : 'No recipient email' };
  try {
    await sendResendEmail({
      apiKey: key,
      to,
      subject: opts.isNudge
        ? `Reminder: Approval Needed — ${opts.deliverableTitle}`
        : `Approval Request: ${opts.deliverableTitle} (${opts.clientName})`,
      html: `<p>Hello,</p><p><strong>${opts.deliverableTitle}</strong> for <strong>${opts.clientName}</strong> is ready for your 1-click review.</p><p><a href="${opts.approvalUrl}">Review &amp; Approve in 1 Click</a></p>`,
      fetcher: opts.fetcher,
    });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : 'Email send failed' };
  }
}

// ---------------------------------------------------------------------------
// 3. GA4 & Google Search Console (GSC) Live Connector
// ---------------------------------------------------------------------------

                                        
                   
                        
                     
                    
 

                                     
                     
                  
                                                         
                                                                                      
                   
               
 

const googleTokenStore = new Map                                                                           ();
const clientMappingStore = new Map                               ();
const clientSnapshotStore = new Map                            ();

export function setAgencyGoogleTokens(agencyId        , tokens                                                                       )       {
  googleTokenStore.set(agencyId, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: Date.now() + Math.max(60, tokens.expiresInSec || 3600) * 1000,
  });
}

export function isAgencyGoogleConnected(agencyId        )          {
  const t = googleTokenStore.get(agencyId);
  return Boolean(t && t.accessToken);
}

export function saveClientGoogleMapping(agencyId        , mapping                                          )                        {
  const rec                        = { ...mapping, updatedAt: new Date().toISOString() };
  clientMappingStore.set(`${agencyId}:${mapping.clientId}`, rec);
  return rec;
}

export function getClientGoogleMapping(agencyId        , clientId        )                               {
  return clientMappingStore.get(`${agencyId}:${clientId}`) || null;
}

export function getClientGoogleSnapshot(agencyId        , clientId        )                            {
  return clientSnapshotStore.get(`${agencyId}:${clientId}`) || null;
}

export function buildGa4GscAuthUrl(opts                                                          )         {
  const baseUrl = buildGoogleOAuthUrl({
    clientId: opts.clientId,
    redirectUri: opts.redirectUri,
    state: opts.state,
  });
  const parsed = new URL(baseUrl);
  parsed.searchParams.set(
    'scope',
    [
      'openid',
      'email',
      'https://www.googleapis.com/auth/analytics.readonly',
      'https://www.googleapis.com/auth/webmasters.readonly',
    ].join(' '),
  );
  return parsed.toString();
}

export async function syncClientGa4GscMetrics(opts   
                   
                   
                         
 )                              {
  const tokenRec = googleTokenStore.get(opts.agencyId);
  const mapping = getClientGoogleMapping(opts.agencyId, opts.clientId);
  if (!tokenRec || !tokenRec.accessToken) {
    return {
      connected: false,
      mapped: Boolean(mapping),
      syncedAt: new Date().toISOString(),
      note: 'Not Connected — Authorize Google OAuth first.',
    };
  }
  if (!mapping || (!mapping.ga4PropertyId && !mapping.gscSiteUrl)) {
    return {
      connected: true,
      mapped: false,
      syncedAt: new Date().toISOString(),
      note: 'Property Not Mapped — Save a GA4 Property ID or GSC Site URL for this client.',
    };
  }

  const doFetch = opts.fetcher || fetch;
  let ga4                                                   = null;
  let gsc                                                                                = null;

  if (mapping.ga4PropertyId) {
    const prop = mapping.ga4PropertyId.replace(/^properties\//, '');
    const r = await doFetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(prop)}:runReport`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenRec.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) {
      const data = (await r.json().catch(() => ({})))       ;
      const vals = data?.rows?.[0]?.metricValues || [];
      ga4 = { sessions: Number(vals[0]?.value || 0), activeUsers: Number(vals[1]?.value || 0) };
    }
  }

  if (mapping.gscSiteUrl) {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
    const r = await doFetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(mapping.gscSiteUrl)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenRec.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate: start, endDate: end, rowLimit: 1 }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (r.ok) {
      const data = (await r.json().catch(() => ({})))       ;
      const row = data?.rows?.[0];
      if (row) {
        gsc = {
          clicks: Number(row.clicks || 0),
          impressions: Number(row.impressions || 0),
          ctr: Number(((row.ctr || 0) * 100).toFixed(2)),
          position: Number((row.position || 0).toFixed(1)),
        };
      }
    }
  }

  const snap                     = {
    connected: true,
    mapped: true,
    ga4,
    gsc,
    syncedAt: new Date().toISOString(),
    note: ga4 || gsc ? 'GA4 / GSC Live Sync complete' : 'Connected, but no metric rows returned for the mapped property.',
  };
  clientSnapshotStore.set(`${opts.agencyId}:${opts.clientId}`, snap);
  return snap;
}


//# sourceURL=server\phase4Intel.ts