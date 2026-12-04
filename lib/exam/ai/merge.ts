/** Decides when the AI is needed and combines its reading of the pages with the local reading. Pure. */
import type { KeyEntry } from '../detect/key';
import { markerId, sortMarkers, type Detection, type Marker, type MarkerMeta, type PageLayout } from '../detect/paper';
import type { AiPage, Figure, OptionCount } from './parse';

type AiQuestion = AiPage['questions'][number] & {
  /** diagrams found on the following page */
  more?: { page: number; box: Figure }[];
};

const SEVERAL = /one or more|more than one|(?:option|answer|choice)\s*\(s\)|multiple\s+(?:options?\s+|answers?\s+)?(?:may\s+be\s+|are\s+)?correct/i;

/** Joins a question that runs onto the next page with its remaining part. An unfinished one stays a picture. */
export function joinPages(ai: (AiPage | null)[]): AiQuestion[][] {
  const pages: AiQuestion[][] = ai.map((a) => (a?.questions ?? []).map((q) => ({ ...q })));
  pages.forEach((list, page) => {
    const q = list[list.length - 1];
    const rest = ai[page + 1]?.continued;
    if (!q?.partial || !q.text || !rest) return;
    q.text = [q.text, rest.text].filter(Boolean).join('\n');
    q.choices = [...(q.choices ?? []), ...rest.choices];
    q.more = rest.figures.map((box) => ({ page: page + 1, box }));
    q.partial = false;
  });
  for (const list of pages) for (const q of list) if (q.partial) delete q.text;
  return pages;
}

/**
 * The written-out question with the type its own content shows: no options means a typed number, options
 * mean a choice. Null when the options are clearly not all there, so the question stays a picture.
 */
export function readContent(q: AiQuestion, page: number) {
  const choices = q.choices ?? [];
  const count = choices.length;
  if (!q.text || count === 1 || count > 5) return null;
  // the AI saw options but did not write them out
  if (!count && q.options) return null;
  const several = q.type === 'multiple' || SEVERAL.test(q.text) || /^[A-E]{2,}$/.test(q.answer ?? '');
  const type = !count ? ('numeric' as const) : several ? ('multiple' as const) : ('single' as const);
  const figures = [...(q.figures ?? []).map((box) => ({ page, box })), ...(q.more ?? [])];
  return { type, text: q.text, choices, figures, ...(count ? { options: count as OptionCount } : {}) };
}

/** What the AI alone says about a question, for a marker the local reader knew nothing about. */
function aiMeta(q: AiQuestion, page: number): MarkerMeta | undefined {
  const content = readContent(q, page);
  const type = content?.type ?? q.type;
  if (!type) return undefined;
  return {
    options: q.options ?? 4,
    labels: 'letters',
    section: q.section ?? '',
    sure: !q.type || q.type === type,
    ...(q.answer ? { answer: [q.answer] } : {}),
    ...content,
    type,
  };
}

/**
 * Keeps question starts that were found locally and adds the AI's text, diagrams and type to the question
 * with the same number on the same page.
 */
export function addAiContent(local: Detection, ai: (AiPage | null)[]): Detection {
  const pages = joinPages(ai);
  const markers = local.markers.map((m) => {
    const q = m.type === 'question' ? pages[m.page]?.find((x) => x.num === m.num) : undefined;
    if (!q) return m;
    if (!m.meta) {
      const meta = aiMeta(q, m.page);
      return meta ? { ...m, meta } : m;
    }
    const mine = m.meta;
    let content = readContent(q, m.page);
    // the paper surely has options but the AI wrote none: something was missed, so keep the picture
    if (content?.type === 'numeric' && mine.sure && mine.type !== 'numeric') content = null;
    const seen = content?.type ?? q.type;
    if (!seen) return m;
    // options written out in full beat a local reading that thought there were none
    const optionsFound = content !== null && content.type !== 'numeric' && mine.type === 'numeric';
    const type = !mine.sure || optionsFound ? seen : mine.type;
    const sure = optionsFound ? !mine.sure : !mine.sure || seen === mine.type;
    return { ...m, meta: { ...mine, ...content, type, sure } };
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
export function applyAi(local: Detection, ai: (AiPage | null)[]): Detection {
  const pages: PageLayout[] = local.pages.map((p, i) => ({ ...p, role: ai[i] ? ROLE[ai[i]!.role] : p.role }));
  const markers: Marker[] = [];
  const joined = joinPages(ai);
  ai.forEach((a, page) => {
    const layout = pages[page];
    if (!a || !layout || layout.role !== 'questions') return;
    for (const q of joined[page]!) {
      const meta = aiMeta(q, page);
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
        ...(meta ? { meta } : {}),
      });
    }
  });
  const ordered = sortMarkers(markers, pages);

  // answers: those read locally with confidence win, the AI fills the rest
  const key = new Map<number, KeyEntry>();
  for (const a of ai) for (const k of a?.key ?? []) if (!key.has(k.num)) key.set(k.num, { num: k.num, answer: [k.answer], sure: true });
  for (const e of local.key.values()) if (e.sure) key.set(e.num, e);

  const localKept = local.markers.filter((m) => m.type === 'question' && local.pages[m.page]?.role === 'questions');
  const useAi = numberingIssues(ordered) <= numberingIssues(localKept) && ordered.length >= localKept.length * 0.5;
  // even then, the questions found locally still get the AI's text
  if (!useAi) return { ...addAiContent(local, ai), key: new Map([...key, ...local.key]) };
  // 'stop' lines the local reader placed (a key sharing a page with questions) still apply
  const stops = local.markers.filter((m) => m.type === 'stop' && pages[m.page]?.role === 'questions');
  return { pages, markers: sortMarkers([...ordered, ...stops], pages), key, guessed: false };
}
