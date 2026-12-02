/** Page geometry. All sizes are in PDF points (72 per inch), origin bottom-left. */

export type PaperId = 'source' | 'a4' | 'a5' | 'letter' | 'legal';

export const PAPERS: Record<Exclude<PaperId, 'source'>, { name: string; w: number; h: number }> = {
  a4: { name: 'A4', w: 595.28, h: 841.89 },
  a5: { name: 'A5', w: 419.53, h: 595.28 },
  letter: { name: 'Letter', w: 612, h: 792 },
  legal: { name: 'Legal', w: 612, h: 1008 },
};

export const PER_SHEET = [1, 2, 3, 4, 6, 8, 9, 12, 16] as const;

export type PaperStyle = 'blank' | 'dots' | 'squared' | 'narrow' | 'wide';
export type Separation = 'none' | 'lines' | 'sharp' | 'rounded';
export type NotesStyle = 'off' | 'sharp' | 'rounded';
export type SlideNumberFormat = 'none' | 'n' | 'of' | 'slide' | 'hash';
export type PageNumberFormat = 'none' | 'n' | 'of';
export type PageNumberPosition = 'bottom-center' | 'bottom-left' | 'bottom-right' | 'top-center' | 'top-left' | 'top-right';

export interface LayoutSettings {
  /** slides on each sheet. In a fixed grid this always equals rows x cols */
  perSheet: number;
  /** fixed grid. 0 for both lets the best fit be chosen */
  rows: number;
  cols: number;
  paper: PaperId;
  paperStyle: PaperStyle;
  orientation: 'auto' | 'portrait' | 'landscape';
  /** where the block of slides sits on the sheet */
  alignV: 'top' | 'center' | 'bottom';
  alignH: 'left' | 'center' | 'right';
  /** a box for handwriting in the space the slides leave over */
  notes: NotesStyle;
  notesTitle: string;
  marginMm: number;
  gapMm: number;
  separation: Separation;
  order: 'across' | 'down';
  slideNumber: SlideNumberFormat;
  pageNumber: PageNumberFormat;
  pageNumberStart: number;
  pageNumberPosition: PageNumberPosition;
}

export const DEFAULT_LAYOUT: LayoutSettings = {
  perSheet: 1,
  rows: 0,
  cols: 0,
  paper: 'source',
  paperStyle: 'blank',
  orientation: 'auto',
  alignV: 'center',
  alignH: 'center',
  notes: 'off',
  notesTitle: 'Notes',
  marginMm: 7,
  gapMm: 3,
  separation: 'none',
  order: 'across',
  slideNumber: 'none',
  pageNumber: 'none',
  pageNumberStart: 1,
  pageNumberPosition: 'bottom-center',
};

/** Layouts saved by an older version used `border` and `sheetNumbers`; this converts them. */
export function migrateLayout(saved: Record<string, unknown> | null | undefined): LayoutSettings {
  const old = (saved ?? {}) as Partial<LayoutSettings> & { border?: boolean; sheetNumbers?: boolean };
  const { border, sheetNumbers, ...rest } = old;
  const layout: LayoutSettings = { ...DEFAULT_LAYOUT, ...rest };
  if (rest.separation === undefined && border) layout.separation = 'sharp';
  if (rest.pageNumber === undefined && sheetNumbers) layout.pageNumber = 'of';
  return layout;
}

/** Ready-made arrangements for the Simple mode picker. */
export interface LayoutTemplate {
  id: string;
  label: string;
  rows: number;
  cols: number;
  notes: boolean;
  popular: boolean;
}

