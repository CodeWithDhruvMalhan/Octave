/** Main-thread side of the filter workers. */
import type { EncodedImage } from './encode';
import type { FilterSettings } from './filters';
import type { FilterRequest, FilterResponse } from './filter.worker';

export interface FilterResult {
  inkBefore: number;
  inkAfter: number;
  image?: EncodedImage;
}

interface Slot {
  worker: Worker;
  waiting: Map<number, { resolve: (r: FilterResponse) => void; reject: (e: Error) => void }>;
}

/** How many pages can be cleaned at the same time on this device. */
export const workerCount = () => Math.min(3, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1));

const slots: Slot[] = [];
let nextId = 0;

function createSlot(): Slot {
  const slot: Slot = { worker: new Worker(new URL('./filter.worker.ts', import.meta.url)), waiting: new Map() };
  slot.worker.onmessage = (e: MessageEvent<FilterResponse>) => {
    const job = slot.waiting.get(e.data.id);
    if (!job) return;
    slot.waiting.delete(e.data.id);
    if (e.data.error) job.reject(new Error(e.data.error));
    else job.resolve(e.data);
  };
  slot.worker.onerror = () => {
    for (const job of slot.waiting.values()) job.reject(new Error('The image filter stopped. Reload the page and try again.'));
    slot.worker.terminate();
    slots.splice(slots.indexOf(slot), 1);
  };
  slots.push(slot);
  return slot;
}

/** The least busy worker, starting another one only when all are occupied. */
function pick(): Slot {
  const free = slots.find((s) => !s.waiting.size);
  if (free) return free;
  if (slots.length < workerCount()) return createSlot();
  return slots.reduce((a, b) => (b.waiting.size < a.waiting.size ? b : a));
}

/** Filters a canvas in place and reports ink coverage before and after. */
export async function filterCanvas(canvas: HTMLCanvasElement, settings: FilterSettings, encode = false): Promise<FilterResult> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const id = ++nextId;
  const response = await new Promise<FilterResponse>((resolve, reject) => {
    const slot = pick();
    slot.waiting.set(id, { resolve, reject });
    const request: FilterRequest = {
      id,
      buffer: image.data.buffer as ArrayBuffer,
      width: canvas.width,
      height: canvas.height,
      settings,
      encode,
    };
    slot.worker.postMessage(request, [request.buffer]);
  });
  const out = new ImageData(new Uint8ClampedArray(response.buffer!), canvas.width, canvas.height);
  ctx.putImageData(out, 0, 0);
  return { inkBefore: response.inkBefore!, inkAfter: response.inkAfter!, image: response.image };
}
