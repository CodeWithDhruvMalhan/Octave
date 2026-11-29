/**
 * Parses page ranges such as "1-3, 7, 10-" into zero-based groups.
 * Each comma separated part becomes one group. Reverse ranges ("5-2") are allowed.
 */
export function parseRanges(input: string, pageCount: number): number[][] {
  const parts = input.split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Type at least one page number, for example 1-3, 7.');
  return parts.map((part) => {
    const m = /^(\d*)\s*(-?)\s*(\d*)$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new Error(`"${part}" is not a page range. Use forms like 4, 2-6 or 8-.`);
    const start = m[1] ? Number(m[1]) : 1;
    const end = m[2] ? (m[3] ? Number(m[3]) : pageCount) : start;
    // "1 2" matches the pattern with no dash; reject it
    if (!m[2] && m[1] && m[3]) throw new Error(`"${part}" is not a page range. Separate pages with commas.`);
    for (const n of [start, end]) {
      if (n < 1 || n > pageCount) throw new Error(`Page ${n} does not exist. This file has ${pageCount} pages.`);
    }
    const dir = start <= end ? 1 : -1;
    return Array.from({ length: Math.abs(end - start) + 1 }, (_, i) => start - 1 + i * dir);
  });
}

/** The reverse of parseRanges: [0,1,2,6] becomes "1-3, 7". */
export function toRangeText(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const from = sorted[i]!;
    while (sorted[i + 1] === sorted[i]! + 1) i++;
    const to = sorted[i]!;
    parts.push(from === to ? `${from + 1}` : `${from + 1}-${to + 1}`);
  }
  return parts.join(', ');
}
