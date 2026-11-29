"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createStudyNotes, inspectPdf, renderPdfPageThumbnails } from "@/lib/pdf/processing";
import type { StudyNotesOptions, StudyPageSelection } from "@/lib/pdf/processing";
import { clearProject, deleteFile, loadProject, saveFiles, saveMeta } from "@/lib/pdf/notes-store";

export type Source = { id: string; file: File; pageCount: number };
export type Preset = StudyNotesOptions["preset"];
export type PageRef = StudyPageSelection & { fileName: string };
export type Progress = { completed: number; total: number; phase: "preparing" | "complete" };
type Slides = 1 | 2 | 4;
type Paper = "A4" | "A5" | "Letter";
type Orientation = "portrait" | "landscape";
type PaperStyle = "blank" | "ruled" | "dot";

export const pageKey = (page: StudyPageSelection) => `${page.sourceId}:${page.pageIndex}`;

export function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const SLIDES: readonly Slides[] = [1, 2, 4];
const PAPERS: readonly Paper[] = ["A4", "A5", "Letter"];
const ORIENTATIONS: readonly Orientation[] = ["portrait", "landscape"];
const PAPER_STYLES: readonly PaperStyle[] = ["blank", "ruled", "dot"];
const PRESETS: readonly Preset[] = ["original", "grayscale", "black-white", "invert"];
const DEFAULT_FILENAME = "studyforge-print-ready-notes.pdf";

function pick<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

type NotesApi = {
  hydrated: boolean;
  sources: Source[];
  allPages: PageRef[];
  pageCount: number;
  selectedPages: StudyPageSelection[];
  selectedKeys: Set<string>;
  thumbnails: Record<string, string>;
  slidesPerSheet: Slides; setSlidesPerSheet: (v: Slides) => void;
  paper: Paper; setPaper: (v: Paper) => void;
  orientation: Orientation; setOrientation: (v: Orientation) => void;
  notesArea: boolean; setNotesArea: (v: boolean) => void;
  paperStyle: PaperStyle; setPaperStyle: (v: PaperStyle) => void;
  preset: Preset; setPreset: (v: Preset) => void;
  filename: string; setFilename: (v: string) => void;
  sheetCount: number;
  possibleDuplicate: boolean;
  output: Blob | null;
  outputIsCurrent: boolean;
  previewUrl: string;
  loading: boolean;
  progress: Progress | null;
  error: string;
  info: string;
  persistWarning: boolean;
  addPdfs: (files: FileList | File[]) => Promise<void>;
  removeSource: (id: string) => void;
  moveSource: (index: number, direction: -1 | 1) => void;
  clearSources: () => void;
  togglePage: (page: StudyPageSelection) => void;
  selectAll: () => void;
  deselectAll: () => void;
  shiftSelected: (index: number, direction: -1 | 1) => void;
  duplicateSelected: (index: number) => void;
  removeSelected: (index: number) => void;
  loadThumbnails: (pages: StudyPageSelection[]) => Promise<void>;
  generate: () => Promise<void>;
  reset: () => void;
  clearMessages: () => void;
  reportError: (message: string) => void;
};

const NotesContext = createContext<NotesApi | null>(null);

export function useNotes(): NotesApi {
  const value = useContext(NotesContext);
  if (!value) throw new Error("useNotes must be used inside NotesProvider");
  return value;
}

