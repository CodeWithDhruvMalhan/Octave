"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/pdf/icons";
import { STEP_PATHS, useNotes, type Step } from "./NotesProvider";

const STEPS: { id: Step; label: string; title: string }[] = [
  { id: "files", label: "Upload", title: "Choose your PDFs" },
  { id: "order", label: "Re-order", title: "Put them in order" },
  { id: "pages", label: "Pages", title: "Remove pages" },
  { id: "enhance", label: "Enhance", title: "Enhance your notes" },
  { id: "download", label: "Download", title: "Download" },
];

export default function StepNav() {
  const path = usePathname();
  const { sources, chosen, loading } = useNotes();
  const hasFiles = sources.length > 0 && !loading;
  const found = STEPS.findIndex((s) => STEP_PATHS[s.id] === path);
  const current = Math.max(0, found);
  const open = (i: number) => i === 0 || (hasFiles && (i < 3 || chosen.length > 0));

  return (
    <div className="nhead">
      <div className="nhead-title">
        <Link
          href={current ? STEP_PATHS[STEPS[current - 1]!.id] : "/pdf-studio"}
          className="icon-btn"
          aria-label={current ? "Back to the previous step" : "Back to all tools"}
          title="Back"
        >
          <Icon name="left" />
        </Link>
        <h1>{STEPS[current]!.title}</h1>
      </div>
      <nav className="nsteps" aria-label="Clean notes steps">
        <ol>
          {STEPS.map((s, i) => {
            const here = i === current;
            const done = i < current && hasFiles;
            const body = (
              <>
                <b>{done ? <Icon name="check" size={16} /> : i + 1}</b>
                <span>{s.label}</span>
              </>
            );
            return (
              <li key={s.id} className={done ? "done" : ""}>
                {open(i) || here ? (
                  <Link href={STEP_PATHS[s.id]} aria-current={here ? "step" : undefined}>
                    {body}
                  </Link>
                ) : (
                  <span className="off" aria-disabled="true">
                    {body}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
