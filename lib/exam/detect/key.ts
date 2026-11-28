/** Reads printed answer keys, written as pairs ("12. (B)") or as tables. */
import { best, DIGITS, readDigit, type Symbol } from './ocr';

export interface KeyEntry {
  num: number;
  /** option letters such as ["B"], or a number such as ["2.5"] */
  answer: string[];
  sure: boolean;
}

export interface KeySymbol extends Symbol {
  /** a visible space follows */
  gap: boolean;
}

const LETTERS = 'ABCDEabde';
const isParen = (s: KeySymbol, set: string) => !s.mark && set.includes(best(s).ch) && s.w < s.h * 0.55;

function readNumber(line: KeySymbol[], i: number) {
  let text = '';
  let worst = 0;
  while (line[i] && text.length < 3) {
    const d = readDigit(line[i]!);
    if (!d) break;
    text += d.ch;
    worst = Math.max(worst, d.score);
    if (line[i++]!.gap) break;
  }
  return text ? { value: Number(text), end: i, worst } : null;
}

/** An option letter at position i, preferred over a digit only if it fits better. */
function readLetter(s: KeySymbol | undefined) {
  if (!s || s.mark) return null;
  const letter = best(s, LETTERS);
  const digit = best(s, DIGITS);
  if (letter.score > 4 || letter.score >= digit.score) return null;
  return { ch: letter.ch.toUpperCase(), sure: letter.score < 2.4 && digit.score - letter.score > 0.25 };
}

function readAnswer(line: KeySymbol[], i: number): { answer: string[]; end: number; sure: boolean } | null {
  let bracket = false;
  if (line[i] && isParen(line[i]!, '([')) {
    bracket = true;
    i++;
  }
  const letters: string[] = [];
  let sure = true;
  while (line[i]) {
    const l = readLetter(line[i]);
    if (!l) break;
    letters.push(l.ch);
    sure &&= l.sure;
    const spaced = line[i]!.gap;
    i++;
    // "A,C" or "AC" is a multiple answer
    const s = line[i];
    if (s && (s.mark === '.' || (!s.mark && s.h < s.w * 2.5 && s.h < (line[i - 1]!.h * 0.55))) && readLetter(line[i + 1])) i++;
    else if (spaced && !bracket) break;
  }
  if (letters.length) {
    if (line[i] && isParen(line[i]!, ')]')) i++;
    return { answer: [...new Set(letters)].sort(), end: i, sure };
  }
  let text = '';
  if (line[i]?.mark === '-') {
    text = '-';
    i++;
  }
  let worst = 0;
  while (line[i]) {
    const s = line[i]!;
    const d = readDigit(s);
    if (d) {
      text += d.ch;
      worst = Math.max(worst, d.score);
      i++;
      if (s.gap) break;
    } else if (s.mark === '.' && !s.gap && !text.includes('.') && /\d$/.test(text) && line[i + 1] && readDigit(line[i + 1]!)) {
      text += '.';
      i++;
    } else break;
  }
  if (!/\d/.test(text)) return null;
  if (line[i] && isParen(line[i]!, ')]')) i++;
  return { answer: [text], end: i, sure: worst < 2.4 };
}

/** All "number answer" pairs on a line, with the share of the line they explain. */
export function parsePairs(line: KeySymbol[]): { entries: KeyEntry[]; coverage: number } {
  const entries: KeyEntry[] = [];
  let used = 0;
  let i = 0;
  while (i < line.length) {
    const start = i;
    if (!line[i]!.mark && best(line[i]!).ch === 'Q') {
      i++;
      while (line[i]?.mark) i++;
    }
    const n = readNumber(line, i);
    if (!n || n.value === 0) {
      i = start + 1;
      continue;
    }
    let j = n.end;
    let separated = line[j - 1]!.gap;
    while (line[j] && (line[j]!.mark || isParen(line[j]!, ')]:') || (!line[j]!.mark && line[j]!.h < line[start]!.h * 0.75 && line[j]!.w < line[start]!.h * 0.3))) {
      separated = true;
      j++;
    }
    const a = separated || (line[j] && isParen(line[j]!, '([')) ? readAnswer(line, j) : null;
    if (!a) {
      i = start + 1;
      continue;
    }
    entries.push({ num: n.value, answer: a.answer, sure: a.sure && n.worst < 2.6 });
    used += a.end - start;
    i = a.end;
  }
  return { entries, coverage: line.length ? used / line.length : 0 };
}

export interface Cell {
  /** horizontal centre of the word */
  x: number;
  symbols: KeySymbol[];
}

/**
 * A table row of consecutive question numbers, or null. Because the numbers run
 * in order, a few misread cells are corrected from their neighbours.
 */
export function numberRow(cells: Cell[]): { x: number; num: number }[] | null {
  const read = cells.map((c) => {
    const symbols = c.symbols.filter((s) => !s.mark);
    const n = readNumber(symbols.map((s, i) => ({ ...s, gap: i === symbols.length - 1 })), 0);
    return n && n.end === symbols.length ? n.value : null;
  });
  // a label such as "Q." may start the row
  const skip = read[0] === null ? 1 : 0;
  const votes = new Map<number, number>();
  for (let i = skip; i < read.length; i++) {
    const v = read[i];
    if (v != null) votes.set(v - (i - skip), (votes.get(v - (i - skip)) ?? 0) + 1);
  }
  const [base, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const size = cells.length - skip;
  if (size < 3 || base < 1 || count < Math.max(3, size * 0.55)) return null;
  return cells.slice(skip).map((c, i) => ({ x: c.x, num: base + i }));
}

/** Matches an answer row to the number row above it by position. */
export function answerRow(header: { x: number; num: number }[], cells: Cell[], reach: number): KeyEntry[] {
  const out: KeyEntry[] = [];
  for (const cell of cells) {
    let near = header[0]!;
    for (const h of header) if (Math.abs(h.x - cell.x) < Math.abs(near.x - cell.x)) near = h;
    if (Math.abs(near.x - cell.x) > reach) continue;
    const symbols = cell.symbols.map((s, i) => ({ ...s, gap: i === cell.symbols.length - 1 }));
    const a = readAnswer(symbols, 0);
    if (a && a.end >= symbols.length) out.push({ num: near.num, answer: a.answer, sure: a.sure });
  }
  return out;
}
