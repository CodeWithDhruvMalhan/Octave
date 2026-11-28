/** Groups ink blobs into columns, text lines and words. */
import type { Component, Rect } from './image';

export interface Glyph extends Rect {}

export interface Word extends Rect {
  glyphs: Glyph[];
}

export interface Line extends Rect {
  words: Word[];
}

export interface Column {
  x0: number;
  x1: number;
}

const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1]! : 0);

export function union(items: Rect[]): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of items) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Typical height of a character on the page. */
export function textHeight(blobs: Component[], pageH: number): number {
  const heights = blobs.filter((c) => c.h >= 7 && c.h <= pageH / 25 && c.area >= 14 && c.w <= c.h * 3).map((c) => c.h);
  return median(heights) || Math.round(pageH / 90);
}

/** Drops specks, ruled lines, pictures and dark page edges. */
export function textGlyphs(blobs: Component[], gh: number, w: number, h: number): Glyph[] {
  return blobs.filter((c) => {
    if (c.area < Math.max(4, gh * gh * 0.015)) return false;
    if (c.h > gh * 2.8 || c.w > gh * 7) return false;
    if (c.w > gh * 3 && c.h < gh * 0.35) return false; // horizontal rule
    if (c.h > gh * 1.9 && c.w < gh * 0.18) return false; // vertical rule
    const edge = c.x <= 1 || c.y <= 1 || c.x + c.w >= w - 1 || c.y + c.h >= h - 1;
    return !edge;
  });
}

/** Finds a two column layout from the empty gutter or the dividing rule. */
export function findColumns(glyphs: Glyph[], blobs: Component[], gh: number, w: number, h: number): Column[] {
  if (glyphs.length < 40) return [{ x0: 0, x1: w }];
  const left = Math.min(...glyphs.map((g) => g.x));
  const right = Math.max(...glyphs.map((g) => g.x + g.w));
  const from = Math.round(left + (right - left) * 0.32);
  const to = Math.round(left + (right - left) * 0.68);
  const balanced = (split: number) => {
    const a = glyphs.filter((g) => g.x + g.w / 2 < split).length;
    return Math.min(a, glyphs.length - a) > glyphs.length * 0.15;
  };
  const split = (x: number) => (balanced(x) ? [{ x0: 0, x1: x }, { x0: x, x1: w }] : null);

  const rule = blobs.find((c) => c.h > h * 0.35 && c.w < gh && c.x > from && c.x < to);
  if (rule) {
    const result = split(Math.round(rule.x + rule.w / 2));
    if (result) return result;
  }

  const cover = new Int32Array(w + 1);
  for (const g of glyphs) {
    cover[g.x]!++;
    cover[Math.min(w, g.x + g.w)]!--;
  }
  for (let x = 1; x < w; x++) cover[x]! += cover[x - 1]!;
  const busy = [...cover.slice(left, right)].sort((a, b) => a - b);
  // headings may cross the gutter, so a few crossing characters are allowed
  const limit = Math.max(2, Math.round(busy[Math.floor(busy.length * 0.75)]! * 0.12));
  // empty runs, joined across thin bumps left by one or two long lines
  const gaps: { start: number; end: number }[] = [];
  let start = -1;
  let found: { start: number; end: number }[] = [];
  for (let x = from; x <= to + 1; x++) {
    if (x <= to && cover[x]! <= limit) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      found.push({ start, end: x });
      start = -1;
    }
  }
  for (const run of found) {
    const last = gaps[gaps.length - 1];
    const thin = last && run.start - last.end < gh * 0.5 && cover.slice(last.end, run.start).every((v) => v <= limit * 2);
    if (thin) last.end = run.end;
    else gaps.push(run);
  }
  const gutter = gaps.filter((g) => g.end - g.start >= gh * 0.9).sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  if (!gutter) return [{ x0: 0, x1: w }];
  // columns are normally equal; otherwise split just before the right margin
  const centre = (left + right) >> 1;
  const before = Math.round(gutter.end - gh * 0.7);
  const at = centre > gutter.start && centre <= before ? centre : Math.max((gutter.start + gutter.end) >> 1, before);
  return split(at) ?? [{ x0: 0, x1: w }];
}

/** Joins pieces stacked on top of each other (dot of an i, colon, equals sign). */
function mergeStacked(glyphs: Glyph[]): Glyph[] {
  const out: Glyph[] = [];
  for (const g of [...glyphs].sort((a, b) => a.x - b.x)) {
    const last = out[out.length - 1];
    if (last) {
      const overlap = Math.min(last.x + last.w, g.x + g.w) - Math.max(last.x, g.x);
      const vertical = Math.min(last.y + last.h, g.y + g.h) - Math.max(last.y, g.y);
      if (overlap > Math.min(last.w, g.w) * 0.6 && vertical <= Math.min(last.h, g.h) * 0.3) {
        out[out.length - 1] = union([last, g]);
        continue;
      }
    }
    out.push({ x: g.x, y: g.y, w: g.w, h: g.h });
  }
  return out;
}

export function findLines(glyphs: Glyph[], column: Column, gh: number): Line[] {
  const inside = glyphs.filter((g) => g.x + g.w / 2 >= column.x0 && g.x + g.w / 2 < column.x1);
  const main = inside.filter((g) => g.h >= gh * 0.55 && g.h <= gh * 1.9).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const rows: { cy: number; n: number; glyphs: Glyph[] }[] = [];
  for (const g of main) {
    const cy = g.y + g.h / 2;
    const row = rows[rows.length - 1];
    if (row && Math.abs(cy - row.cy) < gh * 0.6) {
      row.glyphs.push(g);
      row.cy += (cy - row.cy) / ++row.n;
    } else rows.push({ cy, n: 1, glyphs: [g] });
  }
  // dots, dashes and tall brackets join the nearest line
  for (const g of inside) {
    if (g.h >= gh * 0.55 && g.h <= gh * 1.9) continue;
    const cy = g.y + g.h / 2;
    let best: (typeof rows)[number] | null = null;
    for (const row of rows) if (!best || Math.abs(row.cy - cy) < Math.abs(best.cy - cy)) best = row;
    if (best && Math.abs(best.cy - cy) < gh * 0.95) best.glyphs.push(g);
  }
  return rows.map((row) => {
    const parts = mergeStacked(row.glyphs);
    const words: Word[] = [];
    let group: Glyph[] = [];
    let edge = 0;
    for (const g of parts) {
      if (group.length && g.x - edge > gh * 0.5) {
        words.push({ ...union(group), glyphs: group });
        group = [];
      }
      group.push(g);
      edge = group.length === 1 ? g.x + g.w : Math.max(edge, g.x + g.w);
    }
    if (group.length) words.push({ ...union(group), glyphs: group });
    return { ...union(parts), words };
  });
}
