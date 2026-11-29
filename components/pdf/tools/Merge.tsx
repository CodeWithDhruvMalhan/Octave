"use client";

import { useEffect } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { pdfFile } from '@/lib/pdf/files';
import { assemble, loadPdf, type PagePick } from '@/lib/pdf/ops';
import { ACCEPT_PDF, FileDrop, ToolPage } from '@/components/pdf/controls';
import { FileList } from '@/components/pdf/FileList';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';

export default function Merge() {
  const { sources, loading, add, remove, move } = useSources({ only: 'pdf' });
  const job = useJob();
  useIncomingFiles('merge', add);
  useEffect(() => job.reset(), [sources]);

  const run = () =>
    job.run(async () => {
      const docs = [];
      const picks: PagePick[] = [];
      for (const [i, s] of sources.entries()) {
        const doc = await loadPdf(await s.file.arrayBuffer(), s.name);
        docs.push(doc);
        doc.getPageIndices().forEach((page) => picks.push({ source: i, page }));
      }
      return { files: [pdfFile(await assemble(docs, picks), 'merged.pdf')], note: `${picks.length} pages from ${docs.length} files.` };
    });

  return (
    <ToolPage title="Merge PDF" blurb="Join several PDFs into one, in the order you choose.">
      <FileDrop multiple accept={ACCEPT_PDF} title="Add PDFs" onFiles={add} compact={sources.length > 0} />
      {loading && <p role="status">Opening…</p>}
      {sources.length > 0 && (
        <>
          <FileList sources={sources} onMove={move} onRemove={remove} />
          <JobPanel job={job} label="Merge files" onRun={run} disabled={sources.length < 2 || loading} />
          {sources.length < 2 && <p className="muted">Add one more PDF to merge.</p>}
        </>
      )}
    </ToolPage>
  );
}
