/** Finds the lines that start a question and puts their numbers in order. */
import { best, DIGITS, readAs, readDigit, type Symbol } from './ocr';

export interface ReadNumber {
  num: number;
  /** how sure the reading is, 0..1 */
  sure: number;
}

/**
 * Reads a question number at the start of a line: "12." "12)" "Q.12" "Q12:"
 * `gaps[i]` is true when a visible space follows symbol i.
 */
export function readQuestionNumber(symbols: Symbol[], gaps: boolean[]): ReadNumber | null {
  let i = 0;
  let prefixed = false;
  const first = symbols[0];
  if (!first) return null;
  if (!first.mark && 'Q'.includes(best(first).ch)) {
    prefixed = true;
    i = 1;
    // skip "ue", "ues", dots and dashes up to the first digit
    while (i < 5 && symbols[i] && (symbols[i]!.mark || !readAs(symbols[i]!, DIGITS))) i++;
  }
  let text = '';
  let score = 0;
  while (symbols[i] && text.length < 3) {
    const d = readDigit(symbols[i]!);
    if (!d) break;
    text += d.ch;
    score += d.score;
    i++;
    if (gaps[i - 1]) break;
  }
  if (!text || text === '0') return null;
  const next = symbols[i];
  const closed = !!next && (next.mark === '.' || (!next.mark && ')].:'.includes(best(next).ch)) || (next.w < next.h * 0.4 && !gaps[i - 1]));
  if (!closed && !prefixed) return null;
  // "2.5 kg" is a value, not question 2
  const after = symbols[i + 1];
  if (!prefixed && next?.mark === '.' && !gaps[i] && after && readDigit(after)) return null;
  return { num: Number(text), sure: Math.max(0, Math.min(1, 1.4 - score / text.length / 2.5)) };
}

export interface Candidate extends ReadNumber {
  page: number;
  column: number;
  y: number;
  /** distance from the column's left margin, in text heights */
  indent: number;
}

/**
 * Picks the longest believable run of question numbers (1, 2, 3 ...), allowing
 * a few missed numbers and numbering that restarts for a new section.
 */
export function pickSequence<T extends Candidate>(list: T[]): T[] {
  const score = new Float64Array(list.length);
  const prev = new Int32Array(list.length).fill(-1);
  let end = -1;
  for (let j = 0; j < list.length; j++) {
    const c = list[j]!;
    const own = 1 + c.sure * 0.4 - Math.min(0.8, Math.max(0, c.indent - 0.6) * 0.5);
    score[j] = own - (c.num === 1 ? 0 : 0.25);
    for (let i = 0; i < j; i++) {
      const p = list[i]!;
      const step = c.num - p.num;
      let value = -Infinity;
      if (step >= 1 && step <= 4) value = score[i]! + own - (step - 1) * 0.45;
      else if (c.num === 1 && p.num >= 3) value = score[i]! + own - 0.6;
      else if (step > 4 && step <= 12) value = score[i]! + own - 2.2;
      if (value > score[j]!) {
        score[j] = value;
        prev[j] = i;
      }
    }
    if (end < 0 || score[j]! > score[end]!) end = j;
  }
  const out: T[] = [];
  for (let k = end; k >= 0; k = prev[k]!) out.push(list[k]!);
  return out.reverse();
}
