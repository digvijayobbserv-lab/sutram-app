import {
  DEFAULT_VOICE_SETTINGS,
  type ConversationState,
  type RecognitionLang,
  type VoiceOptionInfo,
  type VoiceSettings,
} from './speech.types.ts';
import { chunkSpeechText, detectResponseLanguage, summarizeForSpeech } from './speechTextSanitizer.ts';
import { selectBestVoice, toVoiceOptions } from './voiceSelection.ts';

const SETTINGS_KEY = 'sutram.voice.settings.v1';

type SpeechRecInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
};

export interface VoiceControllerCallbacks {
  onStateChange?: (state: ConversationState, detail?: string) => void;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript?: (text: string, autoSend: boolean) => void;
  onNotice?: (message: string | null) => void;
  onSpeakingMessageChange?: (messageId: string | null) => void;
  onVoicesLoaded?: (voices: VoiceOptionInfo[]) => void;
}

class SutramVoiceController {
  private state: ConversationState = 'idle';
  private settings: VoiceSettings = loadSettings();
  private recognition: SpeechRecInstance | null = null;
  private recSessionId = 0;
  private submittedSessions = new Set<number>();
  private speechToken = 0;
  private speakingMessageId: string | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  private voicesListenerBound = false;
  private activeWorkspaceKey = '';
  private callbacks: VoiceControllerCallbacks = {};
  private manualCancelRec = false;

