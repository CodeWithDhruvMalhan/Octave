"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { formatBytes, useNotes } from "./NotesProvider";
import { BASE, Restoring, WizardActions, useStepGuard } from "./shared";

export default function NotesReorder() {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const ready = useStepGuard("files");
  const { sources, pageCount, loading, possibleDuplicate, addPdfs, removeSource, moveSource, clearSources } = useNotes();
  if (!ready) return <Restoring />;

  return (
    <>
      <div className="pdf-wizard-title">
        <div><span className="pdf-kicker">STAGE 2</span><h2>Reorder & merge</h2><p>Documents are combined in this order; original pages are not rasterized.</p></div>
        <div className="pdf-row-actions">
          <button className="pdf-button" onClick={() => picker.current?.click()}>+ Add PDFs</button>
          <button className="pdf-button" onClick={() => { if (window.confirm("Remove all uploaded PDFs?")) { clearSources(); router.push(`${BASE}/upload`); } }}>Clear all</button>
        </div>
      </div>
      <input ref={picker} className="sr-only" type="file" accept="application/pdf,.pdf" multiple onChange={(event) => { if (event.target.files) void addPdfs(event.target.files); event.target.value = ""; }} />
      <div className="pdf-page-list">
        {sources.map((source, index) => (
          <div className="pdf-file-row" key={source.id}>
            <span className="pdf-file-mark">PDF</span>
            <span className="pdf-file-name"><b>{source.file.name}</b><small>{source.pageCount} pages · {formatBytes(source.file.size)}</small></span>
            <div className="pdf-row-actions">
              <button disabled={index === 0} onClick={() => moveSource(index, -1)} aria-label="Move document up">↑</button>
              <button disabled={index === sources.length - 1} onClick={() => moveSource(index, 1)} aria-label="Move document down">↓</button>
              <button className="pdf-remove" onClick={() => removeSource(source.id)} aria-label={`Remove ${source.file.name}`}>×</button>
            </div>
          </div>
        ))}
      </div>
      {possibleDuplicate && <p className="pdf-warning">Possible duplicate files share the same name, size, and modified time. Confirm their order; none are removed automatically.</p>}
      <p className="pdf-hint">Combined source: {sources.length} document{sources.length === 1 ? "" : "s"} · {pageCount} pages · {formatBytes(sources.reduce((sum, source) => sum + source.file.size, 0))}</p>
      <WizardActions onBack={() => router.push(`${BASE}/upload`)} onNext={() => router.push(`${BASE}/preview`)} next="Preview & select pages" nextDisabled={!sources.length || loading} />
    </>
  );
}