export const LAYOUT_TEMPLATES: LayoutTemplate[] = [
  { id: '1', label: '1 slide', rows: 1, cols: 1, notes: false, popular: true },
  { id: '2', label: '2 slides', rows: 2, cols: 1, notes: false, popular: true },
  { id: '3n', label: '3 slides and notes', rows: 3, cols: 1, notes: true, popular: true },
  { id: '3', label: '3 slides', rows: 3, cols: 1, notes: false, popular: false },
  { id: '4n', label: '4 slides and notes', rows: 4, cols: 1, notes: true, popular: true },
  { id: '4', label: '4 slides', rows: 2, cols: 2, notes: false, popular: true },
  { id: '6', label: '6 slides', rows: 3, cols: 2, notes: false, popular: false },
  { id: '8', label: '8 slides', rows: 4, cols: 2, notes: false, popular: false },
  { id: '9', label: '9 slides', rows: 3, cols: 3, notes: false, popular: false },
  { id: '16', label: '16 slides', rows: 4, cols: 4, notes: false, popular: false },
];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetPlan {
  width: number;
  height: number;
  cells: Box[];
  /** space for handwritten notes, or null when none fits */
  notes: Box | null;
  /** the area taken by the slides */
  block: Box;
  rows: number;
  cols: number;
  gap: number;
  margin: number;
}

export const mm = (v: number) => (v * 72) / 25.4;

/** Space kept free for a page number above or below the slides. */
const FOOTER = 14;
/** Narrowest notes box that is worth drawing. */
const MIN_NOTES = mm(22);

/** Largest box with the given aspect that fits inside `box`, centred. */
export function fit(box: Box, w: number, h: number): Box {
  const scale = Math.min(box.w / w, box.h / h);
  return { x: box.x + (box.w - w * scale) / 2, y: box.y + (box.h - h * scale) / 2, w: w * scale, h: h * scale };
}

/** A slide that keeps the original page size and has nothing else on the sheet. */
export const keepsOwnSize = (s: LayoutSettings) => s.perSheet === 1 && s.paper === 'source' && s.notes === 'off' && s.paperStyle === 'blank';

/**
 * Chooses sheet orientation and grid so that slides print as large as possible,
 * then places the block of slides and the notes box.
 * `sample` is the size of a typical source page.
 */
export function planSheet(s: LayoutSettings, sample: { w: number; h: number }): SheetPlan {
  const margin = mm(s.marginMm);
  const gap = mm(s.gapMm);
  if (keepsOwnSize(s)) {
    const whole = { x: 0, y: 0, w: sample.w, h: sample.h };
    return { width: sample.w, height: sample.h, cells: [whole], notes: null, block: whole, rows: 1, cols: 1, gap, margin: 0 };
  }
  const paper = PAPERS[s.paper === 'source' ? 'a4' : s.paper];
  const top = s.pageNumber !== 'none' && s.pageNumberPosition.startsWith('top') ? FOOTER : 0;
  const bottom = s.pageNumber !== 'none' && s.pageNumberPosition.startsWith('bottom') ? FOOTER : 0;
  const wantsNotes = s.notes !== 'off' && s.alignH !== 'center';
  const orientations = s.orientation === 'auto' ? (['portrait', 'landscape'] as const) : [s.orientation];
  const fixed = s.rows > 0 && s.cols > 0 && s.rows * s.cols === s.perSheet;

  const grids: { rows: number; cols: number }[] = [];
  if (fixed) grids.push({ rows: s.rows, cols: s.cols });
  else for (let cols = 1; cols <= s.perSheet; cols++) if (s.perSheet % cols === 0) grids.push({ rows: s.perSheet / cols, cols });

  let best: { score: number; width: number; height: number; rows: number; cols: number; scale: number } | null = null;
  for (const o of orientations) {
    const width = o === 'portrait' ? paper.w : paper.h;
    const height = o === 'portrait' ? paper.h : paper.w;
    for (const { rows, cols } of grids) {
      const cw = (width - 2 * margin - gap * (cols - 1)) / cols;
      const ch = (height - 2 * margin - top - bottom - gap * (rows - 1)) / rows;
      if (cw <= 0 || ch <= 0) continue;
      const scale = Math.min(cw / sample.w, ch / sample.h);
      const spare = width - 2 * margin - (cols * sample.w * scale + gap * (cols - 1));
      // when notes are wanted, an arrangement that leaves room for them is worth a slightly smaller slide
      const score = scale * (wantsNotes && spare - gap < MIN_NOTES ? 0.6 : 1);
      if (!best || score > best.score + 1e-9) best = { score, width, height, rows, cols, scale };
    }
  }
  if (!best) throw new Error('Margins are too large for this paper size.');

  const { width, height, rows, cols, scale } = best;
  const sw = sample.w * scale;
  const sh = sample.h * scale;
  const bw = cols * sw + gap * (cols - 1);
  const bh = rows * sh + gap * (rows - 1);
  const availW = width - 2 * margin;
  const availH = height - 2 * margin - top - bottom;

  const x0 = s.alignH === 'left' ? margin : s.alignH === 'right' ? width - margin - bw : margin + (availW - bw) / 2;
  const yTop =
    s.alignV === 'top' ? height - margin - top : s.alignV === 'bottom' ? margin + bottom + bh : margin + bottom + (availH + bh) / 2;
  const block: Box = { x: x0, y: yTop - bh, w: bw, h: bh };

  const cells: Box[] = [];
  for (let i = 0; i < s.perSheet; i++) {
    const col = s.order === 'across' ? i % cols : Math.floor(i / rows);
    const row = s.order === 'across' ? Math.floor(i / cols) : i % rows;
    cells.push({ x: x0 + col * (sw + gap), y: yTop - (row + 1) * sh - row * gap, w: sw, h: sh });
  }

  let notes: Box | null = null;
  const spare = availW - bw - gap;
  if (wantsNotes && spare >= MIN_NOTES) {
    notes = s.alignH === 'left' ? { x: x0 + bw + gap, y: block.y, w: spare, h: bh } : { x: margin, y: block.y, w: spare, h: bh };
  }
  return { width, height, cells, notes, block, rows, cols, gap, margin };
}

