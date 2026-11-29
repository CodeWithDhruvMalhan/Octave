"use client";

/** The action button, progress bar and finished files shared by every tool. */
import { useEffect, useRef } from 'react';
import { useSendFiles } from '@/components/pdf/handoff';
import { download, formatBytes, isPdf, zipFiles } from '@/lib/pdf/files';
import { Icon } from '@/components/pdf/icons';
import { errorText, toast } from '@/components/pdf/toast';
import type { Job } from '@/components/pdf/hooks';

export function JobPanel({ job, label, onRun, disabled, zipName = 'studyforge-files.zip', offerNotes = true }: { job: Job; label: string; onRun: () => void; disabled?: boolean; zipName?: string; offerNotes?: boolean }) {
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (job.result) result.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [job.result]);

  return (
    <div className="job">
      {job.busy ? (
        <div className="progress" role="status">
          <progress max={job.progress?.total ?? 1} value={job.progress ? job.progress.done : undefined} />
          <span>{job.progress ? `Page ${job.progress.done} of ${job.progress.total}` : 'Working…'}</span>
          <button type="button" className="xbtn" onClick={job.cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="xbtn primary big" onClick={onRun} disabled={disabled}>
          {label}
        </button>
      )}
      {job.result && (
        <div ref={result}>
          <Results files={job.result.files} note={job.result.note} zipName={zipName} offerNotes={offerNotes} />
        </div>
      )}
    </div>
  );
}

function Results({ files, note, zipName, offerNotes }: { files: File[]; note?: string; zipName: string; offerNotes: boolean }) {
  const send = useSendFiles();
  const pdfs = files.filter(isPdf);
  return (
    <section className="results" aria-label="Finished files">
      <h2>Ready</h2>
      {note && <p>{note}</p>}
      <ul>
        {files.slice(0, 30).map((f, i) => (
          <li key={i}>
            <span className="name">{f.name}</span>
            <span className="muted">{formatBytes(f.size)}</span>
            <button type="button" className="xbtn small" onClick={() => download(f)}>
              <Icon name="download" size={16} />
              Download
            </button>
          </li>
        ))}
      </ul>
      {files.length > 30 && <p className="muted">{files.length - 30} more files are included in the zip.</p>}
      <div className="row">
        {files.length > 1 && (
          <button type="button" className="xbtn primary" onClick={() => zipFiles(files, zipName).then(download, (e) => toast(errorText(e), 'error'))}>
            Download all as zip
          </button>
        )}
        {pdfs.length > 0 && offerNotes && (
          <button type="button" className="xbtn" onClick={() => send('notes', pdfs)}>
            Open in Clean notes
          </button>
        )}
      </div>
    </section>
  );
}
