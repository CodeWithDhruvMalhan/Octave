/**
 * Student-owned AI keys. The key is kept only in this browser (localStorage) and is sent only to the chosen
 * provider, never to Octave's server, so a large number of students costs the site nothing.
 * Gemini is the default because it has a free tier and reads pictures well; Claude and OpenAI also work.
 */
import { AI_ROLES, parseAiPage, type AiPage } from './parse';

export type ProviderId = 'gemini' | 'claude' | 'openai';

export interface Provider {
  id: ProviderId;
  name: string;
  model: string;
  hint: string;
  keyUrl: string;
}

export const PROVIDERS: Provider[] = [
  { id: 'gemini', name: 'Google Gemini', model: 'gemini-2.5-flash', hint: 'Free tier available. Recommended.', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'claude', name: 'Anthropic Claude', model: 'claude-sonnet-4-5', hint: 'Paid. Very accurate on maths.', keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'openai', name: 'OpenAI', model: 'gpt-4o-mini', hint: 'Paid.', keyUrl: 'https://platform.openai.com/api-keys' },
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

export const PROMPT = `This is one page of an exam paper (JEE, NEET, school or college) or its answer key, as a picture.

Return JSON with:
- role: "instructions" for a cover, general instructions, marking scheme or OMR rules; "questions" for a page with exam questions; "answer_key" for a page that is mainly a table of answers; "solutions" for worked solutions; "other" for anything else.
- questions: every question that STARTS on this page, in reading order (left column first, then right; text above a full-width banner such as "PART-II (CHEMISTRY)" comes before text below it).
  - "num": the printed question number. "box_2d": [ymin, xmin, ymax, xmax] of that printed number only, 0 to 1000.
  - "type": "single" when it has options and one is correct, "multiple" when it says one or more options can be correct, "numeric" when the answer is a number typed in (integer or decimal type, or no options at all). Never call a question without options "single".
  - "options": 4 or 5, the number of options printed (omit for numeric).
  - "section": short name such as "Physics Section A" if the page shows one.
  - "text": the question written out as plain text, with maths in Unicode or simple LaTeX (for example ∫₀^π sin x dx, √(x²+1), x → 0, \\frac{a}{b}). Include the options as "(A) ... (B) ...". Leave out diagrams.
  - "answer": only if the answer for this question is printed on this page (a solution line or "Ans."), else omit.
  Do NOT list numbered instructions, items inside a List-I / List-II table, options (A)-(D), step numbers or page numbers. A question continuing from the previous page is not listed.
- key: only for answer tables: one item per answer, "num" and "answer" exactly as printed, such as "A", "A, C, D" or "2.50". Empty otherwise.`;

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
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      }),
    });
  } else if (provider.id === 'claude') {
    response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': setup.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 8000,
        temperature: 0,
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
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT + JSON_ONLY }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image}` } }] }],
      }),
    });
  }
  if (response.status === 401 || response.status === 403 || response.status === 400) throw new AiKeyError(`${provider.name} did not accept this key.`);
  if (response.status === 429 || response.status >= 500) throw new AiBusy(Number(response.headers.get('retry-after')) || 0);
  if (!response.ok) throw new AiKeyError(`${provider.name} could not read the page (${response.status}).`);
  const body = (await response.json().catch(() => null)) as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  const text: string =
    provider.id === 'gemini' ? body?.candidates?.[0]?.content?.parts?.[0]?.text : provider.id === 'claude' ? body?.content?.find((c: { type: string }) => c.type === 'text')?.text : body?.choices?.[0]?.message?.content;
  const page = parseAiPage(strip(text ?? ''));
  if (!page) throw new AiBusy();
  return page;
}

export { AI_ROLES };
