/** What the AI returns for one page, and a strict reader for it. Used by the server route and the tests. */

export type AiRole = 'instructions' | 'questions' | 'answer_key' | 'solutions' | 'other';
export const AI_ROLES: AiRole[] = ['instructions', 'questions', 'answer_key', 'solutions', 'other'];

/** A diagram on the page: [ymin, xmin, ymax, xmax], each 0..1000. */
export type OptionCount = 2 | 3 | 4 | 5;
export type Figure = [number, number, number, number];

/** Part of a question as text, with its diagrams. */
export interface AiPart {
  text: string;
  choices: string[];
  figures: Figure[];
}

export interface AiPage {
  role: AiRole;
  /** the rest of the previous page's last question, found at the top of this page */
  continued?: AiPart;
  /** Questions that start on this page. x and y are where the printed number sits, 0..1000 across the page. */
  questions: { num: number; x: number; y: number; type?: 'single' | 'multiple' | 'numeric'; options?: OptionCount; partial?: boolean; section?: string; text?: string; choices?: string[]; figures?: Figure[]; answer?: string }[];
  key: { num: number; answer: string }[];
}

/** "(A, C, D)" -> "ACD"; "(2.50)" -> "2.50" */
export function cleanAnswer(text: string): string {
  const raw = text.replace(/[()\s]/g, '').replace(/−/g, '-');
  const answer = /^[A-Ea-e,&/]+$/.test(raw) ? raw.replace(/[,&/]/g, '').toUpperCase() : raw;
  return answer.length <= 24 ? answer : '';
}

/** Well formed diagram boxes only. Null when any is bad: the question then stays a picture, so nothing is lost. */
function readFigures(value: unknown): Figure[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 8) return null;
  const out: Figure[] = [];
  for (const f of value) {
    const box = (f as { box_2d?: unknown } | null)?.box_2d ?? f;
    if (!Array.isArray(box) || box.length !== 4 || !box.every((n) => typeof n === 'number' && n >= 0 && n <= 1000)) return null;
    const [y0, x0, y1, x1] = box as Figure;
    if (y1 - y0 < 5 || x1 - x0 < 5) return null;
    out.push([y0, x0, y1, x1]);
  }
  return out;
}

/** LaTeX commands that start like a JSON escape (\b \f \n \r \t), so a model's single backslash would be lost. */
const AMBIGUOUS = new Set(
  'bar because begin beta big bigcap bigcup bigg binom bmod bot boxed bullet flat forall frac nabla ne nearrow neg neq ngeq ni nleq nmid not notin nu rangle rceil rfloor rho right rightarrow rightleftharpoons tan tanh tau text textbf textit textrm tfrac therefore theta tilde times to top triangle'.split(' '),
);

/** Doubles the backslashes of LaTeX that the model forgot to escape, so \frac and \int survive JSON.parse. */
export function repairJson(text: string): string {
  return text.replace(/\\\\|\\u[0-9a-fA-F]{4}|\\([a-zA-Z]+)|\\([\s\S])/g, (all, word: string | undefined, other: string | undefined) => {
    if (word) return /^[bfnrt]/.test(word) && !AMBIGUOUS.has(word) ? all : `\\${all}`;
    return other !== undefined && other !== '"' && other !== '/' ? `\\${all}` : all;
  });
}

/** The text, options and diagrams of a question. Null when anything is missing or damaged. */
function readPart(value: unknown): AiPart | null {
  const item = (value ?? {}) as { text?: unknown; choices?: unknown; figures?: unknown };
  const figures = readFigures(item.figures);
  const text = typeof item.text === 'string' ? item.text.trim() : '';
  const raw = Array.isArray(item.choices) ? item.choices : [];
  const choices = raw.map((c) => (typeof c === 'string' ? c.trim() : ''));
  const damaged = /[\b\f]/.test([text, ...choices].join(' '));
  if (damaged || figures === null || text.length > 6000 || choices.some((c) => !c || c.length > 1500)) return null;
  return text || choices.length || figures.length ? { text, choices, figures } : null;
}

const clamp = (n: unknown, lo: number, hi: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null);

/** Accepts only well formed data, whatever the model wrote. Returns null when the page is unusable. */
export function parseAiPage(text: string): AiPage | null {
  let data: unknown;
  try {
    data = JSON.parse(repairJson(text));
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
    const item = q as { complete?: unknown; num?: unknown; box_2d?: unknown; type?: unknown; options?: unknown; section?: unknown; answer?: unknown };
    const box = Array.isArray(item.box_2d) ? item.box_2d : [];
    const num = clamp(item.num, 1, 500);
    const ymin = clamp(box[0], 0, 1000);
    const xmin = clamp(box[1], 0, 1000);
    const xmax = clamp(box[3], 0, 1000);
    if (num === null || !Number.isInteger(num) || ymin === null || xmin === null || xmax === null || seen.has(num)) continue;
    seen.add(num);
    // Text replaces the picture only when all of it is there: never shortened, never missing a diagram or option.
    const part = readPart(item);
    const whole = part !== null && part.text.length > 0;
    const type = item.type === 'single' || item.type === 'multiple' || item.type === 'numeric' ? item.type : undefined;
    questions.push({
      num,
      x: (xmin + xmax) / 2,
      y: ymin,
      ...(type ? { type } : {}),
      ...(item.options === 2 || item.options === 3 || item.options === 4 || item.options === 5 ? { options: item.options } : {}),
      ...(typeof item.section === 'string' && item.section.trim() ? { section: item.section.trim().slice(0, 40) } : {}),
      ...(whole ? { text: part.text, choices: part.choices, figures: part.figures } : {}),
      ...(item.complete === false ? { partial: true } : {}),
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
  const continued = d.continued ? readPart(d.continued) : null;
  return { role, questions, key, ...(continued ? { continued } : {}) };
}
