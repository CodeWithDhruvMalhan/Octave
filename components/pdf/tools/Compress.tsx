"use client";

import { useEffect, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { formatBytes, pdfFile } from '@/lib/pdf/files';
import { NEUTRAL } from '@/lib/pdf/filters';
import { exportPdf, throwIfAborted, type Quality } from '@/lib/pdf/export';
import { DEFAULT_LAYOUT } from '@/lib/pdf/layout';
import { loadPdf } from '@/lib/pdf/ops';
import { openSource, type Source } from '@/lib/pdf/source';
import { ACCEPT_PDF, FileDrop, ToolPage } from '@/components/pdf/controls';
import { FileList } from '@/components/pdf/FileList';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';

type Level = 'safe' | 'balanced' | 'small';

const LEVELS: { id: Level; name: string; hint: string }[] = [
  { id: 'safe', name: 'Gentle', hint: 'Text stays selectable. Saves a little, sometimes nothing.' },
  { id: 'balanced', name: 'Balanced', hint: 'Pages become pictures. Good for slides and scans.' },
  { id: 'small', name: 'Smallest', hint: 'Lower picture quality. Best for sending on chat apps.' },
];

async function compressOne(source: Source, level: Level, signal: AbortSignal, onPage: (done: number) => void): Promise<Uint8Array> {
  if (level === 'safe') {
    const doc = await loadPdf(await source.file.arrayBuffer(), source.name);
    return doc.save({ useObjectStreams: true });
  }
  const quality: Quality = level === 'balanced' ? { id: 'standard', name: '', dpi: 120, jpeg: 0.68 } : { id: 'draft', name: '', dpi: 90, jpeg: 0.5 };
  // presenting each page as a picture makes the exporter rasterise it at the chosen quality
  const pages = Array.from({ length: source.pageCount }, (_, page) => ({ source: { ...source, kind: 'image' as const }, page }));
  return exportPdf(pages, { filters: NEUTRAL, layout: DEFAULT_LAYOUT, quality, signal, onProgress: onPage });
}

export default function Compress() {
  const { sources, loading, add, remove, move } = useSources({ only: 'pdf' });
  const [level, setLevel] = useState<Level>('balanced');
  const job = useJob();
  useIncomingFiles('compress', add);
  useEffect(() => job.reset(), [sources, level]);

  const run = () =>
    job.run(async (signal, onProgress) => {
      const total = sources.reduce((n, s) => n + s.pageCount, 0);
      const files: File[] = [];
      const notes: string[] = [];
      let before = 0;
      for (const s of sources) {
        throwIfAborted(signal);
        const bytes = await compressOne(s, level, signal, (done) => onProgress(before + done, total));
        before += s.pageCount;
        if (bytes.length >= s.file.size) {
          notes.push(`${s.name} is already as small as this level can make it, so no new file was made.`);
        } else {
          files.push(pdfFile(bytes, `${s.name}-small.pdf`));
          notes.push(`${s.name}: ${formatBytes(s.file.size)} to ${formatBytes(bytes.length)}, ${Math.round((1 - bytes.length / s.file.size) * 100)}% smaller.`);
        }
      }
      return { files, note: notes.join(' ') };
    });

  return (
    <ToolPage title="Compress PDF" blurb="Make files smaller so they are easier to share and store.">
      <FileDrop multiple accept={ACCEPT_PDF} title="Add PDFs" onFiles={add} compact={sources.length > 0} />
      {loading && <p role="status">Opening…</p>}
      {sources.length > 0 && (
        <>
          <FileList sources={sources} onMove={move} onRemove={remove} />
          <fieldset className="choices">
            <legend>Compression level</legend>
            {LEVELS.map((l) => (
              <label key={l.id}>
                <input type="radio" name="level" checked={level === l.id} onChange={() => setLevel(l.id)} />
                <span>
                  <strong>{l.name}</strong>
                  <span className="muted">{l.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <JobPanel job={job} label="Compress" onRun={run} disabled={loading} zipName="compressed.zip" />
        </>
      )}
    </ToolPage>
  );
}
