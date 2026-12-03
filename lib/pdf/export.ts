/** Turns selected pages plus filter and layout settings into a finished PDF. */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  appendBezierCurve,
  clip,
  closePath,
  concatTransformationMatrix,
  degrees,
  drawObject,
  endPath,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
} from 'pdf-lib';
import type { EncodedImage } from './encode';
import { filterCanvas, workerCount } from './filter-client';
import { isNeutral, type FilterSettings } from './filters';
import { canvasToBytes } from './files';
import { chunk, keepsOwnSize, perSheet, placeSlide, planSheet, type Box, type LayoutSettings, type SheetPlan } from './layout';
import { ROUND, overMarks, underMarks } from './marks';
import { normalAngle } from './ops';
import { drawMarks, markFonts } from './paint';
import type { Source } from './source';

export interface PageRef {
  source: Source;
  page: number;
}

export const DPI = { min: 100, max: 300, step: 25, normal: 200 } as const;

const jpegQuality = (dpi: number) => (dpi <= 125 ? 0.78 : dpi <= 175 ? 0.84 : dpi <= 225 ? 0.89 : 0.93);

export interface ExportOptions {
  filters: FilterSettings;
  layout: LayoutSettings;
  /** sharpness of pages that have to be turned into pictures */
  dpi?: number;
  /** used by Compress: always take the smallest picture, at this JPEG quality */
  small?: { jpeg: number };
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
}

/** True when a page has highlights, pen marks, stamps or form fields. Links don't count. */
function hasVisibleAnnotations(page: PDFPage): boolean {
  const list = page.node.lookup(PDFName.of('Annots'));
  if (!(list instanceof PDFArray)) return false;
  for (let i = 0; i < list.size(); i++) {
    const item = list.lookup(i);
    if (item instanceof PDFDict && item.get(PDFName.of('Subtype')) !== PDFName.of('Link')) return true;
  }
  return false;
}

/** Copies a page as vector content. Returns false when it must be rasterised instead. */
async function drawVector(out: PDFDocument, sheet: PDFPage, doc: PDFDocument, index: number, target: Box): Promise<boolean> {
  const page = doc.getPage(index);
  // annotations are not part of page content, so those pages must be rendered
  if (!page.node.get(PDFName.of('Contents')) || hasVisibleAnnotations(page)) return false;
  const crop = page.getCropBox();
  const angle = normalAngle(page.getRotation().angle);
  const embedded = await out.embedPage(page, {
    left: crop.x,
    bottom: crop.y,
    right: crop.x + crop.width,
    top: crop.y + crop.height,
  });
  const sideways = angle === 90 || angle === 270;
  const scale = target.w / (sideways ? crop.height : crop.width);
  const origin = {
    0: { x: target.x, y: target.y },
    90: { x: target.x, y: target.y + target.h },
    180: { x: target.x + target.w, y: target.y + target.h },
    270: { x: target.x + target.w, y: target.y },
  }[angle as 0 | 90 | 180 | 270];
  sheet.drawPage(embedded, { ...origin, xScale: scale, yScale: scale, rotate: degrees(-angle) });
  return true;
}

/** Writes a packed lossless page picture into the PDF. */
export function drawEncoded(doc: PDFDocument, page: PDFPage, image: EncodedImage, box: Box) {
  const stream = doc.context.stream(image.data, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: image.width,
    Height: image.height,
    ColorSpace: image.channels === 1 ? 'DeviceGray' : 'DeviceRGB',
    BitsPerComponent: image.bits,
    Filter: 'FlateDecode',
    ...(image.bits === 8 ? { DecodeParms: { Predictor: 15, Colors: image.channels, BitsPerComponent: 8, Columns: image.width } } : {}),
  });
  const name = page.node.newXObject('Slide', doc.context.register(stream));
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(box.w, 0, 0, box.h, box.x, box.y), drawObject(name), popGraphicsState());
}

/** Limits drawing to a rounded rectangle until the matching popGraphicsState(). */
function clipRounded(page: PDFPage, { x, y, w, h }: Box, radius: number) {
  const r = Math.min(radius, w / 2, h / 2);
  const k = r * 0.4477; // control point offset for a quarter circle
  const right = x + w;
  const top = y + h;
  page.pushOperators(
    pushGraphicsState(),
    moveTo(x + r, y),
    lineTo(right - r, y),
    appendBezierCurve(right - k, y, right, y + k, right, y + r),
    lineTo(right, top - r),
    appendBezierCurve(right, top - k, right - k, top, right - r, top),
    lineTo(x + r, top),
    appendBezierCurve(x + k, top, x, top - k, x, top - r),
    lineTo(x, y + r),
    appendBezierCurve(x, y + k, x + k, y, x + r, y),
    closePath(),
    clip(),
    endPath(),
  );
}

