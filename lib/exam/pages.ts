/** Opens an uploaded PDF or photo and draws its pages on canvases. */
import { isImage, isPdf, newCanvas } from "./files";
import { pageText } from "./reader/pdf-text";
import type { TLine } from "./reader/structure";

export interface PaperFile {
  pageCount: number;
  /** Draws a page so that its longer side is about `longSide` pixels. */
  render(page: number, longSide: number): Promise<HTMLCanvasElement>;
  /** The text layer of a page at the same scale as `render`, or null for pictures and scans without text. */
  text?(page: number, longSide: number): Promise<{ w: number; h: number; lines: TLine[] } | null>;
  destroy(): void;
}

async function openPdf(file: File): Promise<PaperFile> {
  const { GlobalWorkerOptions, getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!GlobalWorkerOptions.workerSrc) {
    GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let document: Awaited<typeof task.promise>;
  try {
    document = await task.promise;
  } catch (error) {
    void task.destroy();
    if (error instanceof Error && error.name === "PasswordException") {
      throw new Error(`${file.name} needs a password. Remove the password, then add it again.`);
    }
    throw new Error(`${file.name} could not be opened. The file may be damaged or not a PDF.`);
  }
  return {
    pageCount: document.numPages,
    async render(index, longSide) {
      const page = await document.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: longSide / Math.max(base.width, base.height) });
      const canvas = newCanvas(viewport.width, viewport.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("This browser cannot draw PDF pages.");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      // the "print" intent keeps long papers rendering when the tab is in the background
      await page.render({ canvasContext: context, viewport, intent: "print" }).promise;
      page.cleanup();
      return canvas;
    },
    async text(index, longSide) {
      const page = await document.getPage(index + 1);
      const result = await pageText(page, longSide);
      page.cleanup();
      return result;
    },
    destroy: () => void task.destroy(),
  };
}

async function openImage(file: File): Promise<PaperFile> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`${file.name} is not a picture this browser can read. Try JPG, PNG or WebP.`);
  }
  return {
    pageCount: 1,
    async render(_page, longSide) {
      // photos are shrunk to size but never enlarged
      const scale = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height));
      const canvas = newCanvas(bitmap.width * scale, bitmap.height * scale);
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas;
    },
    destroy: () => bitmap.close(),
  };
}

export async function openPaperFile(file: File): Promise<PaperFile> {
  if (isPdf(file)) return openPdf(file);
  if (isImage(file)) return openImage(file);
  throw new Error(`${file.name} is not a PDF or picture.`);
}
