"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { pageKey, useNotes } from "./NotesProvider";
import { BASE, Restoring, WizardActions, useStepGuard } from "./shared";

const PER_GROUP = 24;

export default function NotesPreview() {
  const router = useRouter();
  const ready = useStepGuard("files");
  const [pageGroup, setPageGroup] = useState(0);
  const {
    sources, allPages, pageCount, selectedPages, selectedKeys, thumbnails, loading,
    togglePage, selectAll, deselectAll, shiftSelected, duplicateSelected, removeSelected, loadThumbnails,
  } = useNotes();

  const visiblePages = useMemo(
    () => allPages.slice(pageGroup * PER_GROUP, pageGroup * PER_GROUP + PER_GROUP),
    [allPages, pageGroup],
  );

  // Only the visible group is rendered; the rest load when the student pages forward.
  useEffect(() => {
    if (ready) void loadThumbnails(visiblePages);
  }, [ready, visiblePages, loadThumbnails]);

  if (!ready) return <Restoring />;

  return (
    <>
      <div className="pdf-wizard-title"><div><span className="pdf-kicker">STAGE 3</span><h2>Preview & edit pages</h2><p>Page thumbnails are rendered on demand. Select the slides to include.</p></div></div>
      <div className="pdf-selection-actions">
        <b>{selectedPages.length} of {pageCount} slides selected</b>
        <div><button className="pdf-text-button" onClick={selectAll}>Select all</button><button className="pdf-text-button" onClick={deselectAll}>Deselect all</button></div>
      </div>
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
      {allPages.length > PER_GROUP && (
        <div className="pdf-pagination">
          <button className="pdf-button" disabled={pageGroup === 0} onClick={() => setPageGroup((value) => value - 1)}>Previous pages</button>
          <span>{pageGroup * PER_GROUP + 1}–{Math.min((pageGroup + 1) * PER_GROUP, pageCount)} of {pageCount}</span>
          <button className="pdf-button" disabled={(pageGroup + 1) * PER_GROUP >= pageCount} onClick={() => setPageGroup((value) => value + 1)}>Next pages</button>
        </div>
      )}
      {selectedPages.length > 1 && (
        <details className="pdf-selected-order">
          <summary>Reorder selected slides ({selectedPages.length})</summary>
          <div>
            {selectedPages.map((page, index) => {
              const source = sources.find((item) => item.id === page.sourceId);
              return (
                <div className="pdf-page-row" key={`${pageKey(page)}:${index}`}>
                  <span>{index + 1}. Page {page.pageIndex + 1} · {source?.file.name}</span>
                  <div className="pdf-row-actions">
                    <button disabled={index === 0} aria-label={`Move selected slide ${index + 1} up`} onClick={() => shiftSelected(index, -1)}>↑</button>
                    <button disabled={index === selectedPages.length - 1} aria-label={`Move selected slide ${index + 1} down`} onClick={() => shiftSelected(index, 1)}>↓</button>
                    <button aria-label={`Duplicate selected slide ${index + 1}`} onClick={() => duplicateSelected(index)}>⧉</button>
                    <button aria-label={`Remove selected slide ${index + 1}`} onClick={() => removeSelected(index)}>×</button>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}
      <p className="pdf-hint">Uncheck a thumbnail to omit it. Use the reorder list to set the final slide sequence.</p>
      <WizardActions onBack={() => router.push(`${BASE}/reorder`)} onNext={() => router.push(`${BASE}/enhance`)} next="Enhance & customize" nextDisabled={!selectedPages.length} />
    </>
  );
}
