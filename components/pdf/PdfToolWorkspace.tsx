"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, ChangeEvent } from "react";
import {
  addPageNumbers,
  cropPdf,
  extractPdfPages,
  imagesToPdf,
  inspectPdf,
  mergePdfs,
  optimizePdf,
  organizePdf,
  parsePageSelection,
  pdfToImages,
  previewCroppedPage,
  splitPdfEveryNPages,
  splitPdfIntoZip,
  transformPdf,
  validateGeneratedPdf,
  validateGeneratedZip,
} from "@/lib/pdf/processing";
import type { PdfTool } from "@/lib/pdf/tools";

type Props = { tool: PdfTool };

function readableSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function defaultFilename(tool: PdfTool, file?: File, extension?: string): string {
  const source = file?.name.replace(/\.[^.]+$/, "") ?? "studyforge";
  const suffix = extension ?? (tool.id === "pdf-to-images" ? ".zip" : ".pdf");
  return `${source}-${tool.id}${suffix}`;
}

export default function PdfToolWorkspace({ tool }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number; phase: "processing" | "validating" | "complete" } | null>(null);
  const [output, setOutput] = useState<Blob | null>(null);
  const [outputConfig, setOutputConfig] = useState("");
  const [filename, setFilename] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [pageCounts, setPageCounts] = useState<Record<string, number | "unreadable">>({});
  const [order, setOrder] = useState<number[]>([]);
  const [rotations, setRotations] = useState<Record<number, number>>({});
  const [pageRange, setPageRange] = useState("");
  const [splitMode, setSplitMode] = useState<"extract" | "all" | "every-n">("extract");
  const [pagesPerFile, setPagesPerFile] = useState(10);
  const [dpi, setDpi] = useState(150);
  const [format, setFormat] = useState<"png" | "jpeg" | "webp">("png");
  const [rasterMode, setRasterMode] = useState<"invert" | "grayscale" | "black-white">("invert");
  const [quality, setQuality] = useState<"high" | "balanced" | "small">("balanced");
  const [numberPosition, setNumberPosition] = useState<"top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right">("bottom-center");
  const [numberFormat, setNumberFormat] = useState<"number" | "page" | "fraction" | "roman-lower" | "roman-upper">("number");
  const [numberStart, setNumberStart] = useState(1);
  const [numberPrefix, setNumberPrefix] = useState("");
  const [numberSuffix, setNumberSuffix] = useState("");
  const [crop, setCrop] = useState({ top: 5, right: 5, bottom: 5, left: 5 });
  const [cropPreviewPage, setCropPreviewPage] = useState(1);
  const [cropPreview, setCropPreview] = useState("");
  const [cropPreviewError, setCropPreviewError] = useState("");
  const [cropPreviewBusy, setCropPreviewBusy] = useState(false);
  const [cropPreviewSelected, setCropPreviewSelected] = useState(true);
  const isImageTool = tool.id === "images-to-pdf";
  const acceptsMultiple = ["merge", "images-to-pdf"].includes(tool.id);
  const firstPageCount = files[0] ? pageCounts[fileKey(files[0])] : undefined;
  const activePdfPageCount = typeof firstPageCount === "number" ? firstPageCount : 0;

  useEffect(() => {
    let active = true;
    setPageCount(0);
    setOrder([]);
    setPageCounts({});
    if (tool.id === "images-to-pdf") return () => { active = false; };
    void (async () => {
      for (let index = 0; index < files.length; index += 1) {
        try {
          const count = await inspectPdf(files[index]);
          if (!active) return;
          setPageCounts((current) => ({ ...current, [fileKey(files[index])]: count }));
          if (tool.id === "organize" && index === 0) {
            setPageCount(count);
            setOrder(Array.from({ length: count }, (_, pageIndex) => pageIndex));
          }
        } catch {
          if (active) setPageCounts((current) => ({ ...current, [fileKey(files[index])]: "unreadable" }));
        }
      }
    })();
    return () => { active = false; };
  }, [files, tool.id]);

  useEffect(() => {
    if (tool.id !== "crop" || !files[0]) {
      setCropPreview("");
      setCropPreviewError("");
      setCropPreviewBusy(false);
      setCropPreviewSelected(true);
      return;
    }
    const file = files[0];
    let active = true;
    setCropPreviewBusy(true);
    setCropPreview("");
    setCropPreviewError("");
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const count = await inspectPdf(file);
          const previewPage = Math.min(cropPreviewPage, count);
          if (previewPage !== cropPreviewPage && active) setCropPreviewPage(previewPage);
          const selectedPages = pageRange.trim() ? parsePageSelection(pageRange, count) : null;
          const pageIsSelected = !selectedPages || selectedPages.includes(previewPage - 1);
          const preview = await previewCroppedPage(file, crop, previewPage - 1, pageIsSelected);
          if (active) {
            setCropPreview(preview);
            setCropPreviewSelected(pageIsSelected);
          }
        } catch (cause) {
          if (active) {
            setCropPreview("");
            setCropPreviewError(cause instanceof Error ? cause.message : "The crop preview could not be rendered.");
          }
        } finally {
          if (active) setCropPreviewBusy(false);
        }
      })();
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [tool.id, files, crop, cropPreviewPage, pageRange]);

  const fileSummary = useMemo(
    () => {
      const totalPages = files.reduce((total, file) => {
        const count = pageCounts[fileKey(file)];
        return total + (typeof count === "number" ? count : 0);
      }, 0);
      return `${files.length} ${files.length === 1 ? "file" : "files"} · ${readableSize(files.reduce((sum, file) => sum + file.size, 0))}${totalPages ? ` · ${totalPages} pages` : ""}`;
    },
    [files, pageCounts],
  );
  const possibleDuplicate = tool.id === "merge" && files.some((file, index) =>
    files.some((other, otherIndex) => otherIndex < index && file.name === other.name && file.size === other.size && file.lastModified === other.lastModified),
  );
  const operationKey = JSON.stringify({
    tool: tool.id,
    files: files.map((file) => [file.name, file.size, file.lastModified]),
    order,
    rotations,
    pageRange,
    splitMode,
    pagesPerFile,
    dpi,
    format,
    rasterMode,
    quality,
    numberPosition,
    numberFormat,
    numberStart,
    numberPrefix,
    numberSuffix,
    crop,
  });
  const outputIsCurrent = Boolean(output && outputConfig === operationKey);

  useEffect(() => {
    if (output && outputConfig !== operationKey) {
      setOutput(null);
      setOutputConfig("");
      setStatus("Settings changed. Run the tool again to create an updated result.");
      setProgress(null);
    }
  }, [operationKey, output, outputConfig]);

  const addFiles = (selected: FileList | File[]) => {
    setError("");
    setStatus("");
    setOutput(null);
    setOutputConfig("");
    const incoming = Array.from(selected);
    if (!acceptsMultiple && files.length) {
      setFiles(incoming.slice(0, 1));
      setFilename("");
      return;
    }
    setFiles((current) => [...current, ...incoming]);
    setFilename("");
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  };

  const moveFile = (index: number, direction: -1 | 1) => {
    setFiles((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const reset = () => {
    setFiles([]);
    setOutput(null);
    setOutputConfig("");
    setError("");
    setStatus("");
    setProgress(null);
    setPageCount(0);
    setOrder([]);
    setRotations({});
    setFilename("");
    setPageRange("");
    setSplitMode("extract");
    setPagesPerFile(10);
    setDpi(150);
    setFormat("png");
    setRasterMode("invert");
    setQuality("balanced");
    setNumberPosition("bottom-center");
    setNumberFormat("number");
    setNumberStart(1);
    setNumberPrefix("");
    setNumberSuffix("");
    setCrop({ top: 5, right: 5, bottom: 5, left: 5 });
    setCropPreviewPage(1);
    setCropPreview("");
    setCropPreviewError("");
  };

  const run = async (action: "primary" | "split-all" | "split-n" | "optimize" = "primary") => {
    setError("");
    setStatus("");
    setProgress(null);
    setOutput(null);
    setBusy(true);
    let operationTotal = 0;
    const report = (completed: number, total: number) => {
      operationTotal = total;
      setProgress({ completed, total: total + 1, phase: "processing" });
    };
    try {
      let blob: Blob;
      let completionMessage: string | null = null;
      switch (tool.id) {
        case "merge":
          blob = await mergePdfs(files);
          break;
        case "split": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          if (action === "split-all") {
            blob = await splitPdfIntoZip(file, report);
          } else if (action === "split-n") {
            blob = await splitPdfEveryNPages(file, pagesPerFile, report);
          } else {
            const count = await inspectPdf(file);
            blob = await extractPdfPages(file, parsePageSelection(pageRange, count));
          }
          break;
        }
        case "compress": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          if (action === "optimize") {
            blob = await optimizePdf(file);
            completionMessage = `Lossless structural optimization: ${readableSize(file.size)} → ${readableSize(blob.size)}. It may not reduce every PDF.`;
          } else {
            const settings = {
              high: { dpi: 200, quality: 0.9 },
              balanced: { dpi: 150, quality: 0.75 },
              small: { dpi: 110, quality: 0.55 },
            }[quality];
            blob = await transformPdf(file, "original", settings.dpi, settings.quality, report);
            completionMessage = `Raster compression: ${readableSize(file.size)} → ${readableSize(blob.size)}. Text and vector content are no longer selectable.`;
          }
          break;
        }
        case "organize": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          blob = await organizePdf(file, order, rotations);
          break;
        }
        case "pdf-to-images": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          blob = await pdfToImages(file, { dpi, format, pageSelection: pageRange.trim() ? pageRange : undefined }, report);
          break;
        }
        case "images-to-pdf":
          blob = await imagesToPdf(files);
          break;
        case "page-numbers": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          blob = await addPageNumbers(file, { startAt: numberStart, position: numberPosition, format: numberFormat, prefix: numberPrefix, suffix: numberSuffix });
          break;
        }
        case "invert": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          blob = await transformPdf(file, rasterMode, dpi, 0.92, report);
          completionMessage = "This color transform rasterizes pages. Selectable text, vector graphics, and annotations are not preserved.";
          break;
        }
        case "crop": {
          const file = files[0];
          if (!file) throw new Error("Choose a PDF first.");
          blob = await cropPdf(file, crop, pageRange.trim() ? parsePageSelection(pageRange, await inspectPdf(file)) : undefined);
          break;
        }
        default:
          throw new Error("This tool is not available.");
      }
      setProgress({ completed: operationTotal, total: operationTotal + 1, phase: "validating" });
      if (tool.id === "pdf-to-images" || (tool.id === "split" && action !== "primary")) {
        await validateGeneratedZip(blob);
      } else {
        await validateGeneratedPdf(blob);
      }
      setOutput(blob);
      setOutputConfig(operationKey);
      const extension = tool.id === "split" && action !== "primary" ? ".zip" : undefined;
      setFilename(defaultFilename(tool, files[0], extension));
      setStatus(completionMessage ?? `Ready: ${readableSize(blob.size)}. Download the result to your device.`);
      setProgress({ completed: 1, total: 1, phase: "complete" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Processing failed. Check the file and try again.");
    } finally {
      setBusy(false);
    }
  };

  const shiftPage = (index: number, direction: -1 | 1) => {
    setOrder((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const renderToolSettings = () => {
    switch (tool.id) {
      case "split":
        return (
          <div className="pdf-settings">
            <label className="pdf-label" htmlFor="pdf-split-mode">Split mode</label>
            <select id="pdf-split-mode" className="pdf-input" value={splitMode} onChange={(event) => setSplitMode(event.target.value as typeof splitMode)}>
              <option value="extract">Extract selected pages</option>
              <option value="all">One PDF per page (ZIP)</option>
              <option value="every-n">Split every N pages (ZIP)</option>
            </select>
            {splitMode === "extract" && <>
              <label className="pdf-label" htmlFor="pdf-page-range">Pages to extract</label>
              <input id="pdf-page-range" className="pdf-input" value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="e.g. 1-5, 8, 10-12" />
              <p className="pdf-hint">Use comma-separated page numbers and ranges. Page numbers start at 1.</p>
            </>}
            {splitMode === "every-n" && <label className="pdf-field"><span>Pages per output file</span><input className="pdf-input" type="number" min={1} value={pagesPerFile} onChange={(event) => setPagesPerFile(Math.max(1, Number(event.target.value)))} /></label>}
          </div>
        );
      case "compress":
        return (
          <div className="pdf-settings">
            <label className="pdf-label" htmlFor="pdf-compression">Raster compression</label>
            <select id="pdf-compression" className="pdf-input" value={quality} onChange={(event) => setQuality(event.target.value as typeof quality)}>
              <option value="high">High quality · 200 DPI</option>
              <option value="balanced">Balanced · 150 DPI</option>
              <option value="small">Smaller file · 110 DPI</option>
            </select>
            <p className="pdf-warning">Raster compression converts pages to images and removes selectable text/vector content. The lossless option below may not reduce every file.</p>
            <button className="pdf-button" disabled={busy || !files.length} onClick={() => void run("optimize")}>Try lossless optimization</button>
          </div>
        );
      case "organize":
        return (
          <div className="pdf-settings">
            <div className="pdf-label">Page order {pageCount > 0 ? `· ${order.length} of ${pageCount} retained` : ""}</div>
            {order.length > 0 && (
              <div className="pdf-page-list">
                {order.map((pageIndex, index) => (
                  <div className="pdf-page-row" key={`${pageIndex}-${index}`}>
                    <span>Page {pageIndex + 1}{rotations[pageIndex] ? ` · ${rotations[pageIndex]}°` : ""}</span>
                    <div className="pdf-row-actions">
                      <button aria-label={`Move page ${pageIndex + 1} up`} disabled={index === 0} onClick={() => shiftPage(index, -1)}>↑</button>
                      <button aria-label={`Move page ${pageIndex + 1} down`} disabled={index === order.length - 1} onClick={() => shiftPage(index, 1)}>↓</button>
                      <button aria-label={`Rotate page ${pageIndex + 1}`} onClick={() => setRotations((current) => ({ ...current, [pageIndex]: ((current[pageIndex] ?? 0) + 90) % 360 }))}>↻</button>
                      <button aria-label={`Duplicate page ${pageIndex + 1}`} onClick={() => setOrder((current) => { const next = [...current]; next.splice(index + 1, 0, pageIndex); return next; })}>⧉</button>
                      <button aria-label={`Remove page ${pageIndex + 1}`} onClick={() => setOrder((current) => current.filter((_, position) => position !== index))}>×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {pageCount > 0 && <button className="pdf-text-button" onClick={() => { setOrder(Array.from({ length: pageCount }, (_, index) => index)); setRotations({}); }}>Reset original order</button>}
          </div>
        );
      case "pdf-to-images":
        return (
          <div className="pdf-settings pdf-settings-inline">
            <label className="pdf-field"><span>Resolution</span><select className="pdf-input" value={dpi} onChange={(event) => setDpi(Number(event.target.value))}><option value={72}>72 DPI</option><option value={100}>100 DPI</option><option value={150}>150 DPI</option><option value={200}>200 DPI</option><option value={300}>300 DPI</option></select></label>
            <label className="pdf-field"><span>Image format</span><select className="pdf-input" value={format} onChange={(event) => setFormat(event.target.value as typeof format)}><option value="png">PNG</option><option value="jpeg">JPG</option><option value="webp">WebP</option></select></label>
            <label className="pdf-field"><span>Pages (optional)</span><input className="pdf-input" value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="All pages" /></label>
          </div>
        );
      case "page-numbers":
        return (
          <div className="pdf-settings pdf-settings-inline">
            <label className="pdf-field"><span>Position</span><select className="pdf-input" value={numberPosition} onChange={(event) => setNumberPosition(event.target.value as typeof numberPosition)}><option value="top-left">Top left</option><option value="top-center">Top center</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-center">Bottom center</option><option value="bottom-right">Bottom right</option></select></label>
            <label className="pdf-field"><span>Format</span><select className="pdf-input" value={numberFormat} onChange={(event) => setNumberFormat(event.target.value as typeof numberFormat)}><option value="number">1</option><option value="page">Page 1</option><option value="fraction">1 / N</option><option value="roman-lower">i, ii, iii</option><option value="roman-upper">I, II, III</option></select></label>
            <label className="pdf-field"><span>Start at</span><input className="pdf-input" type="number" min={numberFormat.startsWith("roman") ? 1 : 0} max={numberFormat.startsWith("roman") ? 3999 : undefined} value={numberStart} onChange={(event) => setNumberStart(Math.max(numberFormat.startsWith("roman") ? 1 : 0, Number(event.target.value) || 0))} /></label>
            <label className="pdf-field"><span>Prefix</span><input className="pdf-input" value={numberPrefix} onChange={(event) => setNumberPrefix(event.target.value)} /></label>
            <label className="pdf-field"><span>Suffix</span><input className="pdf-input" value={numberSuffix} onChange={(event) => setNumberSuffix(event.target.value)} /></label>
          </div>
        );
      case "invert":
        return (
          <div className="pdf-settings pdf-settings-inline">
            <label className="pdf-field"><span>Transform</span><select className="pdf-input" value={rasterMode} onChange={(event) => setRasterMode(event.target.value as typeof rasterMode)}><option value="invert">Invert colors</option><option value="grayscale">Grayscale</option><option value="black-white">Black and white</option></select></label>
            <label className="pdf-field"><span>Resolution</span><select className="pdf-input" value={dpi} onChange={(event) => setDpi(Number(event.target.value))}><option value={100}>100 DPI</option><option value={150}>150 DPI</option><option value={200}>200 DPI</option><option value={300}>300 DPI</option></select></label>
            <p className="pdf-warning full">Raster processing can reduce content quality and removes selectable text, vector graphics, and annotations.</p>
          </div>
        );
      case "crop":
        return (
          <div className="pdf-settings pdf-settings-inline">
            {(Object.keys(crop) as (keyof typeof crop)[]).map((side) => (
              <label className="pdf-field" key={side}><span>{side[0].toUpperCase() + side.slice(1)} margin (mm)</span><input className="pdf-input" type="number" min={0} max={100} value={crop[side]} onChange={(event) => setCrop((current) => ({ ...current, [side]: Math.max(0, Math.min(100, Number(event.target.value))) }))} /></label>
            ))}
            <label className="pdf-field"><span>Apply to pages</span><input className="pdf-input" value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="All pages (or e.g. 1, 3-5)" /></label>
            <label className="pdf-field"><span>Preview page</span><input className="pdf-input" type="number" min={1} max={activePdfPageCount || undefined} value={cropPreviewPage} onChange={(event) => setCropPreviewPage(Math.max(1, Number(event.target.value) || 1))} disabled={!activePdfPageCount} /></label>
            {files[0] && <div className="pdf-crop-preview full" aria-live="polite">
              <b>Result preview{cropPreviewBusy ? " · updating…" : ""}</b>
              {cropPreviewError ? <p className="pdf-warning">{cropPreviewError}</p> : cropPreview ? <><img src={cropPreview} alt={`Preview of page ${cropPreviewPage}${cropPreviewSelected ? " with the current crop" : " (this page is not selected for cropping)"}`} />{!cropPreviewSelected && <p className="pdf-hint">This page is not in the selected page range, so it remains unchanged.</p>}</> : null}
            </div>}
            <p className="pdf-hint full">This changes the visible crop box; it does not securely erase underlying PDF content.</p>
          </div>
        );
      default:
        return null;
    }
  };

  const canRun = files.length > 0 && (!["merge", "images-to-pdf"].includes(tool.id) || files.length > 0) && !busy;
  const primaryLabel = {
    merge: "Merge PDFs",
    split: splitMode === "extract" ? "Extract selected pages" : splitMode === "all" ? "Split every page" : `Split every ${pagesPerFile} pages`,
    compress: "Compress PDF",
    organize: "Save page order",
    "pdf-to-images": "Convert pages to images",
    "images-to-pdf": "Create PDF",
    "page-numbers": "Add page numbers",
    invert: "Apply transformation",
    crop: "Crop pages",
    notes: "Continue workflow",
  }[tool.id];

  return (
    <main className="pdf-shell pdf-workspace">
      <header className="pdf-topbar">
        <a className="pdf-brand" href="/pdf-studio">
          <span className="pdf-brand-mark">∑</span>
          <span>StudyForge <small>PDF Studio</small></span>
        </a>
        <a className="pdf-home-link" href="/pdf-studio">All tools</a>
      </header>

      <section className="pdf-workspace-heading">
        <a className="pdf-back-link" href="/pdf-studio">← PDF Studio</a>
        <div className={`pdf-tool-icon ${tool.category}`}>{tool.icon}</div>
        <h1>{tool.title}</h1>
        <p>{tool.description}</p>
      </section>

      <section className="pdf-workspace-card">
        <div className={`pdf-dropzone${dragging ? " dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
          <div className="pdf-upload-icon">↑</div>
          <h2>{files.length ? "Add or replace files" : "Drop files here"}</h2>
          <p>{isImageTool ? "JPG, PNG, or WebP images" : "PDF documents · parsed in this browser"}</p>
          <button className="pdf-button primary" onClick={() => fileInput.current?.click()}>{files.length ? "Browse files" : "Choose files"}</button>
          <input ref={fileInput} className="sr-only" type="file" accept={isImageTool ? "image/jpeg,image/png,image/webp" : "application/pdf,.pdf"} multiple={acceptsMultiple} onChange={onFileChange} />
        </div>

        {files.length > 0 && (
          <div className="pdf-files">
            <div className="pdf-files-head"><b>Your files</b><span>{fileSummary}</span></div>
            {possibleDuplicate && <p className="pdf-warning">Possible duplicate files share the same name, size, and modified time. Check before merging; none are removed automatically.</p>}
            {files.map((file, index) => (
              <div className="pdf-file-row" key={`${file.name}-${file.lastModified}-${index}`}>
                <span className="pdf-file-mark">{isImageTool ? "IMG" : "PDF"}</span>
                <span className="pdf-file-name"><b>{file.name}</b><small>{readableSize(file.size)}{!isImageTool ? ` · ${typeof pageCounts[fileKey(file)] === "number" ? `${pageCounts[fileKey(file)]} pages` : pageCounts[fileKey(file)] === "unreadable" ? "unreadable PDF" : "checking pages…"}` : ""}</small></span>
                {acceptsMultiple && <div className="pdf-row-actions"><button disabled={index === 0 || busy} aria-label={`Move ${file.name} up`} onClick={() => moveFile(index, -1)}>↑</button><button disabled={index === files.length - 1 || busy} aria-label={`Move ${file.name} down`} onClick={() => moveFile(index, 1)}>↓</button></div>}
                <button className="pdf-remove" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((_, position) => position !== index))}>×</button>
              </div>
            ))}
            <div className="pdf-file-actions"><button className="pdf-text-button" onClick={reset}>Clear all / start over</button></div>
          </div>
        )}

        {renderToolSettings()}

        {error && <div className="pdf-message error" role="alert">{error}</div>}
        {status && <div className="pdf-message success" role="status">{status}</div>}
        {progress && <div className="pdf-progress" role="status">{progress.phase === "processing" ? `Processing page ${progress.completed} of ${Math.max(1, progress.total - 1)}` : progress.phase === "validating" ? "Validating generated file…" : "Output validated"}<progress value={progress.completed} max={progress.total} /></div>}

        <div className="pdf-action-row">
          <button className="pdf-button primary" disabled={!canRun} onClick={() => void run(tool.id === "split" && splitMode === "all" ? "split-all" : tool.id === "split" && splitMode === "every-n" ? "split-n" : "primary")}>{busy ? "Processing…" : primaryLabel}</button>
          {outputIsCurrent && output && (
            <button className="pdf-button download" onClick={() => download(output, filename || defaultFilename(tool, files[0]))}>Download {readableSize(output.size)}</button>
          )}
        </div>
        {outputIsCurrent && output && (
          <label className="pdf-output-name"><span>Output filename</span><input className="pdf-input" value={filename} onChange={(event) => setFilename(event.target.value)} /></label>
        )}

        {tool.id === "compress" && files[0] && <p className="pdf-hint">Original size: {readableSize(files[0].size)}. Raster results are measured after export; lossless optimization is never reported as a guaranteed reduction.</p>}
      </section>
      <p className="pdf-privacy-note">Files stay in this browser session. They are not sent to StudyForge servers.</p>
    </main>
  );
}
