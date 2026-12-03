/** Turns selected pages plus filter and layout settings into a finished PDF. */
import { PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, degrees, grayscale, type PDFEmbeddedPage, type PDFFont, type PDFPage } from 'pdf-lib';
import { filterCanvas } from './filter-client';
import { isNeutral, type FilterSettings } from './filters';
import { canvasToBytes } from './files';
import { chunk, fit, keepsOwnSize, overlayMarks, paperMarks, planSheet, roundedRectPath, type Box, type LayoutSettings, type Mark } from './layout';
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

export const MIN_DPI = 100;
export const MAX_DPI = 300;
export const DEFAULT_DPI = 200;

/** A quality for any resolution between the fastest and the sharpest setting. */
export function qualityFor(dpi: number): Quality {
  const d = Math.min(MAX_DPI, Math.max(MIN_DPI, Math.round(dpi)));
  return {
    id: 'standard',
    name: d <= 130 ? 'Fastest' : d >= 260 ? 'High quality' : 'Balanced',
    dpi: d,
    jpeg: Math.round((0.7 + ((d - MIN_DPI) / (MAX_DPI - MIN_DPI)) * 0.22) * 100) / 100,
  };
}

/** Draws marks (lines, dots, boxes, text) onto a PDF page. */
function drawMarks(page: PDFPage, marks: Mark[], font: PDFFont | null) {
  for (const m of marks) {
    const color = grayscale(m.gray);
    if (m.kind === 'line') {
      page.drawLine({ start: { x: m.x1, y: m.y1 }, end: { x: m.x2, y: m.y2 }, thickness: m.width, color });
    } else if (m.kind === 'dot') {
      page.drawCircle({ x: m.x, y: m.y, size: m.r, color });
    } else if (m.kind === 'rect') {
      if (m.radius > 0) page.drawSvgPath(roundedRectPath(m.w, m.h, m.radius), { x: m.x, y: m.y + m.h, borderColor: color, borderWidth: m.width });
      else page.drawRectangle({ x: m.x, y: m.y, width: m.w, height: m.h, borderColor: color, borderWidth: m.width });
    } else if (font) {
      const width = font.widthOfTextAtSize(m.text, m.size);
      const x = m.align === 'left' ? m.x : m.align === 'right' ? m.x - width : m.x - width / 2;
      if (m.backdrop) page.drawRectangle({ x: x - 2, y: m.y - 2, width: width + 4, height: m.size + 3, color: grayscale(1) });
      page.drawText(m.text, { x, y: m.y, size: m.size, font, color });
    }
  }
}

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
  const wantsText = o.layout.slideNumber !== 'none' || o.layout.pageNumber !== 'none' || (o.layout.notes !== 'off' && o.layout.notesTitle.trim() !== '');
  const font = wantsText ? await out.embedFont(StandardFonts.Helvetica) : null;
  const neutral = isNeutral(o.filters);
  const vectorDocs = new Map<string, PDFDocument | null>();
  const sheets = chunk(pages, o.layout.perSheet);
  const sample = await pages[0]!.source.size(pages[0]!.page);
  // writing guides are drawn once and reused on every sheet of the same size
  const guides = new Map<string, PDFEmbeddedPage | null>();
  let done = 0;

  for (let s = 0; s < sheets.length; s++) {
    const group = sheets[s]!;
    // when keeping original paper size, every sheet follows its own page
    const own = keepsOwnSize(o.layout);
    const plan = planSheet(o.layout, own ? await group[0]!.source.size(group[0]!.page) : sample);
    const sheet = out.addPage([plan.width, plan.height]);

    if (o.layout.paperStyle !== 'blank') {
      const key = `${plan.width}x${plan.height}`;
      if (!guides.has(key)) {
        const marks = paperMarks(o.layout.paperStyle, plan.width, plan.height, plan.margin);
        const template = await PDFDocument.create();
        drawMarks(template.addPage([plan.width, plan.height]), marks, null);
        guides.set(key, (await out.embedPdf(template))[0] ?? null);
      }
      const embedded = guides.get(key);
      if (embedded) sheet.drawPage(embedded, { x: 0, y: 0 });
    }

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
      o.onProgress?.(++done, pages.length);
    }
    drawMarks(sheet, overlayMarks(o.layout, plan, { sheet: s, sheets: sheets.length, count: group.length }, pages.length), font);
  }
  throwIfAborted(o.signal);
  return out.save();
}
