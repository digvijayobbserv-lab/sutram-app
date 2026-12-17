import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeForSpeech,
  chunkSpeechText,
  detectResponseLanguage,
} from '../src/voice/speechTextSanitizer.ts';
import { isLikelyFemaleVoice, selectBestVoice } from '../src/voice/voiceSelection.ts';
import { runAskSutram } from '../server/phase3Intel.ts';

test('sanitizeForSpeech removes markdown/HTML, converts INR & abbreviations cleanly', () => {
  const raw =
    '## **Financial Summary**\n- Current MRR: ₹11.50L\n- Overdue: ₹0 (0%)\n- Retainer: ₹4,50,000\n- Pending SEO & QC items: 4\n- [View Report](https://example.com/r)\n<script>alert(1)</script> 🚀';
  const spoken = sanitizeForSpeech(raw);
  assert.ok(!spoken.includes('**'));
  assert.ok(!spoken.includes('##'));
  assert.ok(!spoken.includes('<script>'));
  assert.ok(!spoken.includes('https://'));
  assert.ok(spoken.includes('monthly recurring revenue'));
  assert.ok(spoken.includes('eleven lakh fifty thousand rupees'));
  assert.ok(spoken.includes('zero rupees'));
  assert.ok(spoken.includes('zero percent'));
  assert.ok(spoken.includes('four lakh fifty thousand rupees'));
  assert.ok(spoken.includes('S E O'));
  assert.ok(spoken.includes('quality check'));
  assert.ok(sanitizeForSpeech('Total amount is ₹21,030').includes('twenty one thousand thirty rupees'));
  assert.ok(sanitizeForSpeech('आज कुल बकाया राशि ₹10,050 है।').includes('दस हज़ार पचास रुपये'));
});

test('chunkSpeechText splits long responses into manageable utterances', () => {
  const longText = Array.from({ length: 10 }, (_, i) => `Sentence number ${i + 1} has agency metrics.`).join(' ');
  const chunks = chunkSpeechText(longText, 120);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.length <= 140));
});

test('detectResponseLanguage detects Devanagari Hindi vs English', () => {
  assert.equal(detectResponseLanguage('आज कितने deliverables pending हैं?'), 'hi-IN');
  assert.equal(detectResponseLanguage('How many deliverables are pending this month?', 'en-IN'), 'en-IN');
});

test('selectBestVoice prioritizes preferred female voices and falls back safely', () => {
  const fakeVoices = [
    { name: 'Microsoft David', lang: 'en-US', voiceURI: 'david', localService: true },
    { name: 'Microsoft Neerja - English (India)', lang: 'en-IN', voiceURI: 'neerja', localService: true },
    { name: 'Microsoft Swara - Hindi (India)', lang: 'hi-IN', voiceURI: 'swara', localService: true },
  ] as unknown as SpeechSynthesisVoice[];

  assert.equal(isLikelyFemaleVoice('Microsoft Neerja - English (India)'), true);
  assert.equal(isLikelyFemaleVoice('Microsoft David'), false);
  assert.equal(selectBestVoice(fakeVoices, 'en-IN')?.voiceURI, 'neerja');
  assert.equal(selectBestVoice(fakeVoices, 'hi-IN')?.voiceURI, 'swara');
});

test('runAskSutram returns safe fallback when offline and preserves role label', async () => {
  const out = await runAskSutram({
    agencyId: 'a1',
    userId: 'u1',
    role: 'client',
    clientId: 'c1',
    question: 'How is my SEO delivery progressing?',
    context: { verifiedUnits: 12, committedUnits: 20 },
    env: {},
  });
  assert.ok(out.answer.length > 10);
  assert.equal(out.sourceNote, 'Authorized client records');
});
