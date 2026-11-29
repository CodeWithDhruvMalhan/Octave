"use client";

import { useEffect, useRef, useState } from 'react';
import { filterCanvas } from '@/lib/pdf/filter-client';
import type { FilterSettings } from '@/lib/pdf/filters';
import type { PageRef } from '@/lib/pdf/export';
import { chunk, fit, planSheet, type LayoutSettings } from '@/lib/pdf/layout';
import { newCanvas, type Source } from '@/lib/pdf/source';

export const pageKey = (source: Source, page: number) => `${source.id}:${page}`;

async function renderLong(ref: PageRef, longSide: number) {
  const size = await ref.source.size(ref.page);
  return ref.source.render(ref.page, longSide / Math.max(size.w, size.h));
}

export interface ComparePair {
  key: string;
  before: string;
  after: string;
  ratio: number;
}

export function useCompare(ref: PageRef | undefined, filters: FilterSettings, enabled: boolean) {
  const [pair, setPair] = useState<ComparePair | null>(null);
  const [busy, setBusy] = useState(false);
  const base = useRef<{ key: string; canvas: HTMLCanvasElement; url: string } | null>(null);
  const key = ref ? pageKey(ref.source, ref.page) : '';

  useEffect(() => {
    if (!ref || !enabled) return;
    let alive = true;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        if (base.current?.key !== key) {
          const canvas = await renderLong(ref, 1200);
          if (!alive) return;
          base.current = { key, canvas, url: canvas.toDataURL('image/jpeg', 0.9) };
        }
        const original = base.current;
        const copy = newCanvas(original.canvas.width, original.canvas.height);
        copy.getContext('2d', { willReadFrequently: true })!.drawImage(original.canvas, 0, 0);
        await filterCanvas(copy, filters);
        if (!alive) return;
        setPair({ key, before: original.url, after: copy.toDataURL('image/jpeg', 0.9), ratio: copy.width / copy.height });
      } catch {
        if (alive) setPair(null);
      } finally {
        if (alive) setBusy(false);
      }
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, filters, enabled]);

  return { pair: ref ? pair : null, busy };
}

const SAMPLES = 12;

/** Estimates ink saved by filtering an even sample of the selected pages. */
export function useInkEstimate(pages: PageRef[], filters: FilterSettings) {
  const [estimate, setEstimate] = useState<{ saved: number; sampled: number } | null>(null);
  const small = useRef(new Map<string, HTMLCanvasElement>());
  const signature = pages.map((p) => pageKey(p.source, p.page)).join();

  useEffect(() => {
    setEstimate(null);
    if (!pages.length) {
      small.current.clear();
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const count = Math.min(SAMPLES, pages.length);
        let before = 0;
        let after = 0;
        for (let i = 0; i < count; i++) {
          const ref = pages[Math.floor((i * pages.length) / count)]!;
          const key = pageKey(ref.source, ref.page);
          let canvas = small.current.get(key);
          if (!canvas) {
            canvas = await renderLong(ref, 360);
            small.current.set(key, canvas);
          }
          if (!alive) return;
          const copy = newCanvas(canvas.width, canvas.height);
          copy.getContext('2d', { willReadFrequently: true })!.drawImage(canvas, 0, 0);
          const r = await filterCanvas(copy, filters);
          before += r.inkBefore;
          after += r.inkAfter;
        }
        if (alive && before > 0) setEstimate({ saved: Math.round((1 - after / before) * 100), sampled: count });
      } catch {
        /* estimate is optional */
      }
    }, 600);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [signature, filters]);

  return estimate;
}

/** Draws the output sheet that contains the current page. */
export function useSheetPreview(pages: PageRef[], currentKey: string, filters: FilterSettings, layout: LayoutSettings, enabled: boolean) {
  const [sheet, setSheet] = useState<{ url: string; index: number; total: number } | null>(null);
  const sheets = chunk(pages, layout.perSheet);
  const index = Math.max(0, sheets.findIndex((s) => s.some((p) => pageKey(p.source, p.page) === currentKey)));
  const group = sheets[index];
  const signature = group?.map((p) => pageKey(p.source, p.page)).join() ?? '';

  useEffect(() => {
    if (!enabled || !group || !pages.length) {
      setSheet(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const own = layout.perSheet === 1 && layout.paper === 'source';
        const first = own ? group[0]! : pages[0]!;
        const plan = planSheet(layout, await first.source.size(first.page));
        const k = 1100 / Math.max(plan.width, plan.height);
        const canvas = newCanvas(plan.width * k, plan.height * k);
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < group.length; i++) {
          const ref = group[i]!;
          const size = await ref.source.size(ref.page);
          const box = fit(plan.cells[i]!, size.w, size.h);
          const page = await ref.source.render(ref.page, (box.w * k) / size.w);
          await filterCanvas(page, filters);
          if (!alive) return;
          const x = box.x * k;
          const y = (plan.height - box.y - box.h) * k;
          ctx.drawImage(page, x, y, box.w * k, box.h * k);
          if (layout.border) {
            ctx.strokeStyle = '#8c8c8c';
            ctx.strokeRect(x, y, box.w * k, box.h * k);
          }
        }
        if (layout.sheetNumbers) {
          ctx.fillStyle = '#404040';
          ctx.font = `${9 * k}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(`${index + 1} / ${sheets.length}`, canvas.width / 2, canvas.height - 7 * k);
        }
        if (alive) setSheet({ url: canvas.toDataURL('image/jpeg', 0.9), index, total: sheets.length });
      } catch {
        if (alive) setSheet(null);
      }
    }, 150);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [signature, filters, layout, enabled, index, sheets.length]);

  return sheet;
}