type Raster = { image: EncodedImage } | { jpeg: ArrayBuffer };

/** Renders one slide, cleans it and picks the sharpest sensible way to store it. */
async function rasterise(ref: PageRef, box: Box, size: { w: number; h: number }, o: ExportOptions): Promise<Raster> {
  throwIfAborted(o.signal);
  const chosen = o.dpi ?? DPI.normal;
  // black and white has hard edges, so it gets extra pixels; the file stays small anyway
  const dpi = o.filters.tone === 'bw' ? Math.min(DPI.max, chosen * 1.5) : chosen;
  const canvas = await ref.source.render(ref.page, ((box.w / size.w) * dpi) / 72, true);
  try {
    throwIfAborted(o.signal);
    let image: EncodedImage | undefined;
    if (!isNeutral(o.filters)) image = (await filterCanvas(canvas, o.filters, true)).image;
    if (image?.bits === 1) return { image };
    // flat slides pack tightly without any loss; photos are far smaller as JPEG
    if (image && !o.small && image.data.length < image.width * image.height * 0.12) return { image };
    const jpeg = await canvasToBytes(canvas, 'image/jpeg', o.small?.jpeg ?? jpegQuality(chosen));
    if (image && image.data.length <= jpeg.byteLength * (o.small ? 1 : 1.4)) return { image };
    return { jpeg };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function exportPdf(pages: PageRef[], o: ExportOptions): Promise<Uint8Array> {
  if (!pages.length) throw new Error('Select at least one page to export.');
  const l = o.layout;
  const count = perSheet(l);
  const out = await PDFDocument.create();
  const fonts = await markFonts(out);
  const neutral = isNeutral(o.filters);
  const vectorDocs = new Map<string, PDFDocument | null>();
  const sheets = chunk(pages, count);
  const sample = await pages[0]!.source.size(pages[0]!.page);
  const own = keepsOwnSize(l);

  /** Where page number `index` goes. When keeping paper size, every sheet follows its own page. */
  const place = async (index: number) => {
    const ref = pages[index]!;
    const size = await ref.source.size(ref.page);
    const plan: SheetPlan = planSheet(l, own ? size : sample);
    return { ref, size, plan, box: placeSlide(l, plan.cells[index % count]!, size) };
  };

  // several pictures are prepared at once, but always written in page order
  const ahead = new Map<number, Promise<Raster>>();
  const prepare = (index: number) => {
    let job = ahead.get(index);
    if (!job) {
      job = place(index).then((p) => rasterise(p.ref, p.box, p.size, o));
      job.catch(() => undefined);
      ahead.set(index, job);
    }
    return job;
  };

  let index = 0;
  for (let s = 0; s < sheets.length; s++) {
    const group = sheets[s]!;
    const plan = (await place(index)).plan;
    const sheet = out.addPage([plan.width, plan.height]);
    await drawMarks(out, sheet, underMarks(l, plan), fonts);
    const placed: Box[] = [];

    for (let i = 0; i < group.length; i++, index++) {
      throwIfAborted(o.signal);
      const { ref, box } = await place(index);
      placed.push(box);
      const round = !own && l.separation === 'rounded';
      if (round) clipRounded(sheet, box, ROUND);

      let drawn = false;
      if (neutral && ref.source.kind === 'pdf') {
        if (!vectorDocs.has(ref.source.id)) {
          const bytes = await ref.source.file.arrayBuffer();
          vectorDocs.set(ref.source.id, await PDFDocument.load(bytes, { updateMetadata: false }).catch(() => null));
        }
        const doc = vectorDocs.get(ref.source.id);
        if (doc) drawn = await drawVector(out, sheet, doc, ref.page, box);
      }
      if (!drawn) {
        if (!neutral) for (let next = index + 1; next < Math.min(pages.length, index + workerCount()); next++) void prepare(next);
        const raster = await prepare(index);
        ahead.delete(index);
        if ('image' in raster) drawEncoded(out, sheet, raster.image, box);
        else sheet.drawImage(await out.embedJpg(raster.jpeg), { x: box.x, y: box.y, width: box.w, height: box.h });
      }
      if (round) sheet.pushOperators(popGraphicsState());
      o.onProgress?.(index + 1, pages.length);
    }
    await drawMarks(out, sheet, overMarks(l, plan, placed, { firstSlide: s * count + 1, slides: pages.length, sheet: s, sheets: sheets.length }), fonts);
  }
  throwIfAborted(o.signal);
  return out.save();
}
