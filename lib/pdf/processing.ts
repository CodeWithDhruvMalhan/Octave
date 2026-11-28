import {
  degrees,
  PDFDocument,
  rgb,
  StandardFonts,
} from "pdf-lib";
import {
  GlobalWorkerOptions,
  getDocument,
} from "pdfjs-dist/legacy/build/pdf.mjs";

export type ProgressCallback = (completed: number, total: number) => void;
export type RasterMode = "original" | "invert" | "grayscale" | "black-white";

const A4_PORTRAIT = { width: 595.28, height: 841.89 };
const POINTS_PER_MM = 72 / 25.4;

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

function pdfBlob(bytes: Uint8Array): Blob {
  return new Blob([asArrayBuffer(bytes)], { type: "application/pdf" });
}

export async function validateGeneratedPdf(blob: Blob): Promise<number> {
  let document: PDFDocument;
  try {
    document = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  } catch {
    throw new Error("The generated PDF could not be reopened for validation.");
  }
  const count = document.getPageCount();
  if (count < 1) throw new Error("The generated PDF contains no pages.");
  return count;
}

export async function validateGeneratedZip(blob: Blob): Promise<number> {
  const { default: JSZip } = await import("jszip");
  let archive: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try {
    archive = await JSZip.loadAsync(await blob.arrayBuffer());
  } catch {
    throw new Error("The generated ZIP file could not be reopened for validation.");
  }
  const entries = Object.values(archive.files).filter((entry) => !entry.dir);
  if (!entries.length) throw new Error("The generated ZIP file contains no output files.");
  return entries.length;
}

function assertPdfSignature(bytes: Uint8Array, filename: string): void {
  const header = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (!header.includes("%PDF-")) {
    throw new Error(`${filename} is not a valid PDF file.`);
  }
}

async function loadPdf(file: File): Promise<PDFDocument> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertPdfSignature(bytes, file.name);
  try {
    return await PDFDocument.load(bytes);
  } catch {
    throw new Error(
      `${file.name} could not be opened. It may be damaged or password-protected.`,
    );
  }
}

export async function inspectPdf(file: File): Promise<number> {
  return (await loadPdf(file)).getPageCount();
}

export async function mergePdfs(files: File[]): Promise<Blob> {
  if (files.length < 2) throw new Error("Choose at least two PDF files to merge.");
  const output = await PDFDocument.create();
  for (const file of files) {
    const source = await loadPdf(file);
    const pages = await output.copyPages(source, source.getPageIndices());
    pages.forEach((page) => output.addPage(page));
  }
  return pdfBlob(await output.save({ useObjectStreams: true }));
}

export function parsePageSelection(value: string, pageCount: number): number[] {
  const selection = value.trim();
  if (!selection) throw new Error("Enter at least one page or range.");

  const pages = new Set<number>();
  for (const part of selection.split(",")) {
    const token = part.trim();
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    const single = /^(\d+)$/.exec(token);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end < start || end > pageCount) {
        throw new Error(`Page range "${token}" is outside this ${pageCount}-page PDF.`);
      }
      for (let page = start; page <= end; page += 1) pages.add(page - 1);
    } else if (single) {
      const page = Number(single[1]);
      if (page < 1 || page > pageCount) {
        throw new Error(`Page ${page} is outside this ${pageCount}-page PDF.`);
      }
      pages.add(page - 1);
    } else {
      throw new Error(`"${token}" is not a valid page number or range.`);
    }
  }
  return [...pages].sort((a, b) => a - b);
}

export async function extractPdfPages(
  file: File,
  pageIndices: number[],
): Promise<Blob> {
  if (!pageIndices.length) throw new Error("Select at least one page.");
  const source = await loadPdf(file);
  const output = await PDFDocument.create();
  const pages = await output.copyPages(source, pageIndices);
  pages.forEach((page) => output.addPage(page));
  return pdfBlob(await output.save({ useObjectStreams: true }));
}

export async function splitPdfIntoZip(
  file: File,
  onProgress?: ProgressCallback,
): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const source = await loadPdf(file);
  const zip = new JSZip();
  const count = source.getPageCount();
  const baseName = file.name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "_");
  for (let index = 0; index < count; index += 1) {
    const output = await PDFDocument.create();
    const [page] = await output.copyPages(source, [index]);
    output.addPage(page);
    zip.file(
      `${baseName}-page-${index + 1}.pdf`,
      await output.save({ useObjectStreams: true }),
    );
    onProgress?.(index + 1, count);
  }
  return zip.generateAsync({ type: "blob" });
}

