/** Browser side: sends page pictures to the AI route a few at a time, retrying when the service is busy. */
import { newCanvas, throwIfAborted } from '../files';
import type { AiPage } from './parse';
import { AiBusy, AiKeyError, loadSetup, readPageWithKey } from './providers';

export class AiUnavailable extends Error {}

const LONG_SIDE = 1600;
const PARALLEL = 4;
/** free keys have small per-minute limits, so a student's own key reads fewer pages at once */
const PARALLEL_OWN_KEY = 2;
const TRIES = 4;

async function encode(page: Blob): Promise<string> {
  const bitmap = await createImageBitmap(page);
  const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = newCanvas(bitmap.width * scale, bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL('image/jpeg', 0.82);
  canvas.width = canvas.height = 0;
  return url.slice(url.indexOf(',') + 1);
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), reject(new DOMException('Cancelled', 'AbortError'))), { once: true });
  });

/** With the student's own key the page goes straight to their AI provider and costs the site nothing. */
async function readOneWithKey(image: string, signal: AbortSignal): Promise<AiPage> {
  const setup = loadSetup()!;
  for (let attempt = 1; ; attempt++) {
    try {
      return await readPageWithKey(setup, image, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      if (error instanceof AiKeyError) throw new AiUnavailable(error.message);
      if (attempt >= TRIES + 2) throw new AiUnavailable('busy');
      const asked = error instanceof AiBusy ? error.retryAfter : 0;
      await sleep(Math.min(30_000, (asked > 0 ? asked * 1000 : 2000 * 2 ** attempt) + Math.random() * 800), signal);
    }
  }
}

async function readOne(image: string, signal: AbortSignal): Promise<AiPage> {
  if (loadSetup()) return readOneWithKey(image, signal);
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch('/api/exam/ai-page', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image }), signal });
    } catch (error) {
      if (signal.aborted) throw error;
      if (attempt >= TRIES) throw new AiUnavailable('offline');
      await sleep(1000 * attempt, signal);
      continue;
    }
    if (response.ok) return (await response.json()) as AiPage;
    // not signed in, trial over, or no key on the server: retrying will not help
    if (response.status === 401 || response.status === 402) throw new AiUnavailable('signin');
    const { code } = (await response.json().catch(() => ({}))) as { code?: string };
    if (code === 'not_configured') throw new AiUnavailable('not_configured');
    if (code === 'rate_limited' && response.status === 429 && Number(response.headers.get('retry-after')) > 120) throw new AiUnavailable('limit');
    if (attempt >= TRIES || (response.status !== 429 && response.status !== 503 && response.status !== 502)) throw new AiUnavailable(code ?? 'failed');
    const asked = Number(response.headers.get('retry-after'));
    // wait as asked, with some spread so that many users do not come back at the same moment
    await sleep(Math.min(20_000, (asked > 0 ? asked * 1000 : 1500 * 2 ** attempt) + Math.random() * 800), signal);
  }
}

/** Failures that will happen again for every page. */
const FATAL = new Set(['signin', 'not_configured', 'limit', 'offline']);

/**
 * One result per page, in order; null for a page the AI could not read. Throws AiUnavailable when no page
 * can be read, or the reason applies to every page.
 */
export async function readPagesWithAi(pages: Blob[], signal: AbortSignal, onProgress: (done: number, total: number) => void): Promise<(AiPage | null)[]> {
  const out: (AiPage | null)[] = new Array(pages.length).fill(null);
  let failure: AiUnavailable | null = null;
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < pages.length) {
      throwIfAborted(signal);
      const i = next++;
      try {
        out[i] = await readOne(await encode(pages[i]!), signal);
      } catch (error) {
        // a refused key arrives with the provider's own sentence
        if (!(error instanceof AiUnavailable) || FATAL.has(error.message) || error.message.includes(' ')) throw error;
        failure = error;
      }
      onProgress(++done, pages.length);
    }
  };
  onProgress(0, pages.length);
  await Promise.all(Array.from({ length: Math.min(loadSetup() ? PARALLEL_OWN_KEY : PARALLEL, pages.length) }, worker));
  if (failure && out.every((p) => !p)) throw failure;
  return out;
}
