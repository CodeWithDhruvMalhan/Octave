/** Turns uploaded files into straightened page pictures and cut-out questions. */
import { runOnCanvas } from './detect/client';
import { canvasToBlob, newCanvas, throwIfAborted } from './files';
import { openPaperFile, type PaperFile } from './pages';
import type { PageAnalysis } from './detect/page';
import { assemblePaper, buildRegions, type Detection, type Marker, type MarkerMeta, type PageLayout } from './detect/paper';
import { applyAnswer, usesNumberLabels } from './keys';
import { AiUnavailable, readPagesWithAi } from './ai/client';
import { growBox, inkRows, snapToGap } from './crop';
import { addAiContent, applyAi, needsAi } from './ai/merge';
import { readStructure, type TPage } from './reader/structure';
import type { KeyEntry } from './detect/key';
import type { Paper, Picture, Question } from './types';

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

export interface ReadResult {
  images: Blob[];
  detection: Detection;
  ai: 'not needed' | 'used' | 'unavailable';
  /** how the structure was found: from the text inside the PDF, or from the page pictures */
  reader: 'text' | 'picture';
  notes: string[];
  /** why the AI could not be used */
  aiProblem?: string;
  /** pages the AI failed on, so their questions stay pictures */
  aiMissed?: number;
}

export interface ReadOptions {
  /** the last this many files are the answer key or solutions, not part of the paper */
  keyFileCount?: number;
  /** read every page with the AI so each question becomes text. On unless set to false */
  aiEveryPage?: boolean;
}

/** Text of every page, or null when any page has no usable text (a scan or a photo). */
async function readText(sources: PaperFile[], signal: AbortSignal): Promise<TPage[] | null> {
  const pages: TPage[] = [];
  for (const source of sources) {
    if (!source.text) return null;
    for (let page = 0; page < source.pageCount; page++) {
      throwIfAborted(signal);
      const t = await source.text(page, PAGE_SIDE);
      if (!t) return null;
      pages.push(t);
    }
  }
  return pages;
}

export async function readPaper(
  files: File[],
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
  options: ReadOptions = {},
): Promise<ReadResult> {
  const sources: PaperFile[] = [];
  try {
    for (const file of files) sources.push(await openPaperFile(file));
    const total = sources.reduce((n, s) => n + s.pageCount, 0);
    if (total > MAX_PAGES) throw new Error(`This paper has ${total} pages. The limit is ${MAX_PAGES}, so split it first with the Split PDF tool in PDF Studio.`);
    const keySources = Math.min(options.keyFileCount ?? 0, sources.length - 1);
    const keyFrom = sources.slice(0, sources.length - keySources).reduce((n, s) => n + s.pageCount, 0);

    // 1. The text inside a digital PDF says exactly what each question is, so it is read first.
    const text = await readText(sources, signal);
    const fromText = text ? readStructure(text, keySources ? { keyFromPage: keyFrom } : {}) : null;
    const images: Blob[] = [];
    const analyses: PageAnalysis[] = [];
    onProgress(0, total);
    for (const source of sources) {
      for (let page = 0; page < source.pageCount; page++) {
        throwIfAborted(signal);
        let canvas = await source.render(page, PAGE_SIDE);
        if (!fromText) {
          const { angle = 0 } = await runOnCanvas('skew', canvas);
          if (Math.abs(angle) >= 0.2) {
            const straight = rotate(canvas, -angle);
            release(canvas);
            canvas = straight;
          }
          analyses.push((await runOnCanvas('analyze', canvas)).analysis!);
        }
        images.push(await canvasToBlob(canvas));
        release(canvas);
        onProgress(images.length, total);
      }
    }
    throwIfAborted(signal);
    if (fromText && fromText.confidence === 'high') {
      const found = { images, detection: fromText.detection, reader: 'text' as const, notes: fromText.notes };
      if (options.aiEveryPage === false) return { ...found, ai: 'not needed' };
      try {
        const pages = await readPagesWithAi(images, signal, onProgress);
        return { ...found, detection: addAiContent(fromText.detection, pages), ai: 'used', aiMissed: pages.filter((p) => !p).length };
      } catch (error) {
        if (!(error instanceof AiUnavailable)) throw error;
        return { ...found, ai: 'unavailable', aiProblem: error.message };
      }
    }

    // 2. A scan, a photo, or a text paper whose numbering looked wrong: read the page pictures, then ask the
    // AI (the student's own key) only when that still looks wrong.
    let imageAnalyses = analyses;
    if (!analyses.length) {
      // the text reader was unsure, so the pictures were not analysed yet
      for (let i = 0; i < images.length; i++) {
        throwIfAborted(signal);
        const bitmap = await createImageBitmap(images[i]!);
        const canvas = newCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0);
        bitmap.close();
        analyses.push((await runOnCanvas('analyze', canvas)).analysis!);
        release(canvas);
      }
      imageAnalyses = analyses;
    }
    const local = assembleWithKeyFiles(imageAnalyses, keySources ? keyFrom : Infinity);
    if (options.aiEveryPage === false && !needsAi(local)) return { images, detection: local, ai: 'not needed', reader: 'picture', notes: [] };
    try {
      const pages = await readPagesWithAi(images, signal, onProgress);
      return { images, detection: applyAi(local, pages), ai: 'used', reader: 'picture', notes: [], aiMissed: pages.filter((p) => !p).length };
    } catch (error) {
      // a cancelled job stays cancelled; any other failure keeps the on-device result
      if (!(error instanceof AiUnavailable)) throw error;
      return { images, detection: local, ai: 'unavailable', reader: 'picture', notes: [], aiProblem: error.message };
    }
  } finally {
    sources.forEach((s) => s.destroy());
  }
}

