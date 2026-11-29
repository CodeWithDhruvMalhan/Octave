"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useNotes } from "./NotesProvider";

export const BASE = "/pdf-studio/notes";

export function WizardActions({
  onBack, onNext, next, nextDisabled = false,
}: { onBack?: () => void; onNext: () => void; next: string; nextDisabled?: boolean }) {
  return (
    <div className="pdf-wizard-actions">
      {onBack ? <button className="pdf-button" onClick={onBack}>Back</button> : <span />}
      <button className="pdf-button primary" disabled={nextDisabled} onClick={onNext}>{next} →</button>
    </div>
  );
}

export function Summary({ label, value }: { label: string; value: string }) {
  return <div className="pdf-summary"><small>{label}</small><b>{value}</b></div>;
}

export function Restoring() {
  return <p className="pdf-hint" role="status">Restoring your project…</p>;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// A step is only usable once its earlier steps are done. Opening it directly (bookmark,
// refresh, pasted link) sends the student to the right earlier step instead of an empty page.
export function useStepGuard(need: "files" | "selection"): boolean {
  const { hydrated, sources, selectedPages } = useNotes();
  const router = useRouter();
  const ok = need === "files" ? sources.length > 0 : selectedPages.length > 0;
  useEffect(() => {
    if (!hydrated || ok) return;
    router.replace(sources.length ? `${BASE}/preview` : `${BASE}/upload`);
  }, [hydrated, ok, sources.length, router]);
  return hydrated && ok;
}
