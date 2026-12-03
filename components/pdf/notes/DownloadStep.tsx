"use client";

/** Step 5: check the summary, then create, download or print the PDF. */
import { useRouter } from "next/navigation";
import { Segmented } from "@/components/pdf/controls";
import { Icon } from "@/components/pdf/icons";
import { JobPanel } from "@/components/pdf/JobPanel";
import { exportPdf, type PageRef } from "@/lib/pdf/export";
import { pdfFile } from "@/lib/pdf/files";
import { isNeutral } from "@/lib/pdf/filters";
import { perSheet } from "@/lib/pdf/layout";
import { matchPreset } from "@/lib/pdf/presets";
import { describeLayout } from "./enhance/LayoutOptions";
import { STEP_PATHS, useNotes, useStepGuard } from "./NotesProvider";
import { useInkEstimate, useSheetPreview } from "./preview";

/** characters that are not allowed in file names */
const safeName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, " ").trim();

export default function DownloadStep() {
  const router = useRouter();
  const shown = useStepGuard("download");
  const { sources, chosen, filters, layout, dpi, output, setOutput, fileName, setFileName, job, startOver, loading } = useNotes();
  const ink = useInkEstimate(chosen, filters);
  const preview = useSheetPreview(chosen, 0, filters, layout).value;
  if (!shown) return <p className="page" role="status">Opening your files…</p>;

  const groups: PageRef[][] = sources.map((s) => chosen.filter((r) => r.source === s)).filter((g) => g.length);
  const separate = output === "each" && groups.length > 1;
  const count = perSheet(layout);
  const sheets = separate ? groups.reduce((n, g) => n + Math.ceil(g.length / count), 0) : Math.ceil(chosen.length / count);
  const spared = chosen.length - sheets;
  const suggested = sources.length === 1 ? `${sources[0]!.name}-clean` : `${sources[0]!.name}-combined-clean`;
  const name = safeName(fileName).replace(/\.pdf$/i, "").trim() || suggested;

  const run = () =>
    job.run(async (signal, onProgress) => {
      const started = Date.now();
      const options = { filters, layout, dpi, signal };
      const files: File[] = [];
      if (!separate) {
        files.push(pdfFile(await exportPdf(chosen, { ...options, onProgress }), `${name}.pdf`));
      } else {
        let before = 0;
        for (const g of groups) {
          const bytes = await exportPdf(g, { ...options, onProgress: (done) => onProgress(before + done, chosen.length) });
          before += g.length;
          files.push(pdfFile(bytes, `${g[0]!.source.name}-clean.pdf`));
        }
      }
      const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
      return { files, note: `Made in ${seconds < 90 ? `${seconds} seconds` : `${Math.round(seconds / 60)} minutes`}.` };
    });

  const print = () => {
    const file = job.result?.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
  };

  const facts = [
    { label: "Look", value: matchPreset(filters)?.name ?? "Custom" },
    { label: "Layout", value: describeLayout(layout) },
    { label: "Sheets", value: `${sheets} for ${chosen.length} ${chosen.length === 1 ? "page" : "pages"}${spared > 0 ? ` (${spared} fewer)` : ""}` },
    { label: "Quality", value: isNeutral(filters) ? "Original" : `${dpi} DPI` },
    { label: "Ink", value: ink ? (ink.saved >= 0 ? `About ${ink.saved}% less per page` : `About ${-ink.saved}% more per page`) : "Estimating…" },
  ];

  return (
    <div className="page narrow">
      <div className="dl">
        <figure className="dl-sheet">
          {preview ? <img src={preview.url} alt="First printed sheet" /> : <p role="status">Drawing the first sheet…</p>}
          <figcaption>First sheet</figcaption>
        </figure>
        <div className="dl-side">
          <dl className="facts">
            {facts.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
          {sources.length > 1 && (
            <Segmented
              label="Save as"
              value={output}
              onChange={setOutput}
              options={[
                { value: "one" as const, label: "One PDF" },
                { value: "each" as const, label: "One per file" },
              ]}
            />
          )}
          {!separate && (
            <label className="field">
              <span>File name</span>
              <input type="text" value={fileName} placeholder={suggested} maxLength={120} onChange={(e) => setFileName(e.target.value)} />
            </label>
          )}
          <JobPanel job={job} label={job.result ? "Create again" : "Create PDF"} onRun={run} disabled={loading} offerNotes={false} />
          {job.result && job.result.files.length === 1 && (
            <button type="button" className="xbtn" onClick={print}>
              <Icon name="eye" size={16} />
              Open to print
            </button>
          )}
        </div>
      </div>
      <div className="nbar">
        <p>{job.result ? "Your file is ready." : job.busy ? "Keep this tab open while the PDF is made." : "Everything is processed on this device."}</p>
        <button type="button" className="xbtn" onClick={() => router.push(STEP_PATHS.enhance)}>
          Back
        </button>
        <button type="button" className="xbtn" onClick={startOver}>
          Start a new file
        </button>
      </div>
    </div>
  );
}
