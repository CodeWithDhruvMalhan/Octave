/**
 * Lossless page images for the finished PDF. Black and white pages are stored with one
 * bit per pixel and grey pages with one byte, so edges stay perfectly sharp and files
 * stay small. Runs in the filter worker and in tests.
 */

export interface EncodedImage {
  width: number;
  height: number;
  channels: 1 | 3;
  bits: 1 | 8;
  /** zlib compressed rows. 8 bit images carry a PNG row filter byte. */
  data: Uint8Array;
}

export function imageKind(rgba: Uint8ClampedArray): 'bw' | 'gray' | 'color' {
  let bw = true;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i]!;
    if (rgba[i + 1] !== r || rgba[i + 2] !== r) return 'color';
    if (r !== 0 && r !== 255) bw = false;
  }
  return bw ? 'bw' : 'gray';
}

/** One bit per pixel, 1 = white, each row padded to a whole byte. */
export function packBits(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array<ArrayBuffer> {
  const stride = Math.ceil(width / 8);
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4]! >= 128) out[y * stride + (x >> 3)]! |= 128 >> (x & 7);
    }
  }
  return out;
}

/** Stores each byte as the difference from the one above (PNG "Up" filter), which compresses far better. */
export function filterRows(rgba: Uint8ClampedArray, width: number, height: number, channels: 1 | 3): Uint8Array<ArrayBuffer> {
  const stride = width * channels + 1;
  const out = new Uint8Array(stride * height);
  const row = width * 4;
  for (let y = 0; y < height; y++) {
    out[y * stride] = 2;
    let to = y * stride + 1;
    for (let x = 0; x < width; x++) {
      const i = y * row + x * 4;
      for (let c = 0; c < channels; c++) out[to++] = (rgba[i + c]! - (y ? rgba[i - row + c]! : 0)) & 255;
    }
  }
  return out;
}

export async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeLossless(rgba: Uint8ClampedArray, width: number, height: number): Promise<EncodedImage> {
  const kind = imageKind(rgba);
  if (kind === 'bw') return { width, height, channels: 1, bits: 1, data: await deflate(packBits(rgba, width, height)) };
  const channels = kind === 'gray' ? 1 : 3;
  return { width, height, channels, bits: 8, data: await deflate(filterRows(rgba, width, height, channels)) };
}
