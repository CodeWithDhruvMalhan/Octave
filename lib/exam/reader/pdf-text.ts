/** Pulls the text layer of a PDF page out as lines of text with positions (see structure.ts). */
import type { TLine } from './structure';

/** One piece of text as pdf.js reports it, already in page pixels. `y` is the top of the text. */
export interface TextItem {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Joins pieces that sit on the same line and touch each other into one run, so "(A)" and "12 m" that pdf.js
 * reports separately become "(A) 12 m". Far apart pieces (columns, option columns) stay separate runs.
 */
export function groupItems(items: TextItem[]): TLine[] {
  const sorted = items.filter((i) => i.text.trim() || i.w > 0).sort((a, b) => Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.4 ? a.x - b.x : a.y - b.y);
  const out: TLine[] = [];
  let cur: TLine | null = null;
  for (const it of sorted) {
    if (cur && Math.abs(cur.y - it.y) < Math.max(cur.h, it.h) * 0.4 && it.x >= cur.x + cur.w - it.h * 0.5 && it.x - (cur.x + cur.w) < it.h * 1.2) {
      const gap = it.x - (cur.x + cur.w);
      const space = gap > it.h * 0.15 && !cur.text.endsWith(' ') && !it.text.startsWith(' ');
      cur.text += (space ? ' ' : '') + it.text;
      cur.w = it.x + it.w - cur.x;
      cur.h = Math.max(cur.h, it.h);
      continue;
    }
    if (cur && cur.text.trim()) out.push(cur);
    cur = { text: it.text, x: it.x, y: it.y, w: it.w, h: it.h };
  }
  if (cur && cur.text.trim()) out.push(cur);
  return out.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }));
}

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
}

/** What the part of pdf.js used here looks like. */
export interface PdfPageLike {
  getViewport(o: { scale: number }): { width: number; height: number; convertToViewportPoint(x: number, y: number): number[] };
  getTextContent(): Promise<{ items: unknown[] }>;
}

/** Text lines of a page, scaled so the page's longer side is `longSide` pixels (the same size as the rendered page). */
export async function pageText(page: PdfPageLike, longSide: number): Promise<{ w: number; h: number; lines: TLine[] }> {
  const base = page.getViewport({ scale: 1 });
  const scale = longSide / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale });
  const content = await page.getTextContent();
  const items: TextItem[] = [];
  for (const raw of content.items) {
    const it = raw as Partial<PdfTextItem>;
    if (typeof it.str !== 'string' || !Array.isArray(it.transform)) continue;
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = it.transform;
    const size = Math.hypot(c, d) * scale;
    // sideways or upside-down text (stamps, margin notes) is not part of the questions
    if (!size || Math.abs(b) > Math.abs(a) * 0.2 || a < 0) continue;
    const [x = 0, y = 0] = viewport.convertToViewportPoint(e, f);
    items.push({ text: it.str, x, y: y - size * 0.8, w: (it.width ?? 0) * scale, h: size });
  }
  return { w: viewport.width, h: viewport.height, lines: groupItems(items) };
}
