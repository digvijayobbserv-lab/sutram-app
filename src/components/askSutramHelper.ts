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
  IntelligenceMode,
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

export interface SutramChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: SutramChatMessage[];
}

export interface SutramAttachmentDraft {
  name: string;
  mimeType?: string;
  text?: string;
  pdfBase64?: string;
}

export interface SutramPanelState {
  messages: SutramChatMessage[];
  chats: SutramChatSession[];
  activeChatId: string;
  showHistory: boolean;
  renamingChatId: string | null;
  pendingDoc: SutramAttachmentDraft | null;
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
  userName?: string;
  loadedScopeKey?: string;
}

function threadStorageKey(userId: string, wsKey: string, role: WorkspaceRoleKey, clientId?: string): string {
  return `sutram:chats:v1:${userId || 'anon'}:${wsKey}:${role}:${clientId || ''}`;
}

function createChatSession(title = 'New Conversation', messages: SutramChatMessage[] = []): SutramChatSession {
  return {
    id: `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    updatedAt: new Date().toISOString(),
    messages,
  };
}

function stripAttachmentForStorage(messages: SutramChatMessage[]): SutramChatMessage[] {
  return messages.slice(-30).map((m) => ({
    ...m,
    isStreaming: false,
    pdfAttachment: undefined,
  }));
}

function persistWorkspaceChats(st: SutramPanelState, wsKey: string): void {
  try {
    const sess = currentSession();
    const uid = sess?.userId || 'anon';
    const key = threadStorageKey(uid, wsKey, st.role, st.clientId);
    const synced = st.chats.map((c) =>
      c.id === st.activeChatId
        ? { ...c, updatedAt: new Date().toISOString(), messages: stripAttachmentForStorage(st.messages) }
        : { ...c, messages: stripAttachmentForStorage(c.messages) },
    );
    localStorage.setItem(key, JSON.stringify({ activeChatId: st.activeChatId, chats: synced.slice(0, 15) }));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

function ensureWorkspaceChatsLoaded(st: SutramPanelState, wsKey: string): void {
  const sess = currentSession();
  const uid = sess?.userId || 'anon';
  const scopeKey = threadStorageKey(uid, wsKey, st.role, st.clientId);
  if (st.loadedScopeKey === scopeKey && st.chats.length > 0) return;

  st.loadedScopeKey = scopeKey;
  try {
    const raw = localStorage.getItem(scopeKey);
    if (raw) {
      const parsed = JSON.parse(raw) as { activeChatId?: string; chats?: SutramChatSession[] };
      if (Array.isArray(parsed.chats) && parsed.chats.length > 0) {
        st.chats = parsed.chats;
        const active = parsed.chats.find((c) => c.id === parsed.activeChatId) || parsed.chats[0];
        st.activeChatId = active.id;
        st.messages = Array.isArray(active.messages) ? active.messages : [];
        return;
      }
    }
  } catch {
    // Fallback to clean session
  }
  const fresh = createChatSession();
  st.chats = [fresh];
  st.activeChatId = fresh.id;
  st.messages = [];
}

function syncActiveChatSnapshot(st: SutramPanelState, wsKey: string, firstQuestionForTitle?: string): void {
  const idx = st.chats.findIndex((c) => c.id === st.activeChatId);
  if (idx === -1) {
    const fresh = createChatSession(firstQuestionForTitle ? firstQuestionForTitle.slice(0, 42) : 'New Conversation', st.messages);
    st.chats = [fresh, ...st.chats];
    st.activeChatId = fresh.id;
  } else {
    const cur = st.chats[idx];
    const nextTitle =
      cur.title === 'New Conversation' && firstQuestionForTitle
        ? firstQuestionForTitle.trim().slice(0, 42) + (firstQuestionForTitle.trim().length > 42 ? '...' : '')
        : cur.title;
    st.chats[idx] = { ...cur, title: nextTitle, updatedAt: new Date().toISOString(), messages: st.messages };
  }
  persistWorkspaceChats(st, wsKey);
}

export function getSutramState(wsKey: string): SutramPanelState {
  return viewState<SutramPanelState>(`sutram:panel:${wsKey}`, {
    messages: [],
    chats: [],
    activeChatId: '',
    showHistory: false,
    renamingChatId: null,
    pendingDoc: null,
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
    st.chats = [];
    st.activeChatId = '';
    st.loadedScopeKey = '';
    st.pendingDoc = null;
    st.notice = null;
    sutramVoice.stopAll();
  }
  st.role = opts.role;
  st.agencyId = opts.agencyId;
  st.clientId = opts.clientId;
  st.userName = opts.userName;
  st.context = opts.context;
  st.fallbackFn = opts.fallbackFn;
  st.cardsFn = opts.cardsFn;
  st.navFn = opts.navFn;
  ensureWorkspaceChatsLoaded(st, opts.workspaceKey);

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
    chats: st.chats,
    activeChatId: st.activeChatId,
    showHistory: st.showHistory,
    renamingChatId: st.renamingChatId,
    pendingDoc: st.pendingDoc,
    draftText: st.draftText,
    showSettings: st.showSettings,
    minimized: st.minimized,
    notice: st.notice,
    thinkingDetail: st.thinkingDetail,
  });
}

let activeReqId = 0;
let activeAbortController: AbortController | null = null;

export async function submitSutramQuestion(
  wsKey: string,
  rawQuestion: string,
  opts: { skipAppendUser?: boolean } = {},
): Promise<void> {
  const q = String(rawQuestion || '').trim();
  if (!q) return;
  const st = getSutramState(wsKey);
  ensureWorkspaceChatsLoaded(st, wsKey);
  const reqId = ++activeReqId;
  const startedAt = Date.now();
  try { activeAbortController?.abort(); } catch {}
  activeAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;

  const history = st.messages.filter((m) => !m.isStreaming).slice(-8).map((m) => ({ role: m.role, text: m.text }));
  const attachedDoc = st.pendingDoc;
  st.pendingDoc = null;
  st.draftText = '';
  st.notice = null;
  if (!opts.skipAppendUser) {
    st.messages = [
      ...st.messages,
      {
        id: `u_${++msgSeq}`,
        role: 'user',
        text: q,
        timestamp: nowTime(),
        attachmentName: attachedDoc?.name,
      },
    ];
  }
  const streamMsgId = `a_${++msgSeq}`;
  st.messages = [
    ...st.messages,
    {
      id: streamMsgId,
      role: 'assistant',
      text: '',
      timestamp: nowTime(),
      sourceNote: 'Analyzing...',
      isStreaming: true,
      questionText: q,
    },
  ];
  syncActiveChatSnapshot(st, wsKey, q);
  sutramVoice.stopSpeaking();
  sutramVoice.setState('thinking', attachedDoc ? `Analyzing ${attachedDoc.name}` : 'Analysing your workspace data');
  rerender();

  let answer = '';
  let highlights: string[] = [];
  let followUps: string[] = [];
  let sourceNote = `Authorized ${st.role.replace(/_/g, ' ')} records`;
  let modelUsed = '';
  let intelligenceMode: IntelligenceMode = 'business';
  let pdfAttachment: { filename: string; mimeType: string; base64: string } | undefined;
  let kbLinks: SutramNavLink[] = [];

  // Instant zero-latency deterministic path for Sutram platform/module help queries
  if (
    !attachedDoc &&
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
      intelligenceMode = 'business';
    }
  }

  if (!answer) {
    try {
      const sess = currentSession();
      const userTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
      const userDisplayName = st.userName || sess?.email?.split('@')[0] || '';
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
              userName: userDisplayName,
              timeZone: userTz,
            }
          : {
              agencyId: st.agencyId,
              clientId: st.clientId || '',
              role: st.role,
              question: q,
              context: st.context,
              history,
              userName: userDisplayName,
              timeZone: userTz,
              document: attachedDoc || undefined,
              stream: true,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sess?.accessToken ? { Authorization: 'Bearer ' + sess.accessToken } : {}),
        },
        signal: activeAbortController?.signal,
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let lastPaintAt = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done || reqId !== activeReqId) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const evMatch = frame.match(/^event:\s*(.+)$/m);
            const dataMatch = frame.match(/^data:\s*(.+)$/m);
            if (!dataMatch) continue;
            const evName = (evMatch?.[1] || 'message').trim();
            try {
              const parsed = JSON.parse(dataMatch[1]);
              if (evName === 'meta') {
                if (parsed.intelligenceMode) intelligenceMode = parsed.intelligenceMode;
                if (parsed.sourceNote) sourceNote = parsed.sourceNote;
                if (parsed.modelUsed) modelUsed = parsed.modelUsed;
              } else if (evName === 'delta' && parsed.delta) {
                answer += String(parsed.delta);
                const nowMs = Date.now();
                if (nowMs - lastPaintAt > 50) {
                  lastPaintAt = nowMs;
                  st.messages = st.messages.map((m) =>
                    m.id === streamMsgId ? { ...m, text: answer, sourceNote, intelligenceMode } : m,
                  );
                  rerender();
                }
              } else if (evName === 'done' && parsed.result) {
                const r = parsed.result;
                answer = r.answer || answer;
                highlights = Array.isArray(r.highlights) ? r.highlights : [];
                followUps = Array.isArray(r.followUps) ? r.followUps : [];
                sourceNote = r.sourceNote || sourceNote;
                modelUsed = r.modelUsed || modelUsed;
                if (r.intelligenceMode) intelligenceMode = r.intelligenceMode;
                if (r.pdfAttachment) pdfAttachment = r.pdfAttachment;
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }
      } else {
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.result?.answer) {
          answer = data.result.answer;
          highlights = Array.isArray(data.result.highlights) ? data.result.highlights : [];
          followUps = Array.isArray(data.result.followUps) ? data.result.followUps : [];
          sourceNote = data.result.sourceNote || sourceNote;
          modelUsed = data.result.modelUsed || '';
          if (data.result.intelligenceMode) intelligenceMode = data.result.intelligenceMode;
          if (data.result.pdfAttachment) pdfAttachment = data.result.pdfAttachment;
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || reqId !== activeReqId) {
        return;
      }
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

  const isGeneral = intelligenceMode === 'general';
  const cards = !isGeneral && st.cardsFn ? st.cardsFn(q) : [];
  const customNav = !isGeneral && st.navFn ? st.navFn(q) : [];
  const autoKbNav = isGeneral ? [] : getRoleQuickNavigationLinks(st.role, q, st.agencyId, st.clientId);
  const seenNav = new Set<string>();
  const navLinks: SutramNavLink[] = [];
  for (const l of [...kbLinks, ...customNav, ...autoKbNav]) {
    if (!l?.href || seenNav.has(l.href)) continue;
    seenNav.add(l.href);
    navLinks.push(l);
  }

  const latencyMs = Date.now() - startedAt;

  st.messages = st.messages.map((m) =>
    m.id === streamMsgId
      ? {
          ...m,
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
          intelligenceMode,
          isStreaming: false,
          questionText: q,
        }
      : m,
  );
  syncActiveChatSnapshot(st, wsKey, q);
  sutramVoice.setState('idle');
  rerender();

  const settings = sutramVoice.getSettings();
  if (!settings.muted && settings.voiceOutputEnabled) {
    sutramVoice.speakText(answer, { messageId: streamMsgId });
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
  'sutram.cancelRequest': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    activeReqId++;
    try { activeAbortController?.abort(); } catch {}
    st.messages = st.messages.map((m) =>
      m.isStreaming
        ? { ...m, isStreaming: false, text: m.text || 'Response stopped by user.' }
        : m,
    );
    sutramVoice.stopSpeaking();
    sutramVoice.setState('idle');
    rerender();
  },
  'sutram.regenerateMsg': (el) => {
    const ws = el.dataset.ws || '';
    const st = getSutramState(ws);
    const idx = st.messages.findIndex((m) => m.id === el.dataset.msgId);
    if (idx === -1) return;
    const msg = st.messages[idx];
    const prevUser = [...st.messages.slice(0, idx)].reverse().find((m) => m.role === 'user');
    const q = msg.questionText || prevUser?.text || '';
    if (!q) return;
    st.messages = st.messages.filter((m) => m.id !== msg.id);
    sutramVoice.updateSettings({ voiceUnlocked: true });
    void submitSutramQuestion(ws, q, { skipAppendUser: true });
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
  'sutram.toggleHistory': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.showHistory = !st.showHistory;
    st.renamingChatId = null;
    rerender();
  },
  'sutram.newChat': (el) => {
    const ws = el.dataset.ws || '';
    const st = getSutramState(ws);
    ensureWorkspaceChatsLoaded(st, ws);
    syncActiveChatSnapshot(st, ws);
    const fresh = createChatSession();
    st.chats = [fresh, ...st.chats.filter((c) => c.messages.length > 0)];
    st.activeChatId = fresh.id;
    st.messages = [];
    st.pendingDoc = null;
    st.renamingChatId = null;
    sutramVoice.stopAll();
    persistWorkspaceChats(st, ws);
    rerender();
  },
  'sutram.selectChat': (el) => {
    const ws = el.dataset.ws || '';
    const chatId = el.dataset.chatId || '';
    const st = getSutramState(ws);
    ensureWorkspaceChatsLoaded(st, ws);
    syncActiveChatSnapshot(st, ws);
    const target = st.chats.find((c) => c.id === chatId);
    if (!target) return;
    st.activeChatId = target.id;
    st.messages = Array.isArray(target.messages) ? [...target.messages] : [];
    st.renamingChatId = null;
    sutramVoice.stopAll();
    persistWorkspaceChats(st, ws);
    rerender();
  },
  'sutram.startRenameChat': (el) => {
    const ws = el.dataset.ws || '';
    const st = getSutramState(ws);
    st.renamingChatId = el.dataset.chatId || null;
    rerender();
  },
  'sutram.cancelRenameChat': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.renamingChatId = null;
    rerender();
  },
  'sutram.deleteChat': (el) => {
    const ws = el.dataset.ws || '';
    const chatId = el.dataset.chatId || '';
    const st = getSutramState(ws);
    ensureWorkspaceChatsLoaded(st, ws);
    st.chats = st.chats.filter((c) => c.id !== chatId);
    if (!st.chats.length) {
      const fresh = createChatSession();
      st.chats = [fresh];
    }
    if (st.activeChatId === chatId) {
      st.activeChatId = st.chats[0].id;
      st.messages = [...st.chats[0].messages];
    }
    st.renamingChatId = null;
    sutramVoice.stopAll();
    persistWorkspaceChats(st, ws);
    rerender();
  },
  'sutram.pickDoc': (el) => {
    const ws = el.dataset.ws || '';
    const st = getSutramState(ws);
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.txt,.md,.csv,.json,.pdf';
    inp.onchange = async () => {
      const file = inp.files?.[0];
      if (!file) return;
      if (file.size > 1_800_000) {
        toast('Please attach a file smaller than 1.8 MB.', 'warning');
        return;
      }
      const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
      if (isPdf) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          st.pendingDoc = { name: file.name, mimeType: 'application/pdf', pdfBase64: base64 };
          st.notice = `Attached PDF "${file.name}". Ask any question to analyze it.`;
          rerender();
        };
        reader.readAsDataURL(file);
      } else {
        const txt = await file.text();
        st.pendingDoc = { name: file.name, mimeType: file.type || 'text/plain', text: txt.slice(0, 35000) };
        st.notice = `Attached "${file.name}". Ask any question to analyze it.`;
        rerender();
      }
    };
    inp.click();
  },
  'sutram.clearDoc': (el) => {
    const st = getSutramState(el.dataset.ws || '');
    st.pendingDoc = null;
    st.notice = null;
    rerender();
  },
  'sutram.clearHistory': (el) => {
    const ws = el.dataset.ws || '';
    const st = getSutramState(ws);
    ensureWorkspaceChatsLoaded(st, ws);
    syncActiveChatSnapshot(st, ws);
    const fresh = createChatSession();
    st.chats = [fresh, ...st.chats.filter((c) => c.messages.length > 0)];
    st.activeChatId = fresh.id;
    st.messages = [];
    st.pendingDoc = null;
    sutramVoice.stopAll();
    persistWorkspaceChats(st, ws);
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
    sutramVoice.updateSettings({ rate: Number(inp.value || 1.0) });
    rerender();
  },
  'sutram.setPitch': (el) => {
    const inp = el as HTMLInputElement;
    sutramVoice.updateSettings({ pitch: Number(inp.value || 0.98) });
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
  'sutram.renameChatSubmit': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const ws = form.dataset.ws || '';
    const chatId = form.dataset.chatId || '';
    const nextTitle = String(new FormData(form).get('title') || '').trim();
    const st = getSutramState(ws);
    if (nextTitle) {
      st.chats = st.chats.map((c) => (c.id === chatId ? { ...c, title: nextTitle.slice(0, 60) } : c));
      persistWorkspaceChats(st, ws);
    }
    st.renamingChatId = null;
    rerender();
  },
};
