"use client";

/** Step 2: tap away the pages that should not be printed. Skipping it keeps every page. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ToolPage } from "@/components/pdf/controls";
import { Icon } from "@/components/pdf/icons";
import { PageThumb } from "@/components/pdf/PageThumb";
import { errorText, toast } from "@/components/pdf/toast";
import { pageKey } from "@/components/pdf/tools/notes-preview";
import { parseRanges } from "@/lib/pdf/ranges";
import { STEP_PATHS, useNotes, useStepGuard } from "./NotesProvider";

export default function PagesStep() {
  const router = useRouter();
  const shown = useStepGuard("pages");
  const { sources, loading, all, chosen, excluded, setExcluded } = useNotes();
  const [text, setText] = useState("");
  if (!shown) return <p className="page" role="status">Opening your files…</p>;

  const keys = all.map((r) => pageKey(r.source, r.page));
  const removed = all.length - chosen.length;

  const toggle = (key: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  /** typed page numbers count across all files in order */
  const apply = (type: "remove" | "keep") => {
    try {
      const listed = new Set(parseRanges(text, all.length).flat().map((i) => keys[i]!));
      setExcluded((prev) => new Set(type === "keep" ? keys.filter((k) => !listed.has(k)) : [...prev, ...listed]));
      setText("");
    } catch (err) {
      toast(errorText(err), "error");
    }
  };

  let first = 0;
  return (
    <ToolPage title="Remove pages" blurb="Tap a page to remove it, and tap it again to bring it back. To print everything, just continue.">
      <form
        className="ntools"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) apply("remove");
        }}
      >
        <label className="field">
          <span>Page numbers</span>
          <input type="text" value={text} placeholder="e.g. 1-3, 8" onChange={(e) => setText(e.target.value)} />
        </label>
        <button type="submit" className="xbtn" disabled={!text.trim()}>
          Remove these
        </button>
        <button type="button" className="xbtn" onClick={() => apply("keep")} disabled={!text.trim()}>
          Keep only these
        </button>
        <button type="button" className="xbtn" onClick={() => setExcluded(new Set(keys.filter((k) => !excluded.has(k))))}>
          Swap kept and removed
        </button>
        <button type="button" className="xbtn" onClick={() => setExcluded(new Set())} disabled={!removed}>
          Bring all back
        </button>
      </form>

      {sources.map((source) => {
        const start = first;
        first += source.pageCount;
        return (
          <section key={source.id} aria-label={source.name}>
            {sources.length > 1 && <h2 className="nfile">{source.name}</h2>}
            <ol className="ngrid">
              {Array.from({ length: source.pageCount }, (_, page) => {
                const key = pageKey(source, page);
                const off = excluded.has(key);
                const number = start + page + 1;
                return (
                  <li key={key}>
                    <button type="button" aria-pressed={off} aria-label={`Remove page ${number}`} onClick={() => toggle(key)}>
                      <PageThumb source={source} page={page} alt="" />
                      <span className="nmark" aria-hidden="true">
                        <Icon name={off ? "plus" : "close"} size={16} />
                      </span>
                      <span className="nnum">{off ? `${number}, removed` : number}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      <div className="nbar">
        <p aria-live="polite">
          {chosen.length ? `${chosen.length} of ${all.length} pages kept${removed ? `, ${removed} removed` : ""}` : "Keep at least one page to continue"}
        </p>
        <button type="button" className="xbtn" onClick={() => router.push(STEP_PATHS.files)}>
          Back
        </button>
        <button type="button" className="xbtn primary big" disabled={!chosen.length || loading} onClick={() => router.push(STEP_PATHS.edit)}>
          Next: style and download
        </button>
      </div>
    </ToolPage>
  );
}
