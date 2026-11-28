/** The slow image jobs, run in a worker (or on the page if workers fail). */
import { whiten } from "./clean";
import { binarize, estimateSkew, flatten, toGray } from "./image";
import { analyzePage, type PageAnalysis } from "./page";

export type TaskKind = "skew" | "analyze" | "clean";

export interface TaskResult {
  angle?: number;
  analysis?: PageAnalysis;
  buffer?: ArrayBuffer;
}

export function runTask(kind: TaskKind, buffer: ArrayBuffer, width: number, height: number): TaskResult {
  const rgba = new Uint8ClampedArray(buffer);
  if (kind === "clean") {
    whiten(rgba, width, height);
    return { buffer };
  }
  const gray = toGray(rgba, width, height);
  if (kind === "skew") return { angle: estimateSkew(binarize(flatten(gray)), width, height) };
  return { analysis: analyzePage(gray) };
}
