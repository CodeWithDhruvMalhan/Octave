/** Analyses one scanned page. Runs in a worker. */
import { binarize, components, flatten, type Gray } from './image';
import { answerRow, numberRow, parsePairs, type Cell, type KeyEntry, type KeySymbol } from './key';
import { findColumns, findLines, textGlyphs, textHeight, union, type Column, type Line } from './layout';
import { readQuestionNumber, type ReadNumber } from './numbers';
import { readSymbols } from './ocr';

export interface TextRow {
  column: number;
  y: number;
  h: number;
  x: number;
  /** distance from the column's left margin, in text heights */
  indent: number;
  /** glyph count and width (in text heights) of the first word: "41." is short, "SECTION-3" is not */
  lead: number;
  leadW: number;
  /** space after the first word in text heights; a question number is followed by a wide gap, a heading is alone */
  gap: number;
}

export interface PageAnalysis {
  w: number;
  h: number;
  textHeight: number;
  columns: Column[];
  /** top and bottom of the area that holds questions */
  top: number;
  bottom: number;
  rows: TextRow[];
  /** full-width banners ("PART-II (CHEMISTRY)") that split the page into separately flowing bands */
  breaks: { top: number; bottom: number }[];
  candidates: (ReadNumber & { column: number; y: number; indent: number })[];
  /** answers read from key-like lines, with the position where the key begins */
  key: KeyEntry[];
  keyStart: { column: number; y: number } | null;
}

function symbolsOf(mask: Uint8Array, w: number, line: Line, gh: number, limit = Infinity) {
  const out: KeySymbol[] = [];
  const cells: Cell[] = [];
  for (const word of line.words) {
    if (out.length >= limit) break;
    const symbols = readSymbols(mask, w, word.glyphs.slice(0, limit - out.length), gh).map((s) => ({ ...s, gap: false }));
    if (!symbols.length) continue;
    symbols[symbols.length - 1]!.gap = true;
    out.push(...symbols);
    cells.push({ x: word.x + word.w / 2, symbols });
  }
  return { symbols: out, cells };
}

/**
 * Full-width dark bars. A bar is many text heights wide and a few high, so thin rules, table borders and
 * text lines do not count. The page frame is fused to the bar, so rows are scanned instead of blobs.
 */
export function findBreaks(mask: Uint8Array, w: number, h: number, gh: number): { top: number; bottom: number }[] {
  const x0 = Math.round(w * 0.12);
  const x1 = Math.round(w * 0.88);
  const out: { top: number; bottom: number }[] = [];
  let start = -1;
  const close = (end: number) => {
    const height = end - start;
    if (start >= 0 && height >= gh * 1.4 && height <= gh * 7) out.push({ top: start, bottom: end });
    start = -1;
  };
  for (let y = 0; y < h; y++) {
    let ink = 0;
    for (let x = x0; x < x1; x++) ink += mask[y * w + x]!;
    if (ink > (x1 - x0) * 0.62) {
      if (start < 0) start = y;
    } else if (start >= 0) close(y);
  }
  if (start >= 0) close(h);
  return out;
}

