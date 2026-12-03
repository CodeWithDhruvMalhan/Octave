"use client";

import { useEffect, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { canvasToBytes, pdfFile } from '@/lib/pdf/files';
import { throwIfAborted } from '@/lib/pdf/export';
import { imagesToPdf, type EncodedImage, type ImagePageOptions } from '@/lib/pdf/ops';
import { ACCEPT_IMAGES, FileDrop, Segmented, Slider, ToolPage } from '@/components/pdf/controls';
import { FileList } from '@/components/pdf/FileList';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';

export default function JpgToPdf() {
  const { sources, loading, add, remove, move } = useSources({ only: 'image' });
  const [o, setO] = useState<ImagePageOptions>({ paper: 'a4', orientation: 'auto', marginMm: 8 });
  const set = (patch: Partial<ImagePageOptions>) => setO((p) => ({ ...p, ...patch }));
  const job = useJob();
  useIncomingFiles('jpg-to-pdf', add);
  useEffect(() => job.reset(), [sources, o]);

  const run = () =>
    job.run(async (signal, onProgress) => {
      const images: EncodedImage[] = [];
      for (const [i, s] of sources.entries()) {
        throwIfAborted(signal);
        // redrawing applies camera rotation and handles WebP and other formats
        const canvas = await s.render(0, 4);
        const png = /png|gif/i.test(s.file.type);
        images.push({ type: png ? 'png' : 'jpg', bytes: await canvasToBytes(canvas, png ? 'image/png' : 'image/jpeg', 0.92) });
        canvas.width = canvas.height = 0;
        onProgress(i + 1, sources.length);
      }
      return { files: [pdfFile(await imagesToPdf(images, o), `${sources[0]!.name}.pdf`)] };
    });

  return (
    <ToolPage title="JPG to PDF" blurb="Turn photos and screenshots into one PDF, one picture per page.">
      <FileDrop multiple accept={ACCEPT_IMAGES} title="Add pictures" onFiles={add} compact={sources.length > 0} />
      {loading && <p role="status">Opening…</p>}
      {sources.length > 0 && (
        <div className="options">
          <FileList sources={sources} onMove={move} onRemove={remove} />
          <Segmented<ImagePageOptions['paper']>
            label="Page size"
            value={o.paper}
            onChange={(paper) => set({ paper })}
            options={[
              { value: 'a4', label: 'A4' },
              { value: 'letter', label: 'Letter' },
              { value: 'fit', label: 'Same as picture' },
            ]}
          />
          {o.paper !== 'fit' && (
            <Segmented<ImagePageOptions['orientation']>
              label="Orientation"
              value={o.orientation}
              onChange={(orientation) => set({ orientation })}
              options={[
                { value: 'auto', label: 'Match picture' },
                { value: 'portrait', label: 'Portrait' },
                { value: 'landscape', label: 'Landscape' },
              ]}
            />
          )}
          <Slider label="Margin" min={0} max={30} value={o.marginMm} format={(v) => `${v} mm`} onChange={(marginMm) => set({ marginMm })} />
          <p className="muted">Need to whiten shadows in photos of pages? Use Clean notes with the Scan or photo preset.</p>
          <JobPanel job={job} label="Create PDF" onRun={run} disabled={loading} />
        </div>
      )}
    </ToolPage>
  );
}
