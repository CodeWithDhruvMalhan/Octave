"use client";

/** On-screen previews. They use the same filters, layout and marks as the finished PDF. */
import { useEffect, useRef, useState } from 'react';
import type { PageRef } from '@/lib/pdf/export';
import { filterCanvas } from '@/lib/pdf/filter-client';
import { isNeutral, type FilterSettings } from '@/lib/pdf/filters';
import { chunk, keepsOwnSize, perSheet, placeSlide, planSheet, type Box, type LayoutSettings } from '@/lib/pdf/layout';
import { ROUND, overMarks, underMarks } from '@/lib/pdf/marks';
import { paintMarks } from '@/lib/pdf/paint';
import { PRESETS, withPreset } from '@/lib/pdf/presets';
import { newCanvas, type Source } from '@/lib/pdf/source';

export const pageKey = (source: Source, page: number) => `${source.id}:${page}`;

/** Slides are previewed at this size, large enough to judge thin writing. */
export const PREVIEW_SIZE = 1200;
const SHEET_SIZE = 1500;

function remember<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>, limit: number): Promise<T> {
  let value = cache.get(key);
  if (value) cache.delete(key);
  else {
    value = make();
    value.catch(() => cache.delete(key));
  }
  cache.set(key, value);
  if (cache.size > limit) cache.delete(cache.keys().next().value!);
  return value;
}

const originals = new Map<string, Promise<HTMLCanvasElement>>();
const results = new Map<string, Promise<{ canvas: HTMLCanvasElement; inkBefore: number; inkAfter: number }>>();

export function originalPage(ref: PageRef, longSide: number) {
  return remember(
    originals,
    `${pageKey(ref.source, ref.page)}@${longSide}`,
    async () => {
      const size = await ref.source.size(ref.page);
      return ref.source.render(ref.page, longSide / Math.max(size.w, size.h));
    },
    40,
  );
}

export function cleanedPage(ref: PageRef, longSide: number, filters: FilterSettings) {
  return remember(
    results,
    `${pageKey(ref.source, ref.page)}@${longSide}@${JSON.stringify(filters)}`,
    async () => {
      const from = await originalPage(ref, longSide);
      const canvas = newCanvas(from.width, from.height);
      canvas.getContext('2d', { willReadFrequently: true })!.drawImage(from, 0, 0);
      const ink = await filterCanvas(canvas, filters);
      return { canvas, inkBefore: ink.inkBefore, inkAfter: ink.inkAfter };
    },
    60,
  );
}

/** Runs `work` shortly after `signature` changes and keeps only the newest answer. */
function useLatest<T>(signature: string, work: (alive: () => boolean) => Promise<T>, delay = 120) {
  const [value, setValue] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(work);
  latest.current = work;
  useEffect(() => {
    if (!signature) {
      setValue(null);
      setBusy(false);
      return;
    }
    let alive = true;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const out = await latest.current(() => alive);
        if (alive) setValue(out);
      } catch {
        /* the file was removed, or the page could not be drawn */
        if (alive) setValue(null);
      } finally {
        if (alive) setBusy(false);
      }
    }, delay);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [signature, delay]);
  return { value, busy };
}

/** One page before and after cleaning. */
export function useCompare(ref: PageRef | undefined, filters: FilterSettings) {
  const signature = ref ? `${pageKey(ref.source, ref.page)}@${JSON.stringify(filters)}` : '';
  return useLatest(signature, async () => {
    const before = await originalPage(ref!, PREVIEW_SIZE);
    const after = await cleanedPage(ref!, PREVIEW_SIZE, filters);
    return {
      before: before.toDataURL('image/jpeg', 0.92),
      after: after.canvas.toDataURL('image/png'),
      ratio: before.width / before.height,
    };
  });
}

