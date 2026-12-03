/**
 * Finds large rectangular areas on a rendered page: photos, diagram boxes and solid
 * dark blocks. Used to leave pictures alone, or to flip dark boxes to light.
 */

export interface PixelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Rgb = [number, number, number];
type BlockTest = (d: Uint8ClampedArray, w: number, x0: number, y0: number, x1: number, y1: number) => boolean;
type PixelTest = (r: number, g: number, b: number) => boolean;

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Share of sampled pixels in a block that pass `test`. */
function share(d: Uint8ClampedArray, w: number, x0: number, y0: number, x1: number, y1: number, test: PixelTest) {
  let hit = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * 4;
      if (test(d[i]!, d[i + 1]!, d[i + 2]!)) hit++;
      n++;
    }
  }
  return n ? hit / n : 0;
}

/** Photographs have many shades and no single colour covering most of a small block. */
const photoBlock: BlockTest = (d, w, x0, y0, x1, y1) => {
  const counts = new Map<number, number>();
  let n = 0;
  let sum = 0;
  let squares = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      const r = d[i]!;
      const g = d[i + 1]!;
      const b = d[i + 2]!;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const v = luma(r, g, b);
      sum += v;
      squares += v * v;
      n++;
    }
  }
  if (!n || counts.size < 6) return false;
  let top = 0;
  for (const c of counts.values()) if (c > top) top = c;
  const spread = Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
  return top / n < 0.4 && spread > 14;
};

/**
 * Groups neighbouring blocks that pass `block`, keeps the groups that are big and
 * roughly rectangular, then moves each edge to where the picture really ends.
 */
function findBoxes(d: Uint8ClampedArray, w: number, h: number, block: BlockTest, pixel: PixelTest, minShare: number): PixelBox[] {
  const size = Math.max(6, Math.ceil(Math.max(w, h) / 72));
  const cols = Math.ceil(w / size);
  const rows = Math.ceil(h / size);
  const flags = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (block(d, w, x * size, y * size, Math.min(w, (x + 1) * size), Math.min(h, (y + 1) * size))) flags[y * cols + x] = 1;
    }
  }
  // fill single holes so that a flat patch inside a picture does not break it apart
  const filled = flags.slice();
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const k = y * cols + x;
      if (flags[k]) continue;
      let around = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around += flags[k + dy * cols + dx]!;
      if (around >= 5) filled[k] = 1;
    }
  }

  const boxes: PixelBox[] = [];
  const seen = new Uint8Array(cols * rows);
  for (let start = 0; start < filled.length; start++) {
    if (!filled[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let minX = cols;
    let minY = rows;
    let maxX = 0;
    let maxY = 0;
    let count = 0;
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % cols;
      const y = (k - x) / cols;
      count++;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (const next of [x > 0 ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, y > 0 ? k - cols : -1, y < rows - 1 ? k + cols : -1]) {
        if (next >= 0 && filled[next] && !seen[next]) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const area = (bw * bh) / (cols * rows);
    if (bw < 3 || bh < 3 || area < minShare || area > 0.9 || count / (bw * bh) < 0.68) continue;
    const rough = {
      left: minX * size,
      top: minY * size,
      right: Math.min(w, (maxX + 1) * size),
      bottom: Math.min(h, (maxY + 1) * size),
    };
    boxes.push(snapEdges(d, w, h, rough, size * 2, pixel));
  }
  return boxes;
}

function snapEdges(
  d: Uint8ClampedArray,
  w: number,
  h: number,
  e: { left: number; top: number; right: number; bottom: number },
  reach: number,
  pixel: PixelTest,
): PixelBox {
  const column = (x: number) => share(d, w, x, e.top, x + 1, e.bottom, pixel);
  const line = (y: number) => share(d, w, e.left, y, e.right, y + 1, pixel);
  // grow while the next line outside still belongs to the box, then trim lines that do not
  for (let i = 0; i < reach && e.left > 0 && column(e.left - 1) >= 0.6; i++) e.left--;
  for (let i = 0; i < reach && e.right < w && column(e.right) >= 0.6; i++) e.right++;
  for (let i = 0; i < reach && e.top > 0 && line(e.top - 1) >= 0.6; i++) e.top--;
  for (let i = 0; i < reach && e.bottom < h && line(e.bottom) >= 0.6; i++) e.bottom++;
  for (let i = 0; i < reach && e.right - e.left > 4 && column(e.left) < 0.4; i++) e.left++;
  for (let i = 0; i < reach && e.right - e.left > 4 && column(e.right - 1) < 0.4; i++) e.right--;
  for (let i = 0; i < reach && e.bottom - e.top > 4 && line(e.top) < 0.4; i++) e.top++;
  for (let i = 0; i < reach && e.bottom - e.top > 4 && line(e.bottom - 1) < 0.4; i++) e.bottom--;
  return { x: e.left, y: e.top, w: e.right - e.left, h: e.bottom - e.top };
}

/** Photos and, on dark pages, light diagram or question boxes that should stay as they are. */
export function findPictures(d: Uint8ClampedArray, w: number, h: number, background: Rgb, darkPage: boolean): PixelBox[] {
  const differs: PixelTest = (r, g, b) => Math.max(Math.abs(r - background[0]), Math.abs(g - background[1]), Math.abs(b - background[2])) > 40;
  const boxes = findBoxes(d, w, h, photoBlock, differs, 0.025);
  if (darkPage) {
    const light: PixelTest = (r, g, b) => luma(r, g, b) > 185;
    boxes.push(...findBoxes(d, w, h, (a, b, c, e, f, g) => share(a, b, c, e, f, g, light) >= 0.62, light, 0.02));
  }
  return boxes;
}

/** Solid dark rectangles, such as header bars and code boxes on a light page. */
export function findDarkBoxes(d: Uint8ClampedArray, w: number, h: number): PixelBox[] {
  const dark: PixelTest = (r, g, b) => luma(r, g, b) < 105;
  return findBoxes(d, w, h, (a, b, c, e, f, g) => share(a, b, c, e, f, g, dark) >= 0.62, dark, 0.012);
}
