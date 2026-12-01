"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STEP_PATHS, useNotes } from "./NotesProvider";

export default function StepNav() {
  const path = usePathname();
  const { sources, chosen, loading } = useNotes();
  const hasFiles = sources.length > 0 && !loading;
  const steps = [
    { href: STEP_PATHS.files, label: "Your PDFs", open: true },
    { href: STEP_PATHS.pages, label: "Remove pages", open: hasFiles },
    { href: STEP_PATHS.edit, label: "Style and download", open: hasFiles && chosen.length > 0 },
  ];
  return (
    <nav className="nsteps" aria-label="Clean notes steps">
      <ol>
        {steps.map((s, i) => {
          const here = path === s.href;
          const body = (
            <>
              <b>{i + 1}</b>
              {s.label}
            </>
          );
          return (
            <li key={s.href}>
              {s.open || here ? (
                <Link href={s.href} aria-current={here ? "step" : undefined}>
                  {body}
                </Link>
              ) : (
                <span aria-disabled="true">{body}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
