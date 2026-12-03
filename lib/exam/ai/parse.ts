/** What the AI returns for one page, and a strict reader for it. Used by the server route and the tests. */

export type AiRole = 'instructions' | 'questions' | 'answer_key' | 'solutions' | 'other';
export const AI_ROLES: AiRole[] = ['instructions', 'questions', 'answer_key', 'solutions', 'other'];

export interface AiPage {
  role: AiRole;
  /** Questions that start on this page. x and y are where the printed number sits, 0..1000 across the page. */
  questions: { num: number; x: number; y: number }[];
  key: { num: number; answer: string }[];
}

const clamp = (n: unknown, lo: number, hi: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null);

/** Accepts only well formed data, whatever the model wrote. Returns null when the page is unusable. */
export function parseAiPage(text: string): AiPage | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const role = AI_ROLES.find((r) => r === d.role);
  if (!role) return null;

  const questions: AiPage['questions'] = [];
  const seen = new Set<number>();
  for (const q of Array.isArray(d.questions) ? d.questions.slice(0, 120) : []) {
    const item = q as { num?: unknown; box_2d?: unknown };
    const box = Array.isArray(item.box_2d) ? item.box_2d : [];
    const num = clamp(item.num, 1, 500);
    const ymin = clamp(box[0], 0, 1000);
    const xmin = clamp(box[1], 0, 1000);
    const xmax = clamp(box[3], 0, 1000);
    if (num === null || !Number.isInteger(num) || ymin === null || xmin === null || xmax === null || seen.has(num)) continue;
    seen.add(num);
    questions.push({ num, x: (xmin + xmax) / 2, y: ymin });
  }

  const key: AiPage['key'] = [];
  for (const k of Array.isArray(d.key) ? d.key.slice(0, 300) : []) {
    const item = k as { num?: unknown; answer?: unknown };
    const num = clamp(item.num, 1, 500);
    if (num === null || !Number.isInteger(num) || typeof item.answer !== 'string') continue;
    // "(A, C, D)" -> "ACD"; "(2.50)" -> "2.50"
    const raw = item.answer.replace(/[()\s]/g, '').replace(/−/g, '-');
    const answer = /^[A-Ea-e,&/]+$/.test(raw) ? raw.replace(/[,&/]/g, '').toUpperCase() : raw;
    if (answer && answer.length <= 24) key.push({ num, answer });
  }
  return { role, questions, key };
}
