"use client";

/** The finished sheet, redrawn as soon as any option changes. */
import { useState } from "react";
import { IconButton } from "@/components/pdf/controls";
import { keepsOwnSize, PAPERS, perSheet } from "@/lib/pdf/layout";
import { useNotes } from "../NotesProvider";
import { pageKey, useSheetPreview } from "../preview";
import { Modal } from "../ui";

export default function LivePreview() {
  const { chosen, current, setCurrent, filters, layout } = useNotes();
  const [full, setFull] = useState(false);
  const count = perSheet(layout);
  const pageAt = Math.max(0, chosen.findIndex((r) => pageKey(r.source, r.page) === current));
  const { value: sheet, busy } = useSheetPreview(chosen, Math.floor(pageAt / count), filters, layout);
  const index = Math.floor(pageAt / count);
  const total = Math.max(1, Math.ceil(chosen.length / count));

  const go = (step: number) => {
    const next = chosen[(index + step) * count];
    if (next) setCurrent(pageKey(next.source, next.page));
  };

  const pager = (
    <div className="live-pager">
      <IconButton icon="left" label="Previous sheet" onClick={() => go(-1)} disabled={index === 0} />
      <span>
        Sheet {index + 1} of {total}
      </span>
      <IconButton icon="right" label="Next sheet" onClick={() => go(1)} disabled={index >= total - 1} />
    </div>
  );

  const own = keepsOwnSize(layout);
  const summary = own
    ? "Original page size"
    : [
        `${layout.rows}×${layout.cols}`,
        `${PAPERS[layout.paper === "source" ? "a4" : layout.paper].name} ${sheet?.landscape ? "landscape" : "portrait"}`,
        `${layout.marginMm} mm margins`,
      ].join(" · ");

  const image = sheet ? (
    <img src={sheet.url} alt={`Preview of printed sheet ${sheet.index + 1} of ${sheet.total}`} />
  ) : (
    <p role="status">Drawing the preview…</p>
  );

  return (
    <aside className="live" aria-label="Live preview">
      <div className="live-bar">
        <h2>
          Live preview
          <span className={`dot${busy ? " busy" : ""}`} role="status" aria-label={busy ? "Updating" : "Up to date"} />
        </h2>
        <IconButton icon="eye" label="See the preview full screen" onClick={() => setFull(true)} />
        {pager}
      </div>
      <button type="button" className={`live-stage${busy ? " busy" : ""}`} onClick={() => setFull(true)} aria-label="Open the preview full screen">
        {image}
      </button>
      <div className="live-foot">
        <span>{summary}</span>
        <span>
          {count} {count === 1 ? "slide" : "slides"} per sheet
        </span>
      </div>
      {full && (
        <Modal title="Printed sheet" onClose={() => setFull(false)}>
          <div className="modal-stage">{image}</div>
          <div className="modal-foot">{pager}</div>
        </Modal>
      )}
    </aside>
  );
}
