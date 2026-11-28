/** Page side of the image worker. */
import type { TaskKind, TaskResult } from "./tasks";
import type { WorkerResponse } from "./worker";

class WorkerFailed extends Error {}

let worker: Worker | null = null;
let unusable = false;
let nextId = 0;
const waiting = new Map<number, { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url));
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const job = waiting.get(event.data.id);
    if (!job) return;
    waiting.delete(event.data.id);
    if (event.data.error) job.reject(new Error(event.data.error));
    else job.resolve(event.data);
  };
  worker.onerror = () => {
    for (const job of waiting.values()) job.reject(new WorkerFailed());
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Runs one job on the pixels of a canvas. */
export async function runOnCanvas(kind: TaskKind, canvas: HTMLCanvasElement): Promise<TaskResult> {
  const { width, height } = canvas;
  const pixels = () => canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height).data.buffer as ArrayBuffer;
  if (!unusable) {
    try {
      const buffer = pixels();
      const id = ++nextId;
      return await new Promise<WorkerResponse>((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        getWorker().postMessage({ id, kind, buffer, width, height }, [buffer]);
      });
    } catch (error) {
      if (!(error instanceof WorkerFailed)) throw error;
      unusable = true;
    }
  }
  // without a worker the page pauses briefly for each job, but still works
  await new Promise((resolve) => setTimeout(resolve, 30));
  const { runTask } = await import("./tasks");
  return runTask(kind, pixels(), width, height);
}
