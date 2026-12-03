"use client";

/**
 * Everything Clean notes remembers while the student moves between its five pages.
 * It lives in app/pdf-studio/notes/layout.tsx, which stays mounted from page to page.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useIncomingFiles } from "@/components/pdf/handoff";
import { useJob, useSources } from "@/components/pdf/hooks";
import { readJson, writeJson } from "@/components/pdf/saved";
import { DPI, type PageRef } from "@/lib/pdf/export";
import type { FilterSettings } from "@/lib/pdf/filters";
import { DEFAULT_LAYOUT, LAYOUT_CHOICES, chooseLayout, type LayoutSettings } from "@/lib/pdf/layout";
import { DEFAULT_PRESET, filtersFromLink, presetById } from "@/lib/pdf/presets";
import { pageKey } from "./preview";

export const STEP_PATHS = {
  files: "/pdf-studio/notes",
  order: "/pdf-studio/notes/order",
  pages: "/pdf-studio/notes/pages",
  enhance: "/pdf-studio/notes/enhance",
  download: "/pdf-studio/notes/download",
} as const;

export type Step = keyof typeof STEP_PATHS;

export interface NotesOptions {
  /** options from the address, e.g. /pdf-studio/notes?preset=bw or ?layout=3-notes */
  preset?: string;
  layout?: string;
  /** older links ask for a number of slides per sheet */
  n?: string;
}

interface Saved {
  filters: FilterSettings;
  layout: LayoutSettings;
  dpi: number;
}

const START: Saved = { filters: { ...presetById(DEFAULT_PRESET).settings, keepPictures: true }, layout: DEFAULT_LAYOUT, dpi: DPI.normal };

function useNotesState() {
  const { sources, loading, add, remove, move, clear } = useSources();
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [reversed, setReversed] = useState(false);
  const [current, setCurrent] = useState("");
  const [filters, setFilterState] = useState<FilterSettings>(START.filters);
  const [layout, setLayoutState] = useState<LayoutSettings>(START.layout);
  const [dpi, setDpi] = useState(START.dpi);
  const [output, setOutput] = useState<"one" | "each">("one");
  const [fileName, setFileName] = useState("");
  const job = useJob();
  // saved settings are read after loading, because the server cannot see them
  const [ready, setReady] = useState(false);
  const applied = useRef("");

  useEffect(() => {
    const saved = readJson<Saved>("notes-v2", START);
    // covered areas belong to one document, so they are not carried over
    setFilterState({ ...START.filters, ...saved.filters, covers: [] });
    setLayoutState({ ...DEFAULT_LAYOUT, ...saved.layout });
    setDpi(saved.dpi >= DPI.min && saved.dpi <= DPI.max ? saved.dpi : DPI.normal);
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) writeJson("notes-v2", { filters: { ...filters, covers: [] }, layout, dpi });
  }, [ready, filters, layout, dpi]);

  useIncomingFiles("notes", add);

  const setFilters = useCallback((patch: Partial<FilterSettings> | ((f: FilterSettings) => FilterSettings)) => {
    setFilterState((f) => (typeof patch === "function" ? patch(f) : { ...f, ...patch }));
  }, []);

  const setLayout = useCallback((patch: Partial<LayoutSettings> | ((l: LayoutSettings) => LayoutSettings)) => {
    setLayoutState((l) => (typeof patch === "function" ? patch(l) : { ...l, ...patch }));
  }, []);

  /** Applies a shortcut once, so coming back to the first page keeps later changes. */
  const applyOptions = useCallback(
    ({ preset, layout: wanted, n }: NotesOptions) => {
      const key = [preset, wanted, n].join("|");
      if (key === "||" || applied.current === key) return;
      applied.current = key;
      if (preset) setFilters((f) => filtersFromLink(f, preset));
      const choice = LAYOUT_CHOICES.find((c) => c.id === wanted) ?? LAYOUT_CHOICES.find((c) => c.count === Number(n));
      if (choice) setLayout((l) => chooseLayout(l, choice));
    },
    [setFilters, setLayout],
  );

  const all: PageRef[] = useMemo(() => {
    const list = sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, page) => ({ source, page })));
    return reversed ? list.reverse() : list;
  }, [sources, reversed]);
  const chosen = useMemo(() => all.filter((r) => !excluded.has(pageKey(r.source, r.page))), [all, excluded]);

  // any change makes an earlier PDF out of date
  useEffect(() => job.reset(), [chosen, filters, layout, dpi, output, fileName, job.reset]);

  const restoreDefaults = () => {
    setFilterState(START.filters);
    setLayoutState(START.layout);
    setDpi(START.dpi);
  };

  const startOver = () => {
    clear();
    setExcluded(new Set());
    setReversed(false);
    setCurrent("");
    setFileName("");
    setFilters({ covers: [] });
  };

  return {
    sources, loading, add, remove, move, startOver,
    all, chosen, excluded, setExcluded, reversed, setReversed,
    current, setCurrent,
    filters, setFilters, layout, setLayout, dpi, setDpi, restoreDefaults,
    output, setOutput, fileName, setFileName, job,
    ready, applyOptions,
  };
}

const NotesContext = createContext<ReturnType<typeof useNotesState> | null>(null);

export function NotesProvider({ children }: { children: ReactNode }) {
  return <NotesContext.Provider value={useNotesState()}>{children}</NotesContext.Provider>;
}

export function useNotes() {
  const notes = useContext(NotesContext);
  if (!notes) throw new Error("useNotes needs NotesProvider");
  return notes;
}

/** Sends the student back when a page is opened before it has anything to show. */
export function useStepGuard(step: Exclude<Step, "files">) {
  const router = useRouter();
  const { sources, chosen, loading } = useNotes();
  const needsPages = step === "enhance" || step === "download";
  const back = loading ? null : !sources.length ? STEP_PATHS.files : needsPages && !chosen.length ? STEP_PATHS.pages : null;
  useEffect(() => {
    if (back) router.replace(back);
  }, [back, router]);
  return !back && sources.length > 0;
}
