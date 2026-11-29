"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { openSource, type Source } from '@/lib/pdf/source';
import { errorText, toast } from '@/components/pdf/toast';

/** Opened documents for a tool. `single` replaces the file instead of appending. */
export function useSources({ single = false, only }: { single?: boolean; only?: Source['kind'] } = {}) {
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(0);
  const ref = useRef(sources);
  ref.current = sources;

  useEffect(() => () => ref.current.forEach((s) => s.destroy()), []);

  const add = useCallback(
    async (files: File[]) => {
      const list = single ? files.slice(0, 1) : files;
      setLoading((n) => n + list.length);
      // open one at a time and in order, so large batches don't exhaust memory
      for (const file of list) {
        try {
          const source = await openSource(file);
          if (only && source.kind !== only) {
            source.destroy();
            throw new Error(`${file.name} is not ${only === 'pdf' ? 'a PDF' : 'an image'}.`);
          }
          setSources((prev) => {
            if (!single) return [...prev, source];
            prev.forEach((p) => p.destroy());
            return [source];
          });
        } catch (err) {
          toast(errorText(err), 'error');
        } finally {
          setLoading((n) => n - 1);
        }
      }
    },
    [single, only],
  );

  const remove = useCallback((id: string) => {
    ref.current.find((s) => s.id === id)?.destroy();
    setSources((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const move = useCallback((from: number, to: number) => {
    setSources((prev) => moveItem(prev, from, to));
  }, []);

  const clear = useCallback(() => {
    ref.current.forEach((s) => s.destroy());
    setSources([]);
  }, []);

  return { sources, loading: loading > 0, add, remove, move, clear };
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item!);
  return copy;
}

export interface Progress {
  done: number;
  total: number;
}

/** Runs one cancellable task and keeps its result. */
export function useJob() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<{ files: File[]; note?: string } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);

  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(
    async (work: (signal: AbortSignal, onProgress: (done: number, total: number) => void) => Promise<{ files: File[]; note?: string }>) => {
      const abort = new AbortController();
      controller.current?.abort();
      controller.current = abort;
      const mine = ++generation.current;
      const current = () => generation.current === mine && !abort.signal.aborted;
      setBusy(true);
      setResult(null);
      setProgress(null);
      try {
        const out = await work(abort.signal, (done, total) => current() && setProgress({ done, total }));
        if (current()) setResult(out);
      } catch (err) {
        if (current()) toast(errorText(err), 'error');
      } finally {
        if (generation.current === mine) {
          setBusy(false);
          setProgress(null);
        }
      }
    },
    [],
  );

  const cancel = useCallback(() => {
    controller.current?.abort();
    generation.current++;
    setBusy(false);
    setProgress(null);
  }, []);

  /** Call when inputs change so an outdated result is not offered. */
  const reset = useCallback(() => {
    cancel();
    setResult(null);
  }, [cancel]);

  return { busy, progress, result, run, cancel, reset };
}

export type Job = ReturnType<typeof useJob>;