/** Why a requested notes box is missing, or null when all is fine. */
export function notesProblem(s: LayoutSettings, plan: SheetPlan): string | null {
  if (s.notes === 'off' || plan.notes) return null;
  if (keepsOwnSize(s)) return null;
  if (s.alignH === 'center') return 'Center alignment splits the leftover space in half. Switch Horizontal Position to Left or Right to fit a Notes Box.';
  return 'There is not enough room beside the slides for a Notes Box. Use fewer columns, a smaller margin or a portrait sheet.';
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/* ---------- drawing marks: one description, drawn by both the PDF export and the preview ---------- */

export type Mark =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; gray: number }
  | { kind: 'dot'; x: number; y: number; r: number; gray: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; radius: number; width: number; gray: number }
  | { kind: 'text'; x: number; y: number; text: string; size: number; align: 'left' | 'center' | 'right'; gray: number; backdrop: boolean };

/** Faint writing guides drawn behind the slides, in the margins and the notes area. */
export function paperMarks(style: PaperStyle, width: number, height: number, margin: number): Mark[] {
  if (style === 'blank') return [];
  const out: Mark[] = [];
  const left = Math.max(margin, mm(4));
  const right = width - left;
  const base = Math.max(margin, mm(4));
  const topEdge = height - base;
  if (style === 'dots') {
    const step = mm(6);
    for (let y = topEdge; y >= base; y -= step) for (let x = left; x <= right; x += step) out.push({ kind: 'dot', x, y, r: 0.45, gray: 0.62 });
  } else if (style === 'squared') {
    const step = mm(5);
    for (let x = left; x <= right + 0.1; x += step) out.push({ kind: 'line', x1: x, y1: base, x2: x, y2: topEdge, width: 0.3, gray: 0.84 });
    for (let y = topEdge; y >= base - 0.1; y -= step) out.push({ kind: 'line', x1: left, y1: y, x2: right, y2: y, width: 0.3, gray: 0.84 });
  } else {
    const step = style === 'narrow' ? mm(6.5) : mm(9);
    for (let y = topEdge; y >= base; y -= step) out.push({ kind: 'line', x1: left, y1: y, x2: right, y2: y, width: 0.4, gray: 0.78 });
  }
  return out;
}

