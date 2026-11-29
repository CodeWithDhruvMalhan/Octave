"use client";

import { useEffect, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { canvasToBlob } from '@/lib/pdf/files';
import { throwIfAborted } from '@/lib/pdf/export';
import { parseRanges } from '@/lib/pdf/ranges';
import { ACCEPT_PDF, FileDrop, Segmented, ToolPage } from '@/components/pdf/controls';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';

export default function PdfToJpg() {
  const { sources, loading, add } = useSources({ single: true, only: 'pdf' });
  const source = sources[0];
  const [dpi, setDpi] = useState(150);
  const [type, setType] = useState<'jpg' | 'png'>('jpg');
  const [range, setRange] = useState('');
  const job = useJob();
  useIncomingFiles('pdf-to-jpg', add);
  useEffect(() => setRange(''), [source]);
  useEffect(() => job.reset(), [source, dpi, type, range]);

  const run = () =>
    job.run(async (signal, onProgress) => {
      const s = source!;
      const pages = range.trim() ? [...new Set(parseRanges(range, s.pageCount).flat())] : Array.from({ length: s.pageCount }, (_, i) => i);
      const files: File[] = [];
      const digits = String(s.pageCount).length;
      for (const [i, page] of pages.entries()) {
        throwIfAborted(signal);
        const canvas = await s.render(page, dpi / 72, true);
        const mime = type === 'jpg' ? 'image/jpeg' : 'image/png';
        const blob = await canvasToBlob(canvas, mime, 0.9);
        files.push(new File([blob], `${s.name}-page-${String(page + 1).padStart(digits, '0')}.${type}`, { type: mime }));
        canvas.width = canvas.height = 0;
        onProgress(i + 1, pages.length);
      }
      return { files };
    });

  return (
    <ToolPage title="PDF to JPG" blurb="Save pages as pictures you can share or paste anywhere.">
      <FileDrop accept={ACCEPT_PDF} title={source ? 'Choose another PDF' : 'Choose a PDF'} onFiles={add} compact={!!source} />
      {loading && <p role="status">Opening…</p>}
      {source && (
        <div className="options">
          <p>
            <strong>{source.name}</strong>, {source.pageCount} {source.pageCount === 1 ? 'page' : 'pages'}
          </p>
          <Segmented
            label="Picture quality"
            value={dpi}
            onChange={setDpi}
            options={[
              { value: 96, label: 'Screen' },
              { value: 150, label: 'Good' },
              { value: 220, label: 'Print' },
            ]}
          />
          <Segmented
            label="Format"
            value={type}
            onChange={setType}
            options={[
              { value: 'jpg' as const, label: 'JPG' },
              { value: 'png' as const, label: 'PNG' },
            ]}
          />
          <label className="field">
            <span>Pages (leave empty for all)</span>
            <input type="text" value={range} placeholder="e.g. 1-3, 8" onChange={(e) => setRange(e.target.value)} />
          </label>
          <JobPanel job={job} label="Convert to pictures" onRun={run} zipName={`${source.name}-pictures.zip`} />
        </div>
      )}
    </ToolPage>
  );
}
