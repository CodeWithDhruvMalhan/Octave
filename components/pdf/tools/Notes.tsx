"use client";

import { useEffect, useMemo, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { pdfFile } from '@/lib/pdf/files';
import type { FilterSettings } from '@/lib/pdf/filters';
import { PRESETS, presetById } from '@/lib/pdf/presets';
import { exportPdf, QUALITIES, type PageRef, type Quality } from '@/lib/pdf/export';
import { DEFAULT_LAYOUT, PER_SHEET, type LayoutSettings } from '@/lib/pdf/layout';
import { readJson, writeJson } from '@/components/pdf/saved';
import { ACCEPT_BOTH, FileDrop, IconButton, Segmented, ToolPage } from '@/components/pdf/controls';
import { Icon } from '@/components/pdf/icons';
import { useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PageThumb } from '@/components/pdf/PageThumb';
import { WipeCompare } from '@/components/pdf/WipeCompare';
import { LayoutPanel, LookPanel, PagesPanel } from './NotesPanels';
import { pageKey, useCompare, useInkEstimate, useSheetPreview } from './notes-preview';

type Tab = 'look' | 'layout' | 'pages';

interface Saved {
  presetId: string | null;
  filters: FilterSettings;
  layout: LayoutSettings;
  quality: Quality['id'];
}

export interface NotesOptions {
  /** options from the address, e.g. /pdf-studio/notes?preset=bw or ?tab=layout&n=4 */
  preset?: string;
  tab?: string;
  n?: string;
}

const START: Saved = { presetId: 'lecture', filters: presetById('lecture').settings, layout: DEFAULT_LAYOUT, quality: 'standard' };

export default function Notes({ preset, tab: wantedTab, n }: NotesOptions) {
  const { sources, loading, add, remove, move, clear } = useSources();
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [current, setCurrent] = useState('');
  const [presetId, setPresetId] = useState(START.presetId);
  const [filters, setFilters] = useState<FilterSettings>(START.filters);
  const [layout, setLayout] = useState<LayoutSettings>(START.layout);
  const [quality, setQuality] = useState(QUALITIES[1]!);
  // saved settings are read after loading, because the server cannot see them
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('look');
  const [view, setView] = useState<'compare' | 'sheet'>('compare');
  const [output, setOutput] = useState<'one' | 'each'>('one');
  const job = useJob();

  useEffect(() => {
    const saved = readJson<Saved>('notes', START);
    setPresetId(saved.presetId);
    setFilters(saved.filters);
    setLayout({ ...DEFAULT_LAYOUT, ...saved.layout });
    setQuality(QUALITIES.find((q) => q.id === saved.quality) ?? QUALITIES[1]!);
    if (preset) choosePreset(preset);
    if (wantedTab === 'look' || wantedTab === 'layout' || wantedTab === 'pages') setTab(wantedTab);
    const per = Number(n);
    if ((PER_SHEET as readonly number[]).includes(per)) {
      setLayout((l) => ({ ...l, perSheet: per, paper: per > 1 && l.paper === 'source' ? 'a4' : l.paper }));
      setView('sheet');
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) writeJson('notes', { presetId, filters, layout, quality: quality.id });
  }, [ready, presetId, filters, layout, quality]);

  useIncomingFiles('notes', add);

  function choosePreset(id: string) {
    const p = presetById(id);
    setPresetId(p.id);
    setFilters(p.settings);
  }

  const all: PageRef[] = useMemo(() => sources.flatMap((source) => Array.from({ length: source.pageCount }, (_, page) => ({ source, page }))), [sources]);
  const chosen = useMemo(() => all.filter((r) => !excluded.has(pageKey(r.source, r.page))), [all, excluded]);
  const currentIndex = Math.max(0, all.findIndex((r) => pageKey(r.source, r.page) === current));
  const currentRef = all[currentIndex];
  const currentKey = currentRef ? pageKey(currentRef.source, currentRef.page) : '';

  const compare = useCompare(currentRef, filters, view === 'compare');
  const sheet = useSheetPreview(chosen, currentKey, filters, layout, view === 'sheet');
  const ink = useInkEstimate(chosen, filters);

  // any change makes an earlier export out of date
  useEffect(() => job.reset(), [chosen, filters, layout, quality, output]);

  const perSource = sources.map((s) => ({ source: s, pages: chosen.filter((r) => r.source === s) })).filter((g) => g.pages.length);
  const sheetCount =
    output === 'each'
      ? perSource.reduce((n, g) => n + Math.ceil(g.pages.length / layout.perSheet), 0)
      : Math.ceil(chosen.length / layout.perSheet);

  const toggle = (key: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const go = (step: number) => {
    const r = all[currentIndex + step];
    if (r) setCurrent(pageKey(r.source, r.page));
  };

  const run = () =>
    job.run(async (signal, onProgress) => {
      const options = { filters, layout, quality, signal };
      if (output === 'one' || perSource.length < 2) {
        const bytes = await exportPdf(chosen, { ...options, onProgress });
        const name = sources.length === 1 ? sources[0]!.name : (perSource[0]!.source.name + '-combined');
        return { files: [pdfFile(bytes, `${name}-clean.pdf`)] };
      }
      const files: File[] = [];
      let before = 0;
      for (const g of perSource) {
        const bytes = await exportPdf(g.pages, { ...options, onProgress: (done) => onProgress(before + done, chosen.length) });
        before += g.pages.length;
        files.push(pdfFile(bytes, `${g.source.name}-clean.pdf`));
      }
      return { files };
    });

  if (!sources.length) {
    return (
      <ToolPage title="Clean notes" blurb="Turn dark lecture slides, scans and photos into pages that print well.">
        {loading ? (
          <p role="status">Opening your files…</p>
        ) : (
          <FileDrop multiple accept={ACCEPT_BOTH} title="Choose PDFs or photos" onFiles={add} />
        )}
        <h2 className="sub">Start with a look</h2>
        <div className="presets wide">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={p.id === presetId} onClick={() => choosePreset(p.id)}>
              <strong>{p.name}</strong>
              <span>{p.hint}</span>
            </button>
          ))}
        </div>
      </ToolPage>
    );
  }

  return (
    <div className="pnotes">
      <section className="pstage" aria-label="Preview">
        <div className="pstage-bar">
          <h1>Clean notes</h1>
          <Segmented
            label="Preview"
            value={view}
            onChange={setView}
            options={[
              { value: 'compare' as const, label: 'Before and after' },
              { value: 'sheet' as const, label: 'Printed sheet' },
            ]}
          />
          <button type="button" className="xbtn small" onClick={() => (clear(), setExcluded(new Set()), setView('compare'), setTab('look'))}>
            Start over
          </button>
        </div>

        <div className="desk">
          {view === 'compare' ? (
            compare.pair ? (
              <WipeCompare before={compare.pair.before} after={compare.pair.after} ratio={compare.pair.ratio} />
            ) : (
              <p role="status">Preparing preview…</p>
            )
          ) : sheet ? (
            <img className="sheet" src={sheet.url} alt={`Printed sheet ${sheet.index + 1} of ${sheet.total}`} />
          ) : (
            <p role="status">{chosen.length ? 'Preparing sheet…' : 'Select at least one page.'}</p>
          )}
        </div>

        <div className="pager">
          <IconButton icon="left" label="Previous page" onClick={() => go(-1)} disabled={currentIndex === 0} />
          <span>
            Page {currentIndex + 1} of {all.length}
            {view === 'sheet' && sheet ? `, on sheet ${sheet.index + 1} of ${sheet.total}` : ''}
          </span>
          <IconButton icon="right" label="Next page" onClick={() => go(1)} disabled={currentIndex >= all.length - 1} />
        </div>

        <ol className="pstrip" aria-label="All pages">
          {all.map((r, i) => {
            const key = pageKey(r.source, r.page);
            const on = !excluded.has(key);
            return (
              <li key={key} className={`${on ? '' : 'off'}${key === currentKey ? ' current' : ''}`}>
                <button type="button" className="pick" onClick={() => setCurrent(key)} aria-label={`Preview page ${i + 1}`}>
                  <PageThumb source={r.source} page={r.page} alt="" />
                </button>
                <label>
                  <input type="checkbox" checked={on} onChange={() => toggle(key)} />
                  <span>{i + 1}</span>
                </label>
              </li>
            );
          })}
        </ol>
        {loading && <p role="status">Opening more files…</p>}
      </section>

      <aside className="panel">
        <div className="tabs" role="tablist">
          {(['look', 'layout', 'pages'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {{ look: 'Look', layout: 'Layout', pages: 'Pages' }[t]}
            </button>
          ))}
        </div>
        <div className="panel-body" role="tabpanel">
          {tab === 'look' && (
            <LookPanel
              presetId={presetId}
              filters={filters}
              onPreset={choosePreset}
              onChange={(patch) => {
                setFilters((f) => ({ ...f, ...patch }));
                // a full settings object means "reset", anything else is a custom look
                if (Object.keys(patch).length < Object.keys(filters).length) setPresetId(null);
              }}
            />
          )}
          {tab === 'layout' && (
            <LayoutPanel
              layout={layout}
              quality={quality}
              onQuality={setQuality}
              onChange={(patch) => {
                setLayout((l) => ({ ...l, ...patch }));
                setView('sheet');
              }}
            />
          )}
          {tab === 'pages' && (
            <PagesPanel
              sources={sources}
              total={all.length}
              selected={chosen.length}
              onAdd={add}
              onMove={move}
              onRemove={remove}
              onSet={(change) => {
                const keys = all.map((r) => pageKey(r.source, r.page));
                const listed = new Set<string>('pages' in change ? change.pages.map((i) => keys[i]!) : []);
                setExcluded((prev) => {
                  if (change.type === 'all') return new Set<string>();
                  if (change.type === 'invert') return new Set<string>(keys.filter((k) => !prev.has(k)));
                  if (change.type === 'keep') return new Set<string>(keys.filter((k) => !listed.has(k)));
                  return new Set<string>([...prev, ...listed]);
                });
              }}
            />
          )}
        </div>

        <div className="export">
          <p className="ink" aria-live="polite">
            <Icon name="invert" />
            {ink ? (
              <span>
                <strong>{ink.saved >= 0 ? `About ${ink.saved}% less ink` : `About ${-ink.saved}% more ink`}</strong>
                <small>
                  Estimated from {ink.sampled} {ink.sampled === 1 ? 'page' : 'pages'}
                </small>
              </span>
            ) : (
              <span>{chosen.length ? 'Estimating ink…' : 'No pages selected'}</span>
            )}
          </p>
          <p className="muted">
            {chosen.length} {chosen.length === 1 ? 'page' : 'pages'} on {sheetCount} {sheetCount === 1 ? 'sheet' : 'sheets'}
          </p>
          {sources.length > 1 && (
            <Segmented
              label="Save as"
              value={output}
              onChange={setOutput}
              options={[
                { value: 'one' as const, label: 'One PDF' },
                { value: 'each' as const, label: 'One per file' },
              ]}
            />
          )}
          <JobPanel job={job} label="Create PDF" onRun={run} disabled={!chosen.length || loading} offerNotes={false} />
        </div>
      </aside>
    </div>
  );
}
