"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { pageKey, useNotes } from "./NotesProvider";
import type { Preset } from "./NotesProvider";
import { BASE, Restoring, WizardActions, useStepGuard } from "./shared";

export default function NotesEnhance() {
  const router = useRouter();
  const ready = useStepGuard("selection");
  const {
    selectedPages, thumbnails, sheetCount,
    slidesPerSheet, setSlidesPerSheet, paper, setPaper, orientation, setOrientation,
    notesArea, setNotesArea, paperStyle, setPaperStyle, preset, setPreset, loadThumbnails,
  } = useNotes();

  const firstSheetPages = useMemo(() => selectedPages.slice(0, slidesPerSheet), [selectedPages, slidesPerSheet]);

  // After a refresh the thumbnails are gone; render just the pages shown on the first sheet.
  useEffect(() => {
    if (ready) void loadThumbnails(firstSheetPages);
  }, [ready, firstSheetPages, loadThumbnails]);

  if (!ready) return <Restoring />;

  return (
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
      <WizardActions onBack={() => router.push(`${BASE}/preview`)} onNext={() => router.push(`${BASE}/download`)} next="Review final settings" />
    </>
  );
}
