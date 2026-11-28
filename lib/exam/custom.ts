/** Builds practice tests from saved papers and past mistakes. Pure functions. */
import { grade, type Outcome } from './score';
import { refKey, type Attempt, type Mistake, type Paper, type Ref } from './types';

export interface PoolItem extends Ref {
  paper: string;
  num: number;
  section: string;
  /** result the last time this question was in a submitted test */
  last: Outcome | 'new';
  tag?: Mistake;
}

export function buildPool(papers: Paper[], attempts: Attempt[]): PoolItem[] {
  const history = new Map<string, { last: Outcome; tag?: Mistake }>();
  const questions = new Map(papers.flatMap((p) => p.questions.map((q) => [refKey({ paperId: p.id, qid: q.id }), q] as const)));
  const done = attempts.filter((a) => a.submittedAt !== null).sort((a, b) => a.submittedAt! - b.submittedAt!);
  for (const a of done) {
    a.refs.forEach((ref, i) => {
      const key = refKey(ref);
      const q = questions.get(key);
      if (!q) return;
      const response = a.responses[i]!;
      let last = grade(q, response.value, a.config.marking).outcome;
      // without a key, an unanswered question is still a skipped one
      if (last === 'ungraded' && !response.value.length) last = 'skipped';
      history.set(key, { last, tag: a.notes[i]?.tag });
    });
  }
  return papers
    .filter((p) => p.status === 'ready')
    .flatMap((p) =>
      p.questions.map((q) => {
        const seen = history.get(refKey({ paperId: p.id, qid: q.id }));
        return { paperId: p.id, qid: q.id, paper: p.name, num: q.num, section: q.section, last: seen?.last ?? ('new' as const), tag: seen?.tag };
      }),
    );
}

export type Which = 'all' | 'wrong' | 'skipped' | 'new';

export interface Filter {
  /** empty means every paper */
  papers: string[];
  /** empty means every section */
  sections: string[];
  which: Which;
  tag: Mistake | '';
}

export function filterPool(pool: PoolItem[], f: Filter): PoolItem[] {
  return pool.filter(
    (i) =>
      (!f.papers.length || f.papers.includes(i.paperId)) &&
      (!f.sections.length || f.sections.includes(i.section)) &&
      (f.which === 'all' || (f.which === 'wrong' ? i.last === 'wrong' || i.last === 'partial' : i.last === f.which)) &&
      (!f.tag || i.tag === f.tag),
  );
}

export function pickQuestions<T>(pool: T[], count: number, shuffle: boolean, random: () => number = Math.random): T[] {
  const list = [...pool];
  if (shuffle) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
  }
  return list.slice(0, Math.max(0, count));
}
