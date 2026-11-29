"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { pdfFile } from '@/lib/pdf/files';
import { crop, loadPdf, type Margins } from '@/lib/pdf/ops';
import { parseRanges } from '@/lib/pdf/ranges';
import { ACCEPT_PDF, FileDrop, NumberField, Segmented, ToolPage } from '@/components/pdf/controls';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PagePreview } from '@/components/pdf/PagePreview';

const ZERO: Margins = { top: 0, right: 0, bottom: 0, left: 0 };
const START: Margins = { top: 0.05, right: 0.05, bottom: 0.05, left: 0.05 };
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const MIN = 0.08;

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function dragMargins(start: Margins, handle: Handle, dx: number, dy: number): Margins {
  const clamp = (v: number, other: number) => Math.min(1 - other - MIN, Math.max(0, v));
  if (handle === 'move') {
    const x = Math.max(-start.left, Math.min(start.right, dx));
    const y = Math.max(-start.top, Math.min(start.bottom, dy));
    return { left: start.left + x, right: start.right - x, top: start.top + y, bottom: start.bottom - y };
  }
  const m = { ...start };
  if (handle.includes('w')) m.left = clamp(start.left + dx, start.right);
  if (handle.includes('e')) m.right = clamp(start.right - dx, start.left);
  if (handle.includes('n')) m.top = clamp(start.top + dy, start.bottom);
  if (handle.includes('s')) m.bottom = clamp(start.bottom - dy, start.top);
  return m;
}

function CropBox({ margins, onChange }: { margins: Margins; onChange: (m: Margins) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; handle: Handle; start: Margins } | null>(null);
  const down = (handle: Handle) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    frame.current!.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, handle, start: margins };
  };
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div
      ref={frame}
      className="crop-frame"
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const r = frame.current!.getBoundingClientRect();
        onChange(dragMargins(d.start, d.handle, (e.clientX - d.x) / r.width, (e.clientY - d.y) / r.height));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <div className="crop-box" style={{ top: pct(margins.top), right: pct(margins.right), bottom: pct(margins.bottom), left: pct(margins.left) }} onPointerDown={down('move')}>
        {HANDLES.map((h) => (
          <span key={h} className={`handle ${h}`} onPointerDown={down(h)} />
        ))}
      </div>
    </div>
  );
}

export default function Crop() {
  const { sources, loading, add } = useSources({ single: true, only: 'pdf' });
  const source = sources[0];
  const [page, setPage] = useState(0);
  const [margins, setMargins] = useState(START);
  const [scope, setScope] = useState<'all' | 'one' | 'list'>('all');
  const [list, setList] = useState('');
  const job = useJob();
  useIncomingFiles('crop', add);
  useEffect(() => setPage(0), [source]);
  useEffect(() => job.reset(), [source, margins, scope, list, scope === 'one' ? page : 0]);

  const run = () =>
    job.run(async () => {
      const s = source!;
      const pages = scope === 'all' ? Array.from({ length: s.pageCount }, (_, i) => i) : scope === 'one' ? [page] : [...new Set(parseRanges(list, s.pageCount).flat())];
      const doc = await loadPdf(await s.file.arrayBuffer(), s.name);
      return {
        files: [pdfFile(await crop(doc, margins, pages), `${s.name}-cropped.pdf`)],
        note: 'Cropped areas are hidden, not erased. Do not rely on cropping to remove private information.',
      };
    });

  return (
    <ToolPage title="Crop PDF" blurb="Drag the box over the part of the page you want to keep.">
      <FileDrop accept={ACCEPT_PDF} title={source ? 'Choose another PDF' : 'Choose a PDF'} onFiles={add} compact={!!source} />
      {loading && <p role="status">Opening…</p>}
      {source && (
        <div className="split-view">
          <PagePreview source={source} page={Math.min(page, source.pageCount - 1)} onPage={setPage}>
            {() => <CropBox margins={margins} onChange={setMargins} />}
          </PagePreview>
          <div>
            <div className="pair">
              {SIDES.map((side) => (
                <NumberField
                  key={side}
                  label={`Trim ${side} (%)`}
                  value={Math.round(margins[side] * 100)}
                  min={0}
                  max={90}
                  onChange={(v) => setMargins((m) => dragMargins(m, side[0] === 't' ? 'n' : side[0] === 'b' ? 's' : side[0] === 'l' ? 'w' : 'e', side === 'left' ? v / 100 - m.left : side === 'right' ? m.right - v / 100 : 0, side === 'top' ? v / 100 - m.top : side === 'bottom' ? m.bottom - v / 100 : 0))}
                />
              ))}
            </div>
            <button type="button" className="xbtn small" onClick={() => setMargins(ZERO)}>
              Reset box
            </button>
            <Segmented
              label="Apply to"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all' as const, label: 'All pages' },
                { value: 'one' as const, label: 'This page' },
                { value: 'list' as const, label: 'Chosen pages' },
              ]}
            />
            {scope === 'list' && (
              <label className="field">
                <span>Page numbers</span>
                <input type="text" value={list} placeholder="e.g. 1-3, 8" onChange={(e) => setList(e.target.value)} />
              </label>
            )}
            <JobPanel job={job} label="Crop PDF" onRun={run} disabled={Object.values(margins).every((v) => v === 0) || (scope === 'list' && !list.trim())} />
          </div>
        </div>
      )}
    </ToolPage>
  );
}
