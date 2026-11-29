"use client";

import { useEffect, useRef, useState } from 'react';
import { useIncomingFiles } from '@/components/pdf/handoff';
import { pdfFile } from '@/lib/pdf/files';
import { assemble, loadPdf, normalAngle } from '@/lib/pdf/ops';
import type { Source } from '@/lib/pdf/source';
import { ACCEPT_PDF, FileDrop, IconButton, ToolPage } from '@/components/pdf/controls';
import { moveItem, useJob, useSources } from '@/components/pdf/hooks';
import { JobPanel } from '@/components/pdf/JobPanel';
import { PageThumb } from '@/components/pdf/PageThumb';

interface Item {
  key: string;
  source: Source;
  page: number;
  rotate: number;
}

const itemsFor = (s: Source): Item[] => Array.from({ length: s.pageCount }, (_, page) => ({ key: `${s.id}:${page}`, source: s, page, rotate: 0 }));

export default function Organize() {
  const { sources, loading, add, clear } = useSources({ only: 'pdf' });
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const known = useRef(new Set<string>());
  const copies = useRef(0);
  const job = useJob();
  useIncomingFiles('organize', add);

  // append pages of newly opened files without disturbing earlier edits
  useEffect(() => {
    const fresh = sources.filter((s) => !known.current.has(s.id));
    fresh.forEach((s) => known.current.add(s.id));
    if (fresh.length) setItems((prev) => [...prev, ...fresh.flatMap(itemsFor)]);
    if (!sources.length) setItems([]);
  }, [sources]);
  useEffect(() => job.reset(), [items]);

  const rotate = (key: string) => setItems((list) => list.map((i) => (i.key === key ? { ...i, rotate: i.rotate + 90 } : i)));
  const duplicate = (index: number) =>
    setItems((list) => {
      const item = list[index]!;
      return [...list.slice(0, index + 1), { ...item, key: `${item.key}+${++copies.current}` }, ...list.slice(index + 1)];
    });

  const run = () =>
    job.run(async () => {
      const used = sources.filter((s) => items.some((i) => i.source === s));
      const docs = [];
      for (const s of used) docs.push(await loadPdf(await s.file.arrayBuffer(), s.name));
      const bytes = await assemble(
        docs,
        items.map((i) => ({ source: used.indexOf(i.source), page: i.page, rotate: normalAngle(i.rotate) })),
      );
      return { files: [pdfFile(bytes, `${used[0]!.name}-organised.pdf`)] };
    });

  return (
    <ToolPage title="Organise pages" blurb="Drag pages into order. Rotate, copy or delete them, then save.">
      <FileDrop multiple accept={ACCEPT_PDF} title="Add PDFs" onFiles={add} compact={sources.length > 0} />
      {loading && <p role="status">Opening…</p>}
      {sources.length > 0 && (
        <>
          <div className="row">
            <button type="button" className="xbtn small" onClick={() => setItems((l) => l.map((i) => ({ ...i, rotate: i.rotate + 90 })))}>
              Rotate all
            </button>
            <button type="button" className="xbtn small" onClick={() => setItems((l) => [...l].reverse())}>
              Reverse order
            </button>
            <button type="button" className="xbtn small" onClick={() => setItems(sources.flatMap(itemsFor))}>
              Undo all changes
            </button>
            <button type="button" className="xbtn small" onClick={() => (clear(), known.current.clear())}>
              Start over
            </button>
          </div>
          <JobPanel job={job} label={`Save ${items.length} ${items.length === 1 ? 'page' : 'pages'}`} onRun={run} disabled={!items.length || loading} />
          <ol className="pages editable">
            {items.map((item, i) => (
              <li
                key={item.key}
                draggable
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.setData('text/plain', item.key);
                }}
                onDragEnd={() => setDrag(null)}
                onDragOver={(e) => drag !== null && e.preventDefault()}
                onDrop={(e) => {
                  if (drag === null) return;
                  e.preventDefault();
                  setItems((l) => moveItem(l, drag, i));
                }}
              >
                <PageThumb source={item.source} page={item.page} rotate={item.rotate} />
                <span className="caption">
                  {i + 1}
                  {sources.length > 1 ? `, from ${item.source.name}` : ''}
                </span>
                <span className="actions">
                  <IconButton icon="left" label="Move earlier" onClick={() => setItems((l) => moveItem(l, i, i - 1))} disabled={i === 0} />
                  <IconButton icon="rotate" label="Rotate" onClick={() => rotate(item.key)} />
                  <IconButton icon="copy" label="Duplicate" onClick={() => duplicate(i)} />
                  <IconButton icon="trash" label="Delete" onClick={() => setItems((l) => l.filter((x) => x.key !== item.key))} />
                  <IconButton icon="right" label="Move later" onClick={() => setItems((l) => moveItem(l, i, i + 1))} disabled={i === items.length - 1} />
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </ToolPage>
  );
}
