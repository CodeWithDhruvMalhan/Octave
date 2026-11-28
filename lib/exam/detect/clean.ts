/** Evens out shadows and turns greyish paper white, keeping colours. */
import { flatten, toGray } from "./image";

export function whiten(rgba: Uint8ClampedArray, w: number, h: number): void {
  const gray = toGray(rgba, w, h);
  const flat = flatten(gray);
  const curve = new Uint8ClampedArray(256);
  // light greys become white and text gets a little darker
  for (let v = 0; v < 256; v++) curve[v] = v >= 230 ? 255 : Math.round(255 * (v / 230) ** 1.25);
  for (let i = 0; i < gray.data.length; i++) {
    const scale = gray.data[i] ? flat.data[i]! / gray.data[i]! : 1;
    for (let c = 0; c < 3; c++) {
      const j = i * 4 + c;
      rgba[j] = curve[Math.min(255, Math.round(rgba[j]! * scale))]!;
    }
  }
}
