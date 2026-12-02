/**
 * Pure pixel filters. No DOM access, so this runs in a Web Worker and in tests.
 * To add a new filter: add a field to FilterSettings, a default in NEUTRAL,
 * and one step inside applyFilters().
 */

export type InvertMode = 'off' | 'auto' | 'smart' | 'negative';
export type Tone = 'color' | 'gray' | 'bw';

export interface FilterSettings {
  /** auto = smart invert only on pages that are mostly dark */
  invert: InvertMode;
  tone: Tone;
  /** 0..100: how aggressively the page background is turned white */
  clearBackground: number;
  /** remove shadows and uneven lighting from photos and scans */
  evenLighting: boolean;
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  textBoost: number; // 0..100
  sharpen: number; // 0..100
  /** black and white cut-off. 0 = choose automatically */
  threshold: number; // 0..255
  /** black and white stroke thickness: 0 fine, 1 standard, 2 deep */
  inkWeight: number;
  /** keep diagrams, photos and boxed figures as they were, instead of filtering them */
  preserveImages: boolean;
  /** rectangle painted pure white on every page (logo or watermark), or null */
  wipe: WipeRegion | null;
}

/** A rectangle as fractions of the page (0..1), measured from the top-left corner. */
export interface WipeRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const NEUTRAL: FilterSettings = {
  invert: 'off',
  tone: 'color',
  clearBackground: 0,
  evenLighting: false,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  textBoost: 0,
  sharpen: 0,
  threshold: 0,
  inkWeight: 0,
  preserveImages: false,
  wipe: null,
};

/** Settings saved by an older version miss the newer fields; this fills them in. */
export const withDefaults = (s: Partial<FilterSettings> | null | undefined): FilterSettings => ({ ...NEUTRAL, ...s });

export function isNeutral(s: FilterSettings): boolean {
  return (
    !s.wipe &&
    s.invert === 'off' &&
    s.tone === 'color' &&
    !s.evenLighting &&
    s.clearBackground === 0 &&
    s.brightness === 0 &&
    s.contrast === 0 &&
    s.saturation === 0 &&
    s.textBoost === 0 &&
    s.sharpen === 0
  );
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** A page counts as dark when more than half of it is darker than mid grey. */
export function isDarkPage(data: Uint8ClampedArray): boolean {
  const step = 4 * Math.max(1, Math.floor(data.length / 4 / 20000));
  let dark = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += step) {
    if (luma(data[i]!, data[i + 1]!, data[i + 2]!) < 115) dark++;
    total++;
  }
  return total > 0 && dark / total > 0.5;
}

/** Estimated share of the page covered in ink, 0..1. */
export function inkCoverage(data: Uint8ClampedArray): number {
  let sum = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) sum += 255 - luma(data[i]!, data[i + 1]!, data[i + 2]!);
  return n ? sum / n / 255 : 0;
}

/** Most common colour on the page (coarse histogram). */
export function dominantColor(data: Uint8ClampedArray): [number, number, number] {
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

/** Flip lightness but keep hue, so a red arrow stays red after inversion. */
function smartInvert(d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]!;
    let g = d[i + 1]!;
    let b = d[i + 2]!;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const shift = 255 - max - min;
    r += shift;
    g += shift;
    b += shift;
    // Bright saturated ink (yellow, cyan) is unreadable on white paper: darken it.
    if (max - min > 120) {
      const y = luma(r, g, b);
      if (y > 140) {
        const k = 140 / y;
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

function negative(d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i]!;
    d[i + 1] = 255 - d[i + 1]!;
    d[i + 2] = 255 - d[i + 2]!;
  }
}

/** Divide the image by a smooth estimate of the paper brightness. */
function evenLighting(d: Uint8ClampedArray, w: number, h: number) {
  const cell = Math.max(8, Math.round(Math.max(w, h) / 24));
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const grid = new Float32Array(cols * rows);
  const hist = new Uint32Array(256);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      hist.fill(0);
      let n = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y += 2) {
        for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x += 2) {
          const i = (y * w + x) * 4;
          hist[Math.round(luma(d[i]!, d[i + 1]!, d[i + 2]!))]!++;
          n++;
        }
      }
      // 90th percentile = paper, ignoring ink and glare
      let acc = 0;
      let v = 255;
      for (; v > 0; v--) {
        acc += hist[v]!;
        if (acc >= n * 0.1) break;
      }
      grid[cy * cols + cx] = Math.max(60, v);
    }
  }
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
      const top = grid[y0 * cols + x0]! * (1 - fx) + grid[y0 * cols + x1]! * fx;
      const bottom = grid[y1 * cols + x0]! * (1 - fx) + grid[y1 * cols + x1]! * fx;
      const k = 248 / (top * (1 - fy) + bottom * fy);
      const i = (y * w + x) * 4;
      d[i] = d[i]! * k;
      d[i + 1] = d[i + 1]! * k;
      d[i + 2] = d[i + 2]! * k;
    }
  }
}

