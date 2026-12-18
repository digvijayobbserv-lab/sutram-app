const ABBREV_MAP: Array<[RegExp, string]> = [
  [/\bMRR\b/g, 'monthly recurring revenue'],
  [/\bSEO\b/g, 'S E O'],
  [/\bGEO\b/g, 'G E O'],
  [/\bAEO\b/g, 'A E O'],
  [/\bGST\b/g, 'G S T'],
  [/\bTDS\b/g, 'T D S'],
  [/\bROI\b/g, 'R O I'],
  [/\bCRM\b/g, 'C R M'],
  [/\bSOW\b/g, 'S O W'],
  [/\bQC\b/g, 'quality check'],
];

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const HI_ONES = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरेसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सतासी', 'अठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

function underThousandToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return ONES[h] + ' hundred' + (rem ? ' ' + underThousandToWords(rem) : '');
}

function underThousandToHindiWords(n: number): string {
  if (n === 0) return '';
  if (n < 100) return HI_ONES[n];
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return `${HI_ONES[h]} सौ` + (rem ? ' ' + HI_ONES[rem] : '');
}

export function numberToIndianWords(numStr: string): string {
  const clean = numStr.replace(/,/g, '').trim();
  const [intPart, decPart] = clean.split('.');
  const n = Number(intPart);
  if (!Number.isFinite(n) || n < 0 || n > 9999999999) return clean;
  let words = '';
  if (n === 0) {
    words = 'zero';
  } else {
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    const parts: string[] = [];
    if (crore) parts.push(`${underThousandToWords(crore)} crore`);
    if (lakh) parts.push(`${underThousandToWords(lakh)} lakh`);
    if (thousand) parts.push(`${underThousandToWords(thousand)} thousand`);
    if (rest) parts.push(underThousandToWords(rest));
    words = parts.join(' ');
  }
  if (decPart && Number(decPart) > 0) {
    const decWords = decPart.split('').map((d) => ONES[Number(d)] || d).join(' ');
    words += ` point ${decWords}`;
  }
  return words;
}

export function numberToHindiWords(numStr: string): string {
  const clean = numStr.replace(/,/g, '').trim();
  const [intPart, decPart] = clean.split('.');
  const n = Number(intPart);
  if (!Number.isFinite(n) || n < 0 || n > 9999999999) return clean;
  let words = '';
  if (n === 0) {
    words = 'शून्य';
  } else {
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    const parts: string[] = [];
    if (crore) parts.push(`${underThousandToHindiWords(crore)} करोड़`);
    if (lakh) parts.push(`${underThousandToHindiWords(lakh)} लाख`);
    if (thousand) parts.push(`${underThousandToHindiWords(thousand)} हज़ार`);
    if (rest) parts.push(underThousandToHindiWords(rest));
    words = parts.join(' ');
  }
  if (decPart && Number(decPart) > 0) {
    const decWords = decPart.split('').map((d) => HI_ONES[Number(d)] || d).join(' ');
    words += ` दशमलव ${decWords}`;
  }
  return words;
}

/**
 * Converts Markdown/HTML/financial formatting into clean, natural spoken text
 * tailored to English, Hinglish, or Hindi without altering numerical accuracy.
 */
