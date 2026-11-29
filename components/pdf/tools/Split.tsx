"use client";

import { useEffect, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { pdfFile } from '@/lib/pdf/files';
import { chunk } from '@/lib/pdf/layout';
import { assemble, loadPdf } from '@/lib/pdf/ops';
import { parseRanges, toRangeText } from '@/lib/pdf/ranges';
import { ACCEPT_PDF, FileDrop, NumberField, Segmented, ToolPage } from '@/components/pdf/controls';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PageThumb } from '@/components/pdf/PageThumb';
import { throwIfAborted } from '@/lib/pdf/export';

type Mode = 'extract' | 'ranges' | 'every';

export default function Split() {
  const { sources, loading, add } = useSources({ single: true, only: 'pdf' });
  const source = sources[0];
  const [mode, setMode] = useState<Mode>('extract');
  const [text, setText] = useState('');
  const [every, setEvery] = useState(1);
  const job = useJob();
  useIncomingFiles('split', add);
  useEffect(() => setText(''), [source]);
  useEffect(() => job.reset(), [source, mode, text, every]);

  let picked = new Set<number>();
  try {
    if (source && text.trim()) picked = new Set(parseRanges(text, source.pageCount).flat());
  } catch {
    /* shown when the user runs the tool */
  }

  const toggle = (page: number) => {
    const next = new Set(picked);
    if (!next.delete(page)) next.add(page);
    setText(toRangeText(next));
  };

  const run = () =>
    job.run(async (signal) => {
      const s = source!;
      const all = Array.from({ length: s.pageCount }, (_, i) => i);
      const groups = mode === 'every' ? chunk(all, every) : mode === 'ranges' ? parseRanges(text, s.pageCount) : [parseRanges(text, s.pageCount).flat()];
      if (groups.length > 500) throw new Error('This would create more than 500 files. Use more pages per file.');
      const doc = await loadPdf(await s.file.arrayBuffer(), s.name);
      const files: File[] = [];
      for (const [i, group] of groups.entries()) {
        throwIfAborted(signal);
        const bytes = await assemble([doc], group.map((page) => ({ source: 0, page })));
        files.push(pdfFile(bytes, `${s.name}-${mode === 'extract' ? 'pages' : `part-${i + 1}`}.pdf`));
      }
      return { files };
    });

  return (
    <ToolPage title="Split PDF" blurb="Take out the pages you need, or cut one file into several.">
      <FileDrop accept={ACCEPT_PDF} title={source ? 'Choose another PDF' : 'Choose a PDF'} onFiles={add} compact={!!source} />
      {loading && <p role="status">Opening…</p>}
      {source && (
        <>
          <div className="options">
            <Segmented<Mode>
              label="How to split"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'extract', label: 'Pages into one file' },
                { value: 'ranges', label: 'One file per range' },
                { value: 'every', label: 'Equal parts' },
              ]}
            />
            {mode === 'every' ? (
              <NumberField label="Pages in each file" value={every} min={1} max={source.pageCount} onChange={setEvery} />
            ) : (
              <label className="field">
                <span>Pages ({source.pageCount} in this file)</span>
                <input type="text" value={text} placeholder="e.g. 1-3, 7, 10-" onChange={(e) => setText(e.target.value)} />
              </label>
            )}
          </div>
          <JobPanel job={job} label="Split file" onRun={run} disabled={mode !== 'every' && !text.trim()} zipName={`${source.name}-split.zip`} />
          {mode !== 'every' && (
            <ol className="pages">
              {Array.from({ length: source.pageCount }, (_, i) => (
                <li key={i}>
                  <button type="button" aria-pressed={picked.has(i)} onClick={() => toggle(i)}>
                    <PageThumb source={source} page={i} />
                    <span>{i + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </ToolPage>
  );
}
