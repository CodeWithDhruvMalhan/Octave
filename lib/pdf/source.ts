/**
 * One interface over PDFs and images, rendered to canvases with pdf.js.
 * Future features (such as reading questions from a PDF) can use `textOf`.
 */
import { baseName, isImage, isPdf } from './files';

export interface PageSize {
  w: number;
  h: number;
}

export interface Source {
  id: string;
  name: string;
  file: File;
  kind: 'pdf' | 'image';
  pageCount: number;
  size(page: number): Promise<PageSize>;
  /** Renders at `scale` pixels per PDF point on a white background. */
  render(page: number, scale: number, forExport?: boolean): Promise<HTMLCanvasElement>;
  textOf(page: number): Promise<string>;
  destroy(): void;
}

const MAX_PIXELS = 12_000_000;
const MAX_SIDE = 4096;

export function safeScale(size: PageSize, scale: number): number {
  return Math.min(scale, Math.sqrt(MAX_PIXELS / (size.w * size.h)), MAX_SIDE / size.w, MAX_SIDE / size.h);
}

export function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// loaded on demand: pdf.js only works in the browser
async function pdfjs() {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  return lib;
}

// pages are rendered one at a time to keep memory low on phones
let queue: Promise<unknown> = Promise.resolve();
function inQueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

let counter = 0;
const nextId = () => `src${Date.now().toString(36)}${(counter++).toString(36)}`;

async function openPdf(file: File): Promise<Source> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (err) {
    void task.destroy();
    if (err instanceof Error && err.name === 'PasswordException') {
      throw new Error(`${file.name} needs a password. Remove the password, then add it again.`);
    }
    throw new Error(`${file.name} could not be opened. The file may be damaged or not a PDF.`);
  }
  const size = async (page: number) => {
    const p = await doc.getPage(page + 1);
    const v = p.getViewport({ scale: 1 });
    return { w: v.width, h: v.height };
  };
  return {
    id: nextId(),
    name: baseName(file.name),
    file,
    kind: 'pdf',
    pageCount: doc.numPages,
    size,
    render: (page, scale, forExport) =>
      inQueue(async () => {
        const p = await doc.getPage(page + 1);
        const base = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({ scale: safeScale({ w: base.width, h: base.height }, scale) });
        const canvas = newCanvas(viewport.width, viewport.height);
        // "print" intent keeps long exports running when the tab is in the background
        const canvasContext = canvas.getContext('2d', { willReadFrequently: true })!;
        await p.render({ canvasContext, viewport, intent: forExport ? 'print' : 'display', background: '#ffffff' }).promise;
        p.cleanup();
        return canvas;
      }),
    textOf: async (page) => {
      const content = await (await doc.getPage(page + 1)).getTextContent();
      return content.items.map((i) => ('str' in i ? i.str : '')).join(' ');
    },
    destroy: () => void task.destroy(),
  };
}

export async function decodeImage(file: Blob, name: string): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${name} is not an image this browser can read. Try JPG, PNG or WebP.`);
  }
}

async function openImage(file: File): Promise<Source> {
  const bitmap = await decodeImage(file, file.name);
  const size = { w: bitmap.width * 0.75, h: bitmap.height * 0.75 };
  return {
    id: nextId(),
    name: baseName(file.name),
    file,
    kind: 'image',
    pageCount: 1,
    size: async () => size,
    render: async (_page, scale) => {
      // never upscale beyond the original pixels
      const s = Math.min(safeScale(size, scale), 1 / 0.75);
      const canvas = newCanvas(size.w * s, size.h * s);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas;
    },
    textOf: async () => '',
    destroy: () => bitmap.close(),
  };
}

export async function openSource(file: File): Promise<Source> {
  if (isPdf(file)) return openPdf(file);
  if (isImage(file)) return openImage(file);
  throw new Error(`${file.name} is not a PDF or image.`);
}
