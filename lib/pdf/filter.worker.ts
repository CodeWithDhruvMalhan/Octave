import { applyFilters, inkCoverage, type FilterSettings } from './filters';

export interface FilterRequest {
  id: number;
  buffer: ArrayBuffer;
  width: number;
  height: number;
  settings: FilterSettings;
}

export interface FilterResponse {
  id: number;
  buffer?: ArrayBuffer;
  inkBefore?: number;
  inkAfter?: number;
  error?: string;
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<FilterRequest>) => void) | null;
  postMessage: (msg: FilterResponse, transfer?: Transferable[]) => void;
};

scope.onmessage = (e) => {
  const { id, buffer, width, height, settings } = e.data;
  try {
    const data = new Uint8ClampedArray(buffer);
    const inkBefore = inkCoverage(data);
    applyFilters(data, width, height, settings);
    scope.postMessage({ id, buffer, inkBefore, inkAfter: inkCoverage(data) }, [buffer]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
