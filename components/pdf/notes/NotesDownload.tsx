"use client";

import { useRouter } from "next/navigation";
import { formatBytes, useNotes } from "./NotesProvider";
import { BASE, Restoring, Summary, downloadBlob, useStepGuard } from "./shared";

export default function NotesDownload() {
  const router = useRouter();
  const ready = useStepGuard("selection");
  const {
    sources, selectedPages, sheetCount, paper, orientation, slidesPerSheet, preset,
    filename, setFilename, output, outputIsCurrent, previewUrl, loading, progress, error, info,
    generate, reset,
  } = useNotes();
  if (!ready) return <Restoring />;

  return (
    <>
      <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 5</span><h2>Generate & download</h2><p>Final output is reopened and checked before it becomes downloadable.</p></div></div>
      <div className="pdf-summary-grid">
        <Summary label="Source documents" value={String(sources.length)} />
        <Summary label="Selected slides" value={String(selectedPages.length)} />
        <Summary label="Output sheets" value={String(sheetCount)} />
        <Summary label="Paper" value={`${paper} · ${orientation}`} />
        <Summary label="Slides per sheet" value={String(slidesPerSheet)} />
        <Summary label="Enhancement" value={preset.replace("-", " ")} />
      </div>
      <label className="pdf-output-name"><span>Output filename</span><input className="pdf-input" value={filename} onChange={(event) => setFilename(event.target.value)} /></label>
      {progress && <div className="pdf-progress" role="status">{progress.phase === "preparing" ? `Preparing source ${progress.completed} of ${Math.max(1, progress.total - 1)}` : "Output validated"}<progress value={progress.completed} max={progress.total} /></div>}
      {error && <div className="pdf-message error" role="alert">{error}</div>}
      {info && <div className="pdf-message success" role="status">{info}</div>}
      <div className="pdf-action-row">
        <button className="pdf-button primary" disabled={loading || !sources.length || !selectedPages.length} onClick={() => void generate()}>{loading ? "Generating…" : output ? "Regenerate PDF" : "Generate PDF"}</button>
        {outputIsCurrent && output && <button className="pdf-button download" onClick={() => downloadBlob(output, filename || "studyforge-notes.pdf")}>Download {formatBytes(output.size)}</button>}
        <button className="pdf-button" onClick={() => router.push(`${BASE}/enhance`)} disabled={loading}>Back to settings</button>
        <button className="pdf-text-button" onClick={() => { reset(); router.push(`${BASE}/upload`); }} disabled={loading}>Start a new document</button>
      </div>
      {outputIsCurrent && previewUrl && <iframe className="pdf-output-preview" src={previewUrl} title="Generated PDF preview" />}
    </>
  );
}
