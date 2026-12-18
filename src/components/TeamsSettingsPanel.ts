import { closeModal, formValues, modalShell, openModal, rerender, toast, viewState } from '../app/core.ts';
import { html } from '../ui/html.ts';
import { badge, card, empty } from '../ui/components.ts';
import { AppError } from '../data/store.ts';
import { currentSession } from '../data/authClient.ts';
import {
  ALL_CRITICAL_EVENTS,
  type CriticalEventType,
  type RoleDigestPayload,
  type TeamsDeliveryLogEntry,
  type TeamsRecipientPreference,
  type TeamsScheduleConfig,
  type WorkingDayCode,
} from '../core/teamsDigestEngine.ts';
import type { WorkspaceRoleKey } from '../core/roleRegistry.ts';

interface TeamsUiData {
  loading: boolean;
  loadedKey: string;
  teamsConfigured: boolean;
  resendConfigured: boolean;
  canManageDefaults: boolean;
  config: TeamsScheduleConfig | null;
  ownPreference: TeamsRecipientPreference | null;
  lastSuccessfulDelivery: string | null;
  failedCount: number;
  history: TeamsDeliveryLogEntry[];
}

function teamsUiState(agencyId: string, role: string): TeamsUiData {
  return viewState<TeamsUiData>(`teams:ui:${agencyId}:${role}`, {
    loading: false,
    loadedKey: '',
    teamsConfigured: false,
    resendConfigured: false,
    canManageDefaults: role === 'agency_admin',
    config: null,
    ownPreference: null,
    lastSuccessfulDelivery: null,
    failedCount: 0,
    history: [],
  });
}

async function callTeamsApi<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const sess = currentSession();
  const res = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(sess?.accessToken ? { Authorization: 'Bearer ' + sess.accessToken } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(data.error || 'Microsoft Teams action failed.');
  return data as T;
}

export function triggerTeamsConfigLoad(agencyId: string, role = 'agency_admin', force = false): void {
  if (!agencyId) return;
  const st = teamsUiState(agencyId, role);
  const key = `${agencyId}:${role}`;
  if (!force && (st.loadedKey === key || st.loading)) return;
  st.loading = true;
  st.loadedKey = key;
  void callTeamsApi<any>(`/api/integrations/teams/config?agencyId=${encodeURIComponent(agencyId)}&role=${encodeURIComponent(role)}`)
    .then((res) => {
      st.teamsConfigured = Boolean(res.teamsConfigured);
      st.resendConfigured = Boolean(res.resendConfigured);
      st.canManageDefaults = Boolean(res.canManageDefaults);
      st.config = res.config || null;
      st.ownPreference = res.ownPreference || null;
      st.lastSuccessfulDelivery = res.lastSuccessfulDelivery || null;
      st.failedCount = Number(res.failedCount || 0);
      st.history = Array.isArray(res.history) ? res.history : [];
      st.loading = false;
      rerender();
    })
    .catch(() => {
      st.loading = false;
      rerender();
    });
}

function deliveryChannelLabel(ch: string): string {
  if (ch === 'private_webhook') return 'Private Recipient Webhook';
  if (ch === 'shared_webhook') return 'Shared Teams Channel';
  if (ch === 'resend_email_fallback') return 'Private Email Fallback';
  if (ch === 'blocked_confidential') return 'Withheld (Confidential)';
  return 'Suppressed (All Clear)';
}

