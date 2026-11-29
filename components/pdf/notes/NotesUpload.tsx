"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useNotes } from "./NotesProvider";
import { BASE, Restoring, WizardActions } from "./shared";

export default function NotesUpload() {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { hydrated, sources, pageCount, loading, addPdfs, reportError } = useNotes();
  if (!hydrated) return <Restoring />;

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const dropped = Array.from(event.dataTransfer.files);
    const pdfs = dropped.filter((file) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length < dropped.length) reportError(`${dropped.length - pdfs.length} dropped file(s) were skipped because they are not PDFs.`);
    if (pdfs.length) void addPdfs(pdfs);
  };

  return (
    <>
      <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 1</span><h2>Upload lecture PDFs</h2><p>Drop one or more files, or browse. They are checked and processed in this browser.</p></div></div>
      <button
        className={`pdf-dropzone pdf-wizard-upload${dragging ? " dragging" : ""}`}
        onClick={() => picker.current?.click()}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        disabled={loading}
      >
        <span className="pdf-upload-icon">↑</span>
        <b>{loading ? "Checking documents…" : "Drop PDFs here or browse"}</b>
        <small>You can choose multiple files from your device</small>
      </button>
      <input ref={picker} className="sr-only" type="file" accept="application/pdf,.pdf" multiple onChange={(event) => { if (event.target.files) void addPdfs(event.target.files); event.target.value = ""; }} />
      {sources.length > 0 && <p className="pdf-hint">{sources.length} document{sources.length === 1 ? "" : "s"} · {pageCount} pages total · files remain on this device</p>}
      <WizardActions onNext={() => router.push(`${BASE}/reorder`)} next="Continue to reorder" nextDisabled={!sources.length || loading} />
    </>
  );
}
