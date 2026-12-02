"use client";

import { useEffect, useRef, useState } from 'react';
import { filterCanvas } from '@/lib/pdf/filter-client';
import type { FilterSettings } from '@/lib/pdf/filters';
import type { PageRef } from '@/lib/pdf/export';
import { chunk, fit, keepsOwnSize, notesProblem, overlayMarks, paperMarks, planSheet, type LayoutSettings, type Mark } from '@/lib/pdf/layout';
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

const shade = (gray: number) => {
  const v = Math.round(gray * 255);
  return `rgb(${v}, ${v}, ${v})`;
};

/** Draws layout marks (the same ones the PDF gets) onto the preview canvas. */
function drawMarks(ctx: CanvasRenderingContext2D, marks: Mark[], height: number, k: number) {
  for (const m of marks) {
    ctx.strokeStyle = shade(m.gray);
    ctx.fillStyle = shade(m.gray);
    if (m.kind === 'line') {
      ctx.lineWidth = Math.max(1, m.width * k);
      ctx.beginPath();
      ctx.moveTo(m.x1 * k, (height - m.y1) * k);
      ctx.lineTo(m.x2 * k, (height - m.y2) * k);
      ctx.stroke();
    } else if (m.kind === 'dot') {
      ctx.beginPath();
      ctx.arc(m.x * k, (height - m.y) * k, Math.max(1, m.r * k), 0, Math.PI * 2);
      ctx.fill();
    } else if (m.kind === 'rect') {
      ctx.lineWidth = Math.max(1, m.width * k);
      ctx.beginPath();
      const x = m.x * k;
      const y = (height - m.y - m.h) * k;
      if (m.radius > 0) ctx.roundRect(x, y, m.w * k, m.h * k, m.radius * k);
      else ctx.rect(x, y, m.w * k, m.h * k);
      ctx.stroke();
    } else {
      ctx.font = `${m.size * k}px sans-serif`;
      ctx.textAlign = m.align;
      const x = m.x * k;
      const y = (height - m.y) * k;
      if (m.backdrop) {
        const width = ctx.measureText(m.text).width;
        const left = m.align === 'left' ? x : m.align === 'right' ? x - width : x - width / 2;
        ctx.fillStyle = '#fff';
        ctx.fillRect(left - 2 * k, y - m.size * k, width + 4 * k, (m.size + 3) * k);
        ctx.fillStyle = shade(m.gray);
      }
      ctx.fillText(m.text, x, y);
    }
  }
}

/** Draws the output sheet that contains the current page. */
export function useSheetPreview(pages: PageRef[], currentKey: string, filters: FilterSettings, layout: LayoutSettings, enabled: boolean) {
  const [sheet, setSheet] = useState<{ url: string; index: number; total: number; problem: string | null } | null>(null);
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
        const first = keepsOwnSize(layout) ? group[0]! : pages[0]!;
        const plan = planSheet(layout, await first.source.size(first.page));
        const k = 1100 / Math.max(plan.width, plan.height);
        const canvas = newCanvas(plan.width * k, plan.height * k);
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawMarks(ctx, paperMarks(layout.paperStyle, plan.width, plan.height, plan.margin), plan.height, k);
        for (let i = 0; i < group.length; i++) {
          const ref = group[i]!;
          const size = await ref.source.size(ref.page);
          const box = fit(plan.cells[i]!, size.w, size.h);
          const page = await ref.source.render(ref.page, (box.w * k) / size.w);
          await filterCanvas(page, filters);
          if (!alive) return;
          ctx.drawImage(page, box.x * k, (plan.height - box.y - box.h) * k, box.w * k, box.h * k);
        }
        drawMarks(ctx, overlayMarks(layout, plan, { sheet: index, sheets: sheets.length, count: group.length }, pages.length), plan.height, k);
        if (alive) setSheet({ url: canvas.toDataURL('image/jpeg', 0.9), index, total: sheets.length, problem: notesProblem(layout, plan) });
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
