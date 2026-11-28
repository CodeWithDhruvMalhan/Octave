/** Marking. Pure functions, so results can be recalculated whenever a key changes. */
import { parseNumber } from './keys';
import type { Attempt, Marking, Question } from './types';

export type Outcome = 'correct' | 'partial' | 'wrong' | 'skipped' | 'ungraded';

export interface Grade {
  outcome: Outcome;
  marks: number;
  max: number;
}

function numberMatches(entry: string, value: number) {
  const [low, high] = entry.split('..').map(Number) as [number, number | undefined];
  const slack = 1e-6;
  return value >= low - slack && value <= (high ?? low) + slack;
}

export function grade(q: Question | undefined, value: string[], m: Marking): Grade {
  if (!q || !q.answer.length) return { outcome: 'ungraded', marks: 0, max: 0 };
  const max = m.correct;
  const right: Grade = { outcome: 'correct', marks: max, max };
  if (q.answer[0] === '*') return right;
  if (!value.length) return { outcome: 'skipped', marks: 0, max };
  const wrong = (penalty: number): Grade => ({ outcome: 'wrong', marks: penalty ? -penalty : 0, max });

  if (q.type === 'numeric') {
    const n = parseNumber(value[0]!);
    return n !== null && q.answer.some((a) => numberMatches(a, n)) ? right : wrong(m.numericWrong);
  }
  if (q.type === 'single') return q.answer.includes(value[0]!) ? right : wrong(m.wrong);
  const allCorrect = value.every((v) => q.answer.includes(v));
  if (allCorrect && value.length === q.answer.length) return right;
  if (allCorrect && m.partial) return { outcome: 'partial', marks: Math.min(value.length, Math.max(0, max - 1)), max };
  return wrong(m.wrong);
}

export interface Tally {
  total: number;
  correct: number;
  partial: number;
  wrong: number;
  skipped: number;
  ungraded: number;
  attempted: number;
  score: number;
  max: number;
  ms: number;
}

const empty = (): Tally => ({ total: 0, correct: 0, partial: 0, wrong: 0, skipped: 0, ungraded: 0, attempted: 0, score: 0, max: 0, ms: 0 });

export interface Summary extends Tally {
  /** share of marked, attempted questions that were right, 0..100, or null */
  accuracy: number | null;
  items: Grade[];
  sections: (Tally & { name: string })[];
}

/** `questions[i]` belongs to `attempt.responses[i]`. */
export function summarize(attempt: Attempt, questions: (Question | undefined)[]): Summary {
  const all = empty();
  const sections = new Map<string, Tally & { name: string }>();
  const items = attempt.responses.map((r, i) => {
    const q = questions[i];
    const g = grade(q, r.value, attempt.config.marking);
    const name = q?.section ?? '';
    if (!sections.has(name)) sections.set(name, { ...empty(), name });
    for (const t of [all, sections.get(name)!]) {
      t.total++;
      t[g.outcome]++;
      if (r.value.length) t.attempted++;
      // avoid results such as 0.30000000000000004
      t.score = Math.round((t.score + g.marks) * 1000) / 1000;
      t.max = Math.round((t.max + g.max) * 1000) / 1000;
      t.ms += r.ms;
    }
    return g;
  });
  const judged = items.filter((g, i) => g.outcome !== 'ungraded' && attempt.responses[i]!.value.length);
  const accuracy = judged.length ? Math.round((judged.filter((g) => g.outcome === 'correct').length / judged.length) * 100) : null;
  return { ...all, accuracy, items, sections: [...sections.values()] };
}
