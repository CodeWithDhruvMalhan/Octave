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
};

export function isNeutral(s: FilterSettings): boolean {
  return (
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

/** Modifies the pixel buffer in place. */
export function applyFilters(d: Uint8ClampedArray, w: number, h: number, s: FilterSettings): void {
  if (isNeutral(s)) return;
  if (s.invert === 'negative') negative(d);
  else if (s.invert === 'smart' || (s.invert === 'auto' && isDarkPage(d))) smartInvert(d);
  if (s.evenLighting) evenLighting(d, w, h);
  if (s.clearBackground > 0) clearBackground(d, s.clearBackground);
  adjust(d, s);
  if (s.sharpen > 0) sharpen(d, w, h, s.sharpen);
  if (s.tone === 'bw') blackAndWhite(d, s.threshold);
}
