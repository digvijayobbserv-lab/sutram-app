import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import type { ConversationState } from '../voice/speech.types.ts';

export interface AskSutramAvatarProps {
  state: ConversationState;
  thinkingDetail?: string;
  compact?: boolean;
  reducedMotion?: boolean;
}

export function avatarStateLabel(state: ConversationState, thinkingDetail?: string): string {
  switch (state) {
    case 'listening':
      return 'Status: Listening to you';
    case 'thinking':
      return `Status: ${thinkingDetail || 'Analysing your workspace data'}`;
    case 'speaking':
      return 'Status: Responding';
    case 'error':
      return 'Text mode active';
    case 'idle':
    default:
      return 'Status: Ready to assist you';
  }
}

export function AskSutramAvatar(props: AskSutramAvatarProps): Raw {
  const st = props.state || 'idle';
  const cls = [
    'sutram-av-wrap',
    `sutram-av-${st}`,
    props.compact ? 'sutram-av-compact' : '',
    props.reducedMotion ? 'sutram-av-reduced' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return html`<div class="${cls}" data-sutram-avatar data-state="${st}" aria-live="polite">
    <div class="sutram-av-stage">
      <div class="sutram-av-portrait-shell">
        <span class="sutram-av-aura" aria-hidden="true"></span>
        <span class="sutram-av-think-ring" aria-hidden="true"></span>
        <span class="sutram-av-mic-ring" aria-hidden="true"></span>
        <div class="sutram-av-circle">
          <img
            class="sutram-av-img"
            src="/assets/sutram-ai-avatar.jpg"
            alt="Ask Sutram — Intelligent Agency Assistant"
            loading="eager"
            decoding="async"
          />
        </div>
        <div class="sutram-av-wave-bars" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span>
        </div>
      </div>
    </div>
    <div class="sutram-av-status">
      <span class="sutram-av-dot" aria-hidden="true"></span>
      <span class="sutram-av-status-text" data-sutram-state-label>${avatarStateLabel(st, props.thinkingDetail)}</span>
    </div>
  </div>`;
}
