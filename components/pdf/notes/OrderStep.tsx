"use client";

/** Step 2: decide which file prints first, and in which direction. */
import { useRouter } from "next/navigation";
import { ACCEPT_BOTH, FileDrop, Segmented } from "@/components/pdf/controls";
import { FileList } from "@/components/pdf/FileList";
import { STEP_PATHS, useNotes, useStepGuard } from "./NotesProvider";

export default function OrderStep() {
  const router = useRouter();
  const shown = useStepGuard("order");
  const { sources, loading, add, remove, move, reversed, setReversed, all } = useNotes();
  if (!shown) return <p className="page" role="status">Opening your files…</p>;

  return (
    <div className="page narrow">
      <p className="lead">
        {sources.length > 1
          ? "The file at the top prints first. Drag a file, or use the arrows, to move it."
          : "You have one file, so there is nothing to move. Add another, or continue."}
      </p>
      <FileList sources={sources} onMove={move} onRemove={remove} />
      <FileDrop compact multiple accept={ACCEPT_BOTH} title="Add another PDF" onFiles={add} />
      <Segmented
        label="Page order"
        value={reversed ? "back" : "front"}
        onChange={(v) => setReversed(v === "back")}
        options={[
          { value: "front", label: "First to last" },
          { value: "back", label: "Last to first" },
        ]}
      />
      <div className="nbar">
        <p aria-live="polite">{`${all.length} ${all.length === 1 ? "page" : "pages"} in this order`}</p>
        <button type="button" className="xbtn" onClick={() => router.push(STEP_PATHS.files)}>
          Back
        </button>
        <button type="button" className="xbtn primary big" disabled={loading} onClick={() => router.push(STEP_PATHS.pages)}>
          Next: choose pages
        </button>
      </div>
    </div>
  );
}