const fullSelection = (sources: Source[]): StudyPageSelection[] =>
  sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, pageIndex) => ({ sourceId: source.id, pageIndex })));

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [selected, setSelected] = useState<StudyPageSelection[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [slidesPerSheet, setSlidesPerSheet] = useState<Slides>(2);
  const [paper, setPaper] = useState<Paper>("A4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const [notesArea, setNotesArea] = useState(true);
  const [paperStyle, setPaperStyle] = useState<PaperStyle>("ruled");
  const [preset, setPreset] = useState<Preset>("original");
  const [filename, setFilename] = useState(DEFAULT_FILENAME);
  const [output, setOutput] = useState<Blob | null>(null);
  const [generatedConfig, setGeneratedConfig] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [persistWarning, setPersistWarning] = useState(false);

  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const requested = useRef<Set<string>>(new Set());

  // Restore the saved project (files + selection + settings) from this browser.
  useEffect(() => {
    let alive = true;
    void loadProject().then((project) => {
      if (!alive) return;
      if (project) {
        const restored = project.files.map(({ id, file, pageCount }) => ({ id, file, pageCount }));
        const known = new Set(restored.map((source) => source.id));
        setSources(restored);
        setSelected(project.meta.selected.filter((page) => known.has(page.sourceId)));
        const s = project.meta.settings;
        setSlidesPerSheet(pick(s.slidesPerSheet, SLIDES, 2));
        setPaper(pick(s.paper, PAPERS, "A4"));
        setOrientation(pick(s.orientation, ORIENTATIONS, "portrait"));
        setNotesArea(typeof s.notesArea === "boolean" ? s.notesArea : true);
        setPaperStyle(pick(s.paperStyle, PAPER_STYLES, "ruled"));
        setPreset(pick(s.preset, PRESETS, "original"));
        setFilename(typeof s.filename === "string" && s.filename ? s.filename : DEFAULT_FILENAME);
      }
      setHydrated(true);
    });
    return () => { alive = false; };
  }, []);

  const allPages = useMemo<PageRef[]>(
    () => sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, pageIndex) => ({
      sourceId: source.id, pageIndex, fileName: source.file.name,
    }))),
    [sources],
  );
  const selectedPages = useMemo(
    () => selected.filter((page) => sources.some((source) => source.id === page.sourceId)),
    [selected, sources],
  );
  const selectedKeys = useMemo(() => new Set(selectedPages.map(pageKey)), [selectedPages]);
  const pageCount = allPages.length;
  const sheetCount = Math.ceil(selectedPages.length / slidesPerSheet);
  const possibleDuplicate = sources.some((source, index) =>
    sources.some((other, otherIndex) =>
      otherIndex < index && source.file.name === other.file.name &&
      source.file.size === other.file.size && source.file.lastModified === other.file.lastModified));

  const configurationKey = JSON.stringify({
    sources: sources.map((source) => source.id),
    selection: selectedPages.map(pageKey),
    slidesPerSheet, paper, orientation, notesArea, paperStyle, preset,
  });
  const outputIsCurrent = Boolean(output && generatedConfig === configurationKey);

  // Save selection + settings (debounced). Files are saved once, when added.
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      if (!sources.length) { void clearProject(); return; }
      void saveMeta({
        sourceOrder: sources.map((source) => source.id),
        selected: selectedPages,
        settings: { slidesPerSheet, paper, orientation, notesArea, paperStyle, preset, filename },
        savedAt: Date.now(),
      }).then((ok) => { if (!ok) setPersistWarning(true); });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [hydrated, sources, selectedPages, slidesPerSheet, paper, orientation, notesArea, paperStyle, preset, filename]);

  // A finished PDF is only valid for the settings it was made with.
  useEffect(() => {
    if (output && generatedConfig && generatedConfig !== configurationKey) {
      setOutput(null);
      setGeneratedConfig("");
      setProgress(null);
      setInfo("Settings changed. Generate the PDF again to apply them.");
    }
  }, [configurationKey, generatedConfig, output]);

  useEffect(() => {
    if (!output) { setPreviewUrl(""); return; }
    const url = URL.createObjectURL(output);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [output]);

  const clearMessages = useCallback(() => { setError(""); setInfo(""); }, []);
  const reportError = useCallback((message: string) => setError(message), []);

  const loadThumbnails = useCallback(async (pages: StudyPageSelection[]) => {
    const groups = new Map<string, number[]>();
    for (const page of pages) {
      const key = pageKey(page);
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      const list = groups.get(page.sourceId) ?? [];
      list.push(page.pageIndex);
      groups.set(page.sourceId, list);
    }
    for (const [sourceId, indices] of groups) {
      const source = sourcesRef.current.find((item) => item.id === sourceId);
      if (!source) continue;
      try {
        const rendered = await renderPdfPageThumbnails(source.file, indices);
        setThumbnails((current) => {
          const next = { ...current };
          for (const [index, dataUrl] of Object.entries(rendered)) next[`${sourceId}:${index}`] = dataUrl;
          return next;
        });
      } catch (cause) {
        indices.forEach((index) => requested.current.delete(`${sourceId}:${index}`));
        setError(cause instanceof Error ? cause.message : "Could not render page thumbnails.");
      }
    }
  }, []);

  const addPdfs = async (files: FileList | File[]) => {
    setError("");
    setInfo("");
    const incoming = Array.from(files);
    if (!incoming.length) return;
    setLoading(true);
    const added: Source[] = [];
    for (let index = 0; index < incoming.length; index += 1) {
      const file = incoming[index];
      try {
        const count = await inspectPdf(file);
        added.push({ id: `${Date.now()}-${index}-${file.size}`, file, pageCount: count });
      } catch (cause) {
        setError((current) => [current, cause instanceof Error ? cause.message : `${file.name} could not be opened.`].filter(Boolean).join(" "));
      }
    }
    if (added.length) {
      const saved = await saveFiles(added.map(({ id, file, pageCount: count }) => ({ id, file, pageCount: count })));
      if (!saved) setPersistWarning(true);
      setSources((current) => [...current, ...added]);
      setSelected((current) => [...current, ...fullSelection(added)]);
      setOutput(null);
      setInfo(`${added.length} PDF${added.length === 1 ? "" : "s"} added and checked.`);
    }
    setLoading(false);
  };

  const removeSource = (id: string) => {
    setSources((current) => current.filter((source) => source.id !== id));
    setSelected((current) => current.filter((page) => page.sourceId !== id));
    setThumbnails((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(`${id}:`))));
    for (const key of [...requested.current]) if (key.startsWith(`${id}:`)) requested.current.delete(key);
    void deleteFile(id);
    setOutput(null);
  };

  const clearSources = () => {
    sources.forEach((source) => void deleteFile(source.id));
    setSources([]);
    setSelected([]);
    setThumbnails({});
    requested.current.clear();
    setOutput(null);
  };

  const moveSource = (index: number, direction: -1 | 1) => {
    const next = [...sources];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    const order = new Map(next.map((source, position) => [source.id, position]));
    setSources(next);
    setSelected((pages) => [...pages].sort((a, b) =>
      (order.get(a.sourceId) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.sourceId) ?? Number.MAX_SAFE_INTEGER) ||
      a.pageIndex - b.pageIndex));
    setOutput(null);
  };

  const togglePage = (page: StudyPageSelection) => {
    setSelected((current) => current.some((item) => pageKey(item) === pageKey(page))
      ? current.filter((item) => pageKey(item) !== pageKey(page))
      : [...current, page]);
    setOutput(null);
  };

  const selectAll = () => setSelected(fullSelection(sources));
  const deselectAll = () => setSelected([]);

  const shiftSelected = (index: number, direction: -1 | 1) => {
    setSelected((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setOutput(null);
  };

  const duplicateSelected = (index: number) => {
    setSelected((current) => {
      const next = [...current];
      next.splice(index + 1, 0, { ...current[index] });
      return next;
    });
    setOutput(null);
  };

  const removeSelected = (index: number) => {
    setSelected((current) => current.filter((_, position) => position !== index));
    setOutput(null);
  };

  const generate = async () => {
    setLoading(true);
    setError("");
    setInfo("");
    setOutput(null);
    setProgress(null);
    try {
      const blob = await createStudyNotes(
        sources.map(({ id, file }) => ({ id, file })),
        selectedPages.map(({ sourceId, pageIndex }) => ({ sourceId, pageIndex })),
        { slidesPerSheet, paper, orientation, notesArea, paperStyle, preset },
        (completed, total) => setProgress({ completed, total: total + 1, phase: "preparing" }),
      );
      setOutput(blob);
      setGeneratedConfig(configurationKey);
      setInfo(`Validated PDF ready · ${sheetCount} output sheet${sheetCount === 1 ? "" : "s"} · ${formatBytes(blob.size)}.`);
      setProgress({ completed: 1, total: 1, phase: "complete" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PDF generation failed. Try again with fewer pages or original colors.");
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setSources([]);
    setSelected([]);
    setThumbnails({});
    requested.current.clear();
    setOutput(null);
    setGeneratedConfig("");
    setError("");
    setInfo("");
    setProgress(null);
    setSlidesPerSheet(2);
    setPaper("A4");
    setOrientation("portrait");
    setNotesArea(true);
    setPaperStyle("ruled");
    setPreset("original");
    setFilename(DEFAULT_FILENAME);
    setPersistWarning(false);
    void clearProject();
  };

  const value: NotesApi = {
    hydrated, sources, allPages, pageCount, selectedPages, selectedKeys, thumbnails,
    slidesPerSheet, setSlidesPerSheet, paper, setPaper, orientation, setOrientation,
    notesArea, setNotesArea, paperStyle, setPaperStyle, preset, setPreset, filename, setFilename,
    sheetCount, possibleDuplicate, output, outputIsCurrent, previewUrl, loading, progress, error, info, persistWarning,
    addPdfs, removeSource, moveSource, clearSources, togglePage, selectAll, deselectAll,
    shiftSelected, duplicateSelected, removeSelected, loadThumbnails, generate, reset, clearMessages, reportError,
  };
  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}
