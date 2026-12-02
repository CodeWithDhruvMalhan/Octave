"use client";

/** Step 3: choose the look and layout, preview it and create the PDF. */
import { useEffect, useMemo, useState } from 'react';
import { pdfFile } from '@/lib/pdf/files';
import { exportPdf } from '@/lib/pdf/export';
import { IconButton, Segmented } from '@/components/pdf/controls';
import { Icon } from '@/components/pdf/icons';
import { useJob } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PageThumb } from '@/components/pdf/PageThumb';
import { WipeCompare } from '@/components/pdf/WipeCompare';
import { EnhancePanel } from '@/components/pdf/notes/EnhancePanel';
import { RegionPicker } from '@/components/pdf/notes/RegionPicker';
import { notesProblem, planSheet } from '@/lib/pdf/layout';
import type { FilterSettings, WipeRegion } from '@/lib/pdf/filters';
import { pageKey, useCompare, useInkEstimate, useSheetPreview } from '@/components/pdf/tools/notes-preview';
import { useNotes, useStepGuard } from './NotesProvider';

export default function EditStep() {
  const shown = useStepGuard('edit');
  const {
    sources, loading, startOver, chosen, current, setCurrent,
    presetId, setPresetId, choosePreset, filters, setFilters,
    layout, setLayout, dpi, setDpi, quality,
    view, setView, output, setOutput,
  } = useNotes();
  const job = useJob();
  const [picking, setPicking] = useState(false);
  const [remembered, setRemembered] = useState<WipeRegion | null>(null);
  const [sample, setSample] = useState<{ w: number; h: number } | null>(null);

  const currentIndex = Math.max(0, chosen.findIndex((r) => pageKey(r.source, r.page) === current));
  const currentRef = chosen[currentIndex];
  const currentKey = currentRef ? pageKey(currentRef.source, currentRef.page) : '';

  const compare = useCompare(currentRef, filters, view === 'compare');
  const sheet = useSheetPreview(chosen, currentKey, filters, layout, view === 'sheet');
  const ink = useInkEstimate(chosen, filters);

  // the first page's size decides whether a notes box fits, so the warning can show before the sheet preview
  const first = chosen[0];
  useEffect(() => {
    if (!first) return setSample(null);
    let alive = true;
    first.source.size(first.page).then((size) => alive && setSample(size), () => {});
    return () => {
      alive = false;
    };
  }, [first?.source, first?.page]);
  const notesWarning = useMemo(() => {
    if (!sample) return null;
    try {
      return notesProblem(layout, planSheet(layout, sample));
    } catch {
      return null;
    }
  }, [sample, layout]);

  const changeFilters = (patch: Partial<FilterSettings>) => {
    setFilters((f) => ({ ...f, ...patch }));
    // the preset name is worked out from the settings, so a tweak never leaves a wrong name selected
    setPresetId(null);
  };
  const openPicker = () => {
    setView('compare');
    setPicking(true);
  };

  // any change makes an earlier export out of date
  useEffect(() => job.reset(), [chosen, filters, layout, quality, output]);

  const perSource = sources.map((s) => ({ source: s, pages: chosen.filter((r) => r.source === s) })).filter((g) => g.pages.length);
  const sheetCount =
    output === 'each'
      ? perSource.reduce((n, g) => n + Math.ceil(g.pages.length / layout.perSheet), 0)
      : Math.ceil(chosen.length / layout.perSheet);

  const go = (step: number) => {
    const r = chosen[currentIndex + step];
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

  if (!shown) return <p className="page" role="status">Opening your files…</p>;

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
          <button
            type="button"
            className="xbtn small"
            // with no files left, the step guard opens the first page again
            onClick={startOver}
          >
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
            Page {currentIndex + 1} of {chosen.length}
            {view === 'sheet' && sheet ? `, on sheet ${sheet.index + 1} of ${sheet.total}` : ''}
          </span>
          <IconButton icon="right" label="Next page" onClick={() => go(1)} disabled={currentIndex >= chosen.length - 1} />
        </div>

        <ol className="pstrip" aria-label="Pages to be printed">
          {chosen.map((r, i) => {
            const key = pageKey(r.source, r.page);
            return (
              <li key={key} className={key === currentKey ? 'current' : ''}>
                <button type="button" className="pick" onClick={() => setCurrent(key)} aria-label={`Preview page ${i + 1}`}>
                  <PageThumb source={r.source} page={r.page} alt="" />
                </button>
                <span>{i + 1}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <aside className="panel">
        <div className="panel-body">
          <EnhancePanel
            presetId={presetId}
            filters={filters}
            onPreset={choosePreset}
            onFilters={changeFilters}
            layout={layout}
            onLayout={(patch) => {
              setLayout((l) => ({ ...l, ...patch }));
              setView('sheet');
            }}
            dpi={dpi}
            onDpi={setDpi}
            remembered={remembered}
            onPickRegion={openPicker}
            onWipeOn={() => (remembered ? changeFilters({ wipe: remembered }) : openPicker())}
            onWipeOff={() => {
              if (filters.wipe) setRemembered(filters.wipe);
              changeFilters({ wipe: null });
            }}
            notesWarning={notesWarning}
          />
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

      {picking && (
        <RegionPicker
          image={compare.pair?.before ?? null}
          ratio={compare.pair?.ratio ?? 0.75}
          initial={filters.wipe ?? remembered}
          onClose={() => setPicking(false)}
          onApply={(region) => {
            setRemembered(region);
            changeFilters({ wipe: region });
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