export async function splitPdfEveryNPages(
  file: File,
  pagesPerFile: number,
  onProgress?: ProgressCallback,
): Promise<Blob> {
  if (!Number.isInteger(pagesPerFile) || pagesPerFile < 1) {
    throw new Error("Pages per file must be a positive whole number.");
  }
  const { default: JSZip } = await import("jszip");
  const source = await loadPdf(file);
  const zip = new JSZip();
  const count = source.getPageCount();
  const baseName = file.name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "_");
  const groupCount = Math.ceil(count / pagesPerFile);
  for (let group = 0; group < groupCount; group += 1) {
    const start = group * pagesPerFile;
    const indices = Array.from({ length: Math.min(pagesPerFile, count - start) }, (_, index) => start + index);
    const output = await PDFDocument.create();
    const pages = await output.copyPages(source, indices);
    pages.forEach((page) => output.addPage(page));
    zip.file(
      `${baseName}-part-${group + 1}.pdf`,
      await output.save({ useObjectStreams: true }),
    );
    onProgress?.(group + 1, groupCount);
  }
  return zip.generateAsync({ type: "blob" });
}

export async function organizePdf(
  file: File,
  orderedPages: number[],
  rotations: Record<number, number>,
): Promise<Blob> {
  if (!orderedPages.length) throw new Error("Keep at least one page in the PDF.");
  const source = await loadPdf(file);
  const output = await PDFDocument.create();
  const pageCount = source.getPageCount();
  for (const pageIndex of orderedPages) {
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
      throw new Error("The page order contains an invalid page.");
    }
    const [page] = await output.copyPages(source, [pageIndex]);
    const rotation = (((rotations[pageIndex] ?? 0) % 360) + 360) % 360;
    const originalRotation = page.getRotation().angle;
    page.setRotation(degrees((originalRotation + rotation) % 360));
    output.addPage(page);
  }
  return pdfBlob(await output.save({ useObjectStreams: true }));
}

export type PageNumberOptions = {
  startAt: number;
  position: "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
  format: "number" | "page" | "fraction" | "roman-lower" | "roman-upper";
  prefix?: string;
  suffix?: string;
};

function romanNumber(value: number): string {
  const numerals: Array<[number, string]> = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let remainder = value;
  let result = "";
  for (const [amount, numeral] of numerals) {
    while (remainder >= amount) {
      result += numeral;
      remainder -= amount;
    }
  }
  return result;
}

export async function addPageNumbers(
  file: File,
  options: PageNumberOptions,
): Promise<Blob> {
  if (!Number.isInteger(options.startAt) || options.startAt < 0) {
    throw new Error("The starting page number must be a non-negative whole number.");
  }
  const document = await loadPdf(file);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const pages = document.getPages();
  const fontSize = 10;

  pages.forEach((page, index) => {
    const { width, height } = page.getSize();
    const number = options.startAt + index;
    if (
      (options.format === "roman-lower" || options.format === "roman-upper") &&
      (number < 1 || number > 3999)
    ) {
      throw new Error("Roman numeral numbering supports values from 1 to 3,999.");
    }
    const roman = options.format === "roman-lower" || options.format === "roman-upper"
      ? romanNumber(number)
      : "";
    const core =
      options.format === "page"
        ? `Page ${number}`
        : options.format === "fraction"
          ? `${number} / ${pages.length + options.startAt - 1}`
          : options.format === "roman-lower"
            ? roman.toLowerCase()
            : options.format === "roman-upper"
              ? roman
              : String(number);
    const text = `${options.prefix ?? ""}${core}${options.suffix ?? ""}`;
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const isTop = options.position.startsWith("top");
    const side = options.position.split("-")[1];
    const x =
      side === "left" ? 28 : side === "right" ? width - textWidth - 28 : (width - textWidth) / 2;
    const y = isTop ? height - 28 - fontSize : 24;
    page.drawText(text, {
      x,
      y,
      size: fontSize,
      font,
      color: rgb(0.25, 0.29, 0.36),
    });
  });
  return pdfBlob(await document.save({ useObjectStreams: true }));
}

