/**
 * Pure pixel filters. No DOM access, so this runs in a Web Worker and in tests.
 * To add a new filter: add a field to FilterSettings, a default in NEUTRAL,
 * and one step inside applyFilters().
 */
import { findDarkBoxes, findPictures, type PixelBox } from './regions';

/** off = leave colours; dark = flip only pages with a dark background; all = flip every page */
export type InvertMode = 'off' | 'dark' | 'all';
export type Tone = 'color' | 'gray' | 'bw';
export type InkWeight = 'fine' | 'standard' | 'bold';

/** A rectangle on the page as fractions (0..1) measured from the top left corner. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FilterSettings {
  invert: InvertMode;
  /** turn the paper pure white */
  clearBackground: boolean;
  tone: Tone;
  /** stroke thickness in black and white */
  inkWeight: InkWeight;
  /** leave photos, diagrams and question boxes unchanged */
  keepPictures: boolean;
  /** turn solid dark boxes into light ones to save ink */
  flipDarkBoxes: boolean;
  /** remove shadows and uneven lighting from photos and scans */
  evenLighting: boolean;
  /** -50..100: negative lightens fills, positive darkens writing */
  darkenText: number;
  sharpen: number; // 0..100
  brightness: number; // -100..100
  contrast: number; // -100..100
  /** areas painted over on every page, such as a logo in a corner */
  covers: Area[];
}

export const NEUTRAL: FilterSettings = {
  invert: 'off',
  clearBackground: false,
  tone: 'color',
  inkWeight: 'standard',
  keepPictures: false,
  flipDarkBoxes: false,
  evenLighting: false,
  darkenText: 0,
  sharpen: 0,
  brightness: 0,
  contrast: 0,
  covers: [],
};

/** True when pages can be copied exactly as they are. */
export function isNeutral(s: FilterSettings): boolean {
  return (
    s.invert === 'off' &&
    !s.clearBackground &&
    s.tone === 'color' &&
    !s.flipDarkBoxes &&
    !s.evenLighting &&
    s.darkenText === 0 &&
    s.sharpen === 0 &&
    s.brightness === 0 &&
    s.contrast === 0 &&
    s.covers.length === 0
  );
}

type Rgb = [number, number, number];

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Most common colour on the page (coarse histogram). */
export function dominantColor(data: Uint8ClampedArray): Rgb {
  const counts = new Uint32Array(4096);
  const sums = new Float64Array(4096 * 3);
  const step = 4 * Math.max(1, Math.floor(data.length / 4 / 40000));
  for (let i = 0; i < data.length; i += step) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    counts[k]!++;
    sums[k * 3]! += r;
    sums[k * 3 + 1]! += g;
    sums[k * 3 + 2]! += b;
  }
  let best = 0;
  for (let k = 1; k < 4096; k++) if (counts[k]! > counts[best]!) best = k;
  const c = counts[best] || 1;
  return [sums[best * 3]! / c, sums[best * 3 + 1]! / c, sums[best * 3 + 2]! / c];
}

/** A page is dark when it is mostly dark, or has light writing on a medium background. */
export function isDarkPage(data: Uint8ClampedArray): boolean {
  const bg = dominantColor(data);
  const paper = luma(bg[0], bg[1], bg[2]);
  const step = 4 * Math.max(1, Math.floor(data.length / 4 / 20000));
  let dark = 0;
  let lighter = 0;
  let darker = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += step) {
    const v = luma(data[i]!, data[i + 1]!, data[i + 2]!);
    if (v < 115) dark++;
    if (v > paper + 55) lighter++;
    if (v < paper - 55) darker++;
    total++;
  }
  if (!total) return false;
  if (dark / total > 0.5) return true;
  if (paper < 115) return dark / total > 0.35;
  return paper < 165 && lighter / total > 0.02 && lighter > darker * 1.5;
}

/** Estimated share of the page covered in ink, 0..1. */
export function inkCoverage(data: Uint8ClampedArray): number {
  let sum = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) sum += 255 - luma(data[i]!, data[i + 1]!, data[i + 2]!);
  return n ? sum / n / 255 : 0;
}

