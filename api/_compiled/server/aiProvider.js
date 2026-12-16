// Provider-neutral AI access for the server. AI_PROVIDER selects the provider:
//   gemini    — Google Gemini over the official REST API (GEMINI_API_KEY; model GEMINI_MODEL,
//               with fallbacks when a model is overloaded or has no quota)
//   anthropic — Claude through the Anthropic SDK (ANTHROPIC_API_KEY)
// Without a usable provider, callers fall back to the rules-based engine. API keys stay on the
// server: they are read from the environment and never returned, logged or sent to the browser.
                                               

                                                  

                                                                           

                            
                         
                                                                         
                                   
                                                                                          
                                                                                                                                                           
                                                                           
                  
 

export class AiProviderError extends Error {
  status        ;
  kind                                                                            ;
  constructor(message        , status        , kind                         ) { super(message); this.status = status; this.kind = kind; }
}

export const PROVIDER_LABEL                               = { gemini: 'Google Gemini', anthropic: 'Anthropic Claude' };

// ---------------------------------------------------------------- Gemini (REST)

const FAST_GEMINI = ['gemini-2.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'];
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export function geminiModels(env = process.env)           {
  const preferred = (env.GEMINI_MODEL || '').trim();
  const list = [preferred, 'gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'].filter(Boolean);
  return [...new Set(list)].filter((m) => /^[a-z0-9.-]{3,60}$/.test(m));
}

function geminiClient(key        , fetcher               = fetch)            {
  const models = geminiModels();
  async function call(model        , body         , bounded=false) {
    let res          ;
    try {
      res = await fetcher(`${GEMINI_BASE}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(bounded?9000:120_000),
      });
    } catch {
      throw new AiProviderError('Gemini could not be reached.', 503, 'network');
    }
    const json = await res.json().catch(() => null)                                                                                                                                                                                            ;
    if (!res.ok) {
      const status = json?.error?.status || '';
      if (res.status === 400 && /API key/i.test(json?.error?.message || '')) throw new AiProviderError('The Gemini API key was rejected.', 401, 'auth');
      if (res.status === 401 || res.status === 403) throw new AiProviderError('The Gemini API key was rejected.', 401, 'auth');
      if (res.status === 429 || status === 'RESOURCE_EXHAUSTED') throw new AiProviderError('The Gemini quota for this model is used up.', 429, 'quota');
      if (res.status === 503 || res.status === 500 || status === 'UNAVAILABLE') throw new AiProviderError('Gemini is busy right now.', 503, 'busy');
      if (res.status === 404) throw new AiProviderError(`Gemini model ${model} is not available.`, 404, 'other');
      throw new AiProviderError(`Gemini returned an error (${res.status}).`, res.status, 'other');
    }
    if (json?.promptFeedback?.blockReason) throw new AiProviderError('Gemini declined to analyse this content.', 422, 'refused');
    const cand = json?.candidates?.[0];
    if (cand?.finishReason === 'MAX_TOKENS') throw new AiProviderError('The Gemini answer was cut off.', 502, 'bad_output');
    if (cand?.finishReason && !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(cand.finishReason)) throw new AiProviderError(`Gemini stopped early (${cand.finishReason}).`, 422, 'refused');
    return (cand?.content?.parts || []).map((p) => p.text || '').join('');
  }
  return {
    provider: 'gemini',
    label: (model) => `${PROVIDER_LABEL.gemini} · ${model}`,
    async json   (system        , docs         , prompt        , schema        , opts                                       = {}) {
      const order = opts.fast ? [...new Set([...FAST_GEMINI, ...models])] : models;
      const parts            = [];
      for (const d of docs) {
        if (d.pdfBase64) parts.push({ inline_data: { mime_type: 'application/pdf', data: d.pdfBase64 } });
        else parts.push({ text: `<document title="${d.title.replace(/"/g, '')}">\n${d.text || ''}\n</document>` });
      }
      parts.push({ text: prompt });
      const body = {
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: opts.bounded?1600:32_768 },
      };
      let last         ;
      // Try the preferred model, then the next one when a model is busy, out of quota or retired.
      // A busy model gets one short retry before moving on (demand spikes are usually brief).
      for (const model of order) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const text = await call(model, body,opts.bounded);
            try { return { data: JSON.parse(text)     , model }; }
            catch { throw new AiProviderError('Gemini returned unreadable output.', 502, 'bad_output'); }
          } catch (e) {
            last = e;
            if (!(e instanceof AiProviderError) || !['quota', 'busy', 'other', 'bad_output'].includes(e.kind)) throw e;
            if (opts.bounded || e.kind !== 'busy') break;
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      }
      throw last;
    },
  };
}

// ---------------------------------------------------------------- Anthropic (SDK)