export async function cropPdf(
  file: File,
  marginsMm: { top: number; right: number; bottom: number; left: number },
  pageIndices?: number[],
): Promise<Blob> {
  const document = await loadPdf(file);
  const indices = pageIndices ?? document.getPageIndices();
  if (!indices.length) throw new Error("Select at least one page to crop.");
  const uniqueIndices = new Set(indices);
  if ([...uniqueIndices].some((index) => !Number.isInteger(index) || index < 0 || index >= document.getPageCount())) {
    throw new Error("The crop selection contains an invalid page.");
  }
  const points = {
    top: marginsMm.top * POINTS_PER_MM,
    right: marginsMm.right * POINTS_PER_MM,
    bottom: marginsMm.bottom * POINTS_PER_MM,
    left: marginsMm.left * POINTS_PER_MM,
  };
  for (const index of uniqueIndices) {
    const page = document.getPage(index);
    const box = page.getCropBox();
    const width = box.width - points.left - points.right;
    const height = box.height - points.top - points.bottom;
    if (width < 36 || height < 36) {
      throw new Error("These margins would leave a page too small. Reduce the crop values.");
    }
    page.setCropBox(box.x + points.left, box.y + points.bottom, width, height);
  }
  return pdfBlob(await document.save({ useObjectStreams: true }));
}

async function imageBytes(file: File): Promise<{ bytes: Uint8Array; type: "png" | "jpg" }> {
  if (file.type === "image/png") {
    return { bytes: new Uint8Array(await file.arrayBuffer()), type: "png" };
  }
  if (file.type === "image/jpeg" || file.type === "image/jpg") {
    return { bytes: new Uint8Array(await file.arrayBuffer()), type: "jpg" };
  }
  if (file.type !== "image/webp") {
    throw new Error(`${file.name}: use a JPG, PNG, or WebP image.`);
  }
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not decode this image.");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error(`Could not convert ${file.name} to PNG.`);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type: "png" };
}

export async function imagesToPdf(files: File[]): Promise<Blob> {
  if (!files.length) throw new Error("Choose at least one image.");
  const output = await PDFDocument.create();
  for (const file of files) {
    const { bytes, type } = await imageBytes(file);
    const image =
      type === "jpg" ? await output.embedJpg(bytes) : await output.embedPng(bytes);
    const page = output.addPage([A4_PORTRAIT.width, A4_PORTRAIT.height]);
    const scale = Math.min(
      (A4_PORTRAIT.width - 56) / image.width,
      (A4_PORTRAIT.height - 56) / image.height,
    );
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawImage(image, {
      x: (A4_PORTRAIT.width - width) / 2,
      y: (A4_PORTRAIT.height - height) / 2,
      width,
      height,
    });
  }
  return pdfBlob(await output.save({ useObjectStreams: true }));
}

type PdfJsDocument = Awaited<ReturnType<typeof getDocument>["promise"]>;

function configurePdfJsWorker(): void {
  if (!GlobalWorkerOptions.workerSrc) {
    GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
  }
}

async function openPdfJs(file: File): Promise<PdfJsDocument> {
  configurePdfJsWorker();
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertPdfSignature(bytes, file.name);
  return getDocument({ data: bytes, isEvalSupported: false }).promise;
}

async function renderPdfPage(
  pdf: PdfJsDocument,
  pageIndex: number,
  scale: number,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const page = await pdf.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  if (canvas.width * canvas.height > 40_000_000) {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
    throw new Error("This page is too large to render safely at that resolution. Try a lower DPI.");
  }
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
    throw new Error("Your browser could not create a PDF preview canvas.");
  }
  try {
    await page.render({ canvasContext: context, viewport }).promise;
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  } finally {
    page.cleanup();
  }
  return { canvas, width: canvas.width, height: canvas.height };
}

export async function renderPdfPageThumbnails(
  file: File,
  pageIndices: number[],
  scale = 0.22,
): Promise<Record<number, string>> {
  const pdf = await openPdfJs(file);
  const thumbnails: Record<number, string> = {};
  try {
    for (const index of pageIndices) {
      if (index < 0 || index >= pdf.numPages) {
        throw new Error(`Page ${index + 1} is not available in ${file.name}.`);
      }
      const { canvas } = await renderPdfPage(pdf, index, scale);
      thumbnails[index] = canvas.toDataURL("image/jpeg", 0.68);
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await pdf.destroy();
  }
  return thumbnails;
}

export async function previewCroppedPage(
  file: File,
  marginsMm: { top: number; right: number; bottom: number; left: number },
  pageIndex: number,
  applyCrop = true,
): Promise<string> {
  const previewFile = applyCrop
    ? new File([await (await cropPdf(file, marginsMm, [pageIndex])).arrayBuffer()], file.name, { type: "application/pdf" })
    : file;
  const thumbnails = await renderPdfPageThumbnails(previewFile, [pageIndex], 0.42);
  return thumbnails[pageIndex];
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("The browser could not encode this page."));
        } else if (blob.type !== type) {
          reject(new Error(`${type} image export is not supported by this browser. Choose another format.`));
        } else {
          resolve(blob);
        }
      },
      type,
      quality,
    );
  });
}

