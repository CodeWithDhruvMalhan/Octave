/** Page geometry. All sizes are in PDF points (72 per inch), origin bottom-left. */

export type PaperId = 'source' | 'a4' | 'a5' | 'letter' | 'legal';

export const PAPERS: Record<Exclude<PaperId, 'source'>, { name: string; w: number; h: number }> = {
  a4: { name: 'A4', w: 595.28, h: 841.89 },
  a5: { name: 'A5', w: 419.53, h: 595.28 },
  letter: { name: 'Letter', w: 612, h: 792 },
  legal: { name: 'Legal', w: 612, h: 1008 },
};

export type Orientation = 'auto' | 'portrait' | 'landscape';
export type AlignV = 'top' | 'center' | 'bottom';
export type AlignH = 'left' | 'center' | 'right';
export type NotesBox = 'off' | 'sharp' | 'rounded';
export type Separation = 'none' | 'lines' | 'sharp' | 'rounded';
export type SlideNumber = 'none' | 'plain' | 'of' | 'word' | 'hash';
export type PageNumber = 'none' | 'plain' | 'of';
export type PagePosition = `${'top' | 'bottom'}-${AlignH}`;
export type PaperStyle = 'blank' | 'dots' | 'squared' | 'narrow' | 'wide';

export interface LayoutSettings {
  rows: number;
  cols: number;
  /** "source" keeps each page its own size (only with one slide and no notes) */
  paper: PaperId;
  orientation: Orientation;
  marginMm: number;
  gapMm: number;
  order: 'across' | 'down';
  alignV: AlignV;
  alignH: AlignH;
  notes: NotesBox;
  notesTitle: string;
  separation: Separation;
  slideNumber: SlideNumber;
  pageNumber: PageNumber;
  pageStart: number;
  pagePosition: PagePosition;
  paperStyle: PaperStyle;
}

export const DEFAULT_LAYOUT: LayoutSettings = {
  rows: 1,
  cols: 1,
  paper: 'source',
  orientation: 'auto',
  marginMm: 7,
  gapMm: 3,
  order: 'across',
  alignV: 'center',
  alignH: 'center',
  notes: 'off',
  notesTitle: 'Notes',
  separation: 'sharp',
  slideNumber: 'none',
  pageNumber: 'none',
  pageStart: 1,
  pagePosition: 'bottom-center',
  paperStyle: 'blank',
};

export const perSheet = (l: LayoutSettings) => l.rows * l.cols;

/** True when each output page is simply the original page at its own size. */
export const keepsOwnSize = (l: LayoutSettings) => perSheet(l) === 1 && l.paper === 'source' && l.notes === 'off';

export interface LayoutChoice {
  id: string;
  count: number;
  name: string;
  popular?: boolean;
  patch: Partial<LayoutSettings> & { rows: number; cols: number };
}

const stack = (count: number, name: string, popular = false): LayoutChoice => ({
  id: `${count}-stack`,
  count,
  name,
  popular,
  patch: { rows: count, cols: 1, orientation: 'portrait' },
});
const noted = (count: number, name: string, popular = false): LayoutChoice => ({
  id: `${count}-notes`,
  count,
  name,
  popular,
  patch: { rows: count, cols: 1, orientation: 'portrait', notes: 'sharp', alignH: 'left' },
});
const grid = (rows: number, cols: number, orientation: Orientation, popular = false): LayoutChoice => ({
  id: `${rows}x${cols}`,
  count: rows * cols,
  name: `${rows} × ${cols} grid`,
  popular,
  patch: { rows, cols, orientation },
});

export const LAYOUT_CHOICES: LayoutChoice[] = [
  { id: 'original', count: 1, name: 'Original pages', popular: true, patch: { rows: 1, cols: 1, paper: 'source', orientation: 'auto' } },
  { id: '1-notes', count: 1, name: '1 with notes', patch: { rows: 1, cols: 1, orientation: 'portrait', notes: 'sharp', alignV: 'top' } },
  stack(2, '2 stacked', true),
  noted(2, '2 with notes'),
  stack(3, '3 stacked'),
  noted(3, '3 with notes', true),
  grid(2, 2, 'auto', true),
  noted(4, '4 with notes'),
  grid(3, 2, 'portrait', true),
  grid(4, 2, 'portrait'),
  grid(3, 3, 'auto'),
  grid(4, 4, 'auto'),
];

export function chooseLayout(l: LayoutSettings, c: LayoutChoice): LayoutSettings {
  const notes: NotesBox = c.patch.notes ? (l.notes === 'off' ? c.patch.notes : l.notes) : 'off';
  const paper = c.patch.paper ?? (l.paper === 'source' ? 'a4' : l.paper);
  return { ...l, alignH: 'center', alignV: 'center', ...c.patch, notes, paper };
}

export const isChoice = (l: LayoutSettings, c: LayoutChoice) =>
  l.rows === c.patch.rows &&
  l.cols === c.patch.cols &&
  (l.notes !== 'off') === Boolean(c.patch.notes) &&
  (c.id === 'original') === keepsOwnSize(l);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetPlan {
  width: number;
  height: number;
  /** area inside the margins, without the page number strip */
  content: Box;
  /** one frame for each slide, in reading order */
  cells: Box[];
  notes: Box | null;
}

export const mm = (v: number) => (v * 72) / 25.4;

/** Largest box with the given aspect that fits inside `box`, placed by `h` and `v`. */
export function fit(box: Box, w: number, h: number, alignH: AlignH = 'center', alignV: AlignV = 'center'): Box {
  const scale = Math.min(box.w / w, box.h / h);
  const spareX = box.w - w * scale;
  const spareY = box.h - h * scale;
  return {
    x: box.x + (alignH === 'left' ? 0 : alignH === 'right' ? spareX : spareX / 2),
    y: box.y + (alignV === 'bottom' ? 0 : alignV === 'top' ? spareY : spareY / 2),
    w: w * scale,
    h: h * scale,
  };
}