export interface SheetContext {
  /** 0-based index of this sheet */
  sheet: number;
  sheets: number;
  /** slides on this sheet (the last one may hold fewer) */
  count: number;
}

const slideLabel = (format: SlideNumberFormat, n: number, total: number): string =>
  ({ none: '', n: String(n), of: `${n} / ${total}`, slide: `Slide ${n}`, hash: `#${n}` })[format];

/** Borders, lines, the notes box and numbers, drawn over the slides. */
export function overlayMarks(s: LayoutSettings, plan: SheetPlan, ctx: SheetContext, totalSlides: number): Mark[] {
  const out: Mark[] = [];
  const cells = plan.cells.slice(0, ctx.count);
  const radius = mm(2);

  if (s.separation === 'sharp' || s.separation === 'rounded') {
    for (const c of cells) out.push({ kind: 'rect', ...c, radius: s.separation === 'rounded' ? radius : 0, width: 0.6, gray: 0.55 });
  } else if (s.separation === 'lines' && plan.gap > 0 && cells.length > 1) {
    const { block, gap, cols, rows } = plan;
    const cw = (block.w - gap * (cols - 1)) / cols;
    const ch = (block.h - gap * (rows - 1)) / rows;
    for (let c = 1; c < cols; c++) {
      const x = block.x + c * (cw + gap) - gap / 2;
      out.push({ kind: 'line', x1: x, y1: block.y, x2: x, y2: block.y + block.h, width: 0.6, gray: 0.55 });
    }
    for (let r = 1; r < rows; r++) {
      const y = block.y + block.h - r * (ch + gap) + gap / 2;
      out.push({ kind: 'line', x1: block.x, y1: y, x2: block.x + block.w, y2: y, width: 0.6, gray: 0.55 });
    }
  }

  if (plan.notes && s.notes !== 'off') {
    out.push({ kind: 'rect', ...plan.notes, radius: s.notes === 'rounded' ? radius : 0, width: 0.8, gray: 0.35 });
    const title = s.notesTitle.trim();
    if (title) out.push({ kind: 'text', x: plan.notes.x + 6, y: plan.notes.y + plan.notes.h - 13, text: title, size: 9, align: 'left', gray: 0.3, backdrop: false });
  }

  if (s.slideNumber !== 'none') {
    const first = ctx.sheet * s.perSheet;
    cells.forEach((c, i) => {
      out.push({ kind: 'text', x: c.x + c.w - 4, y: c.y + 4, text: slideLabel(s.slideNumber, first + i + 1, totalSlides), size: 7, align: 'right', gray: 0.2, backdrop: true });
    });
  }

  if (s.pageNumber !== 'none') {
    const n = s.pageNumberStart + ctx.sheet;
    const text = s.pageNumber === 'of' ? `${n} / ${s.pageNumberStart + ctx.sheets - 1}` : String(n);
    const [v, h] = s.pageNumberPosition.split('-') as ['top' | 'bottom', 'left' | 'center' | 'right'];
    const inset = plan.margin || mm(6);
    const x = h === 'left' ? inset : h === 'right' ? plan.width - inset : plan.width / 2;
    out.push({ kind: 'text', x, y: v === 'bottom' ? 6 : plan.height - 14, text, size: 9, align: h, gray: 0.25, backdrop: false });
  }
  return out;
}

/** Rounded rectangle outline as an SVG path whose origin is the rectangle's top-left corner. */
export function roundedRectPath(w: number, h: number, r: number): string {
  const k = Math.min(r, w / 2, h / 2);
  return `M ${k} 0 L ${w - k} 0 Q ${w} 0 ${w} ${k} L ${w} ${h - k} Q ${w} ${h} ${w - k} ${h} L ${k} ${h} Q 0 ${h} 0 ${h - k} L 0 ${k} Q 0 0 ${k} 0 Z`;
}
