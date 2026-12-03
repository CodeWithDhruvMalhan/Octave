/**
 * Reads the structure of a digital paper from its text. Pure functions: the browser part that pulls lines
 * out of a PDF lives in pdf-text.ts.
 *
 * What the old picture based reader got wrong, and what is done here instead:
 *  - It found questions by the shape of "12." in the margin, so numbered instructions, List-I items and option
 *    rows all looked like questions. Here every candidate is checked against its own text: instructions are
 *    recognised by their wording, and the numbering has to form one believable run.
 *  - It made every question multiple choice unless the answer key said otherwise. Here the type comes from
 *    what the question itself contains (option labels), from the section's own instructions ("numerical
 *    value type") and only then from the answer key. A question that cannot be classified is flagged, never
 *    silently turned into multiple choice.
 *  - A paragraph before a group of questions was glued to the question above it. It now starts the question
 *    that follows it.
 */
import type { KeyEntry } from '../detect/key';
import { markerId, sortMarkers, type Break, type Detection, type Marker, type MarkerMeta, type PageLayout, type PageRole } from '../detect/paper';

/** One run of text on a page, in page pixels, `y` being the top of the text. */
export interface TLine {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TPage {
  w: number;
  h: number;
  lines: TLine[];
}

export interface ReadOptions {
  /** pages from this index on belong to an answer or solution file, not to the paper */
  keyFromPage?: number;
}

export interface TextReading {
  detection: Detection;
  /** 'low' means the numbering looked wrong and the caller should try another reader */
  confidence: 'high' | 'low';
  notes: string[];
}

/* ---------- wording ---------- */

const QSTART_Q = /^\s*(?:Q|Que|Question)\s*[.\-:]?\s*(\d{1,3})\b(?![.,]?\d)\s*[.):\-]?\s*/i;
const QSTART_N = /^\s*(\d{1,3})\s*([.)])(?=\s|$)\s*/;
const OPTION_PAREN = /(?:^|[\s,;])[(\[]\s*([A-Ea-e1-5])\s*[)\]]/g;
const OPTION_DOT = /^\s*([A-E])\s*[.)]\s+\S/;
const PAGE_NUMBER = /^\s*(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?\s*$/i;

const INSTRUCTION =
  /\b(?:instructions?|candidates?|invigilator|OMR|answer\s*sheet|ball\s*-?point|rough\s*work|marking\s*scheme|negative\s*marking|do\s*not|hall\s*ticket|admit\s*card|roll\s*(?:no|number)|test\s*booklet|question\s*paper|time\s*allowed|maximum\s*marks|fill\s*in|particulars|darken|bubble|calculator|log\s*tables?|mobile|electronic\s*devices?|seal)\b/i;

const SECTION = /^\s*(?:section|part)\s*[-–—:.]?\s*([A-Za-z]{1,3}|\d{1,2}|[IVX]{1,4})(?![A-Za-z])/i;
const SUBJECT = /\b(physics|chemistry|mathematics|maths|math|biology|botany|zoology|english|reasoning|aptitude|general\s+(?:knowledge|awareness)|quantitative)\b/i;
const PARAGRAPH = /^\s*(?:paragraph|passage|comprehension)\b|^\s*(?:read|study)\s+the\s+(?:following|given)\s+(?:passage|paragraph)|^\s*for\s+(?:the\s+)?questions?\s+(?:no\.?s?\s*)?\d/i;
const CUT = /^\s*(?:marking\s*scheme|marking\s*:|instructions?\b)/i;

/** What a section says about its answers. Checked in this order. */
const SECTION_NUMERIC = /numerical\s*(?:value|type|answer)|integer\s*(?:answer\s*)?type|integer\s*answer|non-?\s*negative\s*integer|answer\s*(?:to|of)\s*each\s*question\s*is\s*(?:a\s*|an\s*)?(?:numerical|non-?negative|integer|number)/i;
const SECTION_SINGLE = /only\s*one\s*(?:option|correct|choice)|single\s*correct|exactly\s*one|one\s*correct\s*(?:answer|option)/i;
const SECTION_MULTIPLE = /one\s*or\s*more\s*(?:correct|options?|answers?)|multiple\s*correct|more\s*than\s*one\s*(?:correct|option|answer)/i;
const NUMERIC_CUE = /\binteger\b|numerical\s*value|nearest\s*(?:integer|hundredth|tenth|whole)|(?:up\s*to|upto|correct\s*to)\s*(?:the\s*)?(?:\w+\s*)?(?:2nd|second|two|1st|first|one)\s*decimal|non-?negative/i;
const MULTIPLE_CUE = /one\s*or\s*more\s*(?:correct|options?|answers?|of\s*the)|more\s*than\s*one\s*(?:correct|option|answer)|multiple\s*correct|correct\s*answer\(s\)/i;

const ANSWER_HEADING = /^\s*(?:answer\s*keys?|answers?|key|ans\.?\s*key)\s*[:\-–]?\s*$/i;
const SOLUTION_LINE = /^\s*(?:Ans(?:wer)?|Sol(?:ution)?|Explanation)\b\.?\s*[:.\-]?/i;
const ANSWER_LINE = /^\s*(?:Ans(?:wer)?|Correct\s*(?:option|answer))\s*[:.\-]?\s*\(?\s*(bonus|[A-Ea-e](?:\s*[,&/]?\s*[A-Ea-e]){0,4}|-?\d+(?:\.\d+)?(?:\s*(?:to|\.\.)\s*-?\d+(?:\.\d+)?)?)\s*\)?(?![A-Za-z0-9])/i;

const PAIR =
  /(?<![\d.])(?:Q\.?\s*)?(\d{1,3})\s*(?:[-–—.):=]|\s)\s*\(?\s*(bonus|\*|[A-Ea-e](?:\s*[,&/]?\s*[A-Ea-e]){0,4}|-?\d+(?:\.\d+)?(?:\s*(?:to|\.\.)\s*-?\d+(?:\.\d+)?)?)\s*\)?(?=\s|$|[,;|])/gi;

