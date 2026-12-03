/** Decides when the AI is needed and combines its reading of the pages with the local reading. Pure. */
import type { KeyEntry } from '../detect/key';
import { markerId, sortMarkers, type Detection, type Marker, type PageLayout } from '../detect/paper';
import type { AiPage } from './parse';

type AiQuestion = AiPage['questions'][number];

/** The written-out question, kept only when its options match its type. */
function content(q: AiQuestion, type: AiQuestion['type'], page: number) {
  const count = q.choices?.length ?? 0;
  if (!q.text || (type === 'numeric' ? count !== 0 : count !== 4 && count !== 5)) return {};
  return { text: q.text, choices: q.choices!, figures: (q.figures ?? []).map((box) => ({ page, box })), ...(count ? { options: count as 4 | 5 } : {}) };
}

/**
 * For a digital paper whose question starts are already reliable: keeps those starts and adds the AI's text,
 * diagrams and type to the question with the same number on the same page.
 */
export function addAiContent(local: Detection, ai: AiPage[]): Detection {
  const markers = local.markers.map((m) => {
    const q = m.type === 'question' ? ai[m.page]?.questions.find((x) => x.num === m.num) : undefined;
    if (!q || !m.meta) return m;
    // the AI's type decides when the text reader was guessing; if two sure readings differ, the student checks
    const type = !m.meta.sure && q.type ? q.type : m.meta.type;
    const sure = q.type ? !m.meta.sure || q.type === m.meta.type : m.meta.sure;
    return { ...m, meta: { ...m.meta, type, sure, ...content(q, type, m.page) } };
  });
  return { ...local, markers };
}

/**
 * Number of places where the numbering does not run 1, 2, 3 ... (a restart at 1 is allowed, since a paper
 * may number each section again), plus a large penalty when there are almost no questions.
 */
export function numberingIssues(markers: Marker[]): number {
  const nums = markers.filter((m) => m.type === 'question').map((m) => m.num);
  let issues = nums.length < 3 ? 100 : 0;
  nums.forEach((n, i) => {
    if (i > 0 && n !== nums[i - 1]! + 1 && n !== 1) issues++;
  });
  return issues;
}

/** True when the local reading looks wrong enough that the AI should look at the pages. */
export function needsAi(d: Detection): boolean {
  const kept = d.markers.filter((m) => m.type === 'question' && d.pages[m.page]?.role === 'questions');
  if (d.guessed || numberingIssues(kept) > 0) return true;
  // an answer key was found but has fewer answers than there are questions
  const keyed = d.key.size > 0 || d.pages.some((p) => p.role === 'key');
  return keyed && d.key.size < kept.length * 0.9;
}

const ROLE: Record<AiPage['role'], PageLayout['role']> = {
  questions: 'questions',
  answer_key: 'key',
  instructions: 'skip',
  solutions: 'skip',
  other: 'skip',
};

/**
 * Uses the AI's view of what each page is and where each question starts, keeping the column and band
 * layout found locally. Falls back to the local questions when the AI's numbering is no better.
 */
export function applyAi(local: Detection, ai: AiPage[]): Detection {
  const pages: PageLayout[] = local.pages.map((p, i) => ({ ...p, role: ai[i] ? ROLE[ai[i]!.role] : p.role }));
  const markers: Marker[] = [];
  ai.forEach((a, page) => {
    const layout = pages[page];
    if (!layout || layout.role !== 'questions') return;
    for (const q of a.questions) {
      const x = (q.x / 1000) * layout.w;
      markers.push({
        id: markerId(),
        page,
        column: layout.splits.filter((s) => x >= s).length,
        // the number sits a little below the top of the question's own text block
        y: Math.max(0, Math.round((q.y / 1000) * layout.h - layout.h * 0.005)),
        type: 'question',
        num: q.num,
        // the AI classified the question itself; without a type the old default (checked by the student) applies
        ...(q.type
          ? { meta: { type: q.type, options: q.options ?? 4, labels: 'letters' as const, section: q.section ?? '', sure: true, ...(q.answer ? { answer: [q.answer] } : {}), ...content(q, q.type, page) } }
          : {}),
      });
    }
  });
  const ordered = sortMarkers(markers, pages);

  // answers: those read locally with confidence win, the AI fills the rest
  const key = new Map<number, KeyEntry>();
  for (const a of ai) for (const k of a.key) if (!key.has(k.num)) key.set(k.num, { num: k.num, answer: [k.answer], sure: true });
  for (const e of local.key.values()) if (e.sure) key.set(e.num, e);

  const localKept = local.markers.filter((m) => m.type === 'question' && local.pages[m.page]?.role === 'questions');
  const useAi = numberingIssues(ordered) <= numberingIssues(localKept) && ordered.length >= localKept.length * 0.5;
  if (!useAi) return { ...local, key: new Map([...key, ...local.key]) };
  // 'stop' lines the local reader placed (a key sharing a page with questions) still apply
  const stops = local.markers.filter((m) => m.type === 'stop' && pages[m.page]?.role === 'questions');
  return { pages, markers: sortMarkers([...ordered, ...stops], pages), key, guessed: false };
}
