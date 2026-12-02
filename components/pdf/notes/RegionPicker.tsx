"use client";

/**
 * Lets the student drag a rectangle over a logo or watermark on the current page.
 * The rectangle is kept as fractions of the page, so the same spot is cleared on every page.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { WipeRegion } from '@/lib/pdf/filters';

/** Edges this close (as a share of the page) to the page edge jump onto it, so no thin strip is left. */
const SNAP = 0.025;
const MIN = 0.01;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function snapRegion(r: WipeRegion): WipeRegion {
  let x0 = clamp01(r.x);
  let y0 = clamp01(r.y);
  let x1 = clamp01(r.x + r.w);
  let y1 = clamp01(r.y + r.h);
  if (x0 < SNAP) x0 = 0;
  if (y0 < SNAP) y0 = 0;
  if (x1 > 1 - SNAP) x1 = 1;
  if (y1 > 1 - SNAP) y1 = 1;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { x: round(x0), y: round(y0), w: round(Math.max(MIN, x1 - x0)), h: round(Math.max(MIN, y1 - y0)) };
}

export function RegionPicker({ image, ratio, initial, onApply, onClose }: { image: string | null; ratio: number; initial: WipeRegion | null; onApply: (r: WipeRegion) => void; onClose: () => void }) {
  const [region, setRegion] = useState<WipeRegion | null>(initial);
  const frame = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const point = (e: ReactPointerEvent) => {
    const box = frame.current!.getBoundingClientRect();
    return { x: clamp01((e.clientX - box.left) / box.width), y: clamp01((e.clientY - box.top) / box.height) };
  };
  const down = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = point(e);
    setRegion({ ...start.current, w: 0, h: 0 });
  };
  const move = (e: ReactPointerEvent) => {
    if (!start.current) return;
    const p = point(e);
    const s = start.current;
    setRegion({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => {
    start.current = null;
    setRegion((r) => (r && (r.w < MIN || r.h < MIN) ? initial : r));
  };

  const field = (key: keyof WipeRegion, label: string) => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        max={100}
        value={region ? Math.round(region[key] * 100) : 0}
        onChange={(e) => {
          const v = clamp01(Number(e.target.value) / 100);
          setRegion((r) => ({ x: 0, y: 0, w: 0.1, h: 0.1, ...r, [key]: v }));
        }}
      />
    </label>
  );

  const ready = region && region.w >= MIN && region.h >= MIN;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Select logo or watermark region">
      <div className="modal-card region">
        <h2>Select logo or watermark</h2>
        <p className="muted">Drag over the logo on the page. That area is painted white on every page. Edges near the page border snap to it.</p>
        <div className="region-stage">
          {image ? (
            <div ref={frame} className="region-frame" style={{ aspectRatio: String(ratio) }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="Current page" draggable={false} />
              {region && region.w > 0 && region.h > 0 && (
                <span className="region-box" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />
              )}
            </div>
          ) : (
            <p role="status">Preparing the page…</p>
          )}
        </div>
        <div className="region-fields">
          {field('x', 'Left %')}
          {field('y', 'Top %')}
          {field('w', 'Width %')}
          {field('h', 'Height %')}
        </div>
        <div className="region-actions">
          <button type="button" className="xbtn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="xbtn" onClick={() => setRegion(null)} disabled={!region}>
            Clear
          </button>
          <button type="button" className="xbtn primary" disabled={!ready} onClick={() => ready && onApply(snapRegion(region))}>
            Apply to all pages
          </button>
        </div>
      </div>
    </div>
  );
}