/* ---------- small helpers ---------- */

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1]! : 0);
const normalizeAnswer = (raw: string): string => {
  const t = raw.replace(/[()\s]/g, '').replace(/−/g, '-');
  return /^[A-Ea-e,&/]+$/.test(t) ? t.replace(/[,&/]/g, '').toUpperCase() : t;
};

/** Question numbers a line could start with. */
function questionStart(text: string): { num: number; style: 'q' | 'dot' | 'paren'; rest: string } | null {
  const q = QSTART_Q.exec(text);
  if (q) return { num: Number(q[1]), style: 'q', rest: text.slice(q[0].length) };
  const n = QSTART_N.exec(text);
  if (n) return { num: Number(n[1]), style: n[2] === '.' ? 'dot' : 'paren', rest: text.slice(n[0].length) };
  return null;
}

/** Option labels printed in the text, as a list in reading order. Upper case. */
export function optionLabels(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const dot = OPTION_DOT.exec(line);
    if (dot) out.push(dot[1]!.toUpperCase());
    for (const m of line.matchAll(OPTION_PAREN)) out.push(m[1]!.toUpperCase());
  }
  return out;
}

/** Whether the labels contain a full set of options, and which kind of label the paper uses. */
export function optionSet(labels: string[]): { count: 4 | 5; kind: 'letters' | 'numbers' } | null {
  const has = (l: string) => labels.includes(l);
  if (['A', 'B', 'C', 'D'].every(has)) return { count: has('E') ? 5 : 4, kind: 'letters' };
  if (['1', '2', '3', '4'].every(has)) return { count: has('5') ? 5 : 4, kind: 'numbers' };
  return null;
}

/** What a stretch of text says about the kind of answer, or null. */
export function typeFromWording(text: string): 'single' | 'multiple' | 'numeric' | null {
  if (SECTION_NUMERIC.test(text)) return 'numeric';
  if (SECTION_SINGLE.test(text)) return 'single';
  if (SECTION_MULTIPLE.test(text)) return 'multiple';
  return null;
}

/* ---------- answer keys ---------- */

interface Pair {
  num: number;
  answer: string;
}

/** Pairs such as "12. (B)" on a line, with the share of the line they explain. */
function pairsOf(text: string): { pairs: Pair[]; coverage: number } {
  const pairs: Pair[] = [];
  let used = 0;
  for (const m of text.matchAll(PAIR)) {
    const num = Number(m[1]);
    if (!num) continue;
    pairs.push({ num, answer: normalizeAnswer(m[2]!) });
    used += m[0].replace(/\s/g, '').length;
  }
  const size = text.replace(/\s/g, '').length;
  return { pairs, coverage: size ? Math.min(1, used / size) : 0 };
}

