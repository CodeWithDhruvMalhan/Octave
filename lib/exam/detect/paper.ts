/** Combines the page results into question markers and an answer key. */
import type { KeyEntry } from './key';
import { pickSequence, type Candidate } from './numbers';
import type { PageAnalysis } from './page';

export type PageRole = 'questions' | 'key' | 'skip';

/**
 * What the reader worked out about a question from its own text (or from the AI), kept with its marker so
 * the type is never a blind default. `sure` is false when the type was a best guess the student should check.
 */
export interface MarkerMeta {
  type: 'single' | 'multiple' | 'numeric';
  options: 2 | 3 | 4 | 5;
  /** how the options are printed on the paper */
  labels: 'letters' | 'numbers';
  /** short label such as "Physics Section B", or '' */
  section: string;
  sure: boolean;
  /** answer taken from the key that belongs to this very question (needed when numbers restart per subject) */
  answer?: string[];
  /** the question as text, when the AI wrote it out in full */
  text?: string;
  choices?: string[];
  /** diagrams to cut out: page index and [ymin, xmin, ymax, xmax] in 0..1000 */
  figures?: { page: number; box: [number, number, number, number] }[];
}

export interface Marker {
  id: string;
  page: number;
  column: number;
  y: number;
  /** 'stop' ends the question above without starting a new one */
  type: 'question' | 'stop';
  num: number;
  meta?: MarkerMeta;
}

/** A full-width banner; what is below it flows separately from what is above it. */
export interface Break {
  top: number;
  bottom: number;
}

/** Which horizontal band of the page a position is in (0 above the first banner). */
export const bandAt = (breaks: Break[] | undefined, y: number) => (breaks ?? []).filter((b) => (b.top + b.bottom) / 2 <= y).length;

