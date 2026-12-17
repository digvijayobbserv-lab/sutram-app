import { viewState, rerender, toast } from '../app/core.ts';
import { currentSession } from '../data/authClient.ts';
import { AskSutramPanel } from './AskSutramPanel.ts';
import { sutramVoice } from '../voice/sutramVoiceController.ts';
import type {
  RecognitionLang,
  SutramChatMessage,
  SutramNavLink,
  SutramResponseCard,
  WorkspaceRoleKey,
} from '../voice/speech.types.ts';

export interface SutramPanelState {
  messages: SutramChatMessage[];
  draftText: string;
  showSettings: boolean;
  minimized: boolean;
  notice: string | null;
  thinkingDetail: string;
  context: Record<string, unknown>;
  fallbackFn?: (q: string) => string;
  cardsFn?: (q: string) => SutramResponseCard[];
  navFn?: (q: string) => SutramNavLink[];
  role: WorkspaceRoleKey;
  agencyId: string;
  clientId?: string;
}

export function getSutramState(wsKey: string): SutramPanelState {
  return viewState<SutramPanelState>(`sutram:panel:${wsKey}`, {
    messages: [],
    draftText: '',
    showSettings: false,
    minimized: false,
    notice: null,
    thinkingDetail: '',
    context: {},
    role: 'agency_admin',
    agencyId: '',
  });
}

let msgSeq = 0;
function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function renderWorkspaceAskSutram(opts: {
  workspaceKey: string;
  role: WorkspaceRoleKey;
  agencyId: string;
  clientId?: string;
  userName: string;
  greetingSummary: string;
  suggestedPrompts: string[];
  context: Record<string, unknown>;
  fallbackFn?: (q: string) => string;
  cardsFn?: (q: string) => SutramResponseCard[];
  navFn?: (q: string) => SutramNavLink[];
}) {
  const st = getSutramState(opts.workspaceKey);
  st.role = opts.role;
  st.agencyId = opts.agencyId;
  st.clientId = opts.clientId;
  st.context = opts.context;
  st.fallbackFn = opts.fallbackFn;
  st.cardsFn = opts.cardsFn;
  st.navFn = opts.navFn;

  sutramVoice.bindCallbacks({
    onInterimTranscript: (txt) => {
      st.draftText = txt;
      const inp = document.querySelector<HTMLInputElement>('[data-sutram-input]');
      if (inp) inp.value = txt;
    },
    onFinalTranscript: (txt, autoSend) => {
      st.draftText = txt;
      const inp = document.querySelector<HTMLInputElement>('[data-sutram-input]');
      if (inp) inp.value = txt;
      if (autoSend) {
        void submitSutramQuestion(opts.workspaceKey, txt);
      } else {
        sutramVoice.setState('idle');
      }
    },
    onNotice: (msg) => {
      st.notice = msg;
      rerender();
    },
    onSpeakingMessageChange: () => {
      rerender();
    },
  });

  return AskSutramPanel({
    workspaceKey: opts.workspaceKey,
    role: opts.role,
    agencyId: opts.agencyId,
    clientId: opts.clientId,
    userName: opts.userName,
    greetingSummary: opts.greetingSummary,
    suggestedPrompts: opts.suggestedPrompts,
    messages: st.messages,
    draftText: st.draftText,
    showSettings: st.showSettings,
    minimized: st.minimized,
    notice: st.notice,
    thinkingDetail: st.thinkingDetail,
  });
}

let activeReqId = 0;

export async function submitSutramQuestion(wsKey: string, rawQuestion: string): Promise<void> {
  const q = String(rawQuestion || '').trim();
  if (!q) return;
  const st = getSutramState(wsKey);
  const reqId = ++activeReqId;

  st.draftText = '';
  st.notice = null;
  st.messages = [
    ...st.messages,
    { id: `u_${++msgSeq}`, role: 'user', text: q, timestamp: nowTime() },
  ];
  sutramVoice.stopSpeaking();
  sutramVoice.setState('thinking', 'Reviewing authorized workspace data...');
  rerender();

  let answer = '';
  let highlights: string[] = [];
  let sourceNote = `Authorized ${st.role.replace(/_/g, ' ')} records`;
  let modelUsed = '';
  let pdfAttachment: { filename: string; mimeType: string; base64: string } | undefined;

  try {
    const sess = currentSession();
    const endpoint = st.role === 'client' && st.clientId ? '/api/client/copilot' : '/api/ask/sutram';
    const payload =
      st.role === 'client' && st.clientId
        ? {
            agencyId: st.agencyId,
            clientId: st.clientId,
            question: q,
            isCommercial: Boolean((st.context as any).isCommercial),
            context: (st.context as any).copilotContext || st.context,
          }
        : {
            agencyId: st.agencyId,
            clientId: st.clientId || '',
            role: st.role,
            question: q,
            context: st.context,
          };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sess?.accessToken ? { Authorization: 'Bearer ' + sess.accessToken } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.result?.answer) {
      answer = data.result.answer;
      highlights = Array.isArray(data.result.highlights) ? data.result.highlights : [];
      sourceNote = data.result.sourceNote || sourceNote;
      modelUsed = data.result.modelUsed || '';
      if (data.result.pdfAttachment) pdfAttachment = data.result.pdfAttachment;
    }
  } catch {
    // Fall back gracefully to deterministic workspace answer
  }

  if (reqId !== activeReqId) return; // Interrupted by newer query

  if (!answer && st.fallbackFn) {
    answer = st.fallbackFn(q);
  }
  if (!answer) {
    answer = 'No authorized records matched your query. Try asking about deliverables, approvals, or billing.';
  }

  const cards = st.cardsFn ? st.cardsFn(q) : [];
  const navLinks = st.navFn ? st.navFn(q) : [];
  const msgId = `a_${++msgSeq}`;

  st.messages = [
    ...st.messages,
    {
      id: msgId,
      role: 'assistant',
      text: answer,
      timestamp: nowTime(),
      sourceNote,
      highlights,
      cards,
      navLinks,
      pdfAttachment,
      modelUsed,
    },
  ];
  sutramVoice.setState('idle');
  rerender();

  const settings = sutramVoice.getSettings();
  if (!settings.muted && settings.voiceOutputEnabled) {
    sutramVoice.speakText(answer, { messageId: msgId });
  }
}

