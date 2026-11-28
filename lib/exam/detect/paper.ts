/** Combines the page results into question markers and an answer key. */
import type { KeyEntry } from './key';
import { pickSequence, type Candidate } from './numbers';
import type { PageAnalysis } from './page';

export type PageRole = 'questions' | 'key' | 'skip';

export interface Marker {
  id: string;
  page: number;
  column: number;
  y: number;
  /** 'stop' ends the question above without starting a new one */
  type: 'question' | 'stop';
  num: number;
}

export interface PageLayout {
  w: number;
  h: number;
  /** x positions that divide columns */
  splits: number[];
  top: number;
  bottom: number;
  role: PageRole;
}

export interface Detection {
  pages: PageLayout[];
  markers: Marker[];
  key: Map<number, KeyEntry>;
  /** true when numbers could not be read and starts were guessed from spacing */
  guessed: boolean;
}

let counter = 0;
export const markerId = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * When a number could not be read, the line that starts at the left margin
 * between its neighbours is almost certainly that question.
 */
function fillGaps(analyses: PageAnalysis[], chosen: Candidate[], keyAt: { page: number; y: number } | null): Candidate[] {
  if (chosen.length < 3) return chosen;
  // a page that starts the key and has no readable question only holds headings
  const keyOnly = keyAt && !chosen.some((c) => c.page === keyAt.page) ? keyAt.page : -1;
  const order = (a: { page: number; column: number; y: number }, b: { page: number; column: number; y: number }) =>
    a.page - b.page || a.column - b.column || a.y - b.y;
  const margins = analyses.flatMap((a, page) =>
    a.rows
      .filter((r) => page !== keyOnly && Math.abs(r.indent) < 0.6 && r.y >= a.top && r.y + r.h <= a.bottom)
      .filter((r) => !keyAt || page < keyAt.page || (page === keyAt.page && r.y < keyAt.y - a.textHeight * 2.5))
      .map((r) => ({ page, column: r.column, y: r.y })),
  );
  margins.sort(order);
  const out = [...chosen];
  chosen.forEach((from, i) => {
    const to = chosen[i + 1];
    const missing = to ? to.num - from.num - 1 : 1;
    if (missing < 1) return;
    const free = margins.filter((m) => {
      const gh = analyses[m.page]!.textHeight;
      const after = order(m, from) > 0 && !(m.page === from.page && m.column === from.column && m.y - from.y < gh);
      return after && (!to || (order(m, to) < 0 && !(m.page === to.page && m.column === to.column && to.y - m.y < gh)));
    });
    if (free.length === missing) free.forEach((m, k) => out.push({ ...m, num: from.num + k + 1, sure: 0, indent: 0 }));
  });
  return out.sort(order);
}