export interface PageLayout {
  w: number;
  h: number;
  /** x positions that divide columns */
  splits: number[];
  top: number;
  bottom: number;
  role: PageRole;
  /** full-width banners such as "PART-II (CHEMISTRY)"; each starts a new band of columns */
  breaks?: Break[];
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
  const band = (c: { page: number; y: number }) => bandAt(analyses[c.page]!.breaks, c.y);
  const order = (a: { page: number; column: number; y: number }, b: { page: number; column: number; y: number }) =>
    a.page - b.page || band(a) - band(b) || a.column - b.column || a.y - b.y;
  const margins = analyses.flatMap((a, page) =>
    a.rows
      // a question number is a short first word; headings such as "SECTION-3" or "Single Correct Type" are not
      .filter((r) => page !== keyOnly && Math.abs(r.indent) < 0.6 && r.lead <= 5 && r.leadW <= 4.5 && r.gap >= 1.2 && r.y >= a.top && r.y + r.h <= a.bottom)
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
    breaks: a.breaks.filter((b) => b.top > a.top - 4 && b.bottom < a.bottom + 4),
  }));

  // answer key: normally at the end of the paper
  const key = new Map<number, KeyEntry>();
  const markers: Marker[] = [];
  let keyAt: { page: number; y: number } | null = null;
  analyses.forEach((a, page) => {
    // A key is normally at the end, but a paper uploaded together with its solutions has the key in the
    // middle. A long key (a real answer table) is accepted anywhere after the first page.
    const early = page < analyses.length / 2 && analyses.length > 3;
    if (!a.keyStart || (early && (page === 0 || a.key.length < 12))) return;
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
  const bandOf = (c: { page: number; y: number }) => bandAt(analyses[c.page]!.breaks, c.y);
  found.sort((a, b) => a.page - b.page || bandOf(a) - bandOf(b) || a.column - b.column || a.y - b.y);
  let chosen = pickSequence(found);

  // Numbered instructions ("1. Fill in the particulars", "OMR instructions 1-7") come before the first
  // real question and restart at 1 when the questions begin. Drop every such leading run, whatever page it
  // is on, and leave out every page before the first real question.
  for (let guard = 0; guard < 6; guard++) {
    const restart = chosen.findIndex((c, i) => i > 0 && c.num <= chosen[i - 1]!.num);
    if (restart <= 0) break;
    const lead = chosen.slice(0, restart);
    const rest = chosen.slice(restart);
    const before = rest[0]!.page;
    // a short run that ends on an earlier page than the one that follows is an instruction list;
    // sections that restart numbering are as long as the run after them and share pages with it
    if (lead.every((c) => c.page < before) && rest.length > lead.length) chosen = rest;
    else break;
  }
  if (chosen.length) for (let p = 0; p < chosen[0]!.page; p++) pages[p]!.role = 'skip';

  // A lone "1." after the last question is a list entry (List-II of a matching question), not a new section.
  const lastRestart = chosen.reduce((at, c, i) => (i > 0 && c.num <= chosen[i - 1]!.num ? i : at), 0);
  if (lastRestart > 0 && chosen.length - lastRestart < 2) chosen = chosen.slice(0, lastRestart);

  chosen = fillGaps(analyses, chosen, keyAt);

  let guessed = false;
  if (chosen.length < 3) {
    guessed = true;
    let num = 0;
    chosen = [];
    analyses.forEach((a, page) => {
      const k = keyAt as { page: number; y: number } | null;
      if (k && page >= k.page) return;
      for (let band = 0; band <= a.breaks.length; band++) {
        a.columns.forEach((_, column) => {
          const rows = a.rows.filter((r) => r.column === column && r.y >= a.top && r.y < a.bottom && bandAt(a.breaks, r.y) === band).sort((x, y) => x.y - y.y);
          if (!rows.length) return;
          const margin = Math.min(...rows.map((r) => r.x));
          let end = -Infinity;
          for (const r of rows) {
            if (r.y - end > a.textHeight * 1.4 && r.x - margin < a.textHeight * 1.5) chosen.push({ page, column, y: r.y, num: ++num, sure: 0, indent: 0 });
            end = r.y + r.h;
          }
        });
      }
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
  return { pages, markers: sortMarkers(markers, pages), key, guessed };
}

/** Reading order: page, band (above/below a banner), column, then top to bottom. */
export const sortMarkers = (m: Marker[], pages?: PageLayout[]) =>
  [...m].sort((a, b) => {
    const band = (x: Marker) => bandAt(pages?.[x.page]?.breaks, x.y);
    return a.page - b.page || band(a) - band(b) || a.column - b.column || a.y - b.y;
  });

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
  interface Slot { page: number; band: number; column: number; x0: number; x1: number; y0: number; y1: number }
  const slots: Slot[] = [];
  pages.forEach((p, page) => {
    if (p.role !== 'questions') return;
    const edges = [0, ...p.splits, p.w];
    const breaks = p.breaks ?? [];
    for (let band = 0; band <= breaks.length; band++) {
      const y0 = Math.max(p.top, band ? breaks[band - 1]!.bottom : p.top);
      const y1 = Math.min(p.bottom, band < breaks.length ? breaks[band]!.top : p.bottom);
      for (let column = 0; column < edges.length - 1; column++) slots.push({ page, band, column, x0: edges[column]!, x1: edges[column + 1]!, y0, y1 });
    }
  });
  const slotOf = (m: Marker) => {
    const p = pages[m.page]!;
    const column = Math.min(m.column, p.splits.length);
    const band = bandAt(p.breaks, m.y);
    return slots.findIndex((s) => s.page === m.page && s.band === band && s.column === column);
  };
  const ordered = sortMarkers(markers, pages).filter((m) => slotOf(m) >= 0);
  const out: Region[] = [];
  ordered.forEach((m, i) => {
    if (m.type !== 'question') return;
    const next = ordered[i + 1];
    const from = slotOf(m);
    // without a following marker the question ends with its column
    const to = next ? slotOf(next) : from;
    const segments: Segment[] = [];
    for (let s = from; s <= Math.min(to, from + 3); s++) {
      const slot = slots[s]!;
      const y0 = s === from ? m.y : slot.y0;
      const y1 = next && s === to ? next.y : slot.y1;
      if (y1 - y0 > 4) segments.push({ page: slot.page, x: slot.x0, y: y0, w: slot.x1 - slot.x0, h: y1 - y0 });
    }
    out.push({ markerId: m.id, num: m.num, segments });
  });
  return out;
}