export const sutramActions: Record<string, (el: HTMLElement) => void> = {
  'sutram.prompt': (el) => {
    const ws = el.dataset.ws || '';
    const q = el.dataset.q || '';
    sutramVoice.updateSettings({ voiceUnlocked: true });
    void submitSutramQuestion(ws, q);
  },
  'sutram.startMic': () => {
    sutramVoice.startListening();
  },
  'sutram.stopMic': () => {
    sutramVoice.stopListening();
  },
  'sutram.stopSpeak': () => {
    sutramVoice.stopSpeaking();
    rerender();
  },
  'sutram.endConversation': () => {
    sutramVoice.updateSettings({ voiceConversationMode: false });
    sutramVoice.stopAll();
    rerender();
  },
  'sutram.toggleMute': () => {
    const cur = sutramVoice.getSettings();
    sutramVoice.updateSettings({ muted: !cur.muted, voiceUnlocked: true });
    rerender();
  },
  'sutram.toggleVoiceMode': () => {
    const cur = sutramVoice.getSettings();
    const next = !cur.voiceConversationMode;
    sutramVoice.updateSettings({ voiceConversationMode: next, voiceUnlocked: true });
    if (!next) sutramVoice.stopAll();
    rerender();
  },
  'sutram.toggleSettings': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.showSettings = !st.showSettings;
    rerender();
  },
  'sutram.toggleMinimize': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.minimized = !st.minimized;
    if (st.minimized) sutramVoice.stopAll();
    rerender();
  },
  'sutram.clearHistory': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.messages = [];
    sutramVoice.stopAll();
    rerender();
  },
  'sutram.dismissNotice': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.notice = null;
    rerender();
  },
  'sutram.setLang': (el) => {
    const sel = el as HTMLSelectElement;
    sutramVoice.updateSettings({ recognitionLang: (sel.value || 'en-IN') as RecognitionLang });
    rerender();
  },
  'sutram.setVoice': (el) => {
    const sel = el as HTMLSelectElement;
    sutramVoice.updateSettings({ preferredVoiceURI: sel.value || '' });
  },
  'sutram.setRate': (el) => {
    const inp = el as HTMLInputElement;
    sutramVoice.updateSettings({ rate: Number(inp.value || 0.95) });
    rerender();
  },
  'sutram.toggleVoiceOutput': (el) => {
    const chk = el as HTMLInputElement;
    sutramVoice.updateSettings({ voiceOutputEnabled: chk.checked });
    rerender();
  },
  'sutram.toggleAutoSend': (el) => {
    const chk = el as HTMLInputElement;
    sutramVoice.updateSettings({ autoSendVoice: chk.checked });
    rerender();
  },
  'sutram.toggleReducedMotion': (el) => {
    const chk = el as HTMLInputElement;
    sutramVoice.updateSettings({ reducedMotion: chk.checked });
    rerender();
  },
  'sutram.testVoice': () => {
    sutramVoice.updateSettings({ muted: false, voiceOutputEnabled: true, voiceUnlocked: true });
    sutramVoice.speakText('Hello! I am Ask Sutram, your intelligent agency assistant. Ready to assist you.', { force: true });
  },
  'sutram.resetVoice': () => {
    sutramVoice.resetSettings();
    rerender();
  },
  'sutram.replayMsg': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    const msg = st.messages.find((m) => m.id === el.dataset.msgId);
    if (!msg) return;
    sutramVoice.updateSettings({ muted: false, voiceUnlocked: true });
    sutramVoice.speakText(msg.text, { messageId: msg.id, force: true });
    rerender();
  },
  'sutram.copyMsg': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    const msg = st.messages.find((m) => m.id === el.dataset.msgId);
    if (!msg) return;
    navigator.clipboard?.writeText(msg.text);
    toast('Response copied to clipboard.', 'success');
  },
  'sutram.downloadPdf': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    const msg = st.messages.find((m) => m.id === el.dataset.msgId);
    const pdf = msg?.pdfAttachment;
    if (!pdf?.base64) return;
    const bin = atob(pdf.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: pdf.mimeType || 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pdf.filename || 'Sutram_Report.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  },
};

export const sutramSubmits: Record<string, (el: HTMLElement) => void> = {
  'sutram.send': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const ws = form.dataset.ws || '';
    const q = String(new FormData(form).get('question') || '');
    sutramVoice.updateSettings({ voiceUnlocked: true });
    void submitSutramQuestion(ws, q);
  },
};
