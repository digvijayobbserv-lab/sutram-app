import type { RecognitionLang, VoiceOptionInfo } from './speech.types.ts';

const PREFERRED_FEMALE_NAMES = [
  'microsoft neerja online (natural)',
  'microsoft swara online (natural)',
  'microsoft neerja',
  'microsoft swara',
  'microsoft heera',
  'google हिन्दी',
  'google hindi',
  'google uk english female',
  'samantha',
  'microsoft zira',
  'karen',
  'veena',
  'lekha',
];

const FEMALE_HINT_RE = /\b(female|woman|swara|neerja|heera|zira|samantha|veena|lekha|kalpana|priya|aditi|raveena|kajal|natural)\b/i;

export function isLikelyFemaleVoice(name: string): boolean {
  const lower = String(name || '').toLowerCase();
  return PREFERRED_FEMALE_NAMES.some((p) => lower.includes(p)) || FEMALE_HINT_RE.test(lower);
}

export function toVoiceOptions(voices: SpeechSynthesisVoice[]): VoiceOptionInfo[] {
  return voices
    .filter((v) => /^(en|hi)/i.test(v.lang || ''))
    .map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      localService: Boolean(v.localService),
      likelyFemale: isLikelyFemaleVoice(v.name),
    }));
}

/**
 * Selects the best compatible installed voice following the strict fallback hierarchy:
 * 1. User-selected compatible voice
 * 2. Preferred female voice matching target language
 * 3. Indian English / Hindi-compatible female voice
 * 4. Any appropriate female voice
 * 5. Browser default compatible voice for target language
 */
export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: RecognitionLang,
  preferredVoiceURI?: string,
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const langPrefix = targetLang.slice(0, 2).toLowerCase();
  const exactLang = targetLang.toLowerCase();

  if (preferredVoiceURI) {
    const picked = voices.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
    if (picked && (picked.lang || '').toLowerCase().startsWith(langPrefix)) {
      return picked;
    }
  }

  // 2. Preferred named female voice matching exact or base language
  for (const pref of PREFERRED_FEMALE_NAMES) {
    const matchExact = voices.find((v) => v.name.toLowerCase().includes(pref) && v.lang.toLowerCase() === exactLang);
    if (matchExact) return matchExact;
    const matchLang = voices.find((v) => v.name.toLowerCase().includes(pref) && v.lang.toLowerCase().startsWith(langPrefix));
    if (matchLang) return matchLang;
  }

  // 3. Any likely female voice matching exact lang or en-IN / hi-IN
  const femaleExact = voices.find((v) => v.lang.toLowerCase() === exactLang && isLikelyFemaleVoice(v.name));
  if (femaleExact) return femaleExact;

  const femaleLang = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix) && isLikelyFemaleVoice(v.name));
  if (femaleLang) return femaleLang;

  // 4. Any female English/Hindi voice
  const anyFemale = voices.find((v) => /^(en|hi)/i.test(v.lang) && isLikelyFemaleVoice(v.name));
  if (anyFemale) return anyFemale;

  // 5. Browser default compatible voice
  return (
    voices.find((v) => v.lang.toLowerCase() === exactLang) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    null
  );
}
