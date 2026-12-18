import { viewState, rerender, toast } from '../app/core.ts';
import { currentSession } from '../data/authClient.ts';
import { AskSutramPanel, type ProactiveInsight } from './AskSutramPanel.ts';
import { sutramVoice } from '../voice/sutramVoiceController.ts';
import {
  buildModuleExplanationAnswer,
  getRoleQuickNavigationLinks,
  getRoleSuggestedPrompts,
  isProductHelpQuery,
} from '../core/sutramKnowledgeBase.ts';
import type {
  RecognitionLang,
  SutramChatMessage,
  SutramNavLink,
  SutramResponseCard,
  WorkspaceRoleKey,
} from '../voice/speech.types.ts';

function buildProactiveInsights(role: WorkspaceRoleKey, context: Record<string, unknown>): ProactiveInsight[] {
  const insights: ProactiveInsight[] = [];
  const pendingApp = Number(context.pendingApprovalsCount || 0);
  const delayed = Number(context.delayedCount || 0);
  const openTasks = Number(context.openTasksCount || context.pendingTasksCount || context.contentTasksCount || 0);
  const draftInv = Number(context.draftInvoicesCount || 0);

  if (role === 'agency_admin' || role === 'operations') {
    insights.push({ label: 'Today’s Priorities', query: 'What are my top priorities today across clients and deliverables?', tone: 'red' });
    insights.push({ label: 'Clients Needing Attention', query: 'Which clients are At Risk or Need Attention today and why?', tone: 'amber' });
    insights.push({ label: 'Pending Approvals & Deadlines', query: 'Which approvals and deliverables are due soon or overdue?' });
    insights.push({ label: 'Growth & Upsell Signals', query: 'Which clients have cross-sell or upsell opportunities right now?' });
  } else if (role === 'finance') {
    insights.push({ label: 'Pending Invoices & Ageing', query: 'Give me client-wise pending invoices and overdue ageing.', tone: 'red' });
    if (draftInv > 0) insights.push({ label: `${draftInv} Draft Invoice(s)`, query: 'Which invoices are still in draft or pending generation?', tone: 'amber' });
    insights.push({ label: '60-Day Cashflow & TDS', query: 'What is our 60-day expected cashflow and TDS status?' });
    insights.push({ label: 'Download Invoice PDF', query: 'Generate a downloadable PDF report of client-wise pending invoices.' });
  } else if (role === 'account_manager') {
    insights.push({ label: pendingApp > 0 ? `${pendingApp} Pending Approval(s)` : 'Approval Queue', query: 'Show deliverables waiting for AM review or client approval.', tone: pendingApp ? 'amber' : 'neutral' });
    if (delayed > 0) insights.push({ label: `${delayed} Delayed Item(s)`, query: 'Which deliverables are delayed across my accounts and what is blocking them?', tone: 'red' });
    insights.push({ label: 'Client Health & Risk', query: 'Which accounts need immediate attention today?' });
    insights.push({ label: 'White-Space Upsell', query: 'Which of my accounts have rule-backed cross-sell opportunities?' });
  } else if (role === 'execution') {
    insights.push({ label: openTasks > 0 ? `${openTasks} Active Task(s)` : 'Today’s Execution Queue', query: 'What execution tasks and live URL verifications are due today?', tone: 'red' });
    insights.push({ label: 'Blocked by Dependencies', query: 'Which execution deliverables are waiting on Content or strategy?' });
    insights.push({ label: 'Live URL Check Guide', query: 'How does Live Proof-of-Work URL verification work?' });
  } else if (role === 'content') {
    insights.push({ label: openTasks > 0 ? `${openTasks} Content Task(s)` : 'Assigned Briefs', query: 'What content briefs and articles are assigned to me today?', tone: 'red' });
    insights.push({ label: 'Revision Queue', query: 'Which content drafts have Revision Requested and what needs fixing?', tone: 'amber' });
    insights.push({ label: 'Content Studio Guide', query: 'How do AI First Draft and 1-Click Revision Resolver work?' });
  } else if (role === 'client') {
    const cPending = Number((context as any)?.copilotContext?.pendingApprovals?.length || 0);
    insights.push({ label: cPending > 0 ? `${cPending} Awaiting Your Approval` : 'Monthly Progress', query: 'How many deliverables are verified vs pending this month?', tone: cPending ? 'amber' : 'neutral' });
    insights.push({ label: 'AI Quality Scores', query: 'Show items awaiting my approval along with their AI quality scores.' });
    insights.push({ label: 'Contract & Scope', query: 'Show my signed onboarding agreement and scope summary.' });
    if ((context as any)?.isCommercial) {
      insights.push({ label: 'Invoices & Payments', query: 'What is my latest invoice status and pending payment amount?' });
    }
  }
  return insights.slice(0, 4);
}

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
  // Strict workspace/client session isolation: clear cached thread if role or scoped client changed
  if ((st.role && st.role !== opts.role) || ((st.clientId || '') !== (opts.clientId || ''))) {
    st.messages = [];
    st.notice = null;
    sutramVoice.stopAll();
  }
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

  const effectivePrompts = opts.suggestedPrompts?.length ? opts.suggestedPrompts : getRoleSuggestedPrompts(opts.role);
  const proactiveInsights = buildProactiveInsights(opts.role, opts.context);

  return AskSutramPanel({
    workspaceKey: opts.workspaceKey,
    role: opts.role,
    agencyId: opts.agencyId,
    clientId: opts.clientId,
    userName: opts.userName,
    greetingSummary: opts.greetingSummary,
    suggestedPrompts: effectivePrompts,
    proactiveInsights,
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
  const startedAt = Date.now();

  const history = st.messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
  st.draftText = '';
  st.notice = null;
  st.messages = [
    ...st.messages,
    { id: `u_${++msgSeq}`, role: 'user', text: q, timestamp: nowTime() },
  ];
  sutramVoice.stopSpeaking();
  sutramVoice.setState('thinking', 'Analysing your workspace data');
  rerender();

  let answer = '';
  let highlights: string[] = [];
  let followUps: string[] = [];
  let sourceNote = `Authorized ${st.role.replace(/_/g, ' ')} records`;
  let modelUsed = '';
  let pdfAttachment: { filename: string; mimeType: string; base64: string } | undefined;
  let kbLinks: SutramNavLink[] = [];

  // Instant zero-latency deterministic path for Sutram platform/module help queries
  if (
    isProductHelpQuery(q) &&
    !/\b(generate|download|create|show|list)\b.*\b(pdf|invoice|contract|mrr|overdue)\b|vardaan|aranya|kaveri|nirmaan|zestora/i.test(q)
  ) {
    const kbOut = buildModuleExplanationAnswer(q, st.role, st.agencyId, st.clientId);
    if (kbOut) {
      answer = kbOut.answer;
      highlights = kbOut.highlights;
      kbLinks = kbOut.links;
      followUps = kbOut.followUps;
      sourceNote = 'Sutram Knowledge Base Registry';
      modelUsed = 'knowledge-base-fastpath';
    }
  }

  if (!answer) {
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
              history,
            }
          : {
              agencyId: st.agencyId,
              clientId: st.clientId || '',
              role: st.role,
              question: q,
              context: st.context,
              history,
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
        followUps = Array.isArray(data.result.followUps) ? data.result.followUps : [];
        sourceNote = data.result.sourceNote || sourceNote;
        modelUsed = data.result.modelUsed || '';
        if (data.result.pdfAttachment) pdfAttachment = data.result.pdfAttachment;
      }
    } catch {
      // Fall back gracefully to deterministic workspace answer
    }
  }

  if (reqId !== activeReqId) return; // Interrupted by newer query or Cancel

  if (!answer && st.fallbackFn) {
    answer = st.fallbackFn(q);
  }
  if (!answer) {
    const kbFallback = buildModuleExplanationAnswer(q, st.role, st.agencyId, st.clientId);
    if (kbFallback) {
      answer = kbFallback.answer;
      highlights = kbFallback.highlights;
      kbLinks = kbFallback.links;
      followUps = kbFallback.followUps;
      sourceNote = 'Sutram Knowledge Base Registry';
    } else {
      answer = 'No authorized records matched your query. Try asking about deliverables, approvals, client health, contracts, or invoices.';
    }
  }

  const cards = st.cardsFn ? st.cardsFn(q) : [];
  const customNav = st.navFn ? st.navFn(q) : [];
  const autoKbNav = getRoleQuickNavigationLinks(st.role, q, st.agencyId, st.clientId);
  const seenNav = new Set<string>();
  const navLinks: SutramNavLink[] = [];
  for (const l of [...kbLinks, ...customNav, ...autoKbNav]) {
    if (!l?.href || seenNav.has(l.href)) continue;
    seenNav.add(l.href);
    navLinks.push(l);
  }

  const latencyMs = Date.now() - startedAt;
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
      navLinks: navLinks.slice(0, 3),
      followUps: followUps.slice(0, 3),
      pdfAttachment,
      latencyMs,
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
  'sutram.cancelRequest': () => {
    activeReqId++;
    sutramVoice.stopSpeaking();
    sutramVoice.setState('idle');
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
