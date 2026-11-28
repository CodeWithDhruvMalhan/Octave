"use client";

/** Check where each question starts, on top of the scanned pages. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { buildRegions, markerId, sortMarkers, type Marker, type PageLayout, type PageRole, type Region } from '@/lib/exam/detect/paper';
import { buildQuestions, cutQuestions } from '@/lib/exam/import';
import type { Paper, PaperPages } from '@/lib/exam/types';
import { getPages, getPaper, savePages, savePaper } from '@/lib/exam/storage';
import { IconButton, Segmented, Toggle } from './ui';
import { useJob } from './ui';
import { errorText } from './ui';
import { useAutosave } from './data';
import { Num } from './parts';
import { Steps } from './Steps';

type Mode = 'move' | 'add' | 'end';
type Drag = { kind: 'marker'; id: string } | { kind: 'top' | 'bottom' } | { kind: 'split' };

const percent = (v: number, of: number) => `${(v / of) * 100}%`;

/** Numbers that are skipped or appear twice, which usually means a reading mistake. */
function problems(markers: Marker[]) {
  const nums = markers.filter((m) => m.type === 'question').map((m) => m.num);
  const missing: number[] = [];
  const twice = new Set<number>();
  const seen = new Set<number>();
  nums.forEach((n, i) => {
    if (seen.has(n)) twice.add(n);
    seen.add(n);
    const prev = i ? nums[i - 1]! : 0;
    for (let k = prev + 1; k < n && missing.length < 40; k++) missing.push(k);
  });
  return { count: nums.length, missing: missing.filter((n) => !seen.has(n)), twice: [...twice] };
}

