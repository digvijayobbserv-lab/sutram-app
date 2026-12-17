import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import type { ConversationState } from '../voice/speech.types.ts';

export function avatarStateLabel(state: ConversationState, thinkingDetail?: string): string {
  switch (state) {
    case 'listening':
      return 'Listening... Speak now';
    case 'thinking':
      return thinkingDetail || 'Preparing your response';
    case 'speaking':
      return 'Sutram is speaking';
    case 'error':
      return 'Text mode active';
    case 'idle':
    default:
      return 'Ready to assist you';
  }
}

export function AskSutramAvatar(opts: {
  state: ConversationState;
  thinkingDetail?: string;
  reducedMotion?: boolean;
  compact?: boolean;
}): Raw {
  const { state, thinkingDetail, reducedMotion = false, compact = false } = opts;
  const label = avatarStateLabel(state, thinkingDetail);
  const motionClass = reducedMotion ? 'sutram-av-reduced' : '';

  return html`<div class="sutram-av-wrap sutram-av-${state} ${motionClass} ${compact ? 'sutram-av-compact' : ''}" data-sutram-avatar data-state="${state}" aria-live="polite">
    <div class="sutram-av-stage">
      <svg viewBox="0 0 220 156" class="sutram-av-svg" role="img" aria-label="Ask Sutram female AI assistant">
        <!-- Soft Aura & Listening/Speaking Waves -->
        <g class="sutram-av-aura">
          <circle cx="110" cy="68" r="52" fill="none" stroke="#E60000" stroke-width="1.5" opacity="0.18" />
          <circle cx="110" cy="68" r="62" fill="none" stroke="#E60000" stroke-width="1" opacity="0.1" />
        </g>
        <g class="sutram-av-waves">
          <path d="M44 58 Q34 68 44 78" fill="none" stroke="#E60000" stroke-width="2" stroke-linecap="round" />
          <path d="M35 50 Q21 68 35 86" fill="none" stroke="#E60000" stroke-width="1.5" stroke-linecap="round" opacity="0.65" />
          <path d="M176 58 Q186 68 176 78" fill="none" stroke="#E60000" stroke-width="2" stroke-linecap="round" />
          <path d="M185 50 Q199 68 185 86" fill="none" stroke="#E60000" stroke-width="1.5" stroke-linecap="round" opacity="0.65" />
        </g>

        <!-- Upper Body & Shoulders -->
        <g class="sutram-av-upper">
          <g class="sutram-av-shoulders">
            <!-- Tailored Black Blazer -->
            <path d="M48 152 C50 118 72 104 110 104 C148 104 170 118 172 152 Z" fill="#101010" />
            <!-- Crisp White Inner Blouse -->
            <path d="M90 104 L110 134 L130 104 Z" fill="#FFFFFF" />
            <!-- Subtle Sutram Red Lapel Accent -->
            <path d="M88 105 L102 134 L94 134 L82 108 Z" fill="#E60000" opacity="0.9" />
            <path d="M132 105 L118 134 L126 134 L138 108 Z" fill="#E60000" opacity="0.9" />
            <!-- Neck -->
            <rect x="100" y="88" width="20" height="22" rx="8" fill="#DDA984" />
            <path d="M100 94 Q110 101 120 94 L120 88 L100 88 Z" fill="#C68E68" opacity="0.45" />
          </g>

          <!-- Head & Hair -->
          <g class="sutram-av-head">
            <!-- Back Hair -->
            <g class="sutram-av-hair">
              <path d="M68 64 C66 30 86 18 110 18 C134 18 154 30 152 64 C153 84 148 102 142 108 C136 96 134 86 134 72 L86 72 C86 86 84 96 78 108 C72 102 67 84 68 64 Z" fill="#1C1917" />
            </g>
            <!-- Ears & Subtle Studs -->
            <ellipse cx="77" cy="66" rx="4.5" ry="7" fill="#D59B75" />
            <ellipse cx="143" cy="66" rx="4.5" ry="7" fill="#D59B75" />
            <circle cx="77" cy="71" r="1.8" fill="#E60000" />
            <circle cx="143" cy="71" r="1.8" fill="#E60000" />

            <!-- Face -->
            <path d="M79 58 C79 36 93 26 110 26 C127 26 141 36 141 58 C141 79 127 94 110 94 C93 94 79 79 79 58 Z" fill="#E4B18C" />

            <!-- Front Hair / Side Part -->
            <path d="M78 56 C78 32 95 22 114 22 C131 22 142 34 142 54 C134 41 122 36 108 38 C95 40 85 46 78 56 Z" fill="#1C1917" />
            <!-- Subtle Modern Bindi -->
            <circle cx="110" cy="48" r="1.4" fill="#E60000" opacity="0.85" />

            <!-- Eyebrows -->
            <g class="sutram-av-eyebrows">
              <path d="M89 51 Q95 48.5 101 51" fill="none" stroke="#1C1917" stroke-width="2" stroke-linecap="round" />
              <path d="M119 51 Q125 48.5 131 51" fill="none" stroke="#1C1917" stroke-width="2" stroke-linecap="round" />
            </g>

            <!-- Eyes & Eyelids -->
            <g class="sutram-av-eyes">
              <ellipse cx="95" cy="59" rx="4.2" ry="4.4" fill="#FFFFFF" />
              <circle cx="95.4" cy="59" r="2.4" fill="#1C1917" />
              <circle cx="96.2" cy="58" r="0.8" fill="#FFFFFF" />
              <ellipse cx="125" cy="59" rx="4.2" ry="4.4" fill="#FFFFFF" />
              <circle cx="124.6" cy="59" r="2.4" fill="#1C1917" />
              <circle cx="125.4" cy="58" r="0.8" fill="#FFFFFF" />
            </g>
            <g class="sutram-av-eyelids">
              <rect x="89" y="54" width="12" height="10" rx="5" fill="#DDA984" />
              <rect x="119" y="54" width="12" height="10" rx="5" fill="#DDA984" />
            </g>

            <!-- Nose -->
            <path d="M110 60 L108.5 68 Q110 69.5 112 68" fill="none" stroke="#C68E68" stroke-width="1.5" stroke-linecap="round" />

            <!-- Mouth (Warm Smile vs Natural Speaking Lips) -->
            <g class="sutram-av-mouth">
              <path class="sutram-av-mouth-rest" d="M101 76 Q110 82 119 76" fill="none" stroke="#9F3A32" stroke-width="2.2" stroke-linecap="round" />
              <g class="sutram-av-mouth-talk">
                <path d="M102 76 Q110 74.5 118 76 Q116 82 110 82 Q104 82 102 76 Z" fill="#882A24" />
                <path d="M104.5 76.2 Q110 77.4 115.5 76.2" fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round" opacity="0.85" />
              </g>
            </g>
          </g>
        </g>

        <!-- Hands resting naturally on the top edge of the chat panel -->
        <g class="sutram-av-hands">
          <path d="M62 152 C62 143 72 140 82 143 C87 144.5 91 148 91 152 Z" fill="#DDA984" stroke="#C68E68" stroke-width="1" />
          <path d="M158 152 C158 143 148 140 138 143 C133 144.5 129 148 129 152 Z" fill="#DDA984" stroke="#C68E68" stroke-width="1" />
        </g>

        <!-- Thinking Dots -->
        <g class="sutram-av-dots">
          <circle cx="99" cy="14" r="3" fill="#E60000" />
          <circle cx="110" cy="14" r="3" fill="#E60000" />
          <circle cx="121" cy="14" r="3" fill="#E60000" />
        </g>
      </svg>
    </div>
    <div class="sutram-av-status">
      <span class="sutram-av-dot" aria-hidden="true"></span>
      <span class="sutram-av-label" data-sutram-state-label>${label}</span>
    </div>
  </div>`;
}
