/**
 * Everything drawn on a sheet besides the slides: paper pattern, notes box, borders and
 * numbers. The same list is painted on the preview and written into the PDF, so they match.
 */
import { keepsOwnSize, mm, type Box, type LayoutSettings, type SheetPlan } from './layout';

/** `gray` is 0 (black) to 1 (white). Coordinates are points from the bottom left. */
export type Mark =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; gray: number; width: number }
  | { kind: 'dot'; x: number; y: number; r: number; gray: number }
  | { kind: 'rect'; box: Box; radius: number; stroke?: number; fill?: number; width: number }
  | { kind: 'text'; text: string; x: number; y: number; size: number; gray: number; align: 'left' | 'center' | 'right'; bold?: boolean };

export const ROUND = 7;

const LINE = 0.78;
/** distance from the slides down to the baseline of a bottom page number */
const NUMBER_BASE = 11;

/** Dots, squares or ruled lines inside a box. */
function pattern(l: LayoutSettings, box: Box): Mark[] {
  const out: Mark[] = [];
  const step = mm({ blank: 0, dots: 5, squared: 5, narrow: 6.5, wide: 9 }[l.paperStyle]);
  if (!step || box.w <= 0 || box.h <= 0) return out;
  const top = box.y + box.h;
  const right = box.x + box.w;
  if (l.paperStyle === 'dots') {
    for (let y = top - step; y > box.y + 1; y -= step) {
      for (let x = box.x + step; x < right - 1; x += step) out.push({ kind: 'dot', x, y, r: 0.6, gray: 0.62 });
    }
    return out;
  }
  for (let y = top - step; y > box.y + 1; y -= step) out.push({ kind: 'line', x1: box.x, y1: y, x2: right, y2: y, gray: LINE, width: 0.5 });
  if (l.paperStyle === 'squared') {
    for (let x = box.x + step; x < right - 1; x += step) out.push({ kind: 'line', x1: x, y1: box.y, x2: x, y2: top, gray: LINE, width: 0.5 });
  }
  return out;
}

/** Drawn first, underneath the slides. */
export function underMarks(l: LayoutSettings, plan: SheetPlan): Mark[] {
  if (keepsOwnSize(l)) return [];
  const notes = plan.notes;
  if (!notes) return pattern(l, plan.content);
  const title = l.notesTitle.trim();
  const head = title ? 20 : 0;
  const inner = { x: notes.x + 4, y: notes.y + 4, w: notes.w - 8, h: notes.h - 8 - head };
  const out = pattern(l, inner);
  out.push({ kind: 'rect', box: notes, radius: l.notes === 'rounded' ? ROUND : 0, stroke: 0.55, width: 0.8 });
  if (title) {
    out.push({ kind: 'text', text: title, x: notes.x + 8, y: notes.y + notes.h - 15, size: 10, gray: 0.3, align: 'left', bold: true });
  }
  return out;
}

export interface Numbering {
  /** number of the first slide on this sheet, counting from 1 */
  firstSlide: number;
  slides: number;
  /** this sheet, counting from 0 */
  sheet: number;
  sheets: number;
}

export function slideLabel(l: LayoutSettings, n: number, total: number): string {
  if (l.slideNumber === 'of') return `${n} / ${total}`;
  if (l.slideNumber === 'word') return `Slide ${n}`;
  if (l.slideNumber === 'hash') return `#${n}`;
  return String(n);
}

export function pageLabel(l: LayoutSettings, sheet: number, sheets: number): string {
  const n = l.pageStart + sheet;
  return l.pageNumber === 'of' ? `${n} / ${l.pageStart + sheets - 1}` : String(n);
}

/** Rough width of a number label in Helvetica, enough to size its background. */
const textWidth = (text: string, size: number) => text.length * size * 0.54;

function label(text: string, x: number, y: number, size: number, align: 'left' | 'center' | 'right'): Mark[] {
  const w = textWidth(text, size) + size * 0.9;
  const left = align === 'left' ? x - size * 0.45 : align === 'right' ? x - w + size * 0.45 : x - w / 2;
  return [
    { kind: 'rect', box: { x: left, y: y - size * 0.35, w, h: size * 1.45 }, radius: size * 0.7, fill: 1, stroke: 0.75, width: 0.5 },
    { kind: 'text', text, x, y, size, gray: 0.15, align },
  ];
}

/** Drawn last, on top of the slides. `placed` are the boxes the slides ended up in. */
export function overMarks(l: LayoutSettings, plan: SheetPlan, placed: Box[], n: Numbering): Mark[] {
  const out: Mark[] = [];
  const own = keepsOwnSize(l);

  if (!own && (l.separation === 'sharp' || l.separation === 'rounded')) {
    for (const box of placed) out.push({ kind: 'rect', box, radius: l.separation === 'rounded' ? ROUND : 0, stroke: 0.48, width: 0.75 });
  }
  if (!own && l.separation === 'lines') {
    const cells = plan.cells;
    const left = Math.min(...cells.map((c) => c.x));
    const right = Math.max(...cells.map((c) => c.x + c.w));
    const bottom = Math.min(...cells.map((c) => c.y));
    const top = Math.max(...cells.map((c) => c.y + c.h));
    const xs = [...new Set(cells.map((c) => c.x))].sort((a, b) => a - b);
    const ys = [...new Set(cells.map((c) => c.y))].sort((a, b) => a - b);
    const w = cells[0]!.w;
    const h = cells[0]!.h;
    for (let i = 1; i < xs.length; i++) {
      const x = (xs[i - 1]! + w + xs[i]!) / 2;
      out.push({ kind: 'line', x1: x, y1: bottom, x2: x, y2: top, gray: 0.45, width: 0.75 });
    }
    for (let i = 1; i < ys.length; i++) {
      const y = (ys[i - 1]! + h + ys[i]!) / 2;
      out.push({ kind: 'line', x1: left, y1: y, x2: right, y2: y, gray: 0.45, width: 0.75 });
    }
  }
  if (l.slideNumber !== 'none') {
    placed.forEach((box, i) => {
      const size = Math.max(5.5, Math.min(10, box.h * 0.05));
      out.push(...label(slideLabel(l, n.firstSlide + i, n.slides), box.x + box.w - size * 0.9, box.y + size * 0.75, size, 'right'));
    });
  }
  if (l.pageNumber !== 'none') {
    const [edge, side] = l.pagePosition.split('-') as ['top' | 'bottom', 'left' | 'center' | 'right'];
    const inset = own ? 14 : Math.max(8, mm(l.marginMm));
    const x = side === 'left' ? inset + 4 : side === 'right' ? plan.width - inset - 4 : plan.width / 2;
    const y =
      edge === 'bottom'
        ? own ? 12 : Math.max(5, plan.content.y - NUMBER_BASE)
        : own ? plan.height - 19 : Math.min(plan.height - 11, plan.content.y + plan.content.h + 5);
    const text = pageLabel(l, n.sheet, n.sheets);
    out.push(...(own ? label(text, x, y, 9, side) : [{ kind: 'text' as const, text, x, y, size: 9, gray: 0.2, align: side }]));
  }
  return out;
}
