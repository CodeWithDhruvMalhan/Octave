import { encodeLossless, type EncodedImage } from './encode';
import { applyFilters, inkCoverage, type FilterSettings } from './filters';

export interface FilterRequest {
  id: number;
  buffer: ArrayBuffer;
  width: number;
  height: number;
  settings: FilterSettings;
  /** also return the page packed for the PDF */
  encode: boolean;
}

export interface FilterResponse {
  id: number;
  buffer?: ArrayBuffer;
  inkBefore?: number;
  inkAfter?: number;
  image?: EncodedImage;
  error?: string;
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<FilterRequest>) => void) | null;
  postMessage: (msg: FilterResponse, transfer?: Transferable[]) => void;
};

scope.onmessage = async (e) => {
  const { id, buffer, width, height, settings, encode } = e.data;
  try {
    const data = new Uint8ClampedArray(buffer);
    const inkBefore = inkCoverage(data);
    applyFilters(data, width, height, settings);
    const inkAfter = inkCoverage(data);
    // older browsers cannot compress here; the page is then saved as a JPEG instead
    const image = encode && typeof CompressionStream !== 'undefined' ? await encodeLossless(data, width, height) : undefined;
    scope.postMessage({ id, buffer, inkBefore, inkAfter, image }, image ? [buffer, image.data.buffer as ArrayBuffer] : [buffer]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