  constructor() {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      this.initVoices();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.stopListening(true);
        }
      });
    }
  }

  public bindCallbacks(cb: VoiceControllerCallbacks): void {
    this.callbacks = cb;
  }

  public setWorkspaceKey(key: string): void {
    if (this.activeWorkspaceKey && this.activeWorkspaceKey !== key) {
      this.stopAll();
    }
    this.activeWorkspaceKey = key;
  }

  public getState(): ConversationState {
    return this.state;
  }

  public getSettings(): VoiceSettings {
    return { ...this.settings };
  }

  public getSpeakingMessageId(): string | null {
    return this.speakingMessageId;
  }

  public updateSettings(patch: Partial<VoiceSettings>): VoiceSettings {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    if (patch.muted === true || patch.voiceOutputEnabled === false) {
      this.stopSpeaking();
    }
    return this.getSettings();
  }

  public resetSettings(): VoiceSettings {
    this.settings = { ...DEFAULT_VOICE_SETTINGS };
    saveSettings(this.settings);
    this.stopSpeaking();
    return this.getSettings();
  }

  public isRecognitionSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public isSynthesisSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  public getAvailableVoices(): VoiceOptionInfo[] {
    if (this.isSynthesisSupported() && !this.voices.length) {
      this.voices = window.speechSynthesis.getVoices() || [];
    }
    return toVoiceOptions(this.voices);
  }

  private initVoices(): void {
    if (!this.isSynthesisSupported() || this.voicesListenerBound) return;
    const load = () => {
      this.voices = window.speechSynthesis.getVoices() || [];
      this.callbacks.onVoicesLoaded?.(toVoiceOptions(this.voices));
    };
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    this.voicesListenerBound = true;
  }

  public setState(next: ConversationState, detail?: string): void {
    this.state = next;
    if (typeof document !== 'undefined') {
      document.querySelectorAll<HTMLElement>('[data-sutram-avatar]').forEach((el) => {
        el.dataset.state = next;
        el.classList.remove('sutram-av-idle', 'sutram-av-listening', 'sutram-av-thinking', 'sutram-av-speaking', 'sutram-av-error');
        el.classList.add(`sutram-av-${next}`);
      });
      const labelEl = document.querySelector<HTMLElement>('[data-sutram-state-label]');
      if (labelEl) {
        labelEl.textContent =
          next === 'listening'
            ? 'Status: Listening to you'
            : next === 'thinking'
              ? `Status: ${detail || 'Analysing your workspace data'}`
              : next === 'speaking'
                ? 'Status: Responding'
                : next === 'error'
                  ? 'Text mode active'
                  : 'Status: Ready to assist you';
      }
    }
    this.callbacks.onStateChange?.(next, detail);
  }

  public startListening(): void {
    if (!this.isRecognitionSupported()) {
      this.setState('error');
      this.callbacks.onNotice?.('Voice input is unavailable in this browser. You can continue typing.');
      return;
    }

    // Natural interruption: cancel any active TTS playback immediately
    this.stopSpeaking();
    this.stopListening(true);
    this.updateSettings({ voiceUnlocked: true });

    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec: SpeechRecInstance = new Ctor();
    const sessionId = ++this.recSessionId;
    this.manualCancelRec = false;
    rec.lang = this.settings.recognitionLang || 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let latestTranscript = '';

    rec.onstart = () => {
      if (sessionId !== this.recSessionId) return;
      this.callbacks.onNotice?.(null);
      this.setState('listening');
    };

    rec.onresult = (ev: any) => {
      if (sessionId !== this.recSessionId || this.manualCancelRec) return;
      let interim = '';
      let finalStr = '';
      for (let i = ev.resultIndex || 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const part = String(res?.[0]?.transcript || '');
        if (res.isFinal) finalStr += part;
        else interim += part;
      }
      const combined = (finalStr || interim).trim();
      if (combined) {
        latestTranscript = combined;
        this.callbacks.onInterimTranscript?.(combined);
      }
      if (finalStr.trim() && !this.submittedSessions.has(sessionId)) {
        this.submittedSessions.add(sessionId);
        this.recognition = null;
        this.callbacks.onFinalTranscript?.(finalStr.trim(), this.settings.autoSendVoice);
      }
    };

    rec.onerror = (ev: any) => {
      if (sessionId !== this.recSessionId) return;
      const err = String(ev?.error || 'unknown');
      this.recognition = null;
      if (err === 'aborted' && this.manualCancelRec) {
        this.setState('idle');
        return;
      }
      this.setState('error');
      const msg =
        err === 'not-allowed' || err === 'service-not-allowed'
          ? 'Microphone access was denied. Enable microphone permission in your browser settings.'
          : err === 'no-speech'
            ? 'No speech was detected. Please try again.'
            : err === 'audio-capture'
              ? 'No microphone was found on this device.'
              : 'Voice recognition encountered a network or browser error. You can continue typing.';
      this.callbacks.onNotice?.(msg);
    };

    rec.onend = () => {
      if (sessionId !== this.recSessionId) return;
      this.recognition = null;
      if (this.manualCancelRec) {
        this.setState('idle');
        return;
      }
      if (latestTranscript && !this.submittedSessions.has(sessionId)) {
        this.submittedSessions.add(sessionId);
        this.callbacks.onFinalTranscript?.(latestTranscript, this.settings.autoSendVoice);
      } else if (this.state === 'listening') {
        this.setState('idle');
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.recognition = null;
      this.setState('error');
      this.callbacks.onNotice?.('Could not start microphone recognition. You can continue typing.');
    }
  }

  public stopListening(silent = false): void {
    this.manualCancelRec = true;
    this.recSessionId++;
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (!silent && this.state === 'listening') {
      this.setState('idle');
    }
  }

  public speakText(rawText: string, options?: { messageId?: string; force?: boolean; previewLang?: RecognitionLang }): void {
    if (!this.isSynthesisSupported()) {
      this.callbacks.onNotice?.('Voice playback is not supported in this browser.');
      return;
    }
    if (!options?.force && (this.settings.muted || !this.settings.voiceOutputEnabled)) {
      return;
    }

    const spokenSummary = options?.force ? rawText : summarizeForSpeech(rawText);
    const chunks = chunkSpeechText(spokenSummary, 200);
    if (!chunks.length) return;

    // Prevent microphone recognition from capturing assistant speech and cancel prior utterances
    this.stopListening(true);
    this.stopSpeaking();
    const token = ++this.speechToken;
    this.speakingMessageId = options?.messageId || null;
    this.callbacks.onSpeakingMessageChange?.(this.speakingMessageId);

    const detectedLang = options?.previewLang || detectResponseLanguage(rawText, this.settings.recognitionLang);
    if (!this.voices.length) {
      this.voices = window.speechSynthesis.getVoices() || [];
    }
    const chosenVoice = selectBestVoice(this.voices, detectedLang, this.settings.preferredVoiceURI);

    let index = 0;
    const speakNext = () => {
      if (token !== this.speechToken) return;
      if (index >= chunks.length) {
        this.speakingMessageId = null;
        this.callbacks.onSpeakingMessageChange?.(null);
        this.setState('idle');
        if (this.settings.voiceConversationMode && !this.settings.muted) {
          setTimeout(() => {
            if (token === this.speechToken && this.settings.voiceConversationMode && this.state === 'idle') {
              this.startListening();
            }
          }, 350);
        }
        return;
      }

      const utt = new SpeechSynthesisUtterance(chunks[index++]);
      utt.lang = chosenVoice?.lang || detectedLang;
      if (chosenVoice) utt.voice = chosenVoice;
      const baseRate = this.settings.rate ?? 1.0;
      const basePitch = this.settings.pitch ?? 0.98;
      utt.rate = Math.max(0.7, Math.min(1.4, detectedLang === 'hi-IN' ? Math.min(baseRate, 0.96) : baseRate));
      utt.pitch = Math.max(0.7, Math.min(1.4, detectedLang === 'hi-IN' ? Math.max(0.98, basePitch) : basePitch));
      utt.volume = Math.max(0, Math.min(1, this.settings.volume ?? 1.0));

      utt.onstart = () => {
        if (token !== this.speechToken) return;
        if (this.state !== 'speaking') this.setState('speaking');
      };
      utt.onend = () => {
        if (token !== this.speechToken) return;
        if (index < chunks.length) {
          setTimeout(() => {
            if (token === this.speechToken) speakNext();
          }, 120);
        } else {
          speakNext();
        }
      };
      utt.onerror = () => {
        if (token !== this.speechToken) return;
        this.speakingMessageId = null;
        this.callbacks.onSpeakingMessageChange?.(null);
        this.setState('idle');
      };

      try {
        window.speechSynthesis.speak(utt);
      } catch {
        this.speakingMessageId = null;
        this.callbacks.onSpeakingMessageChange?.(null);
        this.setState('idle');
      }
    };

    this.setState('speaking');
    speakNext();
  }

  public stopSpeaking(): void {
    this.speechToken++;
    this.speakingMessageId = null;
    this.callbacks.onSpeakingMessageChange?.(null);
    if (this.isSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.state === 'speaking') {
      this.setState('idle');
    }
  }

  public stopAll(): void {
    this.stopListening(true);
    this.stopSpeaking();
    this.setState('idle');
  }
}

export const sutramVoice = new SutramVoiceController();

function loadSettings(): VoiceSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_VOICE_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS };
    return { ...DEFAULT_VOICE_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

function saveSettings(s: VoiceSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage quota errors
  }
}
