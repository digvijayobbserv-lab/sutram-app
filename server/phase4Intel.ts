import { createHash, randomBytes } from 'node:crypto';
import { sendTeamsWebhook, sendResendEmail, buildGoogleOAuthUrl } from './integrations.ts';

// ---------------------------------------------------------------------------
// 1. Microsoft Teams Notification & Daily Digest
// ---------------------------------------------------------------------------

export interface TeamsDeliveryResult {
  configured: boolean;
  delivered: boolean;
  status?: number;
  sentAt?: string;
  reason?: string;
}

export async function sendTeamsNotification(opts: {
  webhookUrl?: string;
  title: string;
  text: string;
  fetcher?: typeof fetch;
}): Promise<TeamsDeliveryResult> {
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

export function buildTeamsDigestPayload(opts: {
  agencyName: string;
  today: string;
  overdueCount: number;
  pendingApprovalsCount: number;
  atRiskClientsCount: number;
  openReceivablesFormatted: string;
}): { title: string; text: string } {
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

export interface ApprovalShareRecord {
  token_hash: string;
  created_at: string;
  expires_at: string;
  status: 'pending' | 'used';
  nudge_count: number;
  last_nudge_at?: string;
  recipient_email?: string;
  responded_at?: string;
  decision?: 'approve' | 'request_changes';
}

export function hashApprovalToken(rawToken: string): string {
  return createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function createApprovalShareToken(opts?: {
  ttlDays?: number;
  recipientEmail?: string;
}): { rawToken: string; record: ApprovalShareRecord } {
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

export function isApprovalTokenValid(record: ApprovalShareRecord | undefined | null, nowMs = Date.now()): {
  ok: boolean;
  reason?: string;
} {
  if (!record || !record.token_hash) return { ok: false, reason: 'Invalid approval link.' };
  if (record.status !== 'pending') return { ok: false, reason: 'This approval link has already been used.' };
  const exp = Date.parse(record.expires_at);
  if (Number.isNaN(exp) || nowMs > exp) return { ok: false, reason: 'This approval link has expired.' };
  return { ok: true };
}

export function isEligibleFor48hNudge(
  share: ApprovalShareRecord | undefined | null,
  submittedAtIso?: string,
  nowMs = Date.now(),
): boolean {
  if (!share || share.status !== 'pending') return false;
  const ageAnchor = Date.parse(share.last_nudge_at || share.created_at || submittedAtIso || '');
  if (Number.isNaN(ageAnchor)) return false;
  return nowMs - ageAnchor >= 48 * 3600 * 1000;
}

export async function dispatchApprovalEmail(opts: {
  resendApiKey?: string;
  to?: string;
  clientName: string;
  deliverableTitle: string;
  approvalUrl: string;
  isNudge?: boolean;
  fetcher?: typeof fetch;
}): Promise<{ sent: boolean; reason?: string }> {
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

export interface GooglePropertyMapping {
  clientId: string;
  ga4PropertyId: string;
  gscSiteUrl: string;
  updatedAt: string;
}

export interface Ga4GscSyncSnapshot {
  connected: boolean;
  mapped: boolean;
  ga4?: { sessions: number; activeUsers: number } | null;
  gsc?: { clicks: number; impressions: number; ctr: number; position: number } | null;
  syncedAt: string;
  note: string;
}

const googleTokenStore = new Map<string, { accessToken: string; refreshToken?: string; expiresAt: number }>();
const clientMappingStore = new Map<string, GooglePropertyMapping>();
const clientSnapshotStore = new Map<string, Ga4GscSyncSnapshot>();

export function setAgencyGoogleTokens(agencyId: string, tokens: { accessToken: string; refreshToken?: string; expiresInSec?: number }): void {
  googleTokenStore.set(agencyId, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: Date.now() + Math.max(60, tokens.expiresInSec || 3600) * 1000,
  });
}

export function isAgencyGoogleConnected(agencyId: string): boolean {
  const t = googleTokenStore.get(agencyId);
  return Boolean(t && t.accessToken);
}

export function saveClientGoogleMapping(agencyId: string, mapping: Omit<GooglePropertyMapping, 'updatedAt'>): GooglePropertyMapping {
  const rec: GooglePropertyMapping = { ...mapping, updatedAt: new Date().toISOString() };
  clientMappingStore.set(`${agencyId}:${mapping.clientId}`, rec);
  return rec;
}

export function getClientGoogleMapping(agencyId: string, clientId: string): GooglePropertyMapping | null {
  return clientMappingStore.get(`${agencyId}:${clientId}`) || null;
}

export function getClientGoogleSnapshot(agencyId: string, clientId: string): Ga4GscSyncSnapshot | null {
  return clientSnapshotStore.get(`${agencyId}:${clientId}`) || null;
}

export function buildGa4GscAuthUrl(opts: { clientId: string; redirectUri: string; state: string }): string {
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

export async function syncClientGa4GscMetrics(opts: {
  agencyId: string;
  clientId: string;
  fetcher?: typeof fetch;
}): Promise<Ga4GscSyncSnapshot> {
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
  let ga4: { sessions: number; activeUsers: number } | null = null;
  let gsc: { clicks: number; impressions: number; ctr: number; position: number } | null = null;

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
      const data = (await r.json().catch(() => ({}))) as any;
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
      const data = (await r.json().catch(() => ({}))) as any;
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

  const snap: Ga4GscSyncSnapshot = {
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
