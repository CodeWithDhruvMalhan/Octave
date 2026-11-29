/** Turns selected pages plus filter and layout settings into a finished PDF. */
import { PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, degrees, rgb, type PDFPage } from 'pdf-lib';
import { filterCanvas } from './filter-client';
import { isNeutral, type FilterSettings } from './filters';
import { canvasToBytes } from './files';
import { chunk, fit, planSheet, type Box, type LayoutSettings } from './layout';
import { normalAngle } from './ops';
import type { Source } from './source';

export interface PageRef {
  source: Source;
  page: number;
}

export interface Quality {
  id: 'draft' | 'standard' | 'sharp';
  name: string;
  dpi: number;
  jpeg: number;
}

export const QUALITIES: Quality[] = [
  { id: 'draft', name: 'Small file', dpi: 110, jpeg: 0.7 },
  { id: 'standard', name: 'Standard', dpi: 160, jpeg: 0.82 },
  { id: 'sharp', name: 'Sharp print', dpi: 220, jpeg: 0.9 },
];

export interface ExportOptions {
  filters: FilterSettings;
  layout: LayoutSettings;
  quality: Quality;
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
async function drawVector(
  out: PDFDocument,
  sheet: PDFPage,
  doc: PDFDocument,
  index: number,
  box: Box,
): Promise<boolean> {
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
  const target = fit(box, sideways ? crop.height : crop.width, sideways ? crop.width : crop.height);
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

export async function exportPdf(pages: PageRef[], o: ExportOptions): Promise<Uint8Array> {
  if (!pages.length) throw new Error('Select at least one page to export.');
  const out = await PDFDocument.create();
  const font = o.layout.sheetNumbers ? await out.embedFont(StandardFonts.Helvetica) : null;
  const neutral = isNeutral(o.filters);
  const vectorDocs = new Map<string, PDFDocument | null>();
  const sheets = chunk(pages, o.layout.perSheet);
  const sample = await pages[0]!.source.size(pages[0]!.page);
  let done = 0;

  for (let s = 0; s < sheets.length; s++) {
    const group = sheets[s]!;
    // when keeping original paper size, every sheet follows its own page
    const own = o.layout.perSheet === 1 && o.layout.paper === 'source';
    const plan = planSheet(o.layout, own ? await group[0]!.source.size(group[0]!.page) : sample);
    const sheet = out.addPage([plan.width, plan.height]);

    for (let i = 0; i < group.length; i++) {
      throwIfAborted(o.signal);
      const ref = group[i]!;
      const size = await ref.source.size(ref.page);
      const box = fit(plan.cells[i]!, size.w, size.h);

      let drawn = false;
      if (neutral && ref.source.kind === 'pdf') {
        if (!vectorDocs.has(ref.source.id)) {
          const bytes = await ref.source.file.arrayBuffer();
          vectorDocs.set(ref.source.id, await PDFDocument.load(bytes, { updateMetadata: false }).catch(() => null));
        }
        const doc = vectorDocs.get(ref.source.id);
        if (doc) drawn = await drawVector(out, sheet, doc, ref.page, plan.cells[i]!);
      }
      if (!drawn) {
        const scale = ((box.w / size.w) * o.quality.dpi) / 72;
        const canvas = await ref.source.render(ref.page, scale, true);
        if (!neutral) await filterCanvas(canvas, o.filters);
        const png = o.filters.tone === 'bw';
        const bytes = await canvasToBytes(canvas, png ? 'image/png' : 'image/jpeg', o.quality.jpeg);
        const image = png ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        sheet.drawImage(image, { x: box.x, y: box.y, width: box.w, height: box.h });
        canvas.width = canvas.height = 0;
      }
      if (o.layout.border) {
        sheet.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, borderColor: rgb(0.55, 0.55, 0.55), borderWidth: 0.6 });
      }
      o.onProgress?.(++done, pages.length);
    }
    if (font) {
      const text = `${s + 1} / ${sheets.length}`;
      const x = (plan.width - font.widthOfTextAtSize(text, 9)) / 2;
      sheet.drawText(text, { x, y: 7, size: 9, font, color: rgb(0.25, 0.25, 0.25) });
    }
  }
  throwIfAborted(o.signal);
  return out.save();
}
