import { runTask, type TaskKind, type TaskResult } from "./tasks";

export interface WorkerRequest {
  id: number;
  kind: TaskKind;
  buffer: ArrayBuffer;
  width: number;
  height: number;
}

export interface WorkerResponse extends TaskResult {
  id: number;
  error?: string;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: ArrayBuffer[]) => void;
};

scope.onmessage = (event) => {
  const { id, kind, buffer, width, height } = event.data;
  try {
    const result = runTask(kind, buffer, width, height);
    scope.postMessage({ id, ...result }, result.buffer ? [result.buffer] : []);
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
