/** Draws sheet marks on a preview canvas or into a PDF page. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { canvasToBytes } from './files';
import type { Mark } from './marks';
import { newCanvas } from './source';

/** `k` is canvas pixels per point and `height` the sheet height in points. */
export function paintMarks(ctx: CanvasRenderingContext2D, marks: Mark[], k: number, height: number) {
  const color = (g: number) => `rgb(${g * 255} ${g * 255} ${g * 255})`;
  const y = (v: number) => (height - v) * k;
  for (const m of marks) {
    if (m.kind === 'line') {
      ctx.strokeStyle = color(m.gray);
      ctx.lineWidth = Math.max(0.6, m.width * k);
      ctx.beginPath();
      ctx.moveTo(m.x1 * k, y(m.y1));
      ctx.lineTo(m.x2 * k, y(m.y2));
      ctx.stroke();
    } else if (m.kind === 'dot') {
      ctx.fillStyle = color(m.gray);
      ctx.beginPath();
      ctx.arc(m.x * k, y(m.y), Math.max(0.6, m.r * k), 0, Math.PI * 2);
      ctx.fill();
    } else if (m.kind === 'rect') {
      ctx.beginPath();
      ctx.roundRect(m.box.x * k, y(m.box.y + m.box.h), m.box.w * k, m.box.h * k, m.radius * k);
      if (m.fill !== undefined) {
        ctx.fillStyle = color(m.fill);
        ctx.fill();
      }
      if (m.stroke !== undefined) {
        ctx.strokeStyle = color(m.stroke);
        ctx.lineWidth = Math.max(0.6, m.width * k);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = color(m.gray);
      ctx.font = `${m.bold ? 700 : 400} ${m.size * k}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = m.align;
      ctx.fillText(m.text, m.x * k, y(m.y));
    }
  }
}

/** A rounded rectangle path in SVG form, starting at the top left corner. */
function roundedPath(w: number, h: number, r: number) {
  const c = Math.min(r, w / 2, h / 2);
  return `M ${c} 0 H ${w - c} Q ${w} 0 ${w} ${c} V ${h - c} Q ${w} ${h} ${w - c} ${h} H ${c} Q 0 ${h} 0 ${h - c} V ${c} Q 0 0 ${c} 0 Z`;
}

export async function markFonts(doc: PDFDocument) {
  return { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
}

const canWrite = (font: PDFFont, text: string) => {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
};

export async function drawMarks(doc: PDFDocument, page: PDFPage, marks: Mark[], fonts: Awaited<ReturnType<typeof markFonts>>) {
  const color = (g: number) => rgb(g, g, g);
  for (const m of marks) {
    if (m.kind === 'line') {
      page.drawLine({ start: { x: m.x1, y: m.y1 }, end: { x: m.x2, y: m.y2 }, color: color(m.gray), thickness: m.width });
    } else if (m.kind === 'dot') {
      page.drawCircle({ x: m.x, y: m.y, size: m.r, color: color(m.gray) });
    } else if (m.kind === 'rect') {
      const style = {
        color: m.fill === undefined ? undefined : color(m.fill),
        borderColor: m.stroke === undefined ? undefined : color(m.stroke),
        borderWidth: m.stroke === undefined ? 0 : m.width,
      };
      if (m.radius > 0) page.drawSvgPath(roundedPath(m.box.w, m.box.h, m.radius), { x: m.box.x, y: m.box.y + m.box.h, ...style });
      else page.drawRectangle({ x: m.box.x, y: m.box.y, width: m.box.w, height: m.box.h, ...style });
    } else {
      const font = m.bold ? fonts.bold : fonts.regular;
      const shift = (w: number) => (m.align === 'left' ? 0 : m.align === 'center' ? w / 2 : w);
      if (canWrite(font, m.text)) {
        const x = m.x - shift(font.widthOfTextAtSize(m.text, m.size));
        page.drawText(m.text, { x, y: m.y, size: m.size, font, color: color(m.gray) });
      } else {
        // letters outside the built-in PDF font (Hindi and others) are drawn as a picture
        const k = 4;
        const canvas = newCanvas(1, 1);
        const style = `${m.bold ? 700 : 400} ${m.size * k}px sans-serif`;
        let ctx = canvas.getContext('2d')!;
        ctx.font = style;
        canvas.width = Math.ceil(ctx.measureText(m.text).width) + 2;
        canvas.height = Math.ceil(m.size * k * 1.5);
        ctx = canvas.getContext('2d')!;
        ctx.font = style;
        ctx.fillStyle = `rgb(${m.gray * 255} ${m.gray * 255} ${m.gray * 255})`;
        ctx.fillText(m.text, 0, m.size * k * 1.1);
        const image = await doc.embedPng(await canvasToBytes(canvas, 'image/png'));
        const w = canvas.width / k;
        page.drawImage(image, { x: m.x - shift(w), y: m.y - (canvas.height / k - m.size * 1.1), width: w, height: canvas.height / k });
      }
    }
  }
}