/** A small picture of the same page under every preset. */
export function usePresetThumbs(ref: PageRef | undefined, filters: FilterSettings) {
  const extras = JSON.stringify([filters.inkWeight, filters.keepPictures, filters.covers]);
  const signature = ref ? `${pageKey(ref.source, ref.page)}@${extras}` : '';
  return useLatest(
    signature,
    async (alive) => {
      const urls: Record<string, string> = {};
      for (const p of PRESETS) {
        if (!alive()) break;
        const f = withPreset(filters, p.id);
        const page = await cleanedPage(ref!, 520, isNeutral(f) ? { ...f, covers: [] } : f);
        urls[p.id] = page.canvas.toDataURL('image/jpeg', 0.85);
      }
      return urls;
    },
    250,
  ).value;
}

export interface SheetPreview {
  url: string;
  index: number;
  total: number;
  landscape: boolean;
  /** where the notes box sits, if there is one */
  notes: 'left' | 'right' | 'above' | 'below' | null;
}

/** Draws one finished sheet. */
export function useSheetPreview(pages: PageRef[], index: number, filters: FilterSettings, layout: LayoutSettings) {
  const count = perSheet(layout);
  const sheets = chunk(pages, count);
  const at = Math.min(Math.max(0, index), Math.max(0, sheets.length - 1));
  const group = sheets[at];
  const signature = group
    ? JSON.stringify([group.map((p) => pageKey(p.source, p.page)), at, sheets.length, pages.length, filters, layout])
    : '';

  return useLatest<SheetPreview>(signature, async (alive) => {
    const own = keepsOwnSize(layout);
    const first = own ? group![0]! : pages[0]!;
    const plan = planSheet(layout, await first.source.size(first.page));
    const k = SHEET_SIZE / Math.max(plan.width, plan.height);
    const canvas = newCanvas(plan.width * k, plan.height * k);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    paintMarks(ctx, underMarks(layout, plan), k, plan.height);
    const placed: Box[] = [];
    for (let i = 0; i < group!.length; i++) {
      const ref = group![i]!;
      const box = placeSlide(layout, plan.cells[i]!, await ref.source.size(ref.page));
      placed.push(box);
      const page = await cleanedPage(ref, PREVIEW_SIZE, filters);
      if (!alive()) break;
      ctx.save();
      if (!own && layout.separation === 'rounded') {
        ctx.beginPath();
        ctx.roundRect(box.x * k, (plan.height - box.y - box.h) * k, box.w * k, box.h * k, ROUND * k);
        ctx.clip();
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(page.canvas, box.x * k, (plan.height - box.y - box.h) * k, box.w * k, box.h * k);
      ctx.restore();
    }
    paintMarks(ctx, overMarks(layout, plan, placed, { firstSlide: at * count + 1, slides: pages.length, sheet: at, sheets: sheets.length }), k, plan.height);
    const cell = plan.cells[0]!;
    const n = plan.notes;
    return {
      url: canvas.toDataURL('image/jpeg', 0.93),
      index: at,
      total: sheets.length,
      landscape: plan.width > plan.height,
      notes: !n ? null : n.w < plan.content.w - 1 ? (n.x > cell.x ? 'right' : 'left') : n.y > cell.y ? 'above' : 'below',
    };
  });
}

const SAMPLES = 10;

/** Estimates ink saved by cleaning an even sample of the selected pages. */
export function useInkEstimate(pages: PageRef[], filters: FilterSettings) {
  const signature = pages.length ? JSON.stringify([pages.map((p) => pageKey(p.source, p.page)).join(), filters]) : '';
  const { value, busy } = useLatest(
    signature,
    async (alive) => {
      const count = Math.min(SAMPLES, pages.length);
      let before = 0;
      let after = 0;
      for (let i = 0; i < count && alive(); i++) {
        const r = await cleanedPage(pages[Math.floor((i * pages.length) / count)]!, 360, filters);
        before += r.inkBefore;
        after += r.inkAfter;
      }
      return before > 0 ? { saved: Math.round((1 - after / before) * 100), sampled: count } : null;
    },
    500,
  );
  return busy ? null : value;
}