const ANSWER_TOKEN = /^(?:[A-Ea-e]{1,5}|-?\d+(?:\.\d+)?|bonus|\*)$/i;

/** Joins runs on the same row into one text, left to right. */
function rowsOf(lines: TLine[]): { text: string; y: number; lines: TLine[] }[] {
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { y: number; h: number; lines: TLine[] }[] = [];
  for (const l of sorted) {
    const row = rows.find((r) => Math.abs(r.y - l.y) < Math.max(r.h, l.h) * 0.55);
    if (row) row.lines.push(l);
    else rows.push({ y: l.y, h: l.h, lines: [l] });
  }
  return rows.map((r) => {
    const ls = r.lines.sort((a, b) => a.x - b.x);
    return { text: clean(ls.map((l) => l.text).join(' ')), y: r.y, lines: ls };
  });
}

interface KeyRun {
  entries: KeyEntry[];
  /** top of the first line of the run (or of the "Answer key" heading just above it) */
  y: number;
  /** how many text rows belong to the run */
  rows: number;
}

/**
 * Finds answer keys in a set of rows: lines of "number answer" pairs that carry on from each other, and
 * tables made of a row of numbers followed by a row of answers.
 */
export function findKeyRuns(rows: { text: string; y: number }[]): KeyRun[] {
  const runs: KeyRun[] = [];
  let current: KeyRun | null = null;
  let last = 0;
  const close = () => {
    if (current && current.entries.length >= 5) runs.push(current);
    current = null;
  };
  const add = (entries: KeyEntry[], y: number, rowCount: number) => {
    if (!current) current = { entries: [], y, rows: 0 };
    current.entries.push(...entries);
    current.rows += rowCount;
    last = entries[entries.length - 1]!.num;
  };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const text = row.text.replace(/[|]/g, ' ');
    // a table: a row of numbers that count up, then a row of answers
    const tokens = text.split(/\s+/).filter(Boolean);
    const body = /^[A-Za-z.]{1,8}$/.test(tokens[0] ?? '') && tokens.length > 1 ? tokens.slice(1) : tokens;
    const next = rows[i + 1];
    if (next && body.length >= 4 && body.every((t) => /^\d{1,3}$/.test(t)) && body.every((t, k) => k === 0 || Number(t) === Number(body[k - 1]) + 1)) {
      const nt = next.text.replace(/[|]/g, ' ').split(/\s+/).filter(Boolean);
      const nb = /^[A-Za-z.]{1,8}$/i.test(nt[0] ?? '') && !ANSWER_TOKEN.test(nt[0]!) && nt.length > 1 ? nt.slice(1) : nt;
      if (nb.length === body.length && nb.every((t) => ANSWER_TOKEN.test(t))) {
        add(body.map((t, k) => ({ num: Number(t), answer: [normalizeAnswer(nb[k]!)], sure: true })), row.y, 2);
        i++;
        continue;
      }
    }
    const { pairs, coverage } = pairsOf(text);
    const optionRow = /^\s*(?:[(\[]\s*[A-Ea-e]\s*[)\]]|[A-E]\s*[.)])/.test(text) && optionLabels([text]).length >= 2 && pairs.length >= 2 && pairs.every((p, k) => k === 0 || p.num === pairs[k - 1]!.num + 1) && /\(\s*[A-Da-d]\s*\)\s*\d/.test(text);
    if (pairs.length >= 1 && coverage >= 0.7 && !optionRow) {
      const first = pairs[0]!.num;
      // pairs have to carry on from the line before, or a new run starts
      const carries = current !== null && first >= last && first <= last + 2;
      const rising = pairs.every((p, k) => k === 0 || (p.num > pairs[k - 1]!.num && p.num <= pairs[k - 1]!.num + 3));
      if (!rising) {
        close();
        continue;
      }
      if (current && !carries && first > 1 && last > first) close();
      add(pairs.map((p) => ({ num: p.num, answer: [p.answer], sure: true })), row.y, 1);
      continue;
    }
    // a short last row of a key may hold one answer and nothing else
    if (current && tokens.length <= 2 && pairs.length === 0) continue;
    close();
  }
  close();
  return runs;
}

