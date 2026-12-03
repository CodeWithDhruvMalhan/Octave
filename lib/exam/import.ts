/** Turns uploaded files into straightened page pictures and cut-out questions. */
import { runOnCanvas } from './detect/client';
import { canvasToBlob, newCanvas, throwIfAborted } from './files';
import { openPaperFile, type PaperFile } from './pages';
import type { PageAnalysis } from './detect/page';
import { assemblePaper, buildRegions, type Detection, type Marker, type PageLayout } from './detect/paper';
import { applyAnswer, usesNumberLabels } from './keys';
import { AiUnavailable, readPagesWithAi } from './ai/client';
import { applyAi, needsAi } from './ai/merge';
import type { Paper, Question } from './types';

/** longer side of a stored page, which makes an upright A4 page about 1500 wide */
const PAGE_SIDE = 2120;
export const MAX_PAGES = 80;

/** A straightened copy of a tilted page, the same size as the original. */
function rotate(canvas: HTMLCanvasElement, degrees: number): HTMLCanvasElement {
  const out = newCanvas(canvas.width, canvas.height);
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

const release = (c: HTMLCanvasElement) => void (c.width = c.height = 0);

export async function readPaper(
  files: File[],
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<{ images: Blob[]; detection: Detection; ai: 'not needed' | 'used' | 'unavailable' }> {
  const sources: PaperFile[] = [];
  try {
    for (const file of files) sources.push(await openPaperFile(file));
    const total = sources.reduce((n, s) => n + s.pageCount, 0);
    if (total > MAX_PAGES) throw new Error(`This paper has ${total} pages. The limit is ${MAX_PAGES}, so split it first with the Split PDF tool in PDF Studio.`);
    const images: Blob[] = [];
    const analyses: PageAnalysis[] = [];
    onProgress(0, total);
    for (const source of sources) {
      for (let page = 0; page < source.pageCount; page++) {
        throwIfAborted(signal);
        let canvas = await source.render(page, PAGE_SIDE);
        const { angle = 0 } = await runOnCanvas('skew', canvas);
        if (Math.abs(angle) >= 0.2) {
          const straight = rotate(canvas, -angle);
          release(canvas);
          canvas = straight;
        }
        analyses.push((await runOnCanvas('analyze', canvas)).analysis!);
        images.push(await canvasToBlob(canvas));
        release(canvas);
        onProgress(images.length, total);
      }
    }
    throwIfAborted(signal);
    const local = assemblePaper(analyses);
    // The on-device reader is tried first. Only a paper whose numbering or answer key looks wrong is sent to
    // the AI service, which keeps clean papers private and fast, and keeps the cost down.
    if (!needsAi(local)) return { images, detection: local, ai: 'not needed' };
    try {
      const pages = await readPagesWithAi(images, signal, onProgress);
      return { images, detection: applyAi(local, pages), ai: 'used' };
    } catch (error) {
      // a cancelled job stays cancelled; any other failure keeps the on-device result
      if (!(error instanceof AiUnavailable)) throw error;
      return { images, detection: local, ai: 'unavailable' };
    }
  } finally {
    sources.forEach((s) => s.destroy());
  }
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Shrinks a box to the ink inside it, with a little space around. */
export function inkBox(data: Uint8ClampedArray, w: number, h: number, dark = 150): Box | null {
  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  // the outer few columns often hold the line that divides two columns
  const skip = Math.min(5, w >> 3);
  for (let y = 0; y < h; y++) {
    for (let x = skip; x < w - skip; x++) {
      const i = (y * w + x) * 4;
      if ((data[i]! * 77 + data[i + 1]! * 150 + data[i + 2]! * 29) >> 8 < dark) {
        cols[x]!++;
        rows[y]!++;
      }
    }
  }
  // single specks and full height rules don't count
  const used = (n: number, size: number) => n >= 2 && n < size * 0.92;
  let x0 = 0;
  let x1 = w - 1;
  let y0 = 0;
  let y1 = h - 1;
  while (x0 < w && !used(cols[x0]!, h)) x0++;
  while (x1 > x0 && !used(cols[x1]!, h)) x1--;
  while (y0 < h && rows[y0]! < 2) y0++;
  while (y1 > y0 && rows[y1]! < 2) y1--;
  if (x0 >= x1 || y0 >= y1) return null;
  const pad = 10;
  const x = Math.max(0, x0 - pad);
  const y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(w, x1 + 1 + pad) - x, h: Math.min(h, y1 + 1 + pad) - y };
}

export interface Crop {
  image: Blob;
  width: number;
  height: number;
}

/** Cuts every question out of the pages, joining parts that cross a column or page. */
export async function cutQuestions(
  images: Blob[],
  layout: PageLayout[],
  markers: Marker[],
  clean: boolean,
  onProgress: (done: number, total: number) => void,
): Promise<Map<string, Crop>> {
  const pages = new Map<number, HTMLCanvasElement>();
  const load = async (n: number) => {
    let canvas = pages.get(n);
    if (canvas) return canvas;
    const bitmap = await createImageBitmap(images[n]!);
    canvas = newCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0);
    bitmap.close();
    if (clean) {
      const { buffer } = await runOnCanvas('clean', canvas);
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(buffer!), canvas.width, canvas.height), 0, 0);
    }
    pages.set(n, canvas);
    // questions are cut in order, so only the latest pages are needed
    if (pages.size > 3) {
      const oldest = pages.keys().next().value!;
      release(pages.get(oldest)!);
      pages.delete(oldest);
    }
    return canvas;
  };

  const regions = buildRegions(layout, markers);
  const out = new Map<string, Crop>();
  for (const [index, region] of regions.entries()) {
    const parts: HTMLCanvasElement[] = [];
    for (const s of region.segments) {
      const page = await load(s.page);
      const x = Math.max(0, Math.round(s.x));
      const y = Math.max(0, Math.round(s.y));
      const w = Math.min(page.width - x, Math.round(s.w));
      const h = Math.min(page.height - y, Math.round(s.h));
      if (w < 8 || h < 8) continue;
      const data = page.getContext('2d')!.getImageData(x, y, w, h).data;
      const box = inkBox(data, w, h, clean ? 170 : 120);
      if (!box) continue;
      const part = newCanvas(box.w, box.h);
      part.getContext('2d')!.drawImage(page, x + box.x, y + box.y, box.w, box.h, 0, 0, box.w, box.h);
      parts.push(part);
    }
    if (parts.length) {
      const canvas = newCanvas(Math.max(...parts.map((p) => p.width)), parts.reduce((n, p) => n + p.height + 6, -6));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      let y = 0;
      for (const p of parts) {
        ctx.drawImage(p, 0, y);
        y += p.height + 6;
        release(p);
      }
      out.set(region.markerId, { image: await canvasToBlob(canvas), width: canvas.width, height: canvas.height });
      release(canvas);
    }
    onProgress(index + 1, regions.length);
  }
  pages.forEach(release);
  return out;
}