function openTeamsPreviewModal(agencyId: string, role: WorkspaceRoleKey, kind: string, payload: RoleDigestPayload) {
  openModal(
    () =>
      modalShell(
        `Adaptive Card Preview · ${payload.title}`,
        html`
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
            ${(['weekly', 'daily', 'monthly_end_readiness', 'monthly_start_action'] as const).map((k) =>
              html`<button class="btn btn-sm ${kind === k ? 'btn-primary' : ''}" type="button" data-act="teams.openPreview" data-kind="${k}" data-role="${role}" data-agency="${agencyId}">${k === 'weekly' ? 'Weekly Plan' : k === 'daily' ? 'Daily Action' : k === 'monthly_end_readiness' ? 'Month-End Readiness' : 'Monthly Action'}</button>`,
            )}
          </div>
          <div style="border:1px solid #d1d5db;border-left:4px solid #E60000;border-radius:10px;padding:16px;background:var(--surface,#fff)">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:8px">
              <div>
                <div style="color:#E60000;font-weight:700;font-size:11px;letter-spacing:0.06em">SUTRAM · AGENCY OS</div>
                <strong style="font-size:1rem">${payload.title}</strong>
                <div class="muted small">${payload.subtitle}</div>
              </div>
              <span class="muted small">${payload.periodLabel}</span>
            </div>
            <p class="small" style="margin:8px 0 12px">${payload.greeting} ${payload.summaryText}</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:12px;padding:10px;border-radius:8px;background:var(--bg,#F7F7F8)">
              ${payload.facts.map((f) => html`<div><div class="muted" style="font-size:11px">${f.title}</div><strong class="small">${f.value}</strong></div>`)}
            </div>
            ${payload.priorities.length
              ? html`<div style="margin-bottom:10px"><strong class="small">Priority Actions</strong><ul class="small" style="margin:4px 0 0 16px">${payload.priorities.map((p) => html`<li><strong>${p.title}</strong>${p.clientName ? ` (${p.clientName})` : ''}${p.dueOn ? ` — Due ${p.dueOn}` : ''}${p.reason ? ` · ${p.reason}` : ''}</li>`)}</ul></div>`
              : ''}
            ${payload.sections.map((sec) =>
              sec.bullets.length
                ? html`<div style="margin-bottom:10px"><strong class="small">${sec.heading}</strong><ul class="small" style="margin:4px 0 0 16px">${sec.bullets.map((b) => html`<li>${b}</li>`)}</ul></div>`
                : '',
            )}
            <div class="page-actions" style="margin-top:12px">
              ${payload.actions.map((a) => html`<a class="btn btn-sm btn-primary" href="${a.url}" target="_blank" rel="noopener">${a.label} →</a>`)}
              ${payload.confidential ? badge('Private Confidential Delivery Required', 'amber') : badge('Standard Alert', 'gray')}
            </div>
          </div>
        `,
        html`
          <button class="btn btn-sm btn-primary" type="button" data-act="teams.pushDigest" data-kind="${kind}" data-role="${role}" data-agency="${agencyId}">Send This Digest Now</button>
          <button class="btn btn-sm" type="button" data-act="modal.close">Close</button>
        `,
      ),
    'lg',
  );
}