export default function Questions({ id }: { id: string }) {
  const router = useRouter();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [pages, setPages] = useState<PaperPages | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<Mode>('move');
  const [selected, setSelected] = useState('');
  const [urls, setUrls] = useState<string[]>([]);
  const latest = useRef<PaperPages | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const autosave = useAutosave<PaperPages>(savePages);
  const job = useJob();

  useEffect(() => {
    let made: string[] = [];
    let alive = true;
    Promise.all([getPaper(id), getPages(id)]).then(
      ([p, pg]) => {
        if (!alive) return;
        if (!p || !pg) return setError('This paper no longer exists.');
        made = pg.images.map((b) => URL.createObjectURL(b));
        latest.current = pg;
        setUrls(made);
        setPaper(p);
        setPages(pg);
      },
      (err) => alive && setError(errorText(err)),
    );
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [id]);

  const regions = useMemo(() => (pages ? buildRegions(pages.layout, pages.markers) : []), [pages]);

  if (!paper || !pages) {
    return (
      <div className="page">
        <p role="status">{error || 'Opening pages…'}</p>
        <Link href={routes.papers}>All papers</Link>
      </div>
    );
  }

  const update = (patch: Partial<PaperPages>) => {
    const next = { ...latest.current!, ...patch };
    latest.current = next;
    setPages(next);
    autosave.queue(next);
  };
  const setLayout = (patch: Partial<PageLayout>) => update({ layout: latest.current!.layout.map((l, i) => (i === page ? { ...l, ...patch } : l)) });
  const setMarkers = (markers: Marker[]) => update({ markers: sortMarkers(markers, latest.current!.layout) });
  const patchMarker = (mid: string, patch: Partial<Marker>) => setMarkers(latest.current!.markers.map((m) => (m.id === mid ? { ...m, ...patch } : m)));

  const layout = pages.layout[page]!;
  const edges = [0, ...layout.splits, layout.w];
  const onPage = pages.markers.filter((m) => m.page === page);
  const chosen = pages.markers.find((m) => m.id === selected);
  const region = regions.find((r) => r.markerId === selected);
  const report = problems(pages.markers.filter((m) => pages.layout[m.page]!.role === 'questions'));

  /** position of a pointer in page pixels */
  const point = (e: PointerEvent) => {
    const box = sheet.current!.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * layout.w;
    const y = ((e.clientY - box.top) / box.height) * layout.h;
    return { x, y: Math.round(Math.max(0, Math.min(layout.h - 1, y))), column: Math.max(0, edges.findIndex((edge, i) => i > 0 && x < edge) - 1) };
  };

  const grab = (target: Drag) => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    drag.current = target;
    sheet.current!.setPointerCapture(e.pointerId);
    if (target.kind === 'marker') setSelected(target.id);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    if (d.kind === 'marker') patchMarker(d.id, { y: p.y, column: p.column });
    else if (d.kind === 'top') setLayout({ top: Math.min(p.y, layout.bottom - 20) });
    else if (d.kind === 'bottom') setLayout({ bottom: Math.max(p.y, layout.top + 20) });
    else setLayout({ splits: [Math.round(Math.max(layout.w * 0.2, Math.min(layout.w * 0.8, p.x)))] });
  };

  const tap = (e: PointerEvent) => {
    if (mode === 'move' || layout.role !== 'questions') return setSelected('');
    const p = point(e);
    const y = Math.max(0, p.y - Math.round(layout.h / 150));
    const marker: Marker = { id: markerId(), page, column: p.column, y, type: mode === 'end' ? 'stop' : 'question', num: 0 };
    if (marker.type === 'question') {
      const before = sortMarkers([...pages.markers, marker], pages.layout);
      const prior = before.slice(0, before.findIndex((m) => m.id === marker.id)).filter((m) => m.type === 'question');
      marker.num = (prior[prior.length - 1]?.num ?? 0) + 1;
    }
    setMarkers([...pages.markers, marker]);
    setSelected(marker.id);
  };

  const nudge = (m: Marker, by: number) => patchMarker(m.id, { y: Math.max(0, Math.min(layout.h - 1, m.y + by)) });

  const renumber = () => {
    let n = 0;
    setMarkers(pages.markers.map((m) => (m.type === 'question' && pages.layout[m.page]!.role === 'questions' ? { ...m, num: ++n } : m)));
  };

  const cut = () =>
    job.run(async (signal, onProgress) => {
      await autosave.flush();
      const data = latest.current!;
      const crops = await cutQuestions(data.images, data.layout, data.markers, data.clean, (done, total) => {
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        onProgress(done, total);
      });
      if (signal.aborted) return;
      const built = buildQuestions(paper, data.markers, new Map(data.key.map((k) => [k.num, k])), crops);
      if (!built.questions.length) throw new Error('No questions were found. Mark where each question starts.');
      await savePaper({ ...paper, ...built, status: paper.status === 'ready' ? 'ready' : 'answers' });
      router.push(routes.paper(id, 'answers'));
    });

  const goTo = (n: number) => {
    setPage(n);
    setSelected('');
  };

  return (
    <div className="page checker">
      <Steps paper={paper} at="questions" />
      <header className="page-head">
        <h1>Check the questions</h1>
        <p>Each blue line should sit just above the start of a question. Drag a line to move it. Everything under it, up to the next line, becomes that question.</p>
      </header>

      <div className="report" role="status">
        <strong>{report.count} questions found.</strong>
        {report.missing.length > 0 && <span className="flag">Missing numbers: {report.missing.slice(0, 15).join(', ')}{report.missing.length > 15 ? '…' : ''}</span>}
        {report.twice.length > 0 && <span className="flag">Used more than once: {report.twice.slice(0, 15).join(', ')}{report.twice.length > 15 ? '…' : ''} (fine if each section starts again at 1)</span>}
      </div>

      <div className="checker-grid">
        <section className="checker-page" aria-label={`Page ${page + 1}`}>
          <div className="pager">
            <IconButton icon="left" label="Previous page" onClick={() => goTo(page - 1)} disabled={page === 0} />
            <select aria-label="Page" value={page} onChange={(e) => goTo(Number(e.target.value))}>
              {pages.layout.map((l, i) => (
                <option key={i} value={i}>
                  Page {i + 1} of {pages.images.length}
                  {l.role === 'key' ? ' (answer key)' : l.role === 'skip' ? ' (left out)' : ` (${pages.markers.filter((m) => m.page === i && m.type === 'question').length} questions)`}
                </option>
              ))}
            </select>
            <IconButton icon="right" label="Next page" onClick={() => goTo(page + 1)} disabled={page === pages.images.length - 1} />
          </div>
          {layout.role === 'questions' && (
            <Segmented
              label="Tapping the page will"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'move' as const, label: 'Select' },
                { value: 'add' as const, label: 'Add a question' },
                { value: 'end' as const, label: 'Add an end line' },
              ]}
            />
          )}
          <div
            ref={sheet}
            className={`scan ${layout.role !== 'questions' ? 'off' : mode}`}
            onClick={(e) => e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'IMG' ? tap(e as unknown as PointerEvent) : undefined}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            <img src={urls[page]} alt={`Scanned page ${page + 1}`} width={layout.w} height={layout.h} draggable={false} />
            {layout.role === 'questions' && (
              <>
                <div className="shade" style={{ top: 0, height: percent(layout.top, layout.h) }} />
                <div className="shade" style={{ top: percent(layout.bottom, layout.h), bottom: 0 }} />
                {(['top', 'bottom'] as const).map((kind) => (
                  <div key={kind} className={`bound ${kind}`} style={{ top: percent(layout[kind], layout.h) }}>
                    <button
                      type="button"
                      onPointerDown={grab({ kind })}
                      onKeyDown={(e) => {
                        const by = e.key === 'ArrowUp' ? -8 : e.key === 'ArrowDown' ? 8 : 0;
                        if (!by) return;
                        e.preventDefault();
                        const y = Math.max(0, Math.min(layout.h, layout[kind] + by));
                        setLayout({ [kind]: y });
                      }}
                    >
                      {kind === 'top' ? 'Questions begin' : 'Questions end'}
                    </button>
                  </div>
                ))}
                {layout.splits.map((x) => (
                  <div key="split" className="split-line" style={{ left: percent(x, layout.w), top: percent(layout.top, layout.h), height: percent(layout.bottom - layout.top, layout.h) }}>
                    <button
                      type="button"
                      aria-label="Column divider"
                      onPointerDown={grab({ kind: 'split' })}
                      onKeyDown={(e) => {
                        const by = e.key === 'ArrowLeft' ? -8 : e.key === 'ArrowRight' ? 8 : 0;
                        if (by) setLayout({ splits: [x + by] });
                      }}
                    />
                  </div>
                ))}
                {onPage.map((m) => {
                  const column = Math.min(m.column, layout.splits.length);
                  return (
                    <div
                      key={m.id}
                      className={`marker ${m.type}${m.id === selected ? ' on' : ''}`}
                      style={{ top: percent(m.y, layout.h), left: percent(edges[column]!, layout.w), width: percent(edges[column + 1]! - edges[column]!, layout.w) }}
                    >
                      <button
                        type="button"
                        aria-pressed={m.id === selected}
                        aria-label={m.type === 'stop' ? 'End line' : `Question ${m.num} starts here`}
                        onPointerDown={grab({ kind: 'marker', id: m.id })}
                        onClick={(e) => (e.stopPropagation(), setSelected(m.id))}
                        onKeyDown={(e) => {
                          const by = e.key === 'ArrowUp' ? -4 : e.key === 'ArrowDown' ? 4 : 0;
                          if (by) {
                            e.preventDefault();
                            nudge(m, by);
                          }
                        }}
                      >
                        {m.type === 'stop' ? 'End' : m.num}
                      </button>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </section>

        <aside className="checker-side">
          {chosen && chosen.page === page && (
            <section className="xcard selected-marker">
              <h2>{chosen.type === 'stop' ? 'End line' : `Question ${chosen.num}`}</h2>
              {chosen.type === 'question' && <Num key={chosen.id} label="Question number" value={chosen.num} min={0} max={999} onChange={(num) => patchMarker(chosen.id, { num })} />}
              <div className="row">
                <IconButton icon="up" label="Move line up" onClick={() => nudge(chosen, -6)} />
                <IconButton icon="down" label="Move line down" onClick={() => nudge(chosen, 6)} />
                <button
                  type="button"
                  className="xbtn small danger"
                  onClick={() => {
                    setMarkers(pages.markers.filter((m) => m.id !== chosen.id));
                    setSelected('');
                  }}
                >
                  Delete line
                </button>
              </div>
              {region && <Preview region={region} layout={pages.layout} urls={urls} />}
            </section>
          )}
          <section className="xcard">
            <h2>This page</h2>
            <Segmented
              label="It holds"
              value={layout.role}
              onChange={(role: PageRole) => setLayout({ role })}
              options={[
                { value: 'questions' as const, label: 'Questions' },
                { value: 'key' as const, label: 'Answer key' },
                { value: 'skip' as const, label: 'Neither' },
              ]}
            />
            {layout.role === 'questions' && (
              <Segmented
                label="Columns"
                value={layout.splits.length ? 2 : 1}
                onChange={(n) => setLayout({ splits: n === 2 ? (layout.splits.length ? layout.splits : [Math.round(layout.w / 2)]) : [] })}
                options={[
                  { value: 1, label: 'One' },
                  { value: 2, label: 'Two' },
                ]}
              />
            )}
          </section>
          <section className="xcard">
            <h2>Whole paper</h2>
            <Toggle label="Whiten the paper in question pictures" checked={pages.clean} onChange={(clean) => update({ clean })} />
            <button type="button" className="xbtn small" onClick={renumber}>
              Number all questions 1, 2, 3 in order
            </button>
          </section>
        </aside>
      </div>

      <div className="sticky-actions">
        {job.busy ? (
          <>
            <span role="status">{job.progress ? `Cutting question ${job.progress.done} of ${job.progress.total}` : 'Preparing…'}</span>
            <button type="button" className="xbtn" onClick={job.cancel}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <span>{report.count} questions</span>
            <button type="button" className="xbtn primary big" onClick={cut} disabled={!report.count}>
              Save questions
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** What the selected question will look like, shown straight from the page pictures. */
function Preview({ region, layout, urls }: { region: Region; layout: PageLayout[]; urls: string[] }) {
  return (
    <figure className="crop-preview">
      <figcaption>This question will show</figcaption>
      {region.segments.map((s, i) => {
        const p = layout[s.page]!;
        return (
          <div
            key={i}
            style={{
              aspectRatio: `${s.w} / ${s.h}`,
              backgroundImage: `url(${urls[s.page]})`,
              backgroundSize: `${(p.w / s.w) * 100}% auto`,
              backgroundPosition: `${p.w > s.w ? (s.x / (p.w - s.w)) * 100 : 0}% ${p.h > s.h ? (s.y / (p.h - s.h)) * 100 : 0}%`,
            }}
          />
        );
      })}
    </figure>
  );
}