/** Paints each area with the colour found just around it. */
function paintCovers(d: Uint8ClampedArray, w: number, h: number, areas: Area[]) {
  for (const a of areas) {
    const x0 = Math.max(0, Math.floor(a.x * w));
    const y0 = Math.max(0, Math.floor(a.y * h));
    const x1 = Math.min(w, Math.ceil((a.x + a.w) * w));
    const y1 = Math.min(h, Math.ceil((a.y + a.h) * h));
    if (x1 <= x0 || y1 <= y0) continue;
    const ring = Math.max(2, Math.round(Math.max(w, h) / 160));
    const around: number[] = [];
    for (let y = Math.max(0, y0 - ring); y < Math.min(h, y1 + ring); y++) {
      for (let x = Math.max(0, x0 - ring); x < Math.min(w, x1 + ring); x++) {
        if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
        const i = (y * w + x) * 4;
        around.push(d[i]!, d[i + 1]!, d[i + 2]!, 255);
      }
    }
    const [r, g, b] = around.length ? dominantColor(new Uint8ClampedArray(around)) : [255, 255, 255];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
      }
    }
  }
}

/** Flip lightness but keep hue, so a red arrow stays red after inversion. */
function invert(d: Uint8ClampedArray, w: number, box?: PixelBox) {
  const { x: bx, y: by, w: bw, h: bh } = box ?? { x: 0, y: 0, w, h: d.length / 4 / w };
  for (let y = by; y < by + bh; y++) {
    for (let i = (y * w + bx) * 4, end = i + bw * 4; i < end; i += 4) {
      let r = d[i]!;
      let g = d[i + 1]!;
      let b = d[i + 2]!;
      const max = r > g ? (r > b ? r : b) : g > b ? g : b;
      const min = r < g ? (r < b ? r : b) : g < b ? g : b;
      const shift = 255 - max - min;
      r += shift;
      g += shift;
      b += shift;
      // Bright saturated ink (yellow, cyan) is unreadable on white paper: darken it.
      if (max - min > 120) {
        const v = luma(r, g, b);
        if (v > 140) {
          const k = 140 / v;
          r *= k;
          g *= k;
          b *= k;
        }
      }
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  }
}

/**
 * Estimates the paper colour in a coarse grid and reads it back smoothly.
 * `percentile` of pixels in a cell are brighter than the estimate.
 */
function paperGrid(d: Uint8ClampedArray, w: number, h: number, divisions: number, percentile: number) {
  const cell = Math.max(8, Math.round(Math.max(w, h) / divisions));
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const grid = new Float32Array(cols * rows * 3);
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      for (const one of hist) one.fill(0);
      let n = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y += 2) {
        for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x += 2) {
          const i = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) hist[c]![d[i + c]!]!++;
          n++;
        }
      }
      for (let c = 0; c < 3; c++) {
        let seen = 0;
        let v = 255;
        for (; v > 0; v--) {
          seen += hist[c]![v]!;
          if (seen >= n * percentile) break;
        }
        grid[(cy * cols + cx) * 3 + c] = v;
      }
    }
  }
  return { cell, cols, rows, grid };
}

/** Calls `apply` for every pixel with the paper colour estimated at that spot. */
function withPaper(
  w: number,
  h: number,
  { cell, cols, rows, grid }: ReturnType<typeof paperGrid>,
  apply: (i: number, pr: number, pg: number, pb: number) => void,
) {
  const at = new Float32Array(3);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(rows - 1, Math.max(0, y / cell - 0.5));
    const y0 = Math.floor(gy);
    const y1 = Math.min(rows - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(cols - 1, Math.max(0, x / cell - 0.5));
      const x0 = Math.floor(gx);
      const x1 = Math.min(cols - 1, x0 + 1);
      const fx = gx - x0;
      for (let c = 0; c < 3; c++) {
        const top = grid[(y0 * cols + x0) * 3 + c]! * (1 - fx) + grid[(y0 * cols + x1) * 3 + c]! * fx;
        const bottom = grid[(y1 * cols + x0) * 3 + c]! * (1 - fx) + grid[(y1 * cols + x1) * 3 + c]! * fx;
        at[c] = top * (1 - fy) + bottom * fy;
      }
      apply((y * w + x) * 4, at[0]!, at[1]!, at[2]!);
    }
  }
}

