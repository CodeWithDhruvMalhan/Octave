/**
 * A small reader for printed digits and option letters, by comparing each
 * character with reference shapes. It only needs to read question numbers and
 * answer keys, and the user checks the result.
 */
import { GH, GW, normalizeGlyph } from './normalize';
import { ASPECTS, CHARS, DATA } from './templates';
import type { Glyph } from './layout';

export interface Symbol {
  x: number;
  y: number;
  w: number;
  h: number;
  /** '.', '-', ',' found by shape, otherwise '' */
  mark: '' | '.' | '-';
  /** distance per character, lower is better */
  scores: Map<string, number>;
}

let table: { ch: string; aspect: number; grid: Uint8Array }[] | null = null;

function templates() {
  if (table) return table;
  const raw = atob(DATA);
  const size = (GW * GH) / 2;
  table = Array.from(CHARS, (ch, t) => {
    const grid = new Uint8Array(GW * GH);
    for (let i = 0; i < size; i++) {
      const b = raw.charCodeAt(t * size + i);
      grid[i * 2] = b >> 4;
      grid[i * 2 + 1] = b & 15;
    }
    return { ch, aspect: ASPECTS[t]! / 100, grid };
  });
  return table;
}

/** Blurring makes the comparison tolerant of stroke thickness and jagged scans. */
function blur(g: Uint8Array): Float32Array {
  const out = new Float32Array(g.length);
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          const weight = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
          n += weight;
          if (xx >= 0 && xx < GW && yy >= 0 && yy < GH) sum += g[yy * GW + xx]! * weight;
        }
      }
      out[y * GW + x] = sum / n;
    }
  }
  return out;
}

let blurred: Float32Array[] | null = null;

export function classify(mask: Uint8Array, pageW: number, r: Glyph): Map<string, number> {
  const list = templates();
  blurred ??= list.map((t) => blur(t.grid));
  const grid = blur(normalizeGlyph((x, y) => mask[(r.y + y) * pageW + r.x + x]!, r.w, r.h));
  const aspect = r.w / r.h;
  const scores = new Map<string, number>();
  for (let t = 0; t < list.length; t++) {
    const tpl = list[t]!;
    const penalty = Math.abs(Math.log(aspect / tpl.aspect)) * 2.2;
    const best = scores.get(tpl.ch) ?? Infinity;
    if (penalty >= best) continue;
    const other = blurred[t]!;
    const limit = (best - penalty) * (GW * GH);
    let d = 0;
    for (let i = 0; i < grid.length && d < limit; i++) {
      const diff = grid[i]! - other[i]!;
      d += diff < 0 ? -diff : diff;
    }
    const score = d / (GW * GH) + penalty;
    if (score < best) scores.set(tpl.ch, score);
  }
  return scores;
}

/** Separates dashes fused with the characters beside them, as in "10-C". */
function splitDash(mask: Uint8Array, pageW: number, g: Glyph, gh: number): Glyph[] {
  if (g.w < g.h * 0.95 || g.h < gh * 0.6) return [g];
  const extent = (x0: number, x1: number) => {
    let top = g.h;
    let bottom = -1;
    for (let y = 0; y < g.h; y++) {
      for (let x = x0; x < x1; x++) {
        if (!mask[(g.y + y) * pageW + g.x + x]) continue;
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    return { top, bottom };
  };
  const thin = (x: number) => {
    const { top, bottom } = extent(x, x + 1);
    return bottom >= 0 && bottom - top < g.h * 0.36 && top > g.h * 0.22 && bottom < g.h * 0.82;
  };
  for (let x = 0; x < g.w; x++) {
    if (!thin(x)) continue;
    let end = x;
    while (end < g.w && thin(end)) end++;
    if (end - x >= Math.max(3, gh * 0.22)) {
      const { top, bottom } = extent(x, end);
      // a dash is flat; the slanted tip of a "4" is not
      if (bottom - top >= g.h * 0.29) {
        x = end;
        continue;
      }
      const part = (from: number, to: number) => {
        if (to - from < 2) return [];
        const e = extent(from, to);
        return e.bottom < 0 ? [] : [{ x: g.x + from, y: g.y + e.top, w: to - from, h: e.bottom - e.top + 1 }];
      };
      return [
        ...part(0, x),
        { x: g.x + x, y: g.y + top, w: end - x, h: bottom - top + 1 },
        ...part(end, g.w).flatMap((r) => splitDash(mask, pageW, r, gh)),
      ];
    }
    x = end;
  }
  return [g];
}

/** Splits a blob that is probably two or more touching characters. */
function splitTouching(mask: Uint8Array, pageW: number, g: Glyph, gh: number): Glyph[] {
  if (g.w < g.h * 1.15 || g.w < gh * 0.9 || g.h < gh * 0.6) return [g];
  let cut = -1;
  let least = Infinity;
  for (let x = Math.round(g.w * 0.3); x <= g.w * 0.7; x++) {
    let n = 0;
    for (let y = 0; y < g.h; y++) n += mask[(g.y + y) * pageW + g.x + x]!;
    if (n < least) {
      least = n;
      cut = x;
    }
  }
  // wide letters such as M and W have no thin joint
  if (cut < 0 || least > g.h * 0.2) return [g];
  return [
    ...splitTouching(mask, pageW, { x: g.x, y: g.y, w: cut, h: g.h }, gh),
    ...splitTouching(mask, pageW, { x: g.x + cut, y: g.y, w: g.w - cut, h: g.h }, gh),
  ];
}

export function readSymbols(mask: Uint8Array, pageW: number, glyphs: Glyph[], gh: number): Symbol[] {
  return glyphs
    .flatMap((g) => splitDash(mask, pageW, g, gh))
    .flatMap((g) => splitTouching(mask, pageW, g, gh))
    .map((g) => {
      const small = g.h < gh * 0.45;
      const mark = small && g.w < gh * 0.45 ? '.' : small && g.w >= gh * 0.3 && g.w > g.h * 1.5 ? '-' : '';
      return { ...g, mark, scores: mark ? new Map() : classify(mask, pageW, g) } as Symbol;
    });
}

export interface Match {
  ch: string;
  score: number;
}

/** Best character among those allowed. */
export function best(s: Symbol, allowed?: string): Match {
  let out: Match = { ch: '', score: Infinity };
  for (const [ch, score] of s.scores) {
    if (score < out.score && (!allowed || allowed.includes(ch))) out = { ch, score };
  }
  return out;
}

export const DIGITS = '0123456789';

/** Digits, also accepting the shapes of I and l, which printers draw like 1. */
export function readDigit(s: Symbol): Match | null {
  const d = readAs(s, DIGITS + 'Il');
  return d && (d.ch === 'I' || d.ch === 'l' ? { ...d, ch: '1' } : d);
}

/**
 * The character as a member of `allowed`, or null when it clearly looks like
 * something else.
 */
export function readAs(s: Symbol, allowed: string): Match | null {
  if (s.mark) return null;
  const want = best(s, allowed);
  const any = best(s);
  return want.score <= 4.2 && want.score <= any.score * 1.18 + 0.12 ? want : null;
}

export const isCloser = (s: Symbol) => s.mark === '.' || (!s.mark && ')]'.includes(best(s).ch)) || (!s.mark && s.w < s.h * 0.45 && best(s, ')]:|').score < best(s, DIGITS).score);