const NUMBER_STRIP = 15;
/** largest share of the width or height that slides may take when a notes box is on */
const SIDE_SHARE = 0.64;
const BELOW_SHARE = 0.68;

interface Region {
  slides: Box;
  notes: Box | null;
}

/** Ways to divide the content area between the slides and the notes box. */
function regions(l: LayoutSettings, content: Box, sample: { w: number; h: number }, gap: number): Region[] {
  if (l.notes === 'off') return [{ slides: content, notes: null }];
  const space = Math.max(gap, mm(3));
  const out: Region[] = [];
  const side = (): Region => {
    // as wide as the slides need at full height, but always leaving room to write
    const each = (content.h - gap * (l.rows - 1)) / l.rows;
    const needed = l.cols * ((each * sample.w) / sample.h) + gap * (l.cols - 1);
    const w = Math.min(needed, content.w * SIDE_SHARE);
    const notesW = content.w - w - space;
    const left = l.alignH === 'right';
    return {
      slides: { ...content, x: left ? content.x + notesW + space : content.x, w },
      notes: { ...content, x: left ? content.x : content.x + w + space, w: notesW },
    };
  };
  const below = (): Region => {
    const each = (content.w - gap * (l.cols - 1)) / l.cols;
    const needed = l.rows * ((each * sample.h) / sample.w) + gap * (l.rows - 1);
    const h = Math.min(needed, content.h * BELOW_SHARE);
    const notesH = content.h - h - space;
    const above = l.alignV === 'bottom';
    return {
      slides: { ...content, y: above ? content.y : content.y + notesH + space, h },
      notes: { ...content, y: above ? content.y + h + space : content.y, h: notesH },
    };
  };
  // a left or right choice puts the notes at the side, a top or bottom choice puts them below or above
  if (l.alignH !== 'center') out.push(side());
  else if (l.alignV !== 'center') out.push(below());
  else out.push(below(), side());
  return out;
}

/**
 * Plans one sheet: orientation, slide frames and notes box, choosing whatever prints
 * the slides largest. `sample` is the size of a typical source page.
 */
export function planSheet(l: LayoutSettings, sample: { w: number; h: number }): SheetPlan {
  if (keepsOwnSize(l)) {
    const full = { x: 0, y: 0, w: sample.w, h: sample.h };
    return { width: sample.w, height: sample.h, content: full, cells: [full], notes: null };
  }
  const paper = PAPERS[l.paper === 'source' ? 'a4' : l.paper];
  const margin = mm(l.marginMm);
  const gap = mm(l.gapMm);
  const numbered = l.pageNumber !== 'none';
  const header = numbered && l.pagePosition.startsWith('top') ? NUMBER_STRIP : 0;
  const footer = numbered && l.pagePosition.startsWith('bottom') ? NUMBER_STRIP : 0;
  const orientations = l.orientation === 'auto' ? (['portrait', 'landscape'] as const) : [l.orientation];

  let best: { score: number; width: number; height: number; content: Box; region: Region } | null = null;
  for (const o of orientations) {
    const width = o === 'portrait' ? paper.w : paper.h;
    const height = o === 'portrait' ? paper.h : paper.w;
    const content = { x: margin, y: margin + footer, w: width - 2 * margin, h: height - 2 * margin - header - footer };
    for (const region of regions(l, content, sample, gap)) {
      const cw = (region.slides.w - gap * (l.cols - 1)) / l.cols;
      const ch = (region.slides.h - gap * (l.rows - 1)) / l.rows;
      if (cw <= 0 || ch <= 0) continue;
      const score = Math.min(cw / sample.w, ch / sample.h);
      if (!best || score > best.score + 1e-9) best = { score, width, height, content, region };
    }
  }
  if (!best) throw new Error('Margins are too large for this paper size.');

  const { score, width, height, content, region } = best;
  const area = region.slides;
  const cw = (area.w - gap * (l.cols - 1)) / l.cols;
  const ch = (area.h - gap * (l.rows - 1)) / l.rows;
  // the size one typical slide prints at
  const sw = sample.w * score;
  const sh = sample.h * score;
  const cells: Box[] = [];
  for (let i = 0; i < perSheet(l); i++) {
    const col = l.order === 'across' ? i % l.cols : Math.floor(i / l.rows);
    const row = l.order === 'across' ? Math.floor(i / l.cols) : i % l.rows;
    // "center" spreads slides evenly; the other choices pack them against that edge
    const x =
      l.alignH === 'center'
        ? { x: area.x + col * (cw + gap), w: cw }
        : l.alignH === 'left'
          ? { x: area.x + col * (sw + gap), w: sw }
          : { x: area.x + area.w - (l.cols - col) * sw - (l.cols - col - 1) * gap, w: sw };
    const y =
      l.alignV === 'center'
        ? { y: area.y + area.h - (row + 1) * ch - row * gap, h: ch }
        : l.alignV === 'top'
          ? { y: area.y + area.h - (row + 1) * sh - row * gap, h: sh }
          : { y: area.y + (l.rows - row - 1) * (sh + gap), h: sh };
    cells.push({ ...x, ...y });
  }
  return { width, height, content, cells, notes: region.notes };
}

/** Where a slide of the given size lands inside its frame. */
export const placeSlide = (l: LayoutSettings, cell: Box, size: { w: number; h: number }) => fit(cell, size.w, size.h, l.alignH, l.alignV);

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