/** Divide the image by a smooth estimate of the paper brightness. */
function evenLighting(d: Uint8ClampedArray, w: number, h: number) {
  const paper = paperGrid(d, w, h, 24, 0.1);
  withPaper(w, h, paper, (i, r, g, b) => {
    const k = 250 / Math.max(60, luma(r, g, b));
    d[i] = d[i]! * k;
    d[i + 1] = d[i + 1]! * k;
    d[i + 2] = d[i + 2]! * k;
  });
}

/** Turns tinted, grey or gently shaded paper pure white without fading the writing. */
function clearBackground(d: Uint8ClampedArray, w: number, h: number) {
  const bg = dominantColor(d);
  // a page that is still dark has no white paper to recover
  if (luma(bg[0], bg[1], bg[2]) < 125) return;
  const paper = paperGrid(d, w, h, 14, 0.2);
  // where a cell looks nothing like the page (a big coloured box), use the page colour
  for (let k = 0; k < paper.grid.length; k += 3) {
    const far = Math.max(...[0, 1, 2].map((c) => Math.abs(paper.grid[k + c]! - bg[c]!)));
    if (far > 34) for (let c = 0; c < 3; c++) paper.grid[k + c] = bg[c]!;
  }
  const tone = new Float32Array(256);
  for (let v = 0; v < 256; v++) tone[v] = Math.pow(v / 255, 1.25) * 255;
  withPaper(w, h, paper, (i, pr, pg, pb) => {
    const br = Math.max(110, pr);
    const bgn = Math.max(110, pg);
    const bb = Math.max(110, pb);
    // ratio 1 means "same as the paper"
    const r = tone[Math.min(255, Math.round((d[i]! * 255) / br))]!;
    const g = tone[Math.min(255, Math.round((d[i + 1]! * 255) / bgn))]!;
    const b = tone[Math.min(255, Math.round((d[i + 2]! * 255) / bb))]!;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    const t = min <= 210 ? 0 : min >= 232 ? 1 : (min - 210) / 22;
    d[i] = r + (255 - r) * t;
    d[i + 1] = g + (255 - g) * t;
    d[i + 2] = b + (255 - b) * t;
  });
}

function adjust(d: Uint8ClampedArray, s: FilterSettings) {
  const c = s.contrast * 1.28;
  const cf = (259 * (c + 255)) / (255 * (259 - c));
  const bright = s.brightness * 1.1;
  const gamma = s.darkenText >= 0 ? 1 + (s.darkenText / 100) * 1.4 : 1 + (s.darkenText / 100) * 0.8;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const x = clamp(cf * (v - 128) + 128 + bright);
    lut[v] = 255 * Math.pow(x / 255, gamma);
  }
  const gray = s.tone === 'gray';
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]!;
    let g = d[i + 1]!;
    let b = d[i + 2]!;
    if (gray) r = g = b = Math.round(luma(r, g, b));
    d[i] = lut[r]!;
    d[i + 1] = lut[g]!;
    d[i + 2] = lut[b]!;
  }
}

function sharpen(d: Uint8ClampedArray, w: number, h: number, amount: number) {
  const src = new Uint8ClampedArray(d);
  const a = (amount / 100) * 0.9;
  const row = w * 4;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * row + x * 4;
      for (let c = 0; c < 3; c++) {
        const p = i + c;
        const around = (src[p - 4]! + src[p + 4]! + src[p - row]! + src[p + row]!) / 4;
        d[p] = src[p]! + (src[p]! - around) * a * 2;
      }
    }
  }
}

/** Otsu's method: the cut that best separates ink from paper. */
export function otsuThreshold(values: Uint8Array | Uint8ClampedArray): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < values.length; i++) hist[values[i]!]!++;
  const total = values.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v]!;
  let sumB = 0;
  let wB = 0;
  let best = -1;
  let first = 127;
  let last = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!;
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t]!;
    const between = wB * wF * Math.pow(sumB / wB - (sum - sumB) / wF, 2);
    if (between > best + 1e-6) {
      best = between;
      first = last = t;
    } else if (between > best - 1e-6) {
      last = t;
    }
  }
  return Math.round((first + last) / 2);
}

const WEIGHT_SHIFT: Record<InkWeight, number> = { fine: -35, standard: 0, bold: 28 };

