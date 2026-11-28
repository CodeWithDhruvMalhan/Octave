/** Turning typed or scanned answers into question keys. Pure functions. */
import { LETTERS, type Key } from './types';

const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)$/;
const RANGE = /^(-?[\d.]+)\s*(?:to|\.\.)\s*(-?[\d.]+)$/i;

export function parseNumber(text: string): number | null {
  const t = text.trim().replace('−', '-');
  return NUMBER.test(t) ? Number(t) : null;
}

/** One numeric answer or range in its stored form, or null. */
export function numericEntry(text: string): string | null {
  const t = text.trim().replace(/−/g, '-');
  const range = RANGE.exec(t);
  if (range) {
    const a = parseNumber(range[1]!);
    const b = parseNumber(range[2]!);
    return a === null || b === null ? null : `${Math.min(a, b)}..${Math.max(a, b)}`;
  }
  const n = parseNumber(t);
  return n === null ? null : String(n);
}

/** Several accepted values, written as "2.5, 2.6" or "2 to 3". */
export function parseNumericKey(text: string): string[] {
  if (text.trim() === '*') return ['*'];
  return text.split(/[,;]|\bor\b/i).map(numericEntry).filter((v): v is string => v !== null);
}

/**
 * Applies a written answer ("B", "AC", "3", "12.5", "bonus") to a question,
 * changing its type when the answer shows it must be different.
 * With `digitsAreOptions`, "1" to "5" mean the first to fifth option.
 */
export function applyAnswer<T extends Key>(key: T, raw: string[], digitsAreOptions: boolean): T {
  const text = raw.join('').trim();
  if (!text) return { ...key, answer: [] };
  if (text === '*' || /^bonus$/i.test(text)) return { ...key, answer: ['*'] };
  let letters = /^[a-e](\s*[,&/]?\s*[a-e])*$/i.test(text) ? [...new Set(text.toUpperCase().replace(/[^A-E]/g, ''))].sort() : null;
  if (!letters && digitsAreOptions && key.type !== 'numeric' && /^[1-5]$/.test(text)) letters = [LETTERS[Number(text) - 1]!];
  if (letters) {
    const options = letters.includes('E') ? 5 : key.options;
    const type = letters.length > 1 ? 'multiple' : key.type === 'multiple' ? 'multiple' : 'single';
    return { ...key, type, options, answer: letters };
  }
  const numbers = parseNumericKey(raw.join(','));
  return numbers.length ? { ...key, type: 'numeric', answer: numbers } : key;
}

/** True when a scanned key writes options as 1, 2, 3, 4 and not as numbers. */
export function usesNumberLabels(answers: string[][]): boolean {
  const all = answers.map((a) => a.join(''));
  const small = all.filter((a) => /^[1-4]$/.test(a)).length;
  const letters = all.filter((a) => /^[A-E]+$/.test(a)).length;
  // a paper that writes letters for some options does not label them with digits
  return small >= 3 && letters < small * 0.25 && small >= all.length * 0.6;
}

const PAIR =
  /(?<![\d.])(?:q\.?\s*)?(\d{1,3})(?:\s*[-–—.):=]\s*|\s+)\(?\s*(bonus|\*|[a-e](?:\s*[,&/]?\s*[a-e])*(?![a-z0-9])|-?\d+(?:\.\d+)?(?:\s*(?:to|\.\.)\s*-?\d+(?:\.\d+)?)?)\s*\)?/gi;

/**
 * Reads answers typed by the student: pairs such as "1-B 2-AC 3: 12.5", or a
 * plain run such as "BCADB" that starts at question `first`.
 */
export function parseTypedKey(text: string, first = 1): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const t = text.trim();
  if (!t) return out;
  if (/^[a-e\s,;|]+$/i.test(t)) {
    const words = t.split(/[\s,;|]+/).filter(Boolean);
    const list = words.length === 1 ? [...words[0]!] : words;
    list.forEach((w, i) => out.set(first + i, [w.toUpperCase()]));
    return out;
  }
  for (const m of t.matchAll(PAIR)) out.set(Number(m[1]), [m[2]!]);
  return out;
}
