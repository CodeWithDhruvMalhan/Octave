"use client";

import { useState } from 'react';
import { formatBytes } from '@/lib/pdf/files';
import type { Source } from '@/lib/pdf/source';
import { IconButton } from '@/components/pdf/controls';
import { PageThumb } from '@/components/pdf/PageThumb';

/** Reorderable list of opened files. */
export function FileList({ sources, onMove, onRemove }: { sources: Source[]; onMove?: (from: number, to: number) => void; onRemove: (id: string) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <ol className="files">
      {sources.map((s, i) => (
        <li
          key={s.id}
          draggable={Boolean(onMove)}
          onDragStart={(e) => {
            setDrag(i);
            e.dataTransfer.setData('text/plain', s.id);
          }}
          onDragEnd={() => setDrag(null)}
          onDragOver={(e) => drag !== null && e.preventDefault()}
          onDrop={(e) => {
            if (drag === null) return;
            e.preventDefault();
            onMove?.(drag, i);
          }}
        >
          <PageThumb source={s} page={0} alt="" />
          <span className="meta">
            <strong>{s.name}</strong>
            <span className="muted">
              {s.kind === 'pdf' ? `${s.pageCount} ${s.pageCount === 1 ? 'page' : 'pages'}, ` : ''}
              {formatBytes(s.file.size)}
            </span>
          </span>
          {onMove && (
            <>
              <IconButton icon="up" label={`Move ${s.name} up`} onClick={() => onMove(i, i - 1)} disabled={i === 0} />
              <IconButton icon="down" label={`Move ${s.name} down`} onClick={() => onMove(i, i + 1)} disabled={i === sources.length - 1} />
            </>
          )}
          <IconButton icon="close" label={`Remove ${s.name}`} onClick={() => onRemove(s.id)} />
        </li>
      ))}
    </ol>
  );
}