/**
 * Pure black and white with one cut-off for the whole page, so thick letters and solid
 * shapes stay filled. Strong colours count as darker, so coloured pen does not vanish.
 */
function blackAndWhite(d: Uint8ClampedArray, w: number, h: number, cleared: boolean, weight: InkWeight) {
  const n = w * h;
  const value = new Uint8ClampedArray(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    value[p] = luma(r, g, b) - 0.35 * (Math.max(r, g, b) - Math.min(r, g, b));
  }
  // keep the automatic cut inside a sane range so near-blank pages stay blank
  const [low, high] = cleared ? [155, 188] : [90, 205];
  const cut = Math.min(high, Math.max(low, otsuThreshold(value))) + WEIGHT_SHIFT[weight];
  const black = new Uint8Array(n);
  for (let p = 0; p < n; p++) black[p] = value[p]! <= cut ? 1 : 0;
  // bold also grows each stroke by one pixel when the page is sharp enough to allow it
  const grow = weight === 'bold' && Math.max(w, h) >= 900;
  for (let y = 0, p = 0; y < h; y++) {
    for (let x = 0; x < w; x++, p++) {
      const ink = black[p] || (grow && ((x > 0 && black[p - 1]) || (y > 0 && black[p - w])));
      const i = p * 4;
      d[i] = d[i + 1] = d[i + 2] = ink ? 0 : 255;
    }
  }
}

interface Kept {
  box: PixelBox;
  pixels: Uint8ClampedArray;
}

function copyBox(d: Uint8ClampedArray, w: number, box: PixelBox): Kept {
  const pixels = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) {
    const from = ((box.y + y) * w + box.x) * 4;
    pixels.set(d.subarray(from, from + box.w * 4), y * box.w * 4);
  }
  return { box, pixels };
}

/** Puts a kept picture back. Rounded corners keep the cleaned page colour. */
function restore(d: Uint8ClampedArray, w: number, { box, pixels }: Kept, tone: Tone, pageColor: Rgb) {
  const corner = Math.round(Math.min(box.w, box.h) * 0.05);
  for (let y = 0; y < box.h; y++) {
    const nearY = y < corner || y >= box.h - corner;
    for (let x = 0; x < box.w; x++) {
      const from = (y * box.w + x) * 4;
      let r = pixels[from]!;
      let g = pixels[from + 1]!;
      let b = pixels[from + 2]!;
      if (
        nearY &&
        (x < corner || x >= box.w - corner) &&
        Math.abs(r - pageColor[0]) + Math.abs(g - pageColor[1]) + Math.abs(b - pageColor[2]) < 36
      ) {
        continue;
      }
      if (tone === 'gray') r = g = b = Math.round(luma(r, g, b));
      else if (tone === 'bw') r = g = b = luma(r, g, b) < 150 ? 0 : 255;
      const to = ((box.y + y) * w + box.x + x) * 4;
      d[to] = r;
      d[to + 1] = g;
      d[to + 2] = b;
    }
  }
}

/** Modifies the pixel buffer in place. */
export function applyFilters(d: Uint8ClampedArray, w: number, h: number, s: FilterSettings): void {
  if (isNeutral(s)) return;
  if (s.covers.length) paintCovers(d, w, h, s.covers);

  const flip = s.invert === 'all' || (s.invert === 'dark' && isDarkPage(d));
  let kept: Kept[] = [];
  let pageColor: Rgb = [255, 255, 255];
  if (s.keepPictures) {
    pageColor = dominantColor(d);
    kept = findPictures(d, w, h, pageColor, flip).map((box) => copyBox(d, w, box));
  }
  if (flip) invert(d, w);
  if (s.flipDarkBoxes) for (const box of findDarkBoxes(d, w, h)) invert(d, w, box);
  if (s.evenLighting) evenLighting(d, w, h);
  if (s.clearBackground) clearBackground(d, w, h);
  adjust(d, s);
  if (s.sharpen > 0) sharpen(d, w, h, s.sharpen);
  if (s.tone === 'bw') blackAndWhite(d, w, h, s.clearBackground, s.inkWeight);
  for (const one of kept) restore(d, w, one, s.tone, pageColor);
}
