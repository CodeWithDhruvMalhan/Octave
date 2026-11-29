"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotesProvider, useNotes } from "./NotesProvider";
import { BASE } from "./shared";
import "./notes-steps.css";

const STEPS = [
  { slug: "upload", label: "Upload" },
  { slug: "reorder", label: "Reorder & Merge" },
  { slug: "preview", label: "Preview & Edit" },
  { slug: "enhance", label: "Enhance & Layout" },
  { slug: "download", label: "Generate & Download" },
];

export default function NotesShell({ children }: { children: React.ReactNode }) {
  return (
    <NotesProvider>
      <Frame>{children}</Frame>
    </NotesProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { sources, selectedPages, loading, error, info, persistWarning, clearMessages } = useNotes();
  const current = Math.max(0, STEPS.findIndex((step) => pathname.endsWith(`/${step.slug}`)));
  const isDownload = pathname.endsWith("/download");

  // Each step starts without the previous step's messages.
  useEffect(() => { clearMessages(); }, [pathname, clearMessages]);

  return (
    <main className="pdf-shell pdf-workspace pdf-wizard">
      <header className="pdf-topbar">
        <Link className="pdf-brand" href="/pdf-studio"><span className="pdf-brand-mark">∑</span><span>StudyForge <small>PDF Studio</small></span></Link>
        <Link className="pdf-home-link" href="/pdf-studio">All tools</Link>
      </header>

      <section className="pdf-wizard-heading">
        <Link className="pdf-back-link" href="/pdf-studio">← PDF Studio</Link>
        <span className="pdf-kicker">GUIDED DOCUMENT WORKFLOW</span>
        <h1>Slides to Print-Ready Notes</h1>
        <p>Arrange your lecture PDFs into print sheets. Original pages remain vector-based unless you choose a raster color transform.</p>
      </section>

      <nav className="pdf-stepper" aria-label="Workflow progress">
        {STEPS.map((step, index) => {
          const allowed = index === 0 || (index <= 2 ? sources.length > 0 : selectedPages.length > 0);
          const state = index === current ? " active" : index < current ? " complete" : "";
          const className = `pdf-step${state}${allowed && !loading ? "" : " locked"}`;
          const body = (<><span>{index < current ? "✓" : index + 1}</span><small>{step.label}</small></>);
          return allowed && !loading ? (
            <Link key={step.slug} href={`${BASE}/${step.slug}`} className={className} aria-current={index === current ? "step" : undefined}>{body}</Link>
          ) : (
            <span key={step.slug} className={className} aria-disabled="true">{body}</span>
          );
        })}
      </nav>

      <section className="pdf-workspace-card pdf-wizard-card">
        {children}
        {!isDownload && error && <div className="pdf-message error" role="alert">{error}</div>}
        {!isDownload && info && <div className="pdf-message success" role="status">{info}</div>}
        {persistWarning && <div className="pdf-message error" role="status">Your browser would not save this project for later, so refreshing the page will clear it.</div>}
      </section>
      <p className="pdf-privacy-note">Local browser processing · no upload to StudyForge · your files and settings are kept only in this browser so you can come back after a refresh; “Start a new document” removes them.</p>
    </main>
  );
}
