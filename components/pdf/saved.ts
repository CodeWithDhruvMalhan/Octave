/** Remembered settings. Never throws (private windows, blocked storage). */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`studyforge-pdf-${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(`studyforge-pdf-${key}`, JSON.stringify(value));
  } catch {
    /* settings simply won't be remembered */
  }
}
