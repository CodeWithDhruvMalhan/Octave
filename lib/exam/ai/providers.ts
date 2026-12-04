/**
 * Student-owned AI keys. The key is kept only in this browser (localStorage) and is sent only to the chosen
 * provider, never to Octave's server, so a large number of students costs the site nothing.
 * Gemini is the default because it has a free tier and reads pictures well; Claude and OpenAI also work.
 */
import { AI_ROLES, parseAiPage, type AiPage } from './parse';
import { PROMPT } from './prompt';

export type ProviderId = 'gemini' | 'claude' | 'openai';

export interface Provider {
  id: ProviderId;
  name: string;
  model: string;
  hint: string;
  keyUrl: string;
}

export const PROVIDERS: Provider[] = [
  { id: 'gemini', name: 'Google Gemini', model: 'gemini-3.8-flash', hint: 'Recommended. Check Google for free limits.', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'claude', name: 'Anthropic Claude', model: 'claude-sonnet-5-5', hint: 'Paid. Very accurate on maths.', keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'openai', name: 'OpenAI', model: 'gpt-6-luna', hint: 'Paid.', keyUrl: 'https://platform.openai.com/api-keys' },
];

export interface AiSetup {
  provider: ProviderId;
  key: string;
}

const STORE = 'octave-exam-ai';

export function loadSetup(): AiSetup | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<AiSetup> | null;
    if (v && PROVIDERS.some((p) => p.id === v.provider) && typeof v.key === 'string' && v.key.length > 10) return v as AiSetup;
  } catch {}
  return null;
}

export function saveSetup(setup: AiSetup | null) {
  try {
    if (setup) localStorage.setItem(STORE, JSON.stringify(setup));
    else localStorage.removeItem(STORE);
  } catch {}
}

export { PROMPT };

const JSON_ONLY = '\nReply with the JSON object only.';

export class AiKeyError extends Error {}
export class AiBusy extends Error {
  retryAfter: number;
  constructor(retryAfter = 0) {
    super('busy');
    this.retryAfter = retryAfter;
  }
}

const strip = (t: string) => t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();

/** Reads one page with the student's own key. `image` is base64 JPEG. */
export async function readPageWithKey(setup: AiSetup, image: string, signal: AbortSignal): Promise<AiPage> {
  const provider = PROVIDERS.find((p) => p.id === setup.provider)!;
  let response: Response;
  if (provider.id === 'gemini') {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': setup.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: PROMPT }, { inlineData: { mimeType: 'image/jpeg', data: image } }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
  } else if (provider.id === 'claude') {
    response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': setup.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 16000,
        messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }, { type: 'text', text: PROMPT + JSON_ONLY }] }],
      }),
    });
  } else {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${setup.key}` },
      body: JSON.stringify({
        model: provider.model,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT + JSON_ONLY }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image}` } }] }],
      }),
    });
  }
  if (response.status === 429 || response.status >= 500) throw new AiBusy(Number(response.headers.get('retry-after')) || 0);
  if (!response.ok) {
    // the provider's own words say whether it is the key, the model or the account
    const said = ((await response.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message;
    throw new AiKeyError(`${provider.name} refused (${response.status}, model ${provider.model}): ${said?.slice(0, 200) || 'no reason given'}.`);
  }
  const body = (await response.json().catch(() => null)) as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  const text: string =
    provider.id === 'gemini' ? body?.candidates?.[0]?.content?.parts?.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('') : provider.id === 'claude' ? body?.content?.find((c: { type: string }) => c.type === 'text')?.text : body?.choices?.[0]?.message?.content;
  const page = parseAiPage(strip(text ?? ''));
  if (!page) throw new AiBusy();
  return page;
}

export { AI_ROLES };
