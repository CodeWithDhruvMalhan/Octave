"use client";

/** Step 1: add, delete and order the files. At least one is needed to go on. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ACCEPT_BOTH, FileDrop, ToolPage } from "@/components/pdf/controls";
import { FileList } from "@/components/pdf/FileList";
import { presetById } from "@/lib/pdf/presets";
import { STEP_PATHS, useNotes, type NotesOptions } from "./NotesProvider";

export default function FilesStep({ preset, tab, n }: NotesOptions) {
  const router = useRouter();
  const { sources, loading, add, remove, move, startOver, all, presetId, ready, applyOptions } = useNotes();

  useEffect(() => {
    if (ready) applyOptions({ preset, tab, n });
  }, [ready, preset, tab, n, applyOptions]);

  return (
    <ToolPage title="Choose your PDFs" blurb="Add the files you want to clean, in the order they should print. You need at least one to continue.">
      {sources.length > 0 ? (
        <>
          <FileList sources={sources} onMove={move} onRemove={remove} />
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
        !loading && <FileDrop multiple accept={ACCEPT_BOTH} title="Choose PDFs" hint="or drop files here. Photos of pages work too. Nothing is uploaded." onFiles={add} />
      )}
      {loading && <p role="status">Opening your files…</p>}
      {preset && presetId && <p className="muted">Look selected: {presetById(presetId).name}. You can change it in the last step.</p>}

      <div className="nbar">
        <p aria-live="polite">
          {sources.length ? `${sources.length} ${sources.length === 1 ? "file" : "files"}, ${all.length} ${all.length === 1 ? "page" : "pages"}` : "No files added yet"}
        </p>
        <button type="button" className="xbtn primary big" disabled={!sources.length || loading} onClick={() => router.push(STEP_PATHS.pages)}>
          Next: remove pages
        </button>
      </div>
    </ToolPage>
  );
}