export function renderTeamsSmartDigestSettings(opts: { agencyId: string; role?: WorkspaceRoleKey; userEmail?: string }) {
  const role = opts.role || 'agency_admin';
  triggerTeamsConfigLoad(opts.agencyId, role);
  const st = teamsUiState(opts.agencyId, role);
  const cfg = st.config;
  const own = st.ownPreference;
  const allDays: WorkingDayCode[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return card(
    'Microsoft Teams · Smart Digest & Notification Intelligence',
    html`
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          ${badge(st.teamsConfigured ? 'Shared Channel Connected' : 'Channel Env Unset', st.teamsConfigured ? 'green' : 'gray')}
          ${badge(own?.privateWebhookUrl ? 'Private Recipient Webhook Ready' : 'Private Webhook Optional', own?.privateWebhookUrl ? 'green' : 'amber')}
          ${badge(st.resendConfigured ? 'Private Email Fallback Ready' : 'Email Fallback Unset', st.resendConfigured ? 'blue' : 'gray')}
          ${cfg?.paused || own?.paused ? badge('Paused', 'red') : badge('Active Schedule', 'green')}
        </div>
        <div class="page-actions" style="flex-wrap:wrap;gap:6px">
          <button class="btn btn-sm" type="button" data-act="teams.sendTest" data-agency="${opts.agencyId}" data-role="${role}">Send Test Notification</button>
          <button class="btn btn-sm" type="button" data-act="teams.openPreview" data-kind="weekly" data-agency="${opts.agencyId}" data-role="${role}">Preview Digest</button>
          <button class="btn btn-sm btn-primary" type="button" data-act="teams.pushDigest" data-kind="daily" data-agency="${opts.agencyId}" data-role="${role}">Push Daily Digest Now</button>
          <button class="btn btn-sm" type="button" data-act="teams.togglePause" data-agency="${opts.agencyId}" data-role="${role}">${cfg?.paused ? 'Resume Notifications' : 'Pause Notifications'}</button>
          ${st.failedCount > 0 ? html`<button class="btn btn-sm" type="button" data-act="teams.retryFailed" data-agency="${opts.agencyId}" data-role="${role}">Retry Failed (${st.failedCount})</button>` : ''}
        </div>
      </div>

      <div class="kpi-strip" style="margin-bottom:14px">
        <div class="kpi-strip-item"><small>Connected Channel</small><strong>${cfg?.channelName || 'Teams Shared Channel'}</strong><span>${st.teamsConfigured ? 'TEAMS_WEBHOOK_URL Active' : 'Needs webhook or private URL'}</span></div>
        <div class="kpi-strip-item"><small>Assigned Recipient</small><strong>${own?.name || opts.userEmail || 'User'}</strong><span>Role: ${role.replace(/_/g, ' ')}</span></div>
        <div class="kpi-strip-item"><small>Timezone &amp; Work Days</small><strong>${cfg?.timeZone || 'Asia/Kolkata'}</strong><span>${(cfg?.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']).join(', ')}</span></div>
        <div class="kpi-strip-item"><small>Last Successful Delivery</small><strong>${st.lastSuccessfulDelivery ? st.lastSuccessfulDelivery.slice(0, 16).replace('T', ' ') : 'None yet'}</strong><span>${st.history.length} recent log(s)</span></div>
      </div>

      ${cfg
        ? html`<form data-submit="teams.saveConfig" data-agency="${opts.agencyId}" data-role="${role}">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin-bottom:14px">
              ${st.canManageDefaults
                ? html`<div style="padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--bg,#F7F7F8)">
                    <strong class="small" style="display:block;margin-bottom:8px">Agency Default Schedules (Admin)</strong>
                    <div class="grid-2" style="gap:8px">
                      <label class="small">Channel Label<input name="channelName" value="${cfg.channelName}" /></label>
                      <label class="small">Timezone
                        <select name="timeZone">
                          ${['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'].map((tz) => html`<option value="${tz}" ${cfg.timeZone === tz ? 'selected' : ''}>${tz}</option>`)}
                        </select>
                      </label>
                      <label class="small">Weekly Plan Day
                        <select name="weeklyDay">
                          ${allDays.map((d) => html`<option value="${d}" ${cfg.weeklySchedule.day === d ? 'selected' : ''}>${d}</option>`)}
                        </select>
                      </label>
                      <label class="small">Weekly / Daily Time<input name="weeklyTime" type="time" value="${cfg.weeklySchedule.time}" /></label>
                      <label class="small">Month-End Reminder Days<input name="monthEndDays" type="number" min="1" max="5" value="${cfg.monthlySchedule.monthEndReminderDays}" /></label>
                      <label class="small">Monthly Digest Time<input name="monthlyTime" type="time" value="${cfg.monthlySchedule.time}" /></label>
                    </div>
                    <div class="small" style="margin-top:8px"><strong>Working Days:</strong>
                      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px">
                        ${allDays.map((d) => html`<label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="workingDays" value="${d}" ${cfg.workingDays.includes(d) ? 'checked' : ''} /> ${d}</label>`)}
                      </div>
                    </div>
                    <label class="small" style="display:flex;align-items:center;gap:6px;margin-top:8px">
                      <input type="checkbox" name="allowConfidentialOnSharedChannel" value="yes" ${cfg.allowConfidentialOnSharedChannel ? 'checked' : ''} /> Allow confidential summaries on shared channel (recommended: keep unchecked)
                    </label>
                  </div>`
                : ''}

              <div style="padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--bg,#F7F7F8)">
                <strong class="small" style="display:block;margin-bottom:8px">My Recipient Delivery Preferences</strong>
                <label class="small" style="display:block;margin-bottom:8px">Personal Private Teams Webhook URL (for confidential role digests)
                  <input name="privateWebhookUrl" type="url" placeholder="https://outlook.office.com/webhook/..." value="${own?.privateWebhookUrl || ''}" />
                </label>
                <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:8px" class="small">
                  <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="weeklyEnabled" value="yes" ${own?.weeklyEnabled !== false ? 'checked' : ''} /> Weekly Plan</label>
                  <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="dailyEnabled" value="yes" ${own?.dailyEnabled !== false ? 'checked' : ''} /> Daily Action</label>
                  <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="monthlyEnabled" value="yes" ${own?.monthlyEnabled !== false ? 'checked' : ''} /> Monthly Closure &amp; Plan</label>
                  <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="suppressAllClear" value="yes" ${own?.suppressAllClear ? 'checked' : ''} /> Suppress if 0 pending actions</label>
                  <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="allowEmailFallback" value="yes" ${own?.allowEmailFallback !== false ? 'checked' : ''} /> Private Email Fallback (Resend)</label>
                </div>
                <strong class="small" style="display:block;margin:6px 0 4px">Real-Time Critical Alerts</strong>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:4px;font-size:0.75rem">
                  ${ALL_CRITICAL_EVENTS.map((ev) => {
                    const checked = cfg.criticalEvents[ev.type] !== false && own?.criticalEvents?.[ev.type] !== false;
                    return html`<label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="criticalEvent" value="${ev.type}" ${checked ? 'checked' : ''} /> ${ev.label}</label>`;
                  })}
                </div>
              </div>
            </div>
            <div class="page-actions">
              <button class="btn btn-primary btn-sm" type="submit">Save Teams Notification Preferences</button>
              ${st.canManageDefaults ? html`<button class="btn btn-sm" type="button" data-act="teams.runCronNow" data-agency="${opts.agencyId}" data-role="${role}">Run Scheduled Check Now</button>` : ''}
            </div>
          </form>`
        : html`<p class="muted small">${st.loading ? 'Loading Teams Smart Digest configuration…' : 'Open an active agency to configure Teams settings.'}</p>`}

      <h4 style="margin:16px 0 8px">Notification Delivery Audit History</h4>
      ${st.history.length
        ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Recipient &amp; Role</th><th>Notification Type</th><th>Delivery Route</th><th>Status</th><th>Attempts</th><th>Timestamp</th></tr></thead><tbody>
          ${st.history.map((h) => html`<tr>
            <td class="small"><strong>${h.recipientName}</strong> · ${h.recipientRole.replace(/_/g, ' ')}</td>
            <td class="small">${h.title}</td>
            <td class="small">${deliveryChannelLabel(h.deliveryChannel)}</td>
            <td>${badge(h.status, h.status === 'delivered' ? 'green' : h.status === 'failed' ? 'red' : h.status === 'blocked_confidential' ? 'amber' : 'gray')}${h.errorMessage ? html`<div class="muted" style="font-size:11px">${h.errorMessage}</div>` : ''}</td>
            <td class="small">${h.attempts}</td>
            <td class="small muted">${h.lastAttemptAt.slice(0, 16).replace('T', ' ')}</td>
          </tr>`)}
        </tbody></table></div>`
        : empty('No Teams notifications recorded yet', 'Click "Send Test Notification" or "Preview Digest" above to test Adaptive Card delivery.')}
    `,
  );
}

export const teamsUiActions: Record<string, (el: HTMLElement) => void> = {
  'teams.sendTest': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const res = await callTeamsApi('/api/integrations/teams/test', 'POST', { agencyId: a });
    triggerTeamsConfigLoad(a, r, true);
    toast(`Test Adaptive Card delivered via ${res.deliveryChannel === 'private_webhook' ? 'private webhook' : 'Teams channel'}!`, 'success');
  },
  'teams.openPreview': async (el) => {
    const a = el.dataset.agency || '';
    const r = (el.dataset.role || 'agency_admin') as WorkspaceRoleKey;
    const kind = el.dataset.kind || 'daily';
    const res = await callTeamsApi<{ payload: RoleDigestPayload }>('/api/integrations/teams/preview', 'POST', { agencyId: a, role: r, kind });
    openTeamsPreviewModal(a, r, kind, res.payload);
  },
  'teams.pushDigest': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const kind = el.dataset.kind || 'daily';
    const res = await callTeamsApi('/api/integrations/teams/digest', 'POST', { agencyId: a, role: r, kind, force: true });
    triggerTeamsConfigLoad(a, r, true);
    if (res.status === 'blocked_confidential') {
      toast(res.reason || 'Blocked on shared channel: configure private Teams webhook or Resend fallback.', 'warning');
    } else if (res.delivered) {
      toast(`Digest delivered via ${deliveryChannelLabel(res.deliveryChannel)}.`, 'success');
    } else {
      toast(res.reason || 'Digest logged as failed for retry.', 'error');
    }
  },
  'teams.togglePause': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const st = teamsUiState(a, r);
    const nextPaused = !st.config?.paused;
    await callTeamsApi('/api/integrations/teams/config', 'POST', {
      agencyId: a,
      role: r,
      ...(st.canManageDefaults ? { agencyDefaults: { paused: nextPaused } } : {}),
      ownPreference: { paused: nextPaused },
    });
    triggerTeamsConfigLoad(a, r, true);
    toast(nextPaused ? 'Microsoft Teams notifications paused.' : 'Microsoft Teams notifications resumed.', 'success');
  },
  'teams.retryFailed': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const res = await callTeamsApi('/api/integrations/teams/retry', 'POST', { agencyId: a });
    triggerTeamsConfigLoad(a, r, true);
    toast(`Retried ${res.retried} notification(s); ${res.recovered} delivered.`, 'success');
  },
  'teams.runCronNow': async (el) => {
    const a = el.dataset.agency || '';
    const r = el.dataset.role || 'agency_admin';
    const res = await callTeamsApi('/api/integrations/teams/cron', 'POST', { agencyId: a });
    triggerTeamsConfigLoad(a, r, true);
    toast(`Scheduled check complete: ${res.sentCount} delivered, ${res.dedupedCount} deduped, ${res.retriedCount} retried.`, 'success');
  },
};

export const teamsUiSubmits: Record<string, (el: HTMLElement) => void> = {
  'teams.saveConfig': async (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const v = formValues(form);
    const a = form.dataset.agency || '';
    const r = form.dataset.role || 'agency_admin';
    const st = teamsUiState(a, r);

    const enabledEvents = new Set(v._all.criticalEvent || []);
    const critMap = {} as Record<CriticalEventType, boolean>;
    for (const ev of ALL_CRITICAL_EVENTS) critMap[ev.type] = enabledEvents.has(ev.type);

    const payload: Record<string, any> = {
      agencyId: a,
      role: r,
      ownPreference: {
        privateWebhookUrl: v.privateWebhookUrl || '',
        weeklyEnabled: (v._all.weeklyEnabled || []).includes('yes'),
        dailyEnabled: (v._all.dailyEnabled || []).includes('yes'),
        monthlyEnabled: (v._all.monthlyEnabled || []).includes('yes'),
        suppressAllClear: (v._all.suppressAllClear || []).includes('yes'),
        allowEmailFallback: (v._all.allowEmailFallback || []).includes('yes'),
        criticalEvents: critMap,
      },
    };
    if (st.canManageDefaults) {
      payload.agencyDefaults = {
        channelName: v.channelName || 'Sutram Shared Ops Channel',
        timeZone: v.timeZone || 'Asia/Kolkata',
        workingDays: v._all.workingDays?.length ? v._all.workingDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        allowConfidentialOnSharedChannel: (v._all.allowConfidentialOnSharedChannel || []).includes('yes'),
        weeklySchedule: { enabled: true, day: v.weeklyDay || 'Mon', time: v.weeklyTime || '09:30' },
        dailySchedule: { enabled: true, time: v.weeklyTime || '09:30', suppressAllClear: false, includePrioritiesOnMondayWeekly: true },
        monthlySchedule: { enabled: true, monthEndReminderDays: Number(v.monthEndDays || 3), newMonthActionDay: 1, time: v.monthlyTime || '09:45' },
        criticalEvents: critMap,
      };
    }

    await callTeamsApi('/api/integrations/teams/config', 'POST', payload);
    triggerTeamsConfigLoad(a, r, true);
    toast('Microsoft Teams Smart Digest preferences saved.', 'success');
  },
};