const CLAUDE_MODEL = process.env.SUTRAM_AI_MODEL || 'claude-opus-5-5';
const CLAUDE_EFFORT = process.env.SUTRAM_AI_EFFORT || 'medium';
let SDK                              ;

function anthropicClient(c           )            {
  return {
    provider: 'anthropic',
    raw: c,
    label: (model) => `${PROVIDER_LABEL.anthropic} · ${model}`,
    async json   (system        , docs         , prompt        , schema        ) {
      const content                                = docs.map((d) => d.pdfBase64
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.pdfBase64 }, title: d.title }                               
        : { type: 'document', source: { type: 'text', media_type: 'text/plain', data: d.text || '(empty)' }, title: d.title }                               );
      content.push({ type: 'text', text: prompt });
      let response;
      try {
        response = await c.beta.messages.create({
          model: CLAUDE_MODEL,
          max_tokens: 16000,
          thinking: { type: 'adaptive' },
          output_config: { effort: CLAUDE_EFFORT, format: { type: 'json_schema', schema } },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system,
          messages: [{ role: 'user', content }],
        }                                                             );
      } catch (e) { throw anthropicError(e); }
      if (response.stop_reason === 'refusal') throw new AiProviderError('Claude declined to analyse this content.', 422, 'refused');
      if (response.stop_reason === 'max_tokens') throw new AiProviderError('The Claude answer was cut off.', 502, 'bad_output');
      const text = response.content.filter((b) => b.type === 'text').map((b) => (b                    ).text).join('');
      try { return { data: JSON.parse(text)     , model: response.model }; }
      catch { throw new AiProviderError('Claude returned unreadable output.', 502, 'bad_output'); }
    },
  };
}

export function anthropicError(e         )                  {
  if (SDK?.AuthenticationError && e instanceof SDK.AuthenticationError) return new AiProviderError('The Anthropic API key was rejected.', 401, 'auth');
  if (SDK?.RateLimitError && e instanceof SDK.RateLimitError) return new AiProviderError('Claude is rate limited or out of credit.', 429, 'quota');
  if (SDK?.APIConnectionError && e instanceof SDK.APIConnectionError) return new AiProviderError('Claude could not be reached.', 503, 'network');
  if (SDK?.APIError && e instanceof SDK.APIError) return new AiProviderError(`Claude returned an error (${e.status ?? 'unknown'}).`, Number(e.status) || 500, 'other');
  return e instanceof AiProviderError ? e : new AiProviderError('The AI request failed.', 500, 'other');
}

// ---------------------------------------------------------------- selection

let cached                                            = null;

/** The configured AI client, or null with a plain-language note saying why AI is off. */
export async function getLlm(env = process.env)                                                                                     {
  const wanted = (env.AI_PROVIDER || '').trim().toLowerCase();
  const provider               = wanted === 'gemini' || (!wanted && env.GEMINI_API_KEY && !env.ANTHROPIC_API_KEY) ? 'gemini' : 'anthropic';
  if (provider === 'gemini') {
    const key = (env.GEMINI_API_KEY || '').trim();
    if (!key) return { client: null, provider, note: 'AI is off: AI_PROVIDER is gemini but no GEMINI_API_KEY is set on the server. Results come from the source text only.' };
    if (cached?.key !== `g:${key}`) cached = { key: `g:${key}`, client: geminiClient(key) };
    return { client: cached.client, note: '', provider };
  }
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) return { client: null, provider, note: 'AI is off: no AI provider key is set on the server. Results come from the source text only.' };
  try { SDK ||= (await import('@anthropic-ai/sdk')).default; }
  catch { return { client: null, provider, note: 'AI is off: the Anthropic SDK is not installed (run npm install). Results come from the source text only.' }; }
  if (cached?.key !== 'a') cached = { key: 'a', client: anthropicClient(new SDK()) };
  return { client: cached.client, note: '', provider };
}

/** A short, user-facing note for an AI failure; the rules-based result is used instead. */
export function aiFailureNote(e         , provider                     )         {
  const who = provider ? PROVIDER_LABEL[provider] : 'The AI service';
  const err = e instanceof AiProviderError ? e : provider === 'anthropic' ? anthropicError(e) : null;
  switch (err?.kind) {
    case 'auth': return `${who}: the server API key was rejected. Results come from the source text only.`;
    case 'quota': return `${who}: the free quota is used up for now. Results come from the source text only; try again later.`;
    case 'busy': return `${who} is busy right now. Results come from the source text only; try again in a minute.`;
    case 'network': return `${who} could not be reached. Results come from the source text only.`;
    case 'refused': return `${who} declined to analyse this content. Results come from the source text only.`;
    default: return `${who} analysis failed. Results come from the source text only.`;
  }
}


//# sourceURL=server\aiProvider.ts