/** Pages from `keyFrom` on come from the answer file: their text is the key and they hold no questions. */
function assembleWithKeyFiles(analyses: PageAnalysis[], keyFrom: number): Detection {
  if (!Number.isFinite(keyFrom)) return assemblePaper(analyses);
  const detection = assemblePaper(analyses.slice(0, keyFrom));
  const rest = analyses.slice(keyFrom);
  for (const a of rest) {
    detection.pages.push({ w: a.w, h: a.h, splits: [], top: a.top, bottom: a.bottom, role: 'key' });
    for (const e of a.key as KeyEntry[]) if (!detection.key.has(e.num) || (e.sure && !detection.key.get(e.num)!.sure)) detection.key.set(e.num, e);
  }
  return detection;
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
  /** only the diagrams, for a question shown as text */
  figures?: Picture[];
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

  /** A diagram, with a little space so that labels at its edge are not clipped. */
  const cutFigure = async ({ page, box: [y0, x0, y1, x1] }: NonNullable<MarkerMeta['figures']>[number]): Promise<Picture> => {
    const source = await load(page);
    const left = Math.max(0, Math.floor((x0 / 1000) * source.width));
    const top = Math.max(0, Math.floor((y0 / 1000) * source.height));
    const rough = {
      x: left,
      y: top,
      w: Math.min(source.width, Math.ceil((x1 / 1000) * source.width)) - left,
      h: Math.min(source.height, Math.ceil((y1 / 1000) * source.height)) - top,
    };
    const data = source.getContext('2d')!.getImageData(0, 0, source.width, source.height).data;
    // the AI's box can slice a label or an axis: widen it until its edges are clear of ink
    const { x, y, w, h } = growBox(data, source.width, source.height, rough);
    const canvas = newCanvas(w, h);
    canvas.getContext('2d')!.drawImage(source, x, y, w, h, 0, 0, w, h);
    const picture = { image: await canvasToBlob(canvas), width: w, height: h };
    release(canvas);
    return picture;
  };

  const regions = buildRegions(layout, markers);
  const starts = new Set(regions.flatMap((r) => r.segments.slice(0, 1).map((s) => `${s.page}:${s.x}:${Math.round(s.y)}`)));
  const out = new Map<string, Crop>();
  for (const [index, region] of regions.entries()) {
    const parts: HTMLCanvasElement[] = [];
    for (const s of region.segments) {
      const page = await load(s.page);
      const x = Math.max(0, Math.round(s.x));
      const w = Math.min(page.width - x, Math.round(s.w));
      // an integral or a fraction can stand taller than the question number, so cut in the blank space above it
      const rows = inkRows(page.getContext('2d')!.getImageData(x, 0, w, page.height).data, w, page.height);
      const y = snapToGap(rows, Math.max(0, Math.round(s.y)));
      // where this question ends at the next one's start, both cut at the same place
      const end = Math.round(s.y + s.h);
      const h = (starts.has(`${s.page}:${s.x}:${end}`) ? snapToGap(rows, end) : Math.min(page.height, end)) - y;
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
      const crop: Crop = { image: await canvasToBlob(canvas), width: canvas.width, height: canvas.height };
      release(canvas);
      const wanted = markers.find((m) => m.id === region.markerId)?.meta?.figures;
      if (wanted) {
        crop.figures = [];
        for (const f of wanted) crop.figures.push(await cutFigure(f));
      }
      out.set(region.markerId, crop);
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
  const read = markers.find((m) => m.meta)?.meta;
  const digits = paper.questions.length ? paper.labels === 'numbers' : read ? read.labels === 'numbers' : usesNumberLabels([...key.values()].map((e) => e.answer));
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
    const meta = marker.meta;
    if (meta) {
      // the reader worked out the kind of question from the question itself; the key only fills in the answer
      let question: Question = { id: marker.id, num: marker.num, section: meta.section, type: meta.type, options: meta.options, answer: [], ...crop };
      if (meta.answer) question = applyAnswer(question, meta.answer, digits);
      if (meta.text) question = { ...question, text: meta.text, choices: meta.choices };
      questions.push({ ...question, unsure: !meta.sure || undefined });
      continue;
    }
    let question: Question = { id: marker.id, num: marker.num, section: '', type: 'single', options: 4, answer: [], ...crop };
    const entry = repeat ? undefined : key.get(marker.num);
    if (entry) question = { ...applyAnswer(question, entry.answer, digits), unsure: !entry.sure || repeat };
    questions.push(question);
  }
  return { questions, labels: digits ? 'numbers' : 'letters' };
}
