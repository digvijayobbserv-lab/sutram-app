import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { badge } from '../ui/components.ts';
import { AskSutramAvatar } from './AskSutramAvatar.ts';
import { sutramVoice } from '../voice/sutramVoiceController.ts';
import type {
  ConversationState,
  SutramChatMessage,
  WorkspaceRoleKey,
} from '../voice/speech.types.ts';

export interface ProactiveInsight {
  label: string;
  query: string;
  tone?: 'red' | 'amber' | 'neutral';
}

export interface AskSutramPanelProps {
  workspaceKey: string;
  role: WorkspaceRoleKey;
  agencyId: string;
  clientId?: string;
  userName: string;
  greetingSummary: string;
  suggestedPrompts: string[];
  proactiveInsights?: ProactiveInsight[];
  messages: SutramChatMessage[];
  draftText: string;
  showSettings: boolean;
  minimized: boolean;
  notice: string | null;
  thinkingDetail?: string;
}

export function AskSutramPanel(props: AskSutramPanelProps): Raw {
  sutramVoice.setWorkspaceKey(props.workspaceKey);
  const settings = sutramVoice.getSettings();
  const state: ConversationState = sutramVoice.getState();
  const speakingId = sutramVoice.getSpeakingMessageId();
  const voices = sutramVoice.getAvailableVoices();
  const recSupported = sutramVoice.isRecognitionSupported();
  const ttsSupported = sutramVoice.isSynthesisSupported();
  const firstName = String(props.userName || 'there').split(' ')[0];
  const hasMessages = props.messages.length > 0;

  return html`<section class="ask-sutram-shell ${props.minimized ? 'is-minimized' : ''}" data-sutram-panel data-workspace-key="${props.workspaceKey}">
    <!-- Header -->
    <header class="ask-sutram-header">
      <div class="ask-sutram-brand">
        <span class="badge badge-red">Ask Sutram</span>
        <div>
          <h3>Ask Sutram</h3>
          <p>Your agency intelligence, one conversation away. · ${recSupported && ttsSupported ? 'Voice & Text Ready' : 'Text Mode Active'}</p>
        </div>
      </div>
      <div class="ask-sutram-hcontrols">
        <button class="btn btn-sm ${settings.muted ? '' : 'is-active'}" type="button" data-act="sutram.toggleMute" data-ws="${props.workspaceKey}" title="${settings.muted ? 'Unmute voice output' : 'Mute voice output'}" aria-label="${settings.muted ? 'Unmute voice output' : 'Mute voice output'}">
          ${icon(settings.muted ? 'alert' : 'sparkles', 14)} ${settings.muted ? 'Muted' : 'Voice On'}
        </button>
        <button class="btn btn-sm ${settings.voiceConversationMode ? 'is-active' : ''}" type="button" data-act="sutram.toggleVoiceMode" data-ws="${props.workspaceKey}" title="Hands-free Voice Conversation Mode">
          ${settings.voiceConversationMode ? 'Voice Loop: On' : 'Voice Loop'}
        </button>
        <button class="btn btn-sm ${props.showSettings ? 'is-active' : ''}" type="button" data-act="sutram.toggleSettings" data-ws="${props.workspaceKey}" aria-expanded="${props.showSettings ? 'true' : 'false'}">
          Settings
        </button>
        ${hasMessages ? html`<button class="btn btn-sm" type="button" data-act="sutram.clearHistory" data-ws="${props.workspaceKey}">New Conversation</button>` : ''}
        <button class="btn btn-sm" type="button" data-act="sutram.toggleMinimize" data-ws="${props.workspaceKey}" aria-label="${props.minimized ? 'Expand assistant' : 'Minimize assistant'}">
          ${props.minimized ? 'Expand' : 'Minimize'}
        </button>
      </div>
    </header>

    <div class="ask-sutram-body">
      ${props.notice ? html`<div class="ask-sutram-notice" role="status">
        <span>${props.notice}</span>
        <button class="btn btn-sm" type="button" data-act="sutram.dismissNotice" data-ws="${props.workspaceKey}">Dismiss</button>
      </div>` : ''}

      <!-- Voice Settings Drawer -->
      ${props.showSettings ? html`<div class="ask-sutram-settings">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <strong class="small">Voice &amp; Assistant Preferences</strong>
          <div class="page-actions">
            <button class="btn btn-sm" type="button" data-act="sutram.testVoice" data-ws="${props.workspaceKey}">Test Voice</button>
            <button class="btn btn-sm" type="button" data-act="sutram.resetVoice" data-ws="${props.workspaceKey}">Reset</button>
          </div>
        </div>
        <div class="grid-3">
          <label class="small">Recognition Language
            <select data-act="sutram.setLang" data-ws="${props.workspaceKey}">
              <option value="en-IN" ${settings.recognitionLang === 'en-IN' ? 'selected' : ''}>English — India (en-IN)</option>
              <option value="en-US" ${settings.recognitionLang === 'en-US' ? 'selected' : ''}>English — US (en-US)</option>
              <option value="hi-IN" ${settings.recognitionLang === 'hi-IN' ? 'selected' : ''}>Hindi (hi-IN)</option>
            </select>
          </label>
          <label class="small">Assistant Voice
            <select data-act="sutram.setVoice" data-ws="${props.workspaceKey}">
              <option value="">Auto (Preferred Female Voice)</option>
              ${voices.map((v) => html`<option value="${v.voiceURI}" ${settings.preferredVoiceURI === v.voiceURI ? 'selected' : ''}>${v.name} (${v.lang})${v.likelyFemale ? ' · Female' : ''}</option>`)}
            </select>
          </label>
          <label class="small">Speech Speed (${settings.rate.toFixed(2)}x)
            <input type="range" min="0.75" max="1.3" step="0.05" value="${settings.rate}" data-act="sutram.setRate" data-ws="${props.workspaceKey}" />
          </label>
        </div>
        <div class="page-actions" style="margin-top:10px">
          <label class="small" style="display:inline-flex;align-items:center;gap:6px">
            <input type="checkbox" ${settings.voiceOutputEnabled ? 'checked' : ''} data-act="sutram.toggleVoiceOutput" data-ws="${props.workspaceKey}" /> Enable Voice Output
          </label>
          <label class="small" style="display:inline-flex;align-items:center;gap:6px">
            <input type="checkbox" ${settings.autoSendVoice ? 'checked' : ''} data-act="sutram.toggleAutoSend" data-ws="${props.workspaceKey}" /> Auto-send Voice Queries
          </label>
          <label class="small" style="display:inline-flex;align-items:center;gap:6px">
            <input type="checkbox" ${settings.reducedMotion ? 'checked' : ''} data-act="sutram.toggleReducedMotion" data-ws="${props.workspaceKey}" /> Reduced Avatar Motion
          </label>
        </div>
        <p class="muted small" style="margin:8px 0 0">Note: Native browser speech recognition may use browser-vendor speech services. Text mode always remains available.</p>
      </div>` : ''}

      <!-- Avatar & Contextual Greeting -->
      <div class="ask-sutram-avatar-band ${hasMessages ? 'is-compact' : ''}">
        ${AskSutramAvatar({ state, thinkingDetail: props.thinkingDetail, compact: hasMessages, reducedMotion: settings.reducedMotion })}
        <div class="ask-sutram-greeting">
          <strong>${hasMessages ? `Ask Sutram · ${firstName}'s Workspace Context` : `Hello, ${firstName}. How can I assist you today?`}</strong>
          <p>${hasMessages ? props.greetingSummary : 'Explore client performance, track deliverables, understand financials and uncover growth opportunities — all in one conversation.'}</p>
          ${!hasMessages && props.greetingSummary ? html`<p class="small muted" style="margin-top:4px">${props.greetingSummary}</p>` : ''}
          ${props.proactiveInsights?.length ? html`<div class="ask-sutram-insights" aria-label="Proactive workspace insights">
            ${props.proactiveInsights.map((ins) => html`<button class="ask-sutram-insight-pill ${ins.tone ? 'tone-' + ins.tone : ''}" type="button" data-act="sutram.prompt" data-ws="${props.workspaceKey}" data-q="${ins.query}">${ins.label}</button>`)}
          </div>` : ''}
        </div>
      </div>

      <!-- Conversation History -->
      <div class="ask-sutram-messages" data-sutram-messages>
        ${props.messages.length ? props.messages.map((msg) => {
          const isSpeaking = speakingId === msg.id;
          return html`<div class="ask-sutram-msg ${msg.role === 'user' ? 'is-user' : 'is-assistant'} ${isSpeaking ? 'is-speaking' : ''}">
            <div style="white-space:pre-line">${msg.text}</div>
            ${msg.highlights?.length ? html`<ul class="small" style="margin:8px 0 0 18px">${msg.highlights.map((h) => html`<li>${h}</li>`)}</ul>` : ''}
            ${msg.cards?.length ? html`<div class="ask-sutram-cards">${msg.cards.map((c) => html`<div class="ask-sutram-rcard">
              <h5>${c.title}</h5>
              ${c.items.map((it) => html`<div class="ask-sutram-rcard-row"><span class="muted">${it.label}</span>${badge(it.value, it.tone || 'gray')}</div>`)}
            </div>`)}</div>` : ''}
            ${msg.navLinks?.length ? html`<div class="page-actions" style="margin-top:8px">
              ${msg.navLinks.map((lnk) => html`<a class="btn btn-sm" href="${lnk.href}">${lnk.label} →</a>`)}
            </div>` : ''}
            ${msg.pdfAttachment ? html`<div class="page-actions" style="margin-top:8px">
              <button class="btn btn-sm btn-primary" type="button" data-act="sutram.downloadPdf" data-ws="${props.workspaceKey}" data-msg-id="${msg.id}">Download PDF (${msg.pdfAttachment.filename})</button>
            </div>` : ''}
            ${msg.followUps?.length ? html`<div class="ask-sutram-followups">
              ${msg.followUps.map((fq) => html`<button class="btn btn-sm" type="button" data-act="sutram.prompt" data-ws="${props.workspaceKey}" data-q="${fq}">${fq}</button>`)}
            </div>` : ''}
            <div class="ask-sutram-msg-meta">
              <span>${msg.timestamp}${msg.sourceNote ? ` · ${msg.sourceNote}` : ''}${typeof msg.latencyMs === 'number' ? ` · ${msg.latencyMs}ms` : ''}</span>
              ${msg.role === 'assistant' ? html`<span class="page-actions">
                <button class="btn btn-sm" type="button" data-act="${isSpeaking ? 'sutram.stopSpeak' : 'sutram.replayMsg'}" data-ws="${props.workspaceKey}" data-msg-id="${msg.id}">
                  ${isSpeaking ? 'Stop Voice' : 'Replay'}
                </button>
                <button class="btn btn-sm" type="button" data-act="sutram.copyMsg" data-ws="${props.workspaceKey}" data-msg-id="${msg.id}">Copy</button>
              </span>` : ''}
            </div>
          </div>`;
        }) : html`<div class="muted small">Ask a question by typing below, clicking the microphone, or selecting a workspace insight above.</div>`}
      </div>

      <!-- Input Area -->
      <div class="ask-sutram-input-bar">
        <form data-submit="sutram.send" data-ws="${props.workspaceKey}" data-role="${props.role}" data-agency="${props.agencyId}" data-client="${props.clientId || ''}">
          <div class="ask-sutram-input-row">
            <select aria-label="Recognition language" data-act="sutram.setLang" data-ws="${props.workspaceKey}" style="width:auto">
              <option value="en-IN" ${settings.recognitionLang === 'en-IN' ? 'selected' : ''}>EN-IN</option>
              <option value="en-US" ${settings.recognitionLang === 'en-US' ? 'selected' : ''}>EN-US</option>
              <option value="hi-IN" ${settings.recognitionLang === 'hi-IN' ? 'selected' : ''}>HI</option>
            </select>
            <input name="question" type="text" required data-sutram-input placeholder="Ask about deliverables, approvals, MRR, contracts, or any Sutram module..." value="${props.draftText}" />
            <button class="btn ${state === 'listening' ? 'btn-primary' : ''}" type="button" data-act="${state === 'listening' ? 'sutram.stopMic' : 'sutram.startMic'}" data-ws="${props.workspaceKey}" aria-label="${state === 'listening' ? 'Stop listening' : 'Start voice input'}" title="${recSupported ? 'Voice input' : 'Voice input unavailable in this browser'}">
              ${state === 'listening' ? 'Stop Mic' : 'Mic'}
            </button>
            ${state === 'speaking' ? html`<button class="btn" type="button" data-act="sutram.stopSpeak" data-ws="${props.workspaceKey}">Stop Response</button>` : ''}
            ${state === 'thinking' ? html`<button class="btn" type="button" data-act="sutram.cancelRequest" data-ws="${props.workspaceKey}">Stop Response</button>` : ''}
            ${settings.voiceConversationMode ? html`<button class="btn" type="button" data-act="sutram.endConversation" data-ws="${props.workspaceKey}">End Loop</button>` : ''}
            <button class="btn btn-primary" type="submit">Send</button>
          </div>
        </form>
        <div class="page-actions" style="margin-top:10px">
          ${props.suggestedPrompts.map((p) => html`<button class="btn btn-sm" type="button" data-act="sutram.prompt" data-ws="${props.workspaceKey}" data-role="${props.role}" data-agency="${props.agencyId}" data-client="${props.clientId || ''}" data-q="${p}">${p}</button>`)}
        </div>
      </div>
    </div>
  </section>`;
}
