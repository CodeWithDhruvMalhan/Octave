/** Main-thread side of the filter worker. */
import type { FilterSettings } from './filters';
import type { FilterRequest, FilterResponse } from './filter.worker';

export interface FilterResult {
  inkBefore: number;
  inkAfter: number;
}

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (r: FilterResponse) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./filter.worker.ts', import.meta.url));
  worker.onmessage = (e: MessageEvent<FilterResponse>) => {
    const job = waiting.get(e.data.id);
    if (!job) return;
    waiting.delete(e.data.id);
    if (e.data.error) job.reject(new Error(e.data.error));
    else job.resolve(e.data);
  };
  worker.onerror = () => {
    for (const job of waiting.values()) job.reject(new Error('The image filter stopped. Reload the page and try again.'));
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Filters a canvas in place and reports ink coverage before and after. */
export async function filterCanvas(canvas: HTMLCanvasElement, settings: FilterSettings): Promise<FilterResult> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const id = ++nextId;
  const response = await new Promise<FilterResponse>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    const request: FilterRequest = {
      id,
      buffer: image.data.buffer as ArrayBuffer,
      width: canvas.width,
      height: canvas.height,
      settings,
    };
    getWorker().postMessage(request, [request.buffer]);
  });
  const out = new ImageData(new Uint8ClampedArray(response.buffer!), canvas.width, canvas.height);
  ctx.putImageData(out, 0, 0);
  return { inkBefore: response.inkBefore!, inkAfter: response.inkAfter! };
}
