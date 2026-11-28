"use client";

/** Loading and saving shared by the Exam Studio screens. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { newAttempt, phase, submit } from '@/lib/exam/session';
import { newId, refKey, type Attempt, type ExamConfig, type Paper, type Question, type Ref } from '@/lib/exam/types';
import { listAttempts, listPapers, saveAttempt } from '@/lib/exam/storage';
import { errorText, toast } from './ui';

/** Attempts, with any whose time ran out while the app was closed submitted. */
export async function loadAttempts(): Promise<Attempt[]> {
  const attempts = await listAttempts();
  return Promise.all(
    attempts.map(async (a) => {
      if (phase(a, Date.now()) !== 'over') return a;
      const done = submit(a, Date.now());
      await saveAttempt(done);
      return done;
    }),
  );
}

export async function loadLibrary() {
  const [papers, attempts] = await Promise.all([listPapers(), loadAttempts()]);
  return { papers, attempts };
}

export function questionsFor(refs: Ref[], papers: Paper[]): (Question | undefined)[] {
  const all = new Map(papers.flatMap((p) => p.questions.map((q) => [refKey({ paperId: p.id, qid: q.id }), q] as const)));
  return refs.map((r) => all.get(refKey(r)));
}

/** Saves a new attempt and returns its id, or null if it could not be saved. */
export async function startTest(title: string, kind: Attempt['kind'], refs: Ref[], config: ExamConfig): Promise<string | null> {
  try {
    const attempt = newAttempt({ id: newId(), title, kind, refs, config }, Date.now());
    await saveAttempt(attempt);
    // ask the browser to keep saved tests when space runs low
    void navigator.storage?.persist?.();
    return attempt.id;
  } catch (err) {
    toast(errorText(err), 'error');
    return null;
  }
}

/** Loads something whenever the screen is shown or `key` changes. */
export function useData<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: '' });
  const [tick, setTick] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    let alive = true;
    latest.current().then(
      (data) => alive && setState({ key, data }),
      (err) => alive && setState({ key, error: errorText(err) }),
    );
    return () => void (alive = false);
  }, [key, tick]);
  const current = state.key === key;
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const set = useCallback((data: T) => setState({ key, data }), [key]);
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, reload, set };
}

/** Saves shortly after the last change, and at once when the screen closes. */
export function useAutosave<T>(save: (value: T) => Promise<unknown>) {
  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef(0);
  const latest = useRef(save);
  latest.current = save;
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const job = pending.current;
    pending.current = null;
    if (!job) return;
    try {
      await latest.current(job.value);
    } catch (err) {
      toast(errorText(err), 'error');
    }
  }, []);
  const queue = useCallback(
    (value: T) => {
      pending.current = { value };
      clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 700);
    },
    [flush],
  );
  useEffect(() => {
    const hidden = () => document.hidden && void flush();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      void flush();
    };
  }, [flush]);
  return { queue, flush };
}
