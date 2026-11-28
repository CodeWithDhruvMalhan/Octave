"use client";

import { useEffect, useMemo, useState } from "react";
import { PDF_TOOLS } from "@/lib/pdf/tools";

const RECENT_KEY = "studyforge-pdf-recent";

export default function PdfStudioHome() {
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
      setRecent(Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : []);
    } catch {
      setRecent([]);
    }
  }, []);

  const tools = useMemo(
    () => PDF_TOOLS.filter((tool) => `${tool.title} ${tool.description}`.toLowerCase().includes(query.toLowerCase())),
    [query],
  );
  const recentTools = recent
    .map((id) => PDF_TOOLS.find((tool) => tool.id === id))
    .filter((tool): tool is (typeof PDF_TOOLS)[number] => Boolean(tool));

  const remember = (id: string) => {
    const updated = [id, ...recent.filter((item) => item !== id)].slice(0, 4);
    setRecent(updated);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
    } catch {
      setRecent([]);
    }
  };

  return (
    <main className="pdf-shell">
      <header className="pdf-topbar">
        <a className="pdf-brand" href="/">
          <span className="pdf-brand-mark">∑</span>
          <span>StudyForge <small>PDF Studio</small></span>
        </a>
        <a className="pdf-home-link" href="/">Back to StudyForge</a>
      </header>

      <section className="pdf-hero">
        <div className="pdf-hero-copy">
          <span className="pdf-kicker">STUDY TOOLS · PRIVATE BY DESIGN</span>
          <h1>Make every page <span>work harder.</span></h1>
          <p>Prepare lecture slides for study and print, or handle everyday PDF tasks. Files are processed in your browser and are not uploaded by these tools.</p>
        </div>
        <a className="pdf-feature-link" href="/pdf-studio/notes" target="_blank" rel="noreferrer" onClick={() => remember("notes")}>
          <span className="pdf-feature-icon">✦</span>
          <span><b>Slides to Print-Ready Notes</b><small>Open the guided five-step workflow</small></span>
          <span className="pdf-arrow" aria-hidden="true">↗</span>
        </a>
      </section>

      {recentTools.length > 0 && (
        <section className="pdf-section">
          <div className="pdf-section-title"><div><span className="pdf-kicker">PICK UP WHERE YOU LEFT OFF</span><h2>Recently opened</h2></div></div>
          <div className="pdf-tool-grid pdf-recent-grid">
            {recentTools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} onOpen={remember} compact />
            ))}
          </div>
        </section>
      )}

      <section className="pdf-section">
        <div className="pdf-section-title">
          <div><span className="pdf-kicker">THE WORKSPACE</span><h2>Choose a tool</h2></div>
          <label className="pdf-search">
            <span className="sr-only">Search PDF tools</span>
            <span aria-hidden="true">⌕</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tools" />
          </label>
        </div>
        {tools.length ? (
          <div className="pdf-tool-grid">
            {tools.map((tool) => <ToolCard key={tool.id} tool={tool} onOpen={remember} />)}
          </div>
        ) : (
          <div className="pdf-empty">No tools match “{query}”. Try another search.</div>
        )}
      </section>

      <footer className="pdf-footer">
        PDF processing happens locally in your browser. Raster-based transforms are labelled because they can remove selectable text and vector detail.
      </footer>
    </main>
  );
}

function ToolCard({
  tool,
  onOpen,
  compact = false,
}: {
  tool: (typeof PDF_TOOLS)[number];
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  return (
    <a
      className={`pdf-tool-card${compact ? " compact" : ""}`}
      href={`/pdf-studio/${tool.id}`}
      target="_blank"
      rel="noreferrer"
      onClick={() => onOpen(tool.id)}
    >
      <span className={`pdf-tool-icon ${tool.category}`}>{tool.icon}</span>
      <span className="pdf-tool-card-copy"><b>{tool.title}</b><small>{tool.description}</small></span>
      <span className="pdf-arrow" aria-hidden="true">↗</span>
    </a>
  );
}