/**
 * Builds the question list after the edges are confirmed. Answers already
 * entered are kept; new questions take theirs from the scanned key.
 */
export function buildQuestions(paper: Paper, markers: Marker[], key: Detection['key'], crops: Map<string, Crop>): Pick<Paper, 'questions' | 'labels'> {
  const before = new Map(paper.questions.map((q) => [q.id, q]));
  const digits = paper.questions.length ? paper.labels === 'numbers' : usesNumberLabels([...key.values()].map((e) => e.answer));
  // a number printed twice (a new section) cannot take its answer from the key
  const seen = new Set<number>();
  const questions: Question[] = [];
  for (const marker of markers) {
    const crop = crops.get(marker.id);
    if (marker.type !== 'question' || !crop) continue;
    const old = before.get(marker.id);
    const repeat = seen.has(marker.num);
    seen.add(marker.num);
    if (old) {
      questions.push({ ...old, ...crop, num: marker.num });
      continue;
    }
    let question: Question = { id: marker.id, num: marker.num, section: '', type: 'single', options: 4, answer: [], ...crop };
    const entry = repeat ? undefined : key.get(marker.num);
    if (entry) question = { ...applyAnswer(question, entry.answer, digits), unsure: !entry.sure || repeat };
    questions.push(question);
  }
  return { questions, labels: digits ? 'numbers' : 'letters' };
}
