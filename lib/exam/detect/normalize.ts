/** Scales a character bitmap into a fixed grid, keeping its proportions. */
export const GW = 16;
export const GH = 24;

export function normalizeGlyph(ink: (x: number, y: number) => number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(GW * GH);
  const scale = Math.min(GW / w, GH / h);
  const ox = (GW - w * scale) / 2;
  const oy = (GH - h * scale) / 2;
  const SUB = 4;
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      let sum = 0;
      for (let sy = 0; sy < SUB; sy++) {
        const y = Math.floor((gy + (sy + 0.5) / SUB - oy) / scale);
        if (y < 0 || y >= h) continue;
        for (let sx = 0; sx < SUB; sx++) {
          const x = Math.floor((gx + (sx + 0.5) / SUB - ox) / scale);
          if (x >= 0 && x < w) sum += ink(x, y);
        }
      }
      out[gy * GW + gx] = Math.round((sum * 15) / (SUB * SUB));
    }
  }
  return out;
}
