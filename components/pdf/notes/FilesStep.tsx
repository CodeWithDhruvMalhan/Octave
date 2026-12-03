"use client";

/** Step 1: add and delete files. At least one is needed to go on. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ACCEPT_BOTH, FileDrop } from "@/components/pdf/controls";
import { FileList } from "@/components/pdf/FileList";
import { matchPreset } from "@/lib/pdf/presets";
import { STEP_PATHS, useNotes, type NotesOptions } from "./NotesProvider";

export default function FilesStep({ preset, layout, n }: NotesOptions) {
  const router = useRouter();
  const { sources, loading, add, remove, startOver, all, filters, ready, applyOptions } = useNotes();

  useEffect(() => {
    if (ready) applyOptions({ preset, layout, n });
  }, [ready, preset, layout, n, applyOptions]);

  const look = matchPreset(filters);

  return (
    <div className="page narrow">
      <p className="lead">Add the PDFs or photos you want to clean. Your files stay on this device and are never uploaded.</p>
      {sources.length > 0 ? (
        <>
          <FileList sources={sources} onRemove={remove} />
          <div className="row">
            <FileDrop compact multiple accept={ACCEPT_BOTH} title="Add another PDF" onFiles={add} />
            {sources.length > 1 && (
              <button type="button" className="xbtn" onClick={startOver}>
                Delete all
              </button>
            )}
          </div>
        </>
      ) : (
        !loading && <FileDrop multiple accept={ACCEPT_BOTH} title="Choose PDFs" hint="or drop files here. Photos of pages work too." onFiles={add} />
      )}
      {loading && <p role="status">Opening your files…</p>}
      {preset && look && <p className="muted">Preset selected: {look.name}. You can change it in the Enhance step.</p>}

      <div className="nbar">
        <p aria-live="polite">
          {sources.length ? `${sources.length} ${sources.length === 1 ? "file" : "files"}, ${all.length} ${all.length === 1 ? "page" : "pages"}` : "No files added yet"}
        </p>
        <button
          type="button"
          className="xbtn primary big"
          disabled={!sources.length || loading}
          // there is nothing to re-order with a single file
          onClick={() => router.push(sources.length > 1 ? STEP_PATHS.order : STEP_PATHS.pages)}
        >
          {sources.length > 1 ? "Next: re-order" : "Next: choose pages"}
        </button>
      </div>
    </div>
  );
}
