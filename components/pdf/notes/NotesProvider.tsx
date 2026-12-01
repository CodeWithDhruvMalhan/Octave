"use client";

/**
 * Everything Clean notes remembers while the student moves between its three pages.
 * It lives in app/pdf-studio/notes/layout.tsx, which stays mounted from page to page.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useIncomingFiles } from "@/components/pdf/handoff";
import { useSources } from "@/components/pdf/hooks";
import { readJson, writeJson } from "@/components/pdf/saved";
import { pageKey } from "@/components/pdf/tools/notes-preview";
import { QUALITIES, type PageRef, type Quality } from "@/lib/pdf/export";
import type { FilterSettings } from "@/lib/pdf/filters";
import { DEFAULT_LAYOUT, PER_SHEET, type LayoutSettings } from "@/lib/pdf/layout";
import { findPreset, ORIGINAL, PRESETS, presetById } from "@/lib/pdf/presets";

const PRESET_IDS: ReadonlySet<string> = new Set([...PRESETS.map((p) => p.id), ORIGINAL.id]);

export const STEP_PATHS = {
  files: "/pdf-studio/notes",
  pages: "/pdf-studio/notes/pages",
  edit: "/pdf-studio/notes/edit",
} as const;

export interface NotesOptions {
  /** options from the address, e.g. /pdf-studio/notes?preset=bw or ?tab=layout&n=4 */
  preset?: string;
  tab?: string;
  n?: string;
}

interface Saved {
  presetId: string | null;
  filters: FilterSettings;
  layout: LayoutSettings;
  quality: Quality["id"];
}

const START: Saved = { presetId: "lecture", filters: presetById("lecture").settings, layout: DEFAULT_LAYOUT, quality: "standard" };

function useNotesState() {
  const { sources, loading, add, remove, move, clear } = useSources();
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [current, setCurrent] = useState("");
  const [presetId, setPresetId] = useState(START.presetId);
  const [filters, setFilters] = useState<FilterSettings>(START.filters);
  const [layout, setLayout] = useState<LayoutSettings>(START.layout);
  const [quality, setQuality] = useState(QUALITIES[1]!);
  const [tab, setTab] = useState<"look" | "layout">("look");
  const [view, setView] = useState<"compare" | "sheet">("compare");
  const [output, setOutput] = useState<"one" | "each">("one");
  // saved settings are read after loading, because the server cannot see them
  const [ready, setReady] = useState(false);
  const applied = useRef("");

  useEffect(() => {
    const saved = readJson<Saved>("notes", START);
    // a look from an older version keeps its saved settings and shows as "your own settings"
    setPresetId(findPreset(saved.presetId) && PRESET_IDS.has(saved.presetId ?? "") ? saved.presetId : null);
    setFilters(saved.filters);
    setLayout({ ...DEFAULT_LAYOUT, ...saved.layout });
    setQuality(QUALITIES.find((q) => q.id === saved.quality) ?? QUALITIES[1]!);
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) writeJson("notes", { presetId, filters, layout, quality: quality.id });
  }, [ready, presetId, filters, layout, quality]);

  useIncomingFiles("notes", add);

  const choosePreset = useCallback((id: string) => {
    const p = presetById(id);
    setPresetId(p.id);
    setFilters(p.settings);
  }, []);

  /** Applies a shortcut once, so coming back to the first page keeps later changes. */
  const applyOptions = useCallback(
    ({ preset, tab: wanted, n }: NotesOptions) => {
      const key = [preset, wanted, n].join("|");
      if (key === "||" || applied.current === key) return;
      applied.current = key;
      if (preset) choosePreset(preset);
      if (wanted === "look" || wanted === "layout") setTab(wanted);
      const per = Number(n);
      if ((PER_SHEET as readonly number[]).includes(per)) {
        setLayout((l) => ({ ...l, perSheet: per, paper: per > 1 && l.paper === "source" ? "a4" : l.paper }));
        setView("sheet");
      }
    },
    [choosePreset],
  );

  const all: PageRef[] = useMemo(() => sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, page) => ({ source, page }))), [sources]);
  const chosen = useMemo(() => all.filter((r) => !excluded.has(pageKey(r.source, r.page))), [all, excluded]);

  const startOver = () => {
    clear();
    setExcluded(new Set());
    setView("compare");
    setTab("look");
  };

  return {
    sources, loading, add, remove, move, startOver,
    all, chosen, excluded, setExcluded,
    current, setCurrent,
    presetId, setPresetId, choosePreset, filters, setFilters,
    layout, setLayout, quality, setQuality,
    tab, setTab, view, setView, output, setOutput,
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
export function useStepGuard(step: "pages" | "edit") {
  const router = useRouter();
  const { sources, chosen, loading } = useNotes();
  const back = !sources.length && !loading ? STEP_PATHS.files : step === "edit" && !chosen.length && !loading ? STEP_PATHS.pages : null;
  useEffect(() => {
    if (back) router.replace(back);
  }, [back, router]);
  return !back && sources.length > 0;
}