export async function pdfToImages(
  file: File,
  options: { dpi: number; format: "png" | "jpeg" | "webp"; pageSelection?: string },
  onProgress?: ProgressCallback,
): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const pdf = await openPdfJs(file);
  try {
    const indices = options.pageSelection
      ? parsePageSelection(options.pageSelection, pdf.numPages)
      : Array.from({ length: pdf.numPages }, (_, index) => index);
    const mime = options.format === "jpeg" ? "image/jpeg" : `image/${options.format}`;
    const extension = options.format === "jpeg" ? "jpg" : options.format;
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const { canvas } = await renderPdfPage(pdf, index, options.dpi / 72);
      try {
        const blob = await canvasBlob(canvas, mime, options.format === "jpeg" ? 0.92 : undefined);
        zip.file(
          `${file.name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "_")}-page-${index + 1}.${extension}`,
          blob,
        );
        onProgress?.(position + 1, indices.length);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    return zip.generateAsync({ type: "blob" });
  } finally {
    await pdf.destroy();
  }
}

export async function transformPdf(
  file: File,
  mode: RasterMode,
  dpi: number,
  quality = 0.9,
  onProgress?: ProgressCallback,
): Promise<Blob> {
  const output = await PDFDocument.create();
  const pdf = await openPdfJs(file);
  try {
    for (let index = 0; index < pdf.numPages; index += 1) {
      const { canvas, width, height } = await renderPdfPage(pdf, index, dpi / 72);
      try {
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Your browser could not process a rendered page.");
        if (mode !== "original") {
          const image = context.getImageData(0, 0, width, height);
          for (let i = 0; i < image.data.length; i += 4) {
            const r = image.data[i];
            const g = image.data[i + 1];
            const b = image.data[i + 2];
            if (mode === "invert") {
              image.data[i] = 255 - r;
              image.data[i + 1] = 255 - g;
              image.data[i + 2] = 255 - b;
            } else {
              const gray = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
              const value = mode === "black-white" ? (gray >= 180 ? 255 : 0) : gray;
              image.data[i] = value;
              image.data[i + 1] = value;
              image.data[i + 2] = value;
            }
          }
          context.putImageData(image, 0, 0);
        }
        const jpeg = await canvasBlob(canvas, "image/jpeg", quality);
        const embedded = await output.embedJpg(new Uint8Array(await jpeg.arrayBuffer()));
        const outputPage = output.addPage([width * 72 / dpi, height * 72 / dpi]);
        outputPage.drawImage(embedded, { x: 0, y: 0, width: outputPage.getWidth(), height: outputPage.getHeight() });
        onProgress?.(index + 1, pdf.numPages);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    await pdf.destroy();
  }
  return pdfBlob(await output.save({ useObjectStreams: true }));
}

export async function optimizePdf(file: File): Promise<Blob> {
  const document = await loadPdf(file);
  return pdfBlob(await document.save({ useObjectStreams: true }));
}

export type StudyPageSelection = { sourceId: string; pageIndex: number };
export type StudyNotesOptions = {
  slidesPerSheet: 1 | 2 | 4;
  paper: "A4" | "A5" | "Letter";
  orientation: "portrait" | "landscape";
  notesArea: boolean;
  paperStyle: "blank" | "ruled" | "dot";
  preset: "original" | "grayscale" | "black-white" | "invert";
};

function drawNotesArea(
  page: ReturnType<PDFDocument["addPage"]>,
  x: number,
  y: number,
  width: number,
  height: number,
  style: StudyNotesOptions["paperStyle"],
): void {
  const borderColor = rgb(0.78, 0.82, 0.89);
  page.drawRectangle({
    x,
    y,
    width,
    height,
    borderColor,
    borderWidth: 0.6,
  });
  if (style === "blank") return;
  const color = rgb(0.85, 0.88, 0.93);
  const spacing = style === "ruled" ? 18 : 14;
  for (let offset = spacing; offset < height - 4; offset += spacing) {
    if (style === "ruled") {
      page.drawLine({
        start: { x: x + 5, y: y + offset },
        end: { x: x + width - 5, y: y + offset },
        thickness: 0.4,
        color,
      });
    } else {
      for (let dotX = x + 8; dotX < x + width - 4; dotX += spacing) {
        page.drawCircle({ x: dotX, y: y + offset, size: 0.7, color });
      }
    }
  }
}

export async function createStudyNotes(
  sources: { id: string; file: File }[],
  selection: StudyPageSelection[],
  options: StudyNotesOptions,
  onProgress?: ProgressCallback,
): Promise<Blob> {
  if (!sources.length) throw new Error("Add at least one PDF.");
  if (!selection.length) throw new Error("Select at least one slide.");

  const output = await PDFDocument.create();
  const embeddedBySource = new Map<string, Awaited<ReturnType<PDFDocument["embedPdf"]>>>();
  const pageCounts = new Map<string, number>();

  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index];
    let bytes = new Uint8Array(await source.file.arrayBuffer());
    assertPdfSignature(bytes, source.file.name);
    if (options.preset !== "original") {
      const mode = options.preset;
      const transformed = await transformPdf(source.file, mode, 150, 0.9);
      bytes = new Uint8Array(await transformed.arrayBuffer());
    }
    const sourceDocument = await PDFDocument.load(bytes);
    const pageCount = sourceDocument.getPageCount();
    for (const page of sourceDocument.getPages()) {
      if (!page.node.Contents()) {
        page.drawRectangle({ x: 0, y: 0, width: 0.01, height: 0.01, opacity: 0 });
      }
    }
    pageCounts.set(source.id, pageCount);
    const preparedBytes = await sourceDocument.save({ useObjectStreams: true });
    embeddedBySource.set(
      source.id,
      await output.embedPdf(preparedBytes, Array.from({ length: pageCount }, (_, pageIndex) => pageIndex)),
    );
    onProgress?.(index + 1, sources.length);
  }

  for (const item of selection) {
    const count = pageCounts.get(item.sourceId);
    if (count === undefined || item.pageIndex < 0 || item.pageIndex >= count) {
      throw new Error("The selected slide list no longer matches the uploaded documents.");
    }
  }

  const sizes: Record<StudyNotesOptions["paper"], { width: number; height: number }> = {
    A4: { width: 595.28, height: 841.89 },
    A5: { width: 419.53, height: 595.28 },
    Letter: { width: 612, height: 792 },
  };
  const paperSize = sizes[options.paper];
  const sheetWidth = options.orientation === "portrait" ? paperSize.width : paperSize.height;
  const sheetHeight = options.orientation === "portrait" ? paperSize.height : paperSize.width;
  const margin = 24;
  const gap = 14;
  const notesHeight = options.notesArea ? Math.max(90, sheetHeight * 0.22) : 0;
  const contentWidth = sheetWidth - margin * 2;
  const contentHeight = sheetHeight - margin * 2 - notesHeight - (options.notesArea ? 14 : 0);
  const columns = options.slidesPerSheet === 4 ? 2 : options.slidesPerSheet === 2 && options.orientation === "landscape" ? 2 : 1;
  const rows = Math.ceil(options.slidesPerSheet / columns);
  const cellWidth = (contentWidth - gap * (columns - 1)) / columns;
  const cellHeight = (contentHeight - gap * (rows - 1)) / rows;

  for (let sheetStart = 0; sheetStart < selection.length; sheetStart += options.slidesPerSheet) {
    const sheet = output.addPage([sheetWidth, sheetHeight]);
    if (options.notesArea) {
      drawNotesArea(sheet, margin, margin, contentWidth, notesHeight, options.paperStyle);
    }
    const sheetSlides = selection.slice(sheetStart, sheetStart + options.slidesPerSheet);
    for (let index = 0; index < sheetSlides.length; index += 1) {
      const selected = sheetSlides[index];
      const embedded = embeddedBySource.get(selected.sourceId)?.[selected.pageIndex];
      if (!embedded) throw new Error("A selected slide could not be embedded in the output.");
      const column = index % columns;
      const row = Math.floor(index / columns);
      const scale = Math.min(cellWidth / embedded.width, cellHeight / embedded.height);
      const width = embedded.width * scale;
      const height = embedded.height * scale;
      const x = margin + column * (cellWidth + gap) + (cellWidth - width) / 2;
      const y = sheetHeight - margin - (row + 1) * cellHeight - row * gap + (cellHeight - height) / 2;
      sheet.drawPage(embedded, { x, y, width, height });
    }
  }

  const bytes = await output.save({ useObjectStreams: true });
  const verified = await PDFDocument.load(bytes);
  const expectedSheets = Math.ceil(selection.length / options.slidesPerSheet);
  if (verified.getPageCount() !== expectedSheets) {
    throw new Error(`Output validation failed: expected ${expectedSheets} sheets, got ${verified.getPageCount()}.`);
  }
  return pdfBlob(bytes);
}