export function analyzePage(gray: Gray, readKey = true): PageAnalysis {
  const { w, h } = gray;
  const mask = binarize(flatten(gray));
  const blobs = components(mask, w, h);
  const gh = textHeight(blobs, h);
  const glyphs = textGlyphs(blobs, gh, w, h);
  const columns = findColumns(glyphs, blobs, gh, w, h);
  const breaks = findBreaks(mask, w, h, gh);

  const rows: TextRow[] = [];
  const candidates: PageAnalysis['candidates'] = [];
  const key: KeyEntry[] = [];
  let keyStart: PageAnalysis['keyStart'] = null;
  const allLines: Line[] = [];

  columns.forEach((column, c) => {
    const lines = findLines(glyphs, column, gh);
    allLines.push(...lines);
    // the left margin is the left-most position shared by several lines
    // Footers (links, page numbers) are cut in two by the column edge and leave stray starts left of the real
    // margin, so the margin is estimated from body lines only, and from lines that begin with a short word.
    const countGlyphs = (l: Line) => l.words.reduce((n, word) => n + word.glyphs.length, 0);
    const marginOf = (pool: Line[]) => {
      const xs = pool.map((l) => l.x).sort((a, b) => a - b);
      return xs.find((x, i) => xs.filter((o, k) => k >= i && o - x < gh).length >= Math.min(2, xs.length));
    };
    const body = lines.filter((l) => countGlyphs(l) >= 2 && l.y > h * 0.03 && l.y < h * 0.9);
    const shortLead = body.filter((l) => l.words[0]!.glyphs.length <= 5 && l.words[0]!.w <= gh * 4.5);
    const margin = marginOf(shortLead) ?? marginOf(body) ?? marginOf(lines.filter((l) => countGlyphs(l) >= 2)) ?? column.x0;

    for (const line of lines) {
      const indent = (line.x - margin) / gh;
      const first = line.words[0];
      rows.push({ column: c, x: line.x, y: line.y, h: line.h, indent, lead: first ? first.glyphs.length : 0, leadW: first ? first.w / gh : 0, gap: first && line.words[1] ? (line.words[1].x - first.x - first.w) / gh : 0 });
      if (indent > 2.2) continue;
      const { symbols } = symbolsOf(mask, w, line, gh, 9);
      const n = readQuestionNumber(symbols, symbols.map((s) => s.gap));
      if (n) candidates.push({ ...n, column: c, y: line.y, indent: Math.max(0, indent) });
    }
  });

  if (readKey) {
    // keys may use the full width even when questions are in two columns
    const lines = findLines(glyphs, { x0: 0, x1: w }, gh);
    let header: { x: number; num: number }[] | null = null;
    let run: { entries: KeyEntry[]; y: number }[] = [];
    // first of any key-like lines just above that could not be read
    let unread: number | null = null;
    const add = (entries: KeyEntry[], y: number) => {
      run.push({ entries, y: run.length ? y : Math.min(y, unread ?? y) });
      unread = null;
    };
    const flush = () => {
      const entries = run.flatMap((r) => r.entries);
      const rising = entries.filter((e, i) => i > 0 && e.num > entries[i - 1]!.num).length;
      if (entries.length >= 5 && (run.length >= 2 || entries.length >= 8) && rising >= (entries.length - 1) * 0.35) {
        key.push(...entries);
        keyStart ??= { column: 0, y: run[0]!.y };
      }
      run = [];
    };
    for (const line of lines) {
      // key lines consist of many very short words
      const short = line.words.filter((word) => word.glyphs.length <= 6).length;
      if (line.words.length < 3 || short < line.words.length * 0.85) {
        header = null;
        // the last row of a key may hold only one or two answers
        if (run.length && line.words.length < 3 && short === line.words.length) {
          const tail = parsePairs(symbolsOf(mask, w, line, gh).symbols);
          const last = run[run.length - 1]!.entries.at(-1)!.num;
          if (tail.coverage >= 0.9 && tail.entries[0]?.num === last + 1) {
            add(tail.entries, line.y);
            continue;
          }
        }
        if (line.words.length > 4) {
          flush();
          unread = null;
        }
        continue;
      }
      const { symbols, cells } = symbolsOf(mask, w, line, gh);
      const numbers = numberRow(cells);
      if (header) {
        const entries = answerRow(header, cells, gh * 2.5);
        if (entries.length >= Math.max(3, header.length * 0.6)) {
          add(entries, line.y - gh * 2);
          header = null;
          continue;
        }
        header = null;
      }
      if (numbers) {
        header = numbers;
        continue;
      }
      const pairs = parsePairs(symbols);
      if (pairs.entries.length >= 2 && pairs.coverage >= 0.7) add(pairs.entries, line.y);
      else {
        flush();
        unread ??= line.y;
      }
    }
    flush();
  }

  // leave running headers and page numbers out of the question area
  const body = allLines.sort((a, b) => a.y - b.y);
  let top = body.length ? body[0]!.y : 0;
  let bottom = body.length ? union(body).y + union(body).h : h;
  const numbered = (y: number) => candidates.some((c) => Math.abs(c.y - y) < gh);
  const header = body.find((l) => l.y > top + gh * 0.8);
  if (header && top < h * 0.12 && header.y - top > gh * 2.8 && !numbered(top)) top = header.y;
  const last = body[body.length - 1];
  if (last && last.y > h * 0.88 && !numbered(last.y)) {
    const above = body.filter((l) => l.y + l.h < last.y - gh * 0.3);
    const end = above.length ? Math.max(...above.map((l) => l.y + l.h)) : 0;
    if (end && last.y - end > gh * 1.8) bottom = end;
  }
  // diagrams below the last line of text still belong to the page
  for (const b of blobs) {
    const picture = (b.h > gh * 2.8 || b.w > gh * 7) && b.h > gh && b.w < w * 0.8 && b.h < h * 0.5;
    if (picture && b.y >= top && b.y + b.h < h * 0.95) bottom = Math.max(bottom, b.y + b.h);
  }
  const pad = Math.round(gh * 0.6);
  return {
    w,
    h,
    textHeight: gh,
    columns,
    top: Math.max(0, top - pad),
    bottom: Math.min(h, bottom + pad),
    rows,
    breaks,
    candidates,
    key,
    keyStart,
  };
}