function clearBackground(d: Uint8ClampedArray, amount: number) {
  const [br, bg, bb] = dominantColor(d);
  const lightBackground = luma(br, bg, bb) > 110;
  const tol = amount * 1.1;
  const whitePoint = 255 - amount * 0.55;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]!;
    let g = d[i + 1]!;
    let b = d[i + 2]!;
    if (lightBackground) {
      const dist = Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb));
      if (dist < tol) {
        const t = Math.min(1, (tol - dist) / (tol * 0.4));
        r += (255 - r) * t;
        g += (255 - g) * t;
        b += (255 - b) * t;
      }
    }
    if (luma(r, g, b) >= whitePoint) r = g = b = 255;
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
}

function adjust(d: Uint8ClampedArray, s: FilterSettings) {
  const c = s.contrast * 1.28;
  const cf = (259 * (c + 255)) / (255 * (259 - c));
  const bright = s.brightness * 1.1;
  const gamma = 1 + (s.textBoost / 100) * 1.4;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const x = clamp(cf * (v - 128) + 128 + bright);
    lut[v] = 255 * Math.pow(x / 255, gamma);
  }
  const sat = 1 + s.saturation / 100;
  const gray = s.tone !== 'color';
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]!;
    let g = d[i + 1]!;
    let b = d[i + 2]!;
    if (gray) {
      r = g = b = Math.round(luma(r, g, b));
    } else if (sat !== 1) {
      const y = luma(r, g, b);
      r = clamp(y + (r - y) * sat);
      g = clamp(y + (g - y) * sat);
      b = clamp(y + (b - y) * sat);
    }
    d[i] = lut[Math.round(r)]!;
    d[i + 1] = lut[Math.round(g)]!;
    d[i + 2] = lut[Math.round(b)]!;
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
export function otsuThreshold(d: Uint8ClampedArray): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(luma(d[i]!, d[i + 1]!, d[i + 2]!))]!++;
  const total = d.length / 4;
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

function blackAndWhite(d: Uint8ClampedArray, threshold: number) {
  // keep the automatic cut inside a sane range so near-blank pages stay blank
  const t = threshold > 0 ? threshold : Math.min(215, Math.max(80, otsuThreshold(d)));
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i]! > t ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
}

/** Makes black strokes thicker by `weight` steps (square growth), so thin pen lines print clearly. */
export function thickenInk(d: Uint8ClampedArray, w: number, h: number, weight: number): void {
  const r = Math.min(4, Math.max(1, Math.round(w / 900)) * Math.round(weight));
  if (r < 1) return;
  const n = w * h;
  const dark = new Uint8Array(n);
  for (let i = 0; i < n; i++) dark[i] = d[i * 4]! === 0 ? 1 : 0;
  const wide = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const from = Math.max(0, x - r);
      const to = Math.min(w - 1, x + r);
      for (let k = from; k <= to; k++) {
        if (dark[row + k]) {
          wide[row + x] = 1;
          break;
        }
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let hit = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) {
        if (wide[k * w + x]) {
          hit = 1;
          break;
        }
      }
      if (hit) {
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 0;
      }
    }
  }
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Finds figures (diagrams, photos, shaded boxes) by looking for blocks of the page that are
 * mostly mid-tones or colour, because text and line art are almost purely dark on light.
 * Returns pixel rectangles. A block that covers most of the page is a background, not a figure.
 */
