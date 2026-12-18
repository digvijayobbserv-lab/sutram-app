export type ConversationState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export type RecognitionLang = 'en-IN' | 'en-US' | 'hi-IN';

export type WorkspaceRoleKey =
  | 'agency_admin'
  | 'operations'
  | 'account_manager'
  | 'execution'
  | 'content'
  | 'finance'
  | 'client';

export interface VoiceSettings {
  voiceOutputEnabled: boolean;
  voiceConversationMode: boolean;
  autoSendVoice: boolean;
  recognitionLang: RecognitionLang;
  preferredVoiceURI: string;
  rate: number;
  pitch: number;
  volume: number;
  reducedMotion: boolean;
  muted: boolean;
  voiceUnlocked: boolean;
}

export interface SutramResponseCardItem {
  label: string;
  value: string;
  tone?: 'green' | 'amber' | 'red' | 'gray';
}

export interface SutramResponseCard {
  title: string;
  items: SutramResponseCardItem[];
}

export interface SutramNavLink {
  label: string;
  href: string;
}

export type IntelligenceMode = 'general' | 'business' | 'hybrid';

export interface SutramChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  sourceNote?: string;
  intelligenceMode?: IntelligenceMode;
  highlights?: string[];
  cards?: SutramResponseCard[];
  navLinks?: SutramNavLink[];
  pdfAttachment?: { filename: string; mimeType: string; base64: string };
  attachmentName?: string;
  followUps?: string[];
  latencyMs?: number;
  modelUsed?: string;
  isStreaming?: boolean;
  questionText?: string;
}

export interface VoiceOptionInfo {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  likelyFemale: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceOutputEnabled: true,
  voiceConversationMode: false,
  autoSendVoice: true,
  recognitionLang: 'en-IN',
  preferredVoiceURI: '',
  rate: 1.0,
  pitch: 0.98,
  volume: 1.0,
  reducedMotion: false,
  muted: false,
  voiceUnlocked: false,
};