export function assemblePaper(analyses: PageAnalysis[]): Detection {
  const pages: PageLayout[] = analyses.map((a) => ({
    w: a.w,
    h: a.h,
    splits: a.columns.slice(1).map((c) => c.x0),
    top: a.top,
    bottom: a.bottom,
    role: 'questions',
  }));

  // answer key: normally at the end of the paper
  const key = new Map<number, KeyEntry>();
  const markers: Marker[] = [];
  let keyAt: { page: number; y: number } | null = null;
  analyses.forEach((a, page) => {
    if (!a.keyStart || (page < analyses.length / 2 && analyses.length > 3)) return;
    keyAt ??= { page, y: a.keyStart.y };
    for (const e of a.key) if (!key.has(e.num) || (e.sure && !key.get(e.num)!.sure)) key.set(e.num, e);
  });

  const found: Candidate[] = [];
  analyses.forEach((a, page) => {
    for (const c of a.candidates) {
      const k = keyAt as { page: number; y: number } | null;
      if (k && (page > k.page || (page === k.page && c.y >= k.y - a.textHeight * 2))) continue;
      found.push({ ...c, page });
    }
  });
  found.sort((a, b) => a.page - b.page || a.column - b.column || a.y - b.y);
  let chosen = pickSequence(found);

  // numbered instructions on a cover page are not questions
  const restart = chosen.findIndex((c, i) => i > 0 && c.num <= chosen[i - 1]!.num);
  if (restart > 0 && chosen.slice(0, restart).every((c) => c.page === 0) && chosen[restart]!.page > 0 && chosen.length - restart > restart) {
    chosen = chosen.slice(restart);
    pages[0]!.role = 'skip';
  }

  chosen = fillGaps(analyses, chosen, keyAt);

  let guessed = false;
  if (chosen.length < 3) {
    guessed = true;
    let num = 0;
    chosen = [];
    analyses.forEach((a, page) => {
      const k = keyAt as { page: number; y: number } | null;
      if (k && page >= k.page) return;
      a.columns.forEach((_, column) => {
        const rows = a.rows.filter((r) => r.column === column && r.y >= a.top && r.y < a.bottom).sort((x, y) => x.y - y.y);
        const margin = Math.min(...rows.map((r) => r.x));
        let end = -Infinity;
        for (const r of rows) {
          if (r.y - end > a.textHeight * 1.4 && r.x - margin < a.textHeight * 1.5) chosen.push({ page, column, y: r.y, num: ++num, sure: 0, indent: 0 });
          end = r.y + r.h;
        }
      });
    });
  }

  for (const c of chosen) {
    const pad = analyses[c.page]!.textHeight * 0.45;
    markers.push({ id: markerId(), page: c.page, column: c.column, y: Math.max(0, Math.round(c.y - pad)), type: 'question', num: c.num });
  }

  const k = keyAt as { page: number; y: number } | null;
  if (k) {
    const a = analyses[k.page]!;
    const questionsAbove = markers.some((m) => m.page === k.page);
    if (questionsAbove) {
      // key shares a page with questions: end the last question above it
      a.columns.forEach((_, column) => markers.push({ id: markerId(), page: k.page, column, y: Math.max(0, Math.round(k.y - a.textHeight * 2.2)), type: 'stop', num: 0 }));
    }
    for (let p = k.page + (questionsAbove ? 1 : 0); p < pages.length; p++) pages[p]!.role = 'key';
  }
  return { pages, markers: sortMarkers(markers), key, guessed };
}

export const sortMarkers = (m: Marker[]) => [...m].sort((a, b) => a.page - b.page || a.column - b.column || a.y - b.y);

export interface Segment {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Region {
  markerId: string;
  num: number;
  segments: Segment[];
}

/**
 * Each question runs from its marker to the next one, continuing into the next
 * column or page when needed.
 */
export function buildRegions(pages: PageLayout[], markers: Marker[]): Region[] {
  interface Slot { page: number; column: number; x0: number; x1: number }
  const slots: Slot[] = [];
  pages.forEach((p, page) => {
    if (p.role !== 'questions') return;
    const edges = [0, ...p.splits, p.w];
    for (let column = 0; column < edges.length - 1; column++) slots.push({ page, column, x0: edges[column]!, x1: edges[column + 1]! });
  });
  const slotOf = (m: Marker) => {
    const columns = pages[m.page]!.splits.length;
    return slots.findIndex((s) => s.page === m.page && s.column === Math.min(m.column, columns));
  };
  const ordered = sortMarkers(markers).filter((m) => slotOf(m) >= 0);
  const out: Region[] = [];
  ordered.forEach((m, i) => {
    if (m.type !== 'question') return;
    const next = ordered[i + 1];
    const from = slotOf(m);
    // without a following marker the question ends with its column
    const to = next ? slotOf(next) : from;
    const segments: Segment[] = [];
    for (let s = from; s <= Math.min(to, from + 2); s++) {
      const slot = slots[s]!;
      const page = pages[slot.page]!;
      const y0 = s === from ? m.y : page.top;
      const y1 = next && s === to ? next.y : page.bottom;
      if (y1 - y0 > 4) segments.push({ page: slot.page, x: slot.x0, y: y0, w: slot.x1 - slot.x0, h: y1 - y0 });
    }
    out.push({ markerId: m.id, num: m.num, segments });
  });
  return out;
}
