/** Choosing where to cut a picture so that no symbol, label or line is sliced. Pure functions on pixels. */

const isInk = (data: Uint8ClampedArray, i: number, dark: number) => (data[i]! * 77 + data[i + 1]! * 150 + data[i + 2]! * 29) >> 8 < dark;

/** Number of dark pixels in every row of a column strip. The outer pixels often hold a dividing line. */
export function inkRows(data: Uint8ClampedArray, w: number, h: number, dark = 150): Uint32Array {
  const rows = new Uint32Array(h);
  const skip = Math.min(5, w >> 3);
  for (let y = 0; y < h; y++) for (let x = skip; x < w - skip; x++) if (isInk(data, (y * w + x) * 4, dark)) rows[y]!++;
  return rows;
}

/**
 * The place to cut at or just above `y`: the middle of the nearest blank band at least `gap` rows tall, so a
 * tall integral sign or a sum's upper limit stays with its own line. `y` is kept when there is no such band.
 */
export function snapToGap(rows: Uint32Array, y: number, reach = 48, gap = 5): number {
  if (y <= 0 || y >= rows.length) return Math.max(0, Math.min(rows.length, y));
  let run = 0;
  // start a little below y, so a cut that already sits in a blank band is recognised
  for (let at = Math.min(rows.length - 1, y + gap - 1); at >= Math.max(0, y - reach); at--) {
    if (rows[at]! < 2) run++;
    else {
      if (run >= gap) return Math.min(y, at + 1 + (run >> 1));
      run = 0;
    }
  }
  return run >= gap ? Math.max(0, y - reach) : y;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Widens a diagram box while ink crosses one of its edges, at most `reach` pixels per side, then adds a little margin. */
export function growBox(data: Uint8ClampedArray, width: number, height: number, box: Box, reach = 32, pad = 6, dark = 150): Box {
  let x0 = box.x;
  let y0 = box.y;
  let x1 = box.x + box.w - 1;
  let y1 = box.y + box.h - 1;
  const row = (y: number) => {
    for (let x = x0; x <= x1; x++) if (isInk(data, (y * width + x) * 4, dark)) return true;
    return false;
  };
  const col = (x: number) => {
    for (let y = y0; y <= y1; y++) if (isInk(data, (y * width + x) * 4, dark)) return true;
    return false;
  };
  for (;;) {
    let grew = false;
    if (y0 > 0 && box.y - y0 < reach && row(y0)) (y0--, (grew = true));
    if (y1 < height - 1 && y1 - (box.y + box.h - 1) < reach && row(y1)) (y1++, (grew = true));
    if (x0 > 0 && box.x - x0 < reach && col(x0)) (x0--, (grew = true));
    if (x1 < width - 1 && x1 - (box.x + box.w - 1) < reach && col(x1)) (x1++, (grew = true));
    if (!grew) break;
  }
  const x = Math.max(0, x0 - pad);
  const y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(width, x1 + 1 + pad) - x, h: Math.min(height, y1 + 1 + pad) - y };
}