export function sanitizeForSpeech(rawText: string): string {
  let text = String(rawText || '');
  if (!text.trim()) return '';

  text = text.replace(/```[\s\S]*?```/g, ' code snippet omitted. ');
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|\/|#)[^)]+\)/g, '$1');
  text = text.replace(/https?:\/\/\S+/g, '');
  text = text.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '');
  text = text.replace(/\b(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, '$1');

  text = text.replace(/(?:^\|.*\|\s*\r?\n)+/gm, (tbl) => {
    const lines = tbl.trim().split(/\r?\n/).filter((l) => !/^\|[\s:-]+\|$/.test(l.replace(/\|/g, '|').trim()));
    const dataRows = Math.max(0, lines.length - 1);
    return dataRows > 0 ? ` Summary table with ${dataRows} rows is shown on screen. ` : ' ';
  });

  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/\*([^*]+)\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/_([^_]+)_/g, '$1');
  text = text.replace(/^\s*[-*•]\s+/gm, '');
  text = text.replace(/^\s*\d+\.\s+/gm, '');
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');

  const isHindi = detectResponseLanguage(text, 'en-IN') === 'hi-IN';

  if (isHindi) {
    text = text.replace(/(?:₹|INR)\s*([0-9,]+(?:\.[0-9]+)?)\s*L\b/gi, (_, num) => `${numberToHindiWords(num)} लाख रुपये`);
    text = text.replace(/(?:₹|INR)\s*([0-9,]+(?:\.[0-9]+)?)\s*Cr\b/gi, (_, num) => `${numberToHindiWords(num)} करोड़ रुपये`);
    text = text.replace(/(?:₹|INR)\s*([0-9,]+(?:\.[0-9]+)?)/gi, (_, num) => `${numberToHindiWords(num)} रुपये`);
    text = text.replace(/\b0\s*%/g, 'शून्य प्रतिशत');
    text = text.replace(/(^|[\s:(])0(?=$|[\s.,;)/])/g, '$1शून्य');
  } else {
    text = text.replace(/(?:₹|INR)\s*([0-9,]+(?:\.[0-9]+)?)\s*L\b/gi, (_, num) => {
      const [whole, frac] = String(num).replace(/,/g, '').split('.');
      if (frac && Number(frac) > 0) {
        const th = Math.round(Number('0.' + frac) * 100);
        return `${numberToIndianWords(whole)} lakh ${th > 0 ? numberToIndianWords(String(th)) + ' thousand ' : ''}rupees`;
      }
      return `${numberToIndianWords(whole)} lakh rupees`;
    });
    text = text.replace(/(?:₹|INR)\s*([0-9,]+(?:\.[0-9]+)?)\s*Cr\b/gi, (_, num) => `${numberToIndianWords(num)} crore rupees`);
    text = text.replace(/(?:₹|INR)\s*([0-9,]+(?:\.[0-9]+)?)/gi, (_, num) => `${numberToIndianWords(num)} rupees`);
    text = text.replace(/\b0\s*%/g, 'zero percent');
    text = text.replace(/(^|[\s:(])0(?=$|[\s.,;)/])/g, '$1zero');
  }

  for (const [pattern, spoken] of ABBREV_MAP) {
    text = text.replace(pattern, spoken);
  }

  text = text.replace(/[|•·]{2,}/g, ', ');
  text = text.replace(/\s*[|•·]\s*/g, ', ');
  text = text.replace(/\n+/g, '. ');
  text = text.replace(/\.{2,}/g, '.');
  text = text.replace(/\s{2,}/g, ' ').trim();
  return text;
}

export function chunkSpeechText(text: string, maxLen = 220): string[] {
  const clean = sanitizeForSpeech(text);
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (!s.trim()) continue;
    if ((buf + ' ' + s).trim().length <= maxLen) {
      buf = (buf + ' ' + s).trim();
    } else {
      if (buf) chunks.push(buf);
      buf = s.trim();
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/**
 * Produces a concise spoken summary for long analytical answers so TTS sounds crisp,
 * warm, and natural rather than reading large multi-paragraph lists verbatim.
 */
export function summarizeForSpeech(rawText: string, maxSpokenChars = 420): string {
  const clean = sanitizeForSpeech(rawText);
  if (!clean || clean.length <= maxSpokenChars) return clean;
  const sentences = clean.split(/(?<=[.!?।])\s+/).filter((s) => s.trim().length > 0);
  const picked: string[] = [];
  let len = 0;
  for (const s of sentences) {
    if (picked.length > 0 && len + s.length > maxSpokenChars) break;
    picked.push(s.trim());
    len += s.length + 1;
    if (picked.length >= 3) break;
  }
  const summary = picked.join(' ');
  const isHindi = detectResponseLanguage(clean, 'en-IN') === 'hi-IN';
  return isHindi
    ? `${summary} पूरा विवरण आपकी स्क्रीन पर उपलब्ध है।`
    : `${summary} Complete details are shown on your screen.`;
}

export function detectResponseLanguage(text: string, fallback: 'en-IN' | 'en-US' | 'hi-IN' = 'en-IN'): 'en-IN' | 'en-US' | 'hi-IN' {
  const str = String(text || '');
  const devanagariMatches = str.match(/[\u0900-\u097F]/g) || [];
  const letterMatches = str.match(/[A-Za-z\u0900-\u097F]/g) || [];
  if (letterMatches.length > 0 && devanagariMatches.length / letterMatches.length >= 0.25) {
    return 'hi-IN';
  }
  if (devanagariMatches.length >= 8) return 'hi-IN';
  return fallback === 'hi-IN' ? 'en-IN' : fallback;
}
