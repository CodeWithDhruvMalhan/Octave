"use client";

/** Step 3: choose the look and layout, preview it and create the PDF. */
import { useEffect } from 'react';
import { pdfFile } from '@/lib/pdf/files';
import { exportPdf } from '@/lib/pdf/export';
import { IconButton, Segmented } from '@/components/pdf/controls';
import { Icon } from '@/components/pdf/icons';
import { useJob } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PageThumb } from '@/components/pdf/PageThumb';
import { WipeCompare } from '@/components/pdf/WipeCompare';
import { LayoutPanel, LookPanel } from '@/components/pdf/tools/NotesPanels';
import { pageKey, useCompare, useInkEstimate, useSheetPreview } from '@/components/pdf/tools/notes-preview';
import { useNotes, useStepGuard } from './NotesProvider';

export default function EditStep() {
  const shown = useStepGuard('edit');
  const {
    sources, loading, startOver, chosen, current, setCurrent,
    presetId, setPresetId, choosePreset, filters, setFilters,
    layout, setLayout, quality, setQuality,
    tab, setTab, view, setView, output, setOutput,
  } = useNotes();
  const job = useJob();

  const currentIndex = Math.max(0, chosen.findIndex((r) => pageKey(r.source, r.page) === current));
  const currentRef = chosen[currentIndex];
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
        <div className="tabs" role="tablist">
          {(['look', 'layout'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {{ look: 'Look', layout: 'Layout' }[t]}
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
