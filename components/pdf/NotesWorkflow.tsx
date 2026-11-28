"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createStudyNotes,
  inspectPdf,
  renderPdfPageThumbnails,
} from "@/lib/pdf/processing";
import type {
  StudyNotesOptions,
  StudyPageSelection,
} from "@/lib/pdf/processing";

type Source = { id: string; file: File; pageCount: number };
type Preset = StudyNotesOptions["preset"];

const STEPS = ["Upload", "Reorder & Merge", "Preview & Edit", "Enhance & Layout", "Generate & Download"];

function pageKey(page: StudyPageSelection): string {
  return `${page.sourceId}:${page.pageIndex}`;
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function NotesWorkflow() {
  const picker = useRef<HTMLInputElement>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [selected, setSelected] = useState<StudyPageSelection[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const [pageGroup, setPageGroup] = useState(0);
  const [slidesPerSheet, setSlidesPerSheet] = useState<1 | 2 | 4>(2);
  const [paper, setPaper] = useState<"A4" | "A5" | "Letter">("A4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [notesArea, setNotesArea] = useState(true);
  const [paperStyle, setPaperStyle] = useState<"blank" | "ruled" | "dot">("ruled");
  const [preset, setPreset] = useState<Preset>("original");
  const [filename, setFilename] = useState("studyforge-print-ready-notes.pdf");
  const [output, setOutput] = useState<Blob | null>(null);
  const [generatedConfig, setGeneratedConfig] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number; phase: "preparing" | "complete" } | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const allPages = useMemo(
    () => sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, pageIndex) => ({
      sourceId: source.id,
      pageIndex,
      fileName: source.file.name,
    }))),
    [sources],
  );
  const selectedKeys = useMemo(() => new Set(selected.map(pageKey)), [selected]);
  const selectedPages = useMemo(
    () => selected.filter((page) => sources.some((source) => source.id === page.sourceId)),
    [selected, sources],
  );
  const pageCount = allPages.length;
  const possibleDuplicate = sources.some((source, index) =>
    sources.some((other, otherIndex) =>
      otherIndex < index &&
      source.file.name === other.file.name &&
      source.file.size === other.file.size &&
      source.file.lastModified === other.file.lastModified,
    ),
  );
  const configurationKey = JSON.stringify({
    sources: sources.map((source) => source.id),
    selection: selectedPages.map(pageKey),
    slidesPerSheet,
    paper,
    orientation,
    notesArea,
    paperStyle,
    preset,
  });
  const outputIsCurrent = Boolean(output && generatedConfig === configurationKey);
  const sheetCount = Math.ceil(selectedPages.length / slidesPerSheet);
  const visiblePages = useMemo(
    () => allPages.slice(pageGroup * 24, pageGroup * 24 + 24),
    [allPages, pageGroup],
  );

  useEffect(() => {
    if (output && generatedConfig && generatedConfig !== configurationKey) {
      setOutput(null);
      setGeneratedConfig("");
      setInfo("Settings changed. Generate the PDF again to apply them.");
      setProgress(null);
    }
  }, [configurationKey, generatedConfig, output]);

  useEffect(() => {
    let active = true;
    if (step !== 2 || visiblePages.length === 0) return () => { active = false; };
    const groups = new Map<string, number[]>();
    visiblePages.forEach((page) => {
      const indices = groups.get(page.sourceId) ?? [];
      indices.push(page.pageIndex);
      groups.set(page.sourceId, indices);
    });
    void (async () => {
      for (const [sourceId, indices] of groups) {
        const source = sources.find((item) => item.id === sourceId);
        if (!source) continue;
        try {
          const rendered = await renderPdfPageThumbnails(source.file, indices);
          if (!active) return;
          setThumbnails((current) => {
            const next = { ...current };
            for (const [index, dataUrl] of Object.entries(rendered)) {
              next[`${sourceId}:${index}`] = dataUrl;
            }
            return next;
          });
        } catch (cause) {
          if (active) setError(cause instanceof Error ? cause.message : "Could not render page thumbnails.");
          return;
        }
      }
    })();
    return () => { active = false; };
  }, [step, visiblePages, sources]);

  useEffect(() => {
    if (!output) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(output);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [output]);

  const addPdfs = async (files: FileList | File[]) => {
    setError("");
    setInfo("");
    const incoming = Array.from(files);
    if (!incoming.length) return;
    setLoading(true);
    const added: Source[] = [];
    for (let index = 0; index < incoming.length; index += 1) {
      const file = incoming[index];
      try {
        const count = await inspectPdf(file);
        added.push({ id: `${Date.now()}-${index}-${file.size}`, file, pageCount: count });
      } catch (cause) {
        setError((current) => [current, cause instanceof Error ? cause.message : `${file.name} could not be opened.`].filter(Boolean).join(" "));
      }
    }
    if (added.length) {
      setSources((current) => [...current, ...added]);
      setSelected((current) => [
        ...current,
        ...added.flatMap((source) => Array.from({ length: source.pageCount }, (_, pageIndex) => ({ sourceId: source.id, pageIndex }))),
      ]);
      setThumbnails({});
      setOutput(null);
      setInfo(`${added.length} PDF${added.length === 1 ? "" : "s"} added and checked.`);
    }
    setLoading(false);
  };

  const removeSource = (id: string) => {
    setSources((current) => current.filter((source) => source.id !== id));
    setSelected((current) => current.filter((page) => page.sourceId !== id));
    setThumbnails((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(`${id}:`))));
    setOutput(null);
  };

  const moveSource = (index: number, direction: -1 | 1) => {
    const next = [...sources];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    const sourceOrder = new Map(next.map((source, position) => [source.id, position]));
    setSources(next);
    setSelected((pages) => [...pages].sort((a, b) =>
      (sourceOrder.get(a.sourceId) ?? Number.MAX_SAFE_INTEGER) -
      (sourceOrder.get(b.sourceId) ?? Number.MAX_SAFE_INTEGER) ||
      a.pageIndex - b.pageIndex,
    ));
    setOutput(null);
  };

  const togglePage = (page: StudyPageSelection) => {
    setSelected((current) => current.some((item) => pageKey(item) === pageKey(page))
      ? current.filter((item) => pageKey(item) !== pageKey(page))
      : [...current, page]);
    setOutput(null);
  };

  const selectAll = () => {
    setSelected(sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, pageIndex) => ({ sourceId: source.id, pageIndex }))));
  };

  const shiftSelected = (index: number, direction: -1 | 1) => {
    setSelected((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setOutput(null);
  };

  const duplicateSelected = (index: number) => {
    setSelected((current) => {
      const next = [...current];
      next.splice(index + 1, 0, { ...current[index] });
      return next;
    });
    setOutput(null);
  };

  const removeSelected = (index: number) => {
    setSelected((current) => current.filter((_, position) => position !== index));
    setOutput(null);
  };

  const generate = async () => {
    setLoading(true);
    setError("");
    setInfo("");
    setOutput(null);
    setProgress(null);
    try {
      const blob = await createStudyNotes(
        sources.map(({ id, file }) => ({ id, file })),
        selectedPages.map(({ sourceId, pageIndex }) => ({ sourceId, pageIndex })),
        { slidesPerSheet, paper, orientation, notesArea, paperStyle, preset },
        (completed, total) => setProgress({ completed, total: total + 1, phase: "preparing" }),
      );
      setOutput(blob);
      setGeneratedConfig(configurationKey);
      setInfo(`Validated PDF ready · ${sheetCount} output sheet${sheetCount === 1 ? "" : "s"} · ${formatBytes(blob.size)}.`);
      setProgress({ completed: 1, total: 1, phase: "complete" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PDF generation failed. Try again with fewer pages or original colors.");
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setSources([]);
    setSelected([]);
    setThumbnails({});
    setStep(0);
    setPageGroup(0);
    setOutput(null);
    setGeneratedConfig("");
    setError("");
    setInfo("");
    setProgress(null);
    setSlidesPerSheet(2);
    setPaper("A4");
    setOrientation("portrait");
    setNotesArea(true);
    setPaperStyle("ruled");
    setPreset("original");
    setFilename("studyforge-print-ready-notes.pdf");
  };

  const firstSheetPages = selectedPages.slice(0, slidesPerSheet);

  return (
    <main className="pdf-shell pdf-workspace pdf-wizard">
      <header className="pdf-topbar">
        <a className="pdf-brand" href="/pdf-studio"><span className="pdf-brand-mark">∑</span><span>StudyForge <small>PDF Studio</small></span></a>
        <a className="pdf-home-link" href="/pdf-studio">All tools</a>
      </header>

      <section className="pdf-wizard-heading">
        <a className="pdf-back-link" href="/pdf-studio">← PDF Studio</a>
        <span className="pdf-kicker">GUIDED DOCUMENT WORKFLOW</span>
        <h1>Slides to Print-Ready Notes</h1>
        <p>Arrange your lecture PDFs into print sheets. Original pages remain vector-based unless you choose a raster color transform.</p>
      </section>

      <nav className="pdf-stepper" aria-label="Workflow progress">
        {STEPS.map((label, index) => (
          <button key={label} className={index === step ? "active" : index < step ? "complete" : ""} onClick={() => index <= step && setStep(index)} disabled={index > step || loading}>
            <span>{index < step ? "✓" : index + 1}</span><small>{label}</small>
          </button>
        ))}
      </nav>

      <section className="pdf-workspace-card pdf-wizard-card">
        {step === 0 && (
          <>
            <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 1</span><h2>Upload lecture PDFs</h2><p>Choose one or more files. They are checked and processed in this browser.</p></div></div>
            <button className="pdf-dropzone pdf-wizard-upload" onClick={() => picker.current?.click()} disabled={loading}>
              <span className="pdf-upload-icon">↑</span><b>{loading ? "Checking documents…" : "Browse for PDF files"}</b><small>or choose multiple files from your device</small>
            </button>
            <input ref={picker} className="sr-only" type="file" accept="application/pdf,.pdf" multiple onChange={(event) => { if (event.target.files) void addPdfs(event.target.files); event.target.value = ""; }} />
            {sources.length > 0 && <p className="pdf-hint">{sources.length} documents · {pageCount} pages total · files remain on this device</p>}
            <WizardActions onNext={() => setStep(1)} next="Continue to reorder" nextDisabled={!sources.length || loading} />
          </>
        )}

        {step === 1 && (
          <>
            <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 2</span><h2>Reorder & merge</h2><p>Documents are combined in this order; original pages are not rasterized.</p></div><button className="pdf-button" onClick={() => picker.current?.click()}>+ Add PDFs</button></div>
            <input ref={picker} className="sr-only" type="file" accept="application/pdf,.pdf" multiple onChange={(event) => { if (event.target.files) void addPdfs(event.target.files); event.target.value = ""; }} />
            <div className="pdf-page-list">
              {sources.map((source, index) => (
                <div className="pdf-file-row" key={source.id}>
                  <span className="pdf-file-mark">PDF</span><span className="pdf-file-name"><b>{source.file.name}</b><small>{source.pageCount} pages · {formatBytes(source.file.size)}</small></span>
                  <div className="pdf-row-actions"><button disabled={index === 0} onClick={() => moveSource(index, -1)} aria-label="Move document up">↑</button><button disabled={index === sources.length - 1} onClick={() => moveSource(index, 1)} aria-label="Move document down">↓</button><button className="pdf-remove" onClick={() => removeSource(source.id)} aria-label={`Remove ${source.file.name}`}>×</button></div>
                </div>
              ))}
            </div>
            {possibleDuplicate && <p className="pdf-warning">Possible duplicate files share the same name, size, and modified time. Confirm their order; none are removed automatically.</p>}
            <p className="pdf-hint">Combined source: {sources.length} document{sources.length === 1 ? "" : "s"} · {pageCount} pages · {formatBytes(sources.reduce((sum, source) => sum + source.file.size, 0))}</p>
            <WizardActions onBack={() => setStep(0)} onNext={() => setStep(2)} next="Preview & select pages" nextDisabled={!sources.length || loading} />
          </>
        )}

        {step === 2 && (
          <>
            <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 3</span><h2>Preview & edit pages</h2><p>Page thumbnails are rendered on demand. Select the slides to include.</p></div></div>
            <div className="pdf-selection-actions"><b>{selectedPages.length} of {pageCount} slides selected</b><div><button className="pdf-text-button" onClick={selectAll}>Select all</button><button className="pdf-text-button" onClick={() => setSelected([])}>Deselect all</button></div></div>
            <div className="pdf-thumbnail-grid">
              {visiblePages.map((page) => {
                const key = pageKey(page);
                const selectedIndex = selectedPages.findIndex((item) => pageKey(item) === key);
                return (
                  <label className={`pdf-thumbnail${selectedKeys.has(key) ? " selected" : ""}`} key={key}>
                    <input type="checkbox" checked={selectedKeys.has(key)} onChange={() => togglePage(page)} />
                    {thumbnails[key] ? <img src={thumbnails[key]} alt={`Preview of page ${page.pageIndex + 1}`} /> : <span className="pdf-thumb-loading">{loading ? "Rendering…" : "Loading preview…"}</span>}
                    <span className="pdf-thumb-caption">Page {page.pageIndex + 1}<small>{page.fileName}</small></span>
                    {selectedIndex >= 0 && <span className="pdf-thumb-order">{selectedIndex + 1}</span>}
                  </label>
                );
              })}
            </div>
            {allPages.length > 24 && <div className="pdf-pagination"><button className="pdf-button" disabled={pageGroup === 0} onClick={() => setPageGroup((value) => value - 1)}>Previous pages</button><span>{pageGroup * 24 + 1}–{Math.min((pageGroup + 1) * 24, pageCount)} of {pageCount}</span><button className="pdf-button" disabled={(pageGroup + 1) * 24 >= pageCount} onClick={() => setPageGroup((value) => value + 1)}>Next pages</button></div>}
            {selectedPages.length > 1 && <details className="pdf-selected-order"><summary>Reorder selected slides ({selectedPages.length})</summary><div>{selectedPages.map((page, index) => {
              const source = sources.find((item) => item.id === page.sourceId);
              return <div className="pdf-page-row" key={`${pageKey(page)}:${index}`}><span>{index + 1}. Page {page.pageIndex + 1} · {source?.file.name}</span><div className="pdf-row-actions"><button disabled={index === 0} aria-label={`Move selected slide ${index + 1} up`} onClick={() => shiftSelected(index, -1)}>↑</button><button disabled={index === selectedPages.length - 1} aria-label={`Move selected slide ${index + 1} down`} onClick={() => shiftSelected(index, 1)}>↓</button><button aria-label={`Duplicate selected slide ${index + 1}`} onClick={() => duplicateSelected(index)}>⧉</button><button aria-label={`Remove selected slide ${index + 1}`} onClick={() => removeSelected(index)}>×</button></div></div>;
            })}</div></details>}
            <p className="pdf-hint">Uncheck a thumbnail to omit it. Use the reorder list to set the final slide sequence.</p>
            <WizardActions onBack={() => setStep(1)} onNext={() => setStep(3)} next="Enhance & customize" nextDisabled={!selectedPages.length} />
          </>
        )}

        {step === 3 && (
          <>
            <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 4</span><h2>Enhance & customize</h2><p>Choose the print layout. Color transforms rasterize pages and may affect fine detail.</p></div></div>
            <div className="pdf-config-grid">
              <label className="pdf-field"><span>Enhancement</span><select className="pdf-input" value={preset} onChange={(event) => setPreset(event.target.value as Preset)}><option value="original">Original colors · preserves vectors</option><option value="grayscale">Grayscale · rasterizes</option><option value="black-white">Black & white · rasterizes</option><option value="invert">Invert colors · rasterizes</option></select></label>
              <label className="pdf-field"><span>Slides per sheet</span><select className="pdf-input" value={slidesPerSheet} onChange={(event) => setSlidesPerSheet(Number(event.target.value) as 1 | 2 | 4)}><option value={1}>1 slide</option><option value={2}>2 slides</option><option value={4}>4 slides</option></select></label>
              <label className="pdf-field"><span>Paper</span><select className="pdf-input" value={paper} onChange={(event) => setPaper(event.target.value as typeof paper)}><option>A4</option><option>A5</option><option>Letter</option></select></label>
              <label className="pdf-field"><span>Orientation</span><select className="pdf-input" value={orientation} onChange={(event) => setOrientation(event.target.value as typeof orientation)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
              <label className="pdf-field"><span>Notes area</span><select className="pdf-input" value={notesArea ? "on" : "off"} onChange={(event) => setNotesArea(event.target.value === "on")}><option value="on">Add writing space</option><option value="off">No notes area</option></select></label>
              {notesArea && <label className="pdf-field"><span>Writing paper style</span><select className="pdf-input" value={paperStyle} onChange={(event) => setPaperStyle(event.target.value as typeof paperStyle)}><option value="blank">Blank</option><option value="ruled">Ruled</option><option value="dot">Dot grid</option></select></label>}
            </div>
            <div className={`pdf-layout-preview ${orientation}`}>
              <div className="pdf-preview-slides" style={{ gridTemplateColumns: slidesPerSheet === 4 || (slidesPerSheet === 2 && orientation === "landscape") ? "repeat(2, 1fr)" : "1fr" }}>
                {firstSheetPages.map((page) => {
                  const key = pageKey(page);
                  return thumbnails[key] ? <img key={key} src={thumbnails[key]} alt="Selected slide preview" /> : <span key={key}>Slide {page.pageIndex + 1}</span>;
                })}
              </div>
              {notesArea && <div className={`pdf-preview-notes ${paperStyle}`}>Notes</div>}
            </div>
            <p className="pdf-hint">Estimated output: {sheetCount} sheet{sheetCount === 1 ? "" : "s"} · settings are used by the same layout engine that creates the PDF.</p>
            {preset !== "original" && <p className="pdf-warning">Raster enhancement removes selectable text, vector graphics, and annotations. Choose Original colors to preserve PDF objects.</p>}
            <WizardActions onBack={() => setStep(2)} onNext={() => setStep(4)} next="Review final settings" />
          </>
        )}

        {step === 4 && (
          <>
            <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 5</span><h2>Generate & download</h2><p>Final output is reopened and checked before it becomes downloadable.</p></div></div>
            <div className="pdf-summary-grid"><Summary label="Source documents" value={String(sources.length)} /><Summary label="Selected slides" value={String(selectedPages.length)} /><Summary label="Output sheets" value={String(sheetCount)} /><Summary label="Paper" value={`${paper} · ${orientation}`} /><Summary label="Slides per sheet" value={String(slidesPerSheet)} /><Summary label="Enhancement" value={preset.replace("-", " ")} /></div>
            <label className="pdf-output-name"><span>Output filename</span><input className="pdf-input" value={filename} onChange={(event) => setFilename(event.target.value)} /></label>
            {progress && <div className="pdf-progress" role="status">{progress.phase === "preparing" ? `Preparing source ${progress.completed} of ${Math.max(1, progress.total - 1)}` : "Output validated"}<progress value={progress.completed} max={progress.total} /></div>}
            {error && <div className="pdf-message error" role="alert">{error}</div>}
            {info && <div className="pdf-message success" role="status">{info}</div>}
            <div className="pdf-action-row">
              <button className="pdf-button primary" disabled={loading || !sources.length || !selectedPages.length} onClick={() => void generate()}>{loading ? "Generating…" : output ? "Regenerate PDF" : "Generate PDF"}</button>
              {outputIsCurrent && output && <button className="pdf-button download" onClick={() => download(output, filename || "studyforge-notes.pdf")}>Download {formatBytes(output.size)}</button>}
              <button className="pdf-button" onClick={() => setStep(3)} disabled={loading}>Back to settings</button>
              <button className="pdf-text-button" onClick={reset} disabled={loading}>Start a new document</button>
            </div>
            {outputIsCurrent && previewUrl && <iframe className="pdf-output-preview" src={previewUrl} title="Generated PDF preview" />}
          </>
        )}
        {error && step !== 4 && <div className="pdf-message error" role="alert">{error}</div>}
        {info && step !== 4 && <div className="pdf-message success" role="status">{info}</div>}
      </section>
      <p className="pdf-privacy-note">Local browser processing · no upload to StudyForge · output validation checks PDF readability and sheet count.</p>
    </main>
  );
}

function WizardActions({
  onBack,
  onNext,
  next,
  nextDisabled = false,
}: {
  onBack?: () => void;
  onNext: () => void;
  next: string;
  nextDisabled?: boolean;
}) {
  return (
    <div className="pdf-wizard-actions">
      {onBack ? <button className="pdf-button" onClick={onBack}>Back</button> : <span />}
      <button className="pdf-button primary" disabled={nextDisabled} onClick={onNext}>{next} →</button>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="pdf-summary"><small>{label}</small><b>{value}</b></div>;
}
