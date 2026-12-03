"use client";

/** Step 3: tap away the pages that should not be printed. Skipping it keeps every page. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { IconButton } from "@/components/pdf/controls";
import { Icon } from "@/components/pdf/icons";
import { PageThumb } from "@/components/pdf/PageThumb";
import { errorText, toast } from "@/components/pdf/toast";
import type { PageRef } from "@/lib/pdf/export";
import { parseRanges } from "@/lib/pdf/ranges";
import { STEP_PATHS, useNotes, useStepGuard } from "./NotesProvider";
import { PREVIEW_SIZE, originalPage, pageKey } from "./preview";
import { Modal } from "./ui";

export default function PagesStep() {
  const router = useRouter();
  const shown = useStepGuard("pages");
  const { sources, loading, all, chosen, excluded, setExcluded } = useNotes();
  const [text, setText] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  if (!shown) return <p className="page" role="status">Opening your files…</p>;

  const keys = all.map((r) => pageKey(r.source, r.page));
  const removed = all.length - chosen.length;

  const toggle = (key: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  /** typed page numbers count across all files in the order shown */
  const apply = (type: "remove" | "keep") => {
    try {
      const listed = new Set(parseRanges(text, all.length).flat().map((i) => keys[i]!));
      setExcluded((prev) => new Set(type === "keep" ? keys.filter((k) => !listed.has(k)) : [...prev, ...listed]));
      setText("");
    } catch (err) {
      toast(errorText(err), "error");
    }
  };

  // neighbouring pages of the same file are shown under one heading
  const groups: { first: number; pages: PageRef[] }[] = [];
  all.forEach((r, i) => {
    const last = groups[groups.length - 1];
    if (last && last.pages[0]!.source === r.source) last.pages.push(r);
    else groups.push({ first: i, pages: [r] });
  });

  const viewed = viewing === null ? null : all[viewing];

  return (
    <div className="page">
      <p className="lead">Tap a page to remove it, and tap it again to bring it back. To print everything, just continue.</p>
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

      {groups.map((group) => (
        <section key={group.pages[0]!.source.id} aria-label={group.pages[0]!.source.name}>
          {sources.length > 1 && <h2 className="nfile">{group.pages[0]!.source.name}</h2>}
          <ol className="ngrid">
            {group.pages.map(({ source, page }, i) => {
              const key = pageKey(source, page);
              const off = excluded.has(key);
              const number = group.first + i + 1;
              return (
                <li key={key}>
                  <button type="button" className="ntile" aria-pressed={off} aria-label={`Remove page ${number}`} onClick={() => toggle(key)}>
                    <PageThumb source={source} page={page} alt="" />
                    <span className="nmark" aria-hidden="true">
                      <Icon name={off ? "plus" : "close"} size={16} />
                    </span>
                    <span className="nnum">{off ? `${number}, removed` : number}</span>
                  </button>
                  <button type="button" className="nzoom" aria-label={`See page ${number} larger`} title="See larger" onClick={() => setViewing(group.first + i)}>
                    <Icon name="eye" size={16} />
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {viewed && viewing !== null && (
        <PageViewer
          page={viewed}
          number={viewing + 1}
          total={all.length}
          removed={excluded.has(keys[viewing]!)}
          onStep={(step) => setViewing(Math.min(all.length - 1, Math.max(0, viewing + step)))}
          onToggle={() => toggle(keys[viewing]!)}
          onClose={() => setViewing(null)}
        />
      )}

      <div className="nbar">
        <p aria-live="polite">
          {chosen.length ? `${chosen.length} of ${all.length} pages kept${removed ? `, ${removed} removed` : ""}` : "Keep at least one page to continue"}
        </p>
        <button type="button" className="xbtn" onClick={() => router.push(sources.length > 1 ? STEP_PATHS.order : STEP_PATHS.files)}>
          Back
        </button>
        <button type="button" className="xbtn primary big" disabled={!chosen.length || loading} onClick={() => router.push(STEP_PATHS.enhance)}>
          Next: enhance
        </button>
      </div>
    </div>
  );
}

function PageViewer({
  page,
  number,
  total,
  removed,
  onStep,
  onToggle,
  onClose,
}: {
  page: PageRef;
  number: number;
  total: number;
  removed: boolean;
  onStep: (step: number) => void;
  onToggle: () => void;
  onClose: () => void;
}) {
  const [shot, setShot] = useState<{ key: string; url: string } | null>(null);
  const key = pageKey(page.source, page.page);
  useEffect(() => {
    let alive = true;
    originalPage(page, PREVIEW_SIZE).then(
      (c) => alive && setShot({ key, url: c.toDataURL("image/jpeg", 0.9) }),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [key]);

  return (
    <Modal title={`Page ${number} of ${total}`} onClose={onClose}>
      <div
        className="modal-stage"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") onStep(-1);
          if (e.key === "ArrowRight") onStep(1);
        }}
      >
        {shot?.key === key ? <img src={shot.url} alt={`Page ${number}`} className={removed ? "faded" : ""} /> : <p role="status">Drawing page…</p>}
      </div>
      <div className="modal-foot">
        <IconButton icon="left" label="Previous page" onClick={() => onStep(-1)} disabled={number === 1} />
        <button type="button" className={removed ? "xbtn primary" : "xbtn"} onClick={onToggle}>
          {removed ? "Bring this page back" : "Remove this page"}
        </button>
        <IconButton icon="right" label="Next page" onClick={() => onStep(1)} disabled={number === total} />
      </div>
    </Modal>
  );
}