/** Answers written under each solution: "1.  ...  Ans. (B)". Used for answer and solution files. */
export function findSolutionAnswers(rows: { text: string }[]): KeyEntry[] {
  const out: KeyEntry[] = [];
  const seen = new Set<number>();
  let current = 0;
  for (const row of rows) {
    const start = questionStart(row.text) ?? /^\s*(?:Sol(?:ution)?\.?)\s*[:.\-]?\s*(\d{1,3})\b/i.exec(row.text);
    if (start) {
      const n = Array.isArray(start) ? Number(start[1]) : start.num;
      if (n > 0 && n < 300) current = n;
    }
    const a = ANSWER_LINE.exec(row.text);
    if (a && current && !seen.has(current)) {
      seen.add(current);
      out.push({ num: current, answer: [normalizeAnswer(a[1]!)], sure: true });
    }
  }
  return out;
}

/* ---------- page layout ---------- */

const digitsMasked = (t: string) => clean(t).toLowerCase().replace(/\d+/g, '#');

/** Running headers, footers, page numbers and watermarks: text that repeats from page to page. */
function noiseLines(pages: TPage[]): Set<TLine> {
  const noise = new Set<TLine>();
  const seen = new Map<string, Set<number>>();
  // the same words at the same place page after page (a watermark or running header); the same words at
  // different places (a "List-I" heading, an option row) are content
  const at = (p: TPage, l: TLine) => `${Math.round((l.x / p.w) * 25)}/${Math.round((l.y / p.h) * 25)}`;
  pages.forEach((p, i) => {
    for (const l of p.lines) {
      const key = digitsMasked(l.text);
      if (key.length < 3) continue;
      for (const k of [key, `${key}@${at(p, l)}`]) {
        if (!seen.has(k)) seen.set(k, new Set());
        seen.get(k)!.add(i);
      }
    }
  });
  pages.forEach((p) => {
    for (const l of p.lines) {
      const edge = l.y < p.h * 0.09 || l.y > p.h * 0.91;
      if (edge && PAGE_NUMBER.test(l.text)) {
        noise.add(l);
        continue;
      }
      const key = digitsMasked(l.text);
      const pagesWith = seen.get(key)?.size ?? 0;
      const samePlace = seen.get(`${key}@${at(p, l)}`)?.size ?? 0;
      const isStructure = questionStart(l.text) || optionLabels([l.text]).length || SECTION.test(l.text);
      if (isStructure) continue;
      if (edge && pagesWith >= Math.max(2, pages.length * 0.4)) noise.add(l);
      else if (samePlace >= Math.max(3, pages.length * 0.6) && key.length >= 6) noise.add(l);
    }
  });
  return noise;
}

/** The x position that divides two columns, or null for a one column page. */
export function findSplit(lines: TLine[], width: number): number | null {
  const narrow = lines.filter((l) => l.w < width * 0.6 && l.text.length > 1);
  if (narrow.length < 8) return null;
  let best: { cross: number; from: number; to: number } | null = null;
  const step = width / 200;
  for (let gx = width * 0.36; gx <= width * 0.64; gx += step) {
    let left = 0;
    let right = 0;
    for (const l of narrow) {
      if (l.x + l.w <= gx) left++;
      else if (l.x >= gx) right++;
    }
    const cross = narrow.length - left - right;
    if (left < narrow.length * 0.2 || right < narrow.length * 0.2 || cross > narrow.length * 0.03) continue;
    if (!best || cross < best.cross) best = { cross, from: gx, to: gx };
    else if (cross === best.cross && gx - best.to <= step * 1.5) best.to = gx;
  }
  if (!best) return null;
  const gx = (best.from + best.to) / 2;
  const leftEdge = Math.max(...narrow.filter((l) => l.x + l.w <= gx).map((l) => l.x + l.w));
  const rightEdge = Math.min(...narrow.filter((l) => l.x >= gx).map((l) => l.x));
  return rightEdge - leftEdge >= width * 0.012 ? Math.round((leftEdge + rightEdge) / 2) : null;
}

const isHeader = (text: string) => {
  const t = clean(text);
  if (t.length > 80 || questionStart(t)) return false;
  if (SECTION.test(t)) return true;
  return SUBJECT.test(t) && t.length <= 40 && !/[.?]$/.test(t) && !/\d{2,}/.test(t);
};

/* ---------- the reader ---------- */

interface FLine extends TLine {
  page: number;
  column: number;
  band: number;
  at: number;
}

interface Candidate {
  line: FLine;
  num: number;
  style: 'q' | 'dot' | 'paren';
  weight: number;
}

interface Section {
  label: string;
  wording: string;
}

const sectionLabel = (subject: string, section: string) => [subject, section].filter(Boolean).join(' ');

