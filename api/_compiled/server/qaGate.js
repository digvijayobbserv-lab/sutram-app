// Server side of the AI QA Gate. Runs in Node (scripts/serve.mjs) or as a Netlify Function.
// The Anthropic API key stays on the server: set ANTHROPIC_API_KEY (or run `ant auth login`).
                                               
let SDK                              ;
async function getSDK() {
  return SDK ||= (await import('@anthropic-ai/sdk')).default;
}
import { getLlm, aiFailureNote, AiProviderError } from './aiProvider.js';
import { AI_QA_MODEL, AI_QA_SCHEMA, AI_QA_SYSTEM, buildUserPrompt, normaliseAiResult, validateAiRequest } from '../src/core/aiQaGate.js';
                                                          

                               
                 
                                                                        
 

let client                   = null;
/** Tests inject a fake client here. */
export function setClientForTests(c         )       {
  client = c             ;
}

const fail = (status        , error        )               => ({ status, body: { ok: false, error } });

export async function handleQaGate(body         )                        {
  let input;
  try {
    input = validateAiRequest(body);
  } catch (e) {
    return fail(400, (e         ).message);
  }
  // Gemini (AI_PROVIDER=gemini) unless a test injected a client; Claude stays the alternative.
  if (!client) {
    const llm = await getLlm();
    if (llm.client?.provider === 'gemini') {
      try {
        const { data, model } = await llm.client.json         (AI_QA_SYSTEM, [], buildUserPrompt(input), AI_QA_SCHEMA                     );
        return { status: 200, body: { ok: true, result: normaliseAiResult(data, llm.client.label(model)) } };
      } catch (e) {
        const kind = e instanceof AiProviderError ? e.kind : 'other';
        return fail(kind === 'quota' ? 429 : kind === 'auth' ? 503 : 502, aiFailureNote(e, 'gemini').replace('Results come from the source text only', 'Review it manually'));
      }
    }
  }
  try {
    client ||= new (await getSDK())();
    const response = await client.beta.messages.create({
      model: AI_QA_MODEL,
      max_tokens: 16000,
      // Re-run on Anthropic's recommended model if a safety classifier declines.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: AI_QA_SCHEMA                                       } },
      system: AI_QA_SYSTEM,
      messages: [{ role: 'user', content: buildUserPrompt(input) }],
    });
    if (response.stop_reason === 'refusal') return fail(422, 'The AI declined to review this text. Review it manually.');
    if (response.stop_reason === 'max_tokens') return fail(502, 'The AI review was cut off. Try a shorter post.');
    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    let parsed         ;
    try {
      parsed = JSON.parse(text);
    } catch {
      return fail(502, 'The AI returned an unreadable result. Try again.');
    }
    return { status: 200, body: { ok: true, result: normaliseAiResult(parsed, response.model) } };
  } catch (e) {
    if ((SDK?.CredentialsError && e instanceof SDK.CredentialsError) || (SDK?.AuthenticationError && e instanceof SDK.AuthenticationError))
      return fail(503, 'The AI QA Gate is not configured on this server. Set ANTHROPIC_API_KEY and restart.');
    if ((SDK?.RateLimitError && e instanceof SDK.RateLimitError)) return fail(429, 'The AI service is busy. Wait a minute and try again.');
    if ((SDK?.APIConnectionError && e instanceof SDK.APIConnectionError)) return fail(502, 'Could not reach the AI service. Check the server\'s internet connection.');
    if ((SDK?.APIError && e instanceof SDK.APIError)) return fail(502, `The AI service returned an error (${e.status ?? 'unknown'}).`);
    if (e instanceof Error && /Cannot find package|api key|apiKey|credentials/i.test(e.message)) return fail(503, 'Install the AI SDK and configure the server API key.');
    console.error('[qa-gate]', e);
    return fail(500, 'Unexpected error while running the AI QA Gate.');
  }
}


//# sourceURL=server\qaGate.ts