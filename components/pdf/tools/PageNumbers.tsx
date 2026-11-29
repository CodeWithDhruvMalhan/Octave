"use client";

import { useEffect, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { pdfFile } from '@/lib/pdf/files';
import { mm } from '@/lib/pdf/layout';
import { addPageNumbers, formatNumber, loadPdf, type NumberingOptions } from '@/lib/pdf/ops';
import { ACCEPT_PDF, FileDrop, NumberField, Segmented, Select, Slider, ToolPage } from '@/components/pdf/controls';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PagePreview } from '@/components/pdf/PagePreview';

const FORMATS = [
  { value: '{n}', label: '1' },
  { value: '{n} / {total}', label: '1 / 10' },
  { value: 'Page {n}', label: 'Page 1' },
  { value: 'Page {n} of {total}', label: 'Page 1 of 10' },
  { value: 'custom', label: 'My own text' },
];

export default function PageNumbers() {
  const { sources, loading, add } = useSources({ single: true, only: 'pdf' });
  const source = sources[0];
  const [page, setPage] = useState(0);
  const [format, setFormat] = useState('{n}');
  const [custom, setCustom] = useState('Physics notes, page {n}');
  const [o, setO] = useState<Omit<NumberingOptions, 'format'>>({ vertical: 'bottom', horizontal: 'center', startAt: 1, skip: 0, size: 11, marginMm: 8 });
  const set = (patch: Partial<typeof o>) => setO((prev) => ({ ...prev, ...patch }));
  const text = format === 'custom' ? custom : format;
  const job = useJob();
  useIncomingFiles('page-numbers', add);
  useEffect(() => setPage(0), [source]);
  useEffect(() => job.reset(), [source, text, o]);

  const run = () =>
    job.run(async () => {
      const doc = await loadPdf(await source!.file.arrayBuffer(), source!.name);
      return { files: [pdfFile(await addPageNumbers(doc, { ...o, format: text }), `${source!.name}-numbered.pdf`)] };
    });

  const shown = Math.min(page, (source?.pageCount ?? 1) - 1);

  return (
    <ToolPage title="Page numbers" blurb="Add numbers or a short line of text to every page.">
      <FileDrop accept={ACCEPT_PDF} title={source ? 'Choose another PDF' : 'Choose a PDF'} onFiles={add} compact={!!source} />
      {loading && <p role="status">Opening…</p>}
      {source && (
        <div className="split-view">
          <PagePreview source={source} page={shown} onPage={setPage}>
            {(size) => {
              if (shown < o.skip) return null;
              const label = formatNumber(text, o.startAt + shown - o.skip, o.startAt + source.pageCount - o.skip - 1);
              const x = (mm(o.marginMm) / size.w) * 100;
              const y = (mm(o.marginMm) / size.h) * 100;
              return (
                <span
                  className="number-mark"
                  style={{
                    [o.vertical]: `${y}%`,
                    ...(o.horizontal === 'center' ? { left: '50%', transform: 'translateX(-50%)' } : { [o.horizontal]: `${x}%` }),
                    fontSize: `${(o.size / size.w) * 100}cqw`,
                  }}
                >
                  {label}
                </span>
              );
            }}
          </PagePreview>
          <div>
            <Select label="Style" value={format} options={FORMATS} onChange={setFormat} />
            {format === 'custom' && (
              <label className="field">
                <span>Text. {'{n}'} is the page number, {'{total}'} the count.</span>
                <input type="text" maxLength={80} value={custom} onChange={(e) => setCustom(e.target.value)} />
              </label>
            )}
            <Segmented
              label="Position"
              value={o.vertical}
              onChange={(vertical) => set({ vertical })}
              options={[
                { value: 'top' as const, label: 'Header' },
                { value: 'bottom' as const, label: 'Footer' },
              ]}
            />
            <Segmented
              label="Alignment"
              value={o.horizontal}
              onChange={(horizontal) => set({ horizontal })}
              options={[
                { value: 'left' as const, label: 'Left' },
                { value: 'center' as const, label: 'Centre' },
                { value: 'right' as const, label: 'Right' },
              ]}
            />
            <div className="pair">
              <NumberField label="First number" value={o.startAt} min={0} max={9999} onChange={(startAt) => set({ startAt })} />
              <NumberField label="Pages to skip" value={o.skip} min={0} max={source.pageCount - 1} onChange={(skip) => set({ skip })} />
            </div>
            <Slider label="Text size" min={7} max={28} value={o.size} format={(v) => `${v} pt`} onChange={(size) => set({ size })} />
            <Slider label="Distance from edge" min={2} max={30} value={o.marginMm} format={(v) => `${v} mm`} onChange={(marginMm) => set({ marginMm })} />
            <JobPanel job={job} label="Add page numbers" onRun={run} disabled={!text.trim()} />
          </div>
        </div>
      )}
    </ToolPage>
  );
}
