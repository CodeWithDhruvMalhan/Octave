"use client";

/** Step 4: the live preview stays in view while the options scroll beside it. */
import { useRouter } from "next/navigation";
import { Icon } from "@/components/pdf/icons";
import { formatBytes } from "@/lib/pdf/files";
import { perSheet } from "@/lib/pdf/layout";
import LayoutOptions from "./enhance/LayoutOptions";
import LivePreview from "./enhance/LivePreview";
import LookOptions from "./enhance/LookOptions";
import { STEP_PATHS, useNotes, useStepGuard } from "./NotesProvider";

const JUMPS = [
  { id: "sec-look", label: "Preset" },
  { id: "sec-extras", label: "Pictures" },
  { id: "sec-layout", label: "Layout" },
  { id: "sec-numbers", label: "Numbers" },
  { id: "sec-quality", label: "Quality" },
];

export default function EnhanceStep() {
  const router = useRouter();
  const shown = useStepGuard("enhance");
  const { sources, chosen, all, layout, restoreDefaults, startOver } = useNotes();
  if (!shown) return <p className="page" role="status">Opening your files…</p>;

  const size = sources.reduce((n, s) => n + s.file.size, 0);
  const sheets = Math.ceil(chosen.length / perSheet(layout));

  return (
    <div className="page wide">
      <div className="enh">
        <LivePreview />
        <div className="opts">
          <header className="opts-head">
            <div>
              <h2>{sources.length === 1 ? sources[0]!.file.name : `${sources.length} files`}</h2>
              <p>
                {formatBytes(size)} · {chosen.length === all.length ? `${all.length} pages` : `${chosen.length} of ${all.length} pages`}
              </p>
            </div>
            <div className="row">
              <button type="button" className="xbtn small" onClick={restoreDefaults}>
                <Icon name="rotate" size={16} />
                Restore default
              </button>
              {/* with no files left, the step guard opens the first page again */}
              <button type="button" className="xbtn small" onClick={startOver}>
                Start over
              </button>
            </div>
          </header>
          <nav className="jump" aria-label="Jump to an option">
            {JUMPS.map((j) => (
              <button key={j.id} type="button" onClick={() => document.getElementById(j.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                {j.label}
              </button>
            ))}
          </nav>
          <LookOptions />
          <LayoutOptions />
        </div>
      </div>
      <div className="nbar">
        <p aria-live="polite">
          {chosen.length} {chosen.length === 1 ? "page" : "pages"} on {sheets} {sheets === 1 ? "sheet" : "sheets"}
        </p>
        <button type="button" className="xbtn" onClick={() => router.push(STEP_PATHS.pages)}>
          Back
        </button>
        <button type="button" className="xbtn primary big" onClick={() => router.push(STEP_PATHS.download)}>
          Next: download
        </button>
      </div>
    </div>
  );
}
