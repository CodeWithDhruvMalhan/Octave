/**
 * Lossless PDF operations (text stays selectable). Pure functions over bytes,
 * so they are testable outside the browser.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from 'pdf-lib';
import { PAPERS, fit, mm } from './layout';

export async function loadPdf(bytes: ArrayBuffer | Uint8Array, name = 'This PDF'): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(message)) {
      throw new Error(`${name} is protected, so it can't be edited directly. Run it through Clean notes with the "Original" preset first, or remove the protection.`);
    }
    throw new Error(`${name} could not be read. The file may be damaged or not a PDF.`);
  }
}

export interface PagePick {
  /** index into the sources array */
  source: number;
  page: number;
  /** extra clockwise rotation in degrees */
  rotate?: number;
}

export const normalAngle = (a: number) => ((Math.round(a / 90) * 90) % 360 + 360) % 360;

/** Builds a new PDF from pages picked out of one or more documents. */
export async function assemble(sources: PDFDocument[], picks: PagePick[]): Promise<Uint8Array> {
  if (!picks.length) throw new Error('Select at least one page.');
  const out = await PDFDocument.create();
  // copy all pages of a source in one call so shared fonts and images are stored once
  const copied: PDFPage[] = new Array(picks.length);
  for (let s = 0; s < sources.length; s++) {
    const wanted = picks.map((p, i) => ({ p, i })).filter((x) => x.p.source === s);
    if (!wanted.length) continue;
    const pages = await out.copyPages(sources[s]!, wanted.map((x) => x.p.page));
    pages.forEach((page, k) => (copied[wanted[k]!.i] = page));
  }
  picks.forEach((pick, i) => {
    const page = out.addPage(copied[i]!);
    if (pick.rotate) page.setRotation(degrees(normalAngle(page.getRotation().angle + pick.rotate)));
  });
  return out.save();
}

export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Converts margins as seen on screen into margins of the unrotated page. */
export function unrotateMargins(m: Margins, angle: number): Margins {
  switch (normalAngle(angle)) {
    case 90:
      return { left: m.top, top: m.right, right: m.bottom, bottom: m.left };
    case 180:
      return { top: m.bottom, bottom: m.top, left: m.right, right: m.left };
    case 270:
      return { right: m.top, bottom: m.right, left: m.bottom, top: m.left };
    default:
      return { ...m };
  }
}

/** Crops by fractions (0..1) of the visible page. Hidden content is not erased. */
export async function crop(doc: PDFDocument, margins: Margins, pages: number[]): Promise<Uint8Array> {
  if (margins.left + margins.right >= 0.95 || margins.top + margins.bottom >= 0.95) {
    throw new Error('The crop area is too small. Reduce the margins.');
  }
  for (const i of pages) {
    const page = doc.getPage(i);
    const box = page.getCropBox();
    const m = unrotateMargins(margins, page.getRotation().angle);
    page.setCropBox(
      box.x + m.left * box.width,
      box.y + m.bottom * box.height,
      box.width * (1 - m.left - m.right),
      box.height * (1 - m.top - m.bottom),
    );
  }
  return doc.save();
}

/** Maps a point measured on the visible page to unrotated page coordinates. */
export function displayToPage(angle: number, w: number, h: number, dx: number, dy: number): { x: number; y: number } {
  switch (normalAngle(angle)) {
    case 90:
      return { x: w - dy, y: dx };
    case 180:
      return { x: w - dx, y: h - dy };
    case 270:
      return { x: dy, y: h - dx };
    default:
      return { x: dx, y: dy };
  }
}

export interface NumberingOptions {
  /** supports {n} and {total} */
  format: string;
  vertical: 'top' | 'bottom';
  horizontal: 'left' | 'center' | 'right';
  startAt: number;
  /** pages at the beginning that get no number */
  skip: number;
  size: number;
  marginMm: number;
}

export const formatNumber = (format: string, n: number, total: number) =>
  format.replaceAll('{n}', String(n)).replaceAll('{total}', String(total));

export async function addPageNumbers(doc: PDFDocument, o: NumberingOptions): Promise<Uint8Array> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  try {
    font.encodeText(o.format);
  } catch {
    throw new Error('Page number text supports English letters, digits and common symbols only.');
  }
  const pages = doc.getPages();
  if (o.skip >= pages.length) throw new Error('All pages are skipped. Lower the number of pages to skip.');
  const total = o.startAt + pages.length - o.skip - 1;
  pages.forEach((page, index) => {
    if (index < o.skip) return;
    const text = formatNumber(o.format, o.startAt + index - o.skip, total);
    const box = page.getCropBox();
    const angle = normalAngle(page.getRotation().angle);
    const sideways = angle === 90 || angle === 270;
    const viewW = sideways ? box.height : box.width;
    const viewH = sideways ? box.width : box.height;
    const width = font.widthOfTextAtSize(text, o.size);
    const margin = mm(o.marginMm);
    const dx = o.horizontal === 'left' ? margin : o.horizontal === 'right' ? viewW - margin - width : (viewW - width) / 2;
    const dy = o.vertical === 'bottom' ? margin : viewH - margin - o.size * 0.75;
    const p = displayToPage(angle, box.width, box.height, dx, dy);
    // white backing keeps the number readable on dark slides
    const b = displayToPage(angle, box.width, box.height, dx - 3, dy - 3);
    page.drawRectangle({ x: box.x + b.x, y: box.y + b.y, width: width + 6, height: o.size + 4, color: rgb(1, 1, 1), opacity: 0.85, rotate: degrees(angle) });
    page.drawText(text, { x: box.x + p.x, y: box.y + p.y, size: o.size, font, color: rgb(0.1, 0.1, 0.12), rotate: degrees(angle) });
  });
  return doc.save();
}

export interface ImagePageOptions {
  paper: 'fit' | 'a4' | 'letter';
  orientation: 'auto' | 'portrait' | 'landscape';
  marginMm: number;
}

export interface EncodedImage {
  bytes: ArrayBuffer | Uint8Array;
  type: 'jpg' | 'png';
}

export async function imagesToPdf(images: EncodedImage[], o: ImagePageOptions): Promise<Uint8Array> {
  if (!images.length) throw new Error('Add at least one image.');
  const doc = await PDFDocument.create();
  const margin = mm(o.marginMm);
  for (const source of images) {
    const img = source.type === 'png' ? await doc.embedPng(source.bytes) : await doc.embedJpg(source.bytes);
    // images are treated as 96 dpi
    const iw = img.width * 0.75;
    const ih = img.height * 0.75;
    let pw = iw + margin * 2;
    let ph = ih + margin * 2;
    if (o.paper !== 'fit') {
      const paper = PAPERS[o.paper];
      const landscape = o.orientation === 'landscape' || (o.orientation === 'auto' && iw > ih);
      pw = landscape ? paper.h : paper.w;
      ph = landscape ? paper.w : paper.h;
    }
    const page = doc.addPage([pw, ph]);
    const b = fit({ x: margin, y: margin, w: pw - margin * 2, h: ph - margin * 2 }, iw, ih);
    page.drawImage(img, { x: b.x, y: b.y, width: b.w, height: b.h });
  }
  return doc.save();
}