/** The longest believable run of question numbers, where numbering normally counts up by one. */
function chooseRun(cands: Candidate[], headerBetween: (a: number, b: number) => boolean): Candidate[] {
  const n = cands.length;
  const score = new Array<number>(n).fill(0);
  const from = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const c = cands[i]!;
    score[i] = c.weight - (c.num === 1 ? 0 : 0.8);
    for (let j = 0; j < i; j++) {
      const p = cands[j]!;
      let cost: number | null = null;
      if (c.num === p.num + 1) cost = 0;
      else if (c.num > p.num + 1 && c.num <= p.num + 3) cost = 1.2 * (c.num - p.num - 1);
      else if (c.num === 1 && p.num >= 3) cost = headerBetween(p.line.at, c.line.at) ? 0.5 : 2.5;
      if (cost === null) continue;
      const total = score[j]! + c.weight - cost;
      if (total > score[i]!) {
        score[i] = total;
        from[i] = j;
      }
    }
  }
  let end = 0;
  for (let i = 1; i < n; i++) if (score[i]! > score[end]!) end = i;
  const out: Candidate[] = [];
  for (let i = end; i >= 0; i = from[i]!) {
    out.push(cands[i]!);
    if (from[i] === -1) break;
  }
  return out.reverse();
}

export function readStructure(pages: TPage[], options: ReadOptions = {}): TextReading | null {
  const notes: string[] = [];
  const totalChars = pages.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.text.length, 0), 0);
  if (!pages.length || totalChars / pages.length < 80) return null;

  const noise = noiseLines(pages);
  const keyFrom = options.keyFromPage ?? Infinity;

  /* columns, bands and reading order */
  const layouts: PageLayout[] = [];
  const flow: FLine[] = [];
  pages.forEach((p, page) => {
    const body = p.lines.filter((l) => !noise.has(l) && l.text.trim());
    const split = findSplit(body, p.w);
    const splits = split === null ? [] : [split];
    const medianH = median(body.map((l) => l.h)) || 10;
    const breaks: Break[] = splits.length
      ? body.filter((l) => l.w > p.w * 0.5 && isHeader(l.text)).map((l) => ({ top: l.y - medianH * 0.3, bottom: l.y + l.h + medianH * 0.3 }))
      : [];
    const topNoise = p.lines.filter((l) => noise.has(l) && l.y < p.h / 2);
    const bottomNoise = p.lines.filter((l) => noise.has(l) && l.y >= p.h / 2);
    let top = topNoise.length ? Math.max(...topNoise.map((l) => l.y + l.h)) + 4 : p.h * 0.015;
    let bottom = bottomNoise.length ? Math.min(...bottomNoise.map((l) => l.y)) - 4 : p.h * 0.985;
    if (bottom < top + p.h * 0.3) [top, bottom] = [p.h * 0.015, p.h * 0.985];
    layouts.push({ w: p.w, h: p.h, splits, top: Math.round(top), bottom: Math.round(bottom), role: 'questions', breaks });
    for (const l of body) {
      const column = splits.filter((s) => l.x >= s - 2).length;
      const band = breaks.filter((b) => (b.top + b.bottom) / 2 <= l.y).length;
      flow.push({ ...l, text: clean(l.text), page, column, band, at: 0 });
    }
  });
  const quant = (l: FLine) => Math.round(l.y / (Math.max(4, median(flow.filter((f) => f.page === l.page).map((f) => f.h))) * 0.35));
  flow.sort((a, b) => a.page - b.page || a.band - b.band || a.column - b.column || quant(a) - quant(b) || a.x - b.x);
  flow.forEach((l, i) => (l.at = i));
  const linesOf = (page: number) => flow.filter((l) => l.page === page);

  /* what each page is */
  const keyEntries: KeyEntry[][] = [];
  const keyAt: { page: number; y: number }[] = [];
  const roles: PageRole[] = [];
  const stops: Marker[] = [];
  const kinds: ('instructions' | 'solutions' | 'key' | 'questions')[] = [];
  // A page with "Sol." lines is either a page of worked solutions, or a page of questions that each carry their
  // solution. Option sets tell them apart; a page that continues such a paper (a short page of number answer
  // questions has few options) follows the page before it.
  const solvedRows: { text: string }[] = [];
  const interleaved: boolean[] = [];
  pages.forEach((_, page) => {
    const lines = linesOf(page);
    const sols = lines.filter((l) => SOLUTION_LINE.test(l.text)).length;
    const labelCount = optionLabels(lines.map((l) => l.text)).length;
    interleaved[page] = sols >= 3 && (labelCount >= Math.max(8, sols * 1.5) || (page > 0 && interleaved[page - 1] === true));
  });
  pages.forEach((p, page) => {
    const lines = linesOf(page);
    const rows = rowsOf(lines);
    if (page >= keyFrom) {
      const runs = findKeyRuns(rows);
      const solved = findSolutionAnswers(rows);
      if (runs.length) keyEntries.push(...runs.map((r) => r.entries));
      else if (solved.length) keyEntries.push(solved);
      roles.push('key');
      kinds.push('key');
      return;
    }
    const solutionLines = lines.filter((l) => SOLUTION_LINE.test(l.text)).length;
    const instructionLines = lines.filter((l) => INSTRUCTION.test(l.text)).length;
    const labels = optionLabels(lines.map((l) => l.text));
    const runs = findKeyRuns(rows);
    const keyRows = runs.reduce((n, r) => n + r.rows, 0);
    const heading = rows.find((r) => ANSWER_HEADING.test(r.text));
    const keyEntriesHere = runs.reduce((n, r) => n + r.entries.length, 0);
    if (keyEntriesHere >= 10 && (keyRows >= rows.length * 0.35 || (heading && keyRows >= 2))) {
      keyEntries.push(...runs.map((r) => r.entries));
      roles.push('key');
      kinds.push('key');
    } else if (solutionLines >= 3 && solutionLines >= lines.length * 0.04 && !interleaved[page] && !/^questions?/i.test(lines[0]?.text ?? '')) {
      // worked solutions: leave the page out, but keep any "Ans." lines as the key
      solvedRows.push(...rows);
      roles.push('skip');
      kinds.push('solutions');
    } else if (instructionLines >= 4 && instructionLines >= lines.length * 0.18 && labels.length < 4) {
      roles.push('skip');
      kinds.push('instructions');
    } else {
      roles.push('questions');
      kinds.push('questions');
      // questions printed with their solution underneath: the picture of a question must stop where the
      // solution starts (it would show the answer), and the "Ans." lines become the key
      if (solutionLines) {
        solvedRows.push(...rows);
        for (const l of lines) if (SOLUTION_LINE.test(l.text)) stops.push({ id: markerId(), page, column: l.column, y: Math.max(0, Math.round(l.y - 4)), type: 'stop', num: 0 });
      }
      // a key at the bottom of a page that also holds questions
      if (keyEntriesHere >= 10) {
        const run = runs.find((r) => r.entries.length >= 10)!;
        keyEntries.push(...runs.map((r) => r.entries));
        keyAt.push({ page, y: heading && heading.y < run.y ? heading.y : run.y });
      }
    }
  });
  // "Ans." lines under solutions, read across page breaks (a solution may sit on the page after its question)
  const solved = findSolutionAnswers(solvedRows);
  if (solved.length >= 3) keyEntries.push(solved);
  const firstKey = roles.indexOf('key');
  // everything after a key belongs to the key (a key is not followed by more questions)
  if (firstKey >= 0) for (let i = firstKey; i < roles.length; i++) if (roles[i] === 'questions' && kinds[i] !== 'questions') roles[i] = 'key';
  roles.forEach((r, i) => (layouts[i]!.role = r));

  /* question candidates */
  const inKeyZone = (l: FLine) => keyAt.some((k) => k.page === l.page && l.y >= k.y - l.h * 2);
  const content = flow.filter((l) => roles[l.page] === 'questions' && !inKeyZone(l));
  const headerAts = content.filter((l) => isHeader(l.text)).map((l) => l.at);
  const headerBetween = (a: number, b: number) => headerAts.some((h) => h > a && h < b);

  const raw: { line: FLine; num: number; style: Candidate['style']; rest: string }[] = [];
  for (const line of content) {
    const s = questionStart(line.text);
    if (!s || s.num < 1 || s.num > 300) continue;
    if (/^\(?[A-Ea-e]\)/.test(line.text)) continue;
    // an instruction is a numbered line whose wording is about the exam, not about a problem
    if (INSTRUCTION.test(line.text) && !optionLabels([line.text]).length) continue;
    raw.push({ line, num: s.num, style: s.style, rest: s.rest });
  }
  if (raw.length < 3) return null;

  // numbers are weighed by how well they sit on the left margin of their column
  const margins = new Map<string, number>();
  for (const r of raw) {
    const key = `${r.line.page}/${r.line.column}`;
    margins.set(key, Math.min(margins.get(key) ?? Infinity, r.line.x));
  }
  const cands: Candidate[] = raw.map((r) => {
    const indent = (r.line.x - margins.get(`${r.line.page}/${r.line.column}`)!) / Math.max(4, r.line.h);
    const base = r.style === 'q' ? 1.2 : r.style === 'dot' ? 1 : 0.8;
    return { line: r.line, num: r.num, style: r.style, weight: indent < 1.2 ? base + 0.6 : indent > 1.4 ? base * 0.3 : base };
  });
  let chain = chooseRun(cands, headerBetween);

  /* regions, sections and paragraphs: lines belong to the question above until a header or paragraph starts */
  interface Info {
    cand: Candidate;
    lines: FLine[];
    section: Section;
    pre: FLine[];
  }
  const build = (run: Candidate[]): Info[] => {
    const byAt = new Map(run.map((c) => [c.line.at, c]));
    const infos: Info[] = [];
    let current: Info | null = null;
    let pre: FLine[] = [];
    let subject = '';
    let section = '';
    let wording = '';
    let afterHeader = false;
    for (const l of content) {
      const c = byAt.get(l.at);
      if (c) {
        current = { cand: c, lines: [], section: { label: sectionLabel(subject, section), wording }, pre };
        infos.push(current);
        pre = [];
        afterHeader = false;
        continue;
      }
      const header = isHeader(l.text);
      if (header || PARAGRAPH.test(l.text) || CUT.test(l.text)) {
        if (header) {
          const sub = SUBJECT.exec(l.text);
          const sec = SECTION.exec(l.text);
          if (sub) subject = sub[1]!.toLowerCase().replace(/^./, (ch) => ch.toUpperCase()).replace(/^Maths?$/, 'Mathematics');
          if (sec) {
            section = `Section ${sec[1]!.toUpperCase()}`;
            wording = '';
          }
        }
        current = null;
        pre.push(l);
        afterHeader = true;
        if (header) wording += ` ${l.text}`;
        continue;
      }
      if (current) current.lines.push(l);
      else {
        pre.push(l);
        if (afterHeader || !infos.length) wording += ` ${l.text}`;
      }
    }
    return infos;
  };
  let infos = build(chain);

  /* drop numbered lists that are really instructions, before the first question that has anything to show */
  const textOf = (i: Info) => [i.cand.line.text, ...i.lines.map((l) => l.text)];
  const evidence = (i: Info) => (optionSet(optionLabels(textOf(i))) ? 'options' : NUMERIC_CUE.test(textOf(i).join(' ') + i.section.wording) ? 'numeric' : 'none');
  const firstReal = infos.findIndex((i) => evidence(i) !== 'none');
  const real = infos.filter((i) => evidence(i) !== 'none').length;
  if (firstReal > 0 && real >= 3) {
    const lead = infos.slice(0, firstReal);
    const looksLikeInstructions = lead.every((i) => evidence(i) === 'none');
    if (looksLikeInstructions) {
      chain = chain.slice(firstReal);
      notes.push(`${firstReal} numbered line(s) before the first question were treated as instructions`);
      infos = build(chain);
    }
  }
  // a question whose text is only exam wording, with nothing to answer, is an instruction too
  const dropped = infos.filter((i) => evidence(i) === 'none' && INSTRUCTION.test(i.cand.line.text + ' ' + i.lines.map((l) => l.text).join(' ').slice(0, 300)));
  if (dropped.length && infos.length - dropped.length >= 3) {
    const bad = new Set(dropped.map((d) => d.cand.line.at));
    chain = chain.filter((c) => !bad.has(c.line.at));
    notes.push(`${dropped.length} instruction line(s) inside the paper were left out`);
    infos = build(chain);
  }
  if (infos.length < 3) return null;

  /* key blocks: numbering that starts again begins a new block, in the key and in the paper */
  const blocksOf = <T extends { num: number }>(list: T[]) => {
    const blocks: T[][] = [];
    list.forEach((e, i) => {
      if (i === 0 || e.num <= list[i - 1]!.num) blocks.push([]);
      blocks[blocks.length - 1]!.push(e);
    });
    return blocks;
  };
  const keyBlocks = keyEntries.flatMap((run) => blocksOf(run)).filter((b) => b.length >= 3);
  const qBlocks = blocksOf(infos.map((i) => ({ num: i.cand.num, info: i })));
  const answerFor = (block: number, num: number): KeyEntry | undefined => {
    if (keyBlocks.length === qBlocks.length) return keyBlocks[block]?.find((e) => e.num === num);
    if (qBlocks.length === 1) return keyBlocks.flat().find((e) => e.num === num);
    return undefined;
  };

  /* markers with their type */
  const markers: Marker[] = [];
  const kinds2 = infos.map((info, index) => {
    const regionText = textOf(info);
    const labels = optionLabels(regionText);
    const set = optionSet(labels);
    const wording = info.section.wording;
    const fromSection = typeFromWording(wording);
    const all = regionText.join(' ');
    let type: MarkerMeta['type'];
    let sure = true;
    if (set) {
      type = MULTIPLE_CUE.test(all) || fromSection === 'multiple' ? 'multiple' : 'single';
      // a section that says "numerical" next to a complete set of options is contradictory: ask the student
      if (fromSection === 'numeric') sure = false;
    } else if (fromSection === 'numeric' || NUMERIC_CUE.test(all)) type = 'numeric';
    else if (labels.length >= 2) {
      type = MULTIPLE_CUE.test(all) ? 'multiple' : 'single';
      sure = false;
    } else {
      // no options at all: a number is the more likely answer, but this is a guess
      type = 'numeric';
      sure = false;
    }
    return { info, index, set, type, sure };
  });
  const letterVotes = kinds2.filter((k) => k.set).reduce((n, k) => n + (k.set!.kind === 'numbers' ? 1 : -1), 0);
  const labelKind: MarkerMeta['labels'] = letterVotes > 0 ? 'numbers' : 'letters';
  const blockIndex = new Map<Candidate, number>();
  qBlocks.forEach((b, bi) => b.forEach((e) => blockIndex.set(e.info.cand, bi)));

  for (const k of kinds2) {
    const { info } = k;
    const c = info.cand;
    const entry = answerFor(blockIndex.get(c) ?? 0, c.num);
    let { type, sure } = k;
    let optionsCount: 4 | 5 = k.set?.count ?? 4;
    const answer = entry?.answer;
    if (answer) {
      const text = answer.join('');
      if (/^[A-E]+$/.test(text)) {
        type = text.length > 1 ? 'multiple' : type === 'multiple' ? 'multiple' : 'single';
        if (text.includes('E')) optionsCount = 5;
        sure = true;
      } else if (/^[1-5]$/.test(text) && labelKind === 'numbers' && type !== 'numeric') {
        sure = true;
      } else if (/^-?\d/.test(text)) {
        type = 'numeric';
        sure = true;
      }
    }
    const para = info.pre.find((l) => PARAGRAPH.test(l.text));
    const at = para ?? c.line;
    const pad = Math.max(3, c.line.h * 0.5);
    markers.push({
      id: markerId(),
      page: at.page,
      column: at.column,
      y: Math.max(0, Math.round(at.y - pad)),
      type: 'question',
      num: c.num,
      meta: { type, options: optionsCount, labels: labelKind, section: info.section.label, sure, ...(answer ? { answer } : {}) },
    });
  }

  // where a key shares a page with questions, the last question ends above it
  for (const k of keyAt) {
    const layout = layouts[k.page]!;
    for (let column = 0; column <= layout.splits.length; column++) {
      stops.push({ id: markerId(), page: k.page, column, y: Math.max(0, Math.round(k.y - 6)), type: 'stop', num: 0 });
    }
  }

  // pages before the first question hold only instructions
  const firstPage = Math.min(...markers.map((m) => m.page));
  for (let p = 0; p < firstPage; p++) if (layouts[p]!.role === 'questions') layouts[p]!.role = 'skip';

  const key = new Map<number, KeyEntry>();
  for (const run of keyEntries) for (const e of run) if (!key.has(e.num)) key.set(e.num, e);

  const nums = infos.map((i) => i.cand.num);
  const breaks = nums.filter((n, i) => i > 0 && n !== nums[i - 1]! + 1 && n !== 1).length;
  if (breaks) notes.push(`numbering skips at ${breaks} place(s)`);
  const detection: Detection = { pages: layouts, markers: sortMarkers([...markers, ...stops], layouts), key, guessed: false };
  return { detection, confidence: breaks > Math.max(2, infos.length * 0.1) ? 'low' : 'high', notes };
}
