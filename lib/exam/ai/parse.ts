/** What the AI returns for one page, and a strict reader for it. Used by the server route and the tests. */

export type AiRole = 'instructions' | 'questions' | 'answer_key' | 'solutions' | 'other';
export const AI_ROLES: AiRole[] = ['instructions', 'questions', 'answer_key', 'solutions', 'other'];

export interface AiPage {
  role: AiRole;
  /** Questions that start on this page. x and y are where the printed number sits, 0..1000 across the page. */
  questions: { num: number; x: number; y: number; type?: 'single' | 'multiple' | 'numeric'; options?: 4 | 5; section?: string; text?: string; answer?: string }[];
  key: { num: number; answer: string }[];
}

/** "(A, C, D)" -> "ACD"; "(2.50)" -> "2.50" */
export function cleanAnswer(text: string): string {
  const raw = text.replace(/[()\s]/g, '').replace(/−/g, '-');
  const answer = /^[A-Ea-e,&/]+$/.test(raw) ? raw.replace(/[,&/]/g, '').toUpperCase() : raw;
  return answer.length <= 24 ? answer : '';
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
    const item = q as { num?: unknown; box_2d?: unknown; type?: unknown; options?: unknown; section?: unknown; text?: unknown; answer?: unknown };
    const box = Array.isArray(item.box_2d) ? item.box_2d : [];
    const num = clamp(item.num, 1, 500);
    const ymin = clamp(box[0], 0, 1000);
    const xmin = clamp(box[1], 0, 1000);
    const xmax = clamp(box[3], 0, 1000);
    if (num === null || !Number.isInteger(num) || ymin === null || xmin === null || xmax === null || seen.has(num)) continue;
    seen.add(num);
    const type = item.type === 'single' || item.type === 'multiple' || item.type === 'numeric' ? item.type : undefined;
    questions.push({
      num,
      x: (xmin + xmax) / 2,
      y: ymin,
      ...(type ? { type } : {}),
      ...(item.options === 4 || item.options === 5 ? { options: item.options } : {}),
      ...(typeof item.section === 'string' && item.section.trim() ? { section: item.section.trim().slice(0, 40) } : {}),
      ...(typeof item.text === 'string' && item.text.trim() ? { text: item.text.trim().slice(0, 2000) } : {}),
      ...(typeof item.answer === 'string' && item.answer.trim() ? { answer: cleanAnswer(item.answer) } : {}),
    });
  }

  const key: AiPage['key'] = [];
  for (const k of Array.isArray(d.key) ? d.key.slice(0, 300) : []) {
    const item = k as { num?: unknown; answer?: unknown };
    const num = clamp(item.num, 1, 500);
    if (num === null || !Number.isInteger(num) || typeof item.answer !== 'string') continue;
    const answer = cleanAnswer(item.answer);
    if (answer) key.push({ num, answer });
  }
  return { role, questions, key };
}
