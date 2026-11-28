/** Basic image steps for scanned pages. Pure functions, no DOM. */

export interface Gray {
  w: number;
  h: number;
  data: Uint8Array;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) {
    data[i] = (rgba[i * 4]! * 77 + rgba[i * 4 + 1]! * 150 + rgba[i * 4 + 2]! * 29) >> 8;
  }
  return { w, h, data };
}

/** Removes shadows by dividing each pixel by the paper brightness around it. */
export function flatten({ w, h, data }: Gray): Gray {
  const cell = Math.max(16, Math.round(Math.max(w, h) / 40));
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
          hist[data[y * w + x]!]!++;
          n++;
        }
      }
      let acc = 0;
      let v = 255;
      for (; v > 0; v--) {
        acc += hist[v]!;
        if (acc >= n * 0.15) break;
      }
      grid[cy * cols + cx] = Math.max(70, v);
    }
  }
  const out = new Uint8Array(w * h);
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
      const bg =
        (grid[y0 * cols + x0]! * (1 - fx) + grid[y0 * cols + x1]! * fx) * (1 - fy) +
        (grid[y1 * cols + x0]! * (1 - fx) + grid[y1 * cols + x1]! * fx) * fy;
      out[y * w + x] = Math.min(255, (data[y * w + x]! * 255) / bg);
    }
  }
  return { w, h, data: out };
}

/** 1 where there is ink. */
export function binarize({ w, h, data }: Gray): Uint8Array {
  const hist = new Float64Array(256);
  for (let i = 0; i < data.length; i++) hist[data[i]!]!++;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v]!;
  let sumB = 0;
  let wB = 0;
  let best = -1;
  let threshold = 160;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!;
    if (!wB) continue;
    const wF = data.length - wB;
    if (!wF) break;
    sumB += t * hist[t]!;
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  threshold = Math.min(190, Math.max(120, threshold + 15));
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = data[i]! < threshold ? 1 : 0;
  return out;
}

/**
 * Angle in degrees by which text lines slope downwards to the right.
 * Rotating the page by the negative of this value straightens it.
 */
export function estimateSkew(mask: Uint8Array, w: number, h: number): number {
  const xs: number[] = [];
  const ys: number[] = [];
  let ink = 0;
  for (let i = 0; i < mask.length; i++) ink += mask[i]!;
  if (ink < 200) return 0;
  const step = Math.max(1, Math.floor(ink / 40000));
  let seen = 0;
  // ignore the outer edge, where photos often show the table or a shadow
  const mx = Math.round(w * 0.04);
  const my = Math.round(h * 0.04);
  for (let y = my; y < h - my; y++) {
    for (let x = mx; x < w - mx; x++) {
      if (mask[y * w + x] && seen++ % step === 0) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  const bins = new Int32Array(h + w);
  const score = (angle: number) => {
    const t = Math.tan((angle * Math.PI) / 180);
    bins.fill(0);
    for (let i = 0; i < xs.length; i++) {
      const b = Math.round(ys[i]! - xs[i]! * t) + (w >> 1);
      if (b >= 0 && b < bins.length) bins[b]!++;
    }
    let s = 0;
    for (let i = 0; i < bins.length; i++) s += bins[i]! * bins[i]!;
    return s;
  };
  let best = 0;
  let bestScore = score(0);
  const search = (from: number, to: number, inc: number) => {
    for (let a = from; a <= to + 1e-9; a += inc) {
      const s = score(a);
      if (s > bestScore) {
        bestScore = s;
        best = a;
      }
    }
  };
  search(-8, 8, 0.5);
  search(best - 0.4, best + 0.4, 0.1);
  return Math.round(best * 10) / 10;
}

export interface Component extends Rect {
  area: number;
}

/** 8-connected blobs of ink. */
export function components(mask: Uint8Array, w: number, h: number): Component[] {
  const seen = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  const out: Component[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let area = 0;
    while (top) {
      const p = stack[--top]!;
      const x = p % w;
      const y = (p - x) / w;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const q = ny * w + nx;
          if (mask[q] && !seen[q]) {
            seen[q] = 1;
            stack[top++] = q;
          }
        }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
  }
  return out;
}
