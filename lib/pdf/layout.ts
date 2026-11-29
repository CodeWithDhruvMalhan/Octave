/** Page geometry. All sizes are in PDF points (72 per inch), origin bottom-left. */

export type PaperId = 'source' | 'a4' | 'a5' | 'letter' | 'legal';

export const PAPERS: Record<Exclude<PaperId, 'source'>, { name: string; w: number; h: number }> = {
  a4: { name: 'A4', w: 595.28, h: 841.89 },
  a5: { name: 'A5', w: 419.53, h: 595.28 },
  letter: { name: 'Letter', w: 612, h: 792 },
  legal: { name: 'Legal', w: 612, h: 1008 },
};

export const PER_SHEET = [1, 2, 4, 6, 8, 9, 16] as const;

export interface LayoutSettings {
  perSheet: number;
  paper: PaperId;
  orientation: 'auto' | 'portrait' | 'landscape';
  marginMm: number;
  gapMm: number;
  border: boolean;
  order: 'across' | 'down';
  sheetNumbers: boolean;
}

export const DEFAULT_LAYOUT: LayoutSettings = {
  perSheet: 1,
  paper: 'source',
  orientation: 'auto',
  marginMm: 6,
  gapMm: 3,
  border: false,
  order: 'across',
  sheetNumbers: false,
};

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
}

export const mm = (v: number) => (v * 72) / 25.4;

/** Largest box with the given aspect that fits inside `box`, centred. */
export function fit(box: Box, w: number, h: number): Box {
  const scale = Math.min(box.w / w, box.h / h);
  return { x: box.x + (box.w - w * scale) / 2, y: box.y + (box.h - h * scale) / 2, w: w * scale, h: h * scale };
}

/**
 * Chooses sheet orientation and grid so that slides print as large as possible.
 * `sample` is the size of a typical source page.
 */
export function planSheet(s: LayoutSettings, sample: { w: number; h: number }): SheetPlan {
  if (s.perSheet === 1 && s.paper === 'source') {
    return { width: sample.w, height: sample.h, cells: [{ x: 0, y: 0, w: sample.w, h: sample.h }] };
  }
  const paper = PAPERS[s.paper === 'source' ? 'a4' : s.paper];
  const margin = mm(s.marginMm);
  const gap = mm(s.gapMm);
  const footer = s.sheetNumbers ? 14 : 0;
  const orientations = s.orientation === 'auto' ? (['portrait', 'landscape'] as const) : [s.orientation];

  let best: { score: number; width: number; height: number; cols: number; rows: number } | null = null;
  for (const o of orientations) {
    const width = o === 'portrait' ? paper.w : paper.h;
    const height = o === 'portrait' ? paper.h : paper.w;
    for (let cols = 1; cols <= s.perSheet; cols++) {
      if (s.perSheet % cols) continue;
      const rows = s.perSheet / cols;
      const cw = (width - 2 * margin - gap * (cols - 1)) / cols;
      const ch = (height - 2 * margin - footer - gap * (rows - 1)) / rows;
      if (cw <= 0 || ch <= 0) continue;
      const score = Math.min(cw / sample.w, ch / sample.h);
      if (!best || score > best.score + 1e-9) best = { score, width, height, cols, rows };
    }
  }
  if (!best) throw new Error('Margins are too large for this paper size.');

  const { width, height, cols, rows } = best;
  const cw = (width - 2 * margin - gap * (cols - 1)) / cols;
  const ch = (height - 2 * margin - footer - gap * (rows - 1)) / rows;
  const cells: Box[] = [];
  for (let i = 0; i < s.perSheet; i++) {
    const col = s.order === 'across' ? i % cols : Math.floor(i / rows);
    const row = s.order === 'across' ? Math.floor(i / cols) : i % rows;
    cells.push({ x: margin + col * (cw + gap), y: height - margin - (row + 1) * ch - row * gap, w: cw, h: ch });
  }
  return { width, height, cells };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