export function findFigures(d: Uint8ClampedArray, w: number, h: number): Rect[] {
  const cell = Math.max(6, Math.round(Math.max(w, h) / 110));
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const flag = new Uint8Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let mid = 0;
      let total = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y += 2) {
        for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x += 2) {
          const i = (y * w + x) * 4;
          const r = d[i]!;
          const g = d[i + 1]!;
          const b = d[i + 2]!;
          const l = luma(r, g, b);
          if ((l > 45 && l < 210) || Math.max(r, g, b) - Math.min(r, g, b) > 50) mid++;
          total++;
        }
      }
      if (total && mid / total > 0.5) flag[cy * cols + cx] = 1;
    }
  }
  const seen = new Uint8Array(cols * rows);
  const out: Rect[] = [];
  for (let start = 0; start < flag.length; start++) {
    if (!flag[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let count = 0;
    let x0 = cols;
    let y0 = rows;
    let x1 = 0;
    let y1 = 0;
    while (stack.length) {
      const k = stack.pop()!;
      const cx = k % cols;
      const cy = Math.floor(k / cols);
      count++;
      x0 = Math.min(x0, cx);
      y0 = Math.min(y0, cy);
      x1 = Math.max(x1, cx);
      y1 = Math.max(y1, cy);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const nk = ny * cols + nx;
          if (flag[nk] && !seen[nk]) {
            seen[nk] = 1;
            stack.push(nk);
          }
        }
      }
    }
    const area = ((x1 - x0 + 1) * (y1 - y0 + 1)) / (cols * rows);
    if (count >= 8 && area < 0.6) {
      out.push({ x: x0 * cell, y: y0 * cell, w: Math.min(w, (x1 + 1) * cell) - x0 * cell, h: Math.min(h, (y1 + 1) * cell) - y0 * cell });
    }
  }
  return out;
}

/** Puts the untouched pixels of each figure back, so only the surrounding text is filtered. */
function restoreFigures(d: Uint8ClampedArray, original: Uint8ClampedArray, w: number, h: number, gray: boolean) {
  for (const r of findFigures(original, w, h)) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const i = (y * w + x) * 4;
        if (gray) {
          d[i] = d[i + 1] = d[i + 2] = Math.round(luma(original[i]!, original[i + 1]!, original[i + 2]!));
        } else {
          d[i] = original[i]!;
          d[i + 1] = original[i + 1]!;
          d[i + 2] = original[i + 2]!;
        }
      }
    }
  }
}

/** Paints a page-fraction rectangle pure white. */
export function wipeRegion(d: Uint8ClampedArray, w: number, h: number, r: WipeRegion): void {
  const x0 = Math.max(0, Math.floor(r.x * w));
  const y0 = Math.max(0, Math.floor(r.y * h));
  const x1 = Math.min(w, Math.ceil((r.x + r.w) * w));
  const y1 = Math.min(h, Math.ceil((r.y + r.h) * h));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
    }
  }
}

/** Modifies the pixel buffer in place. */
export function applyFilters(d: Uint8ClampedArray, w: number, h: number, s: FilterSettings): void {
  if (isNeutral(s)) return;
  const original = s.preserveImages ? new Uint8ClampedArray(d) : null;
  if (s.invert === 'negative') negative(d);
  else if (s.invert === 'smart' || (s.invert === 'auto' && isDarkPage(d))) smartInvert(d);
  if (s.evenLighting) evenLighting(d, w, h);
  if (s.clearBackground > 0) clearBackground(d, s.clearBackground);
  adjust(d, s);
  if (s.sharpen > 0) sharpen(d, w, h, s.sharpen);
  if (original) restoreFigures(d, original, w, h, s.tone !== 'color');
  if (s.tone === 'bw') {
    blackAndWhite(d, s.threshold);
    if (s.inkWeight > 0) thickenInk(d, w, h, s.inkWeight);
  }
  if (s.wipe) wipeRegion(d, w, h, s.wipe);
}
