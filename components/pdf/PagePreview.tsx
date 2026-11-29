"use client";

/** One large page with previous/next controls and an optional overlay. */
import { useEffect, useState, type ReactNode } from 'react';
import type { Source } from '@/lib/pdf/source';
import { IconButton } from '@/components/pdf/controls';

export function PagePreview({ source, page, onPage, children }: { source: Source; page: number; onPage: (p: number) => void; children?: (size: { w: number; h: number }) => ReactNode }) {
  const [view, setView] = useState<{ key: string; url: string; w: number; h: number } | null>(null);
  const key = `${source.id}:${page}`;

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const size = await source.size(page);
        const canvas = await source.render(page, 1000 / Math.max(size.w, size.h));
        if (alive) setView({ key, url: canvas.toDataURL('image/jpeg', 0.88), ...size });
      } catch {
        if (alive) setView(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [key]);

  return (
    <div className="preview">
      {view && view.key.startsWith(`${source.id}:`) ? (
        <div className="preview-page" style={{ ['--ratio' as string]: view.w / view.h, aspectRatio: String(view.w / view.h) }}>
          <img src={view.url} alt={`Page ${page + 1}`} draggable={false} />
          {children?.(view)}
        </div>
      ) : (
        <p role="status">Preparing preview…</p>
      )}
      <div className="pager">
        <IconButton icon="left" label="Previous page" onClick={() => onPage(page - 1)} disabled={page <= 0} />
        <span>
          Page {page + 1} of {source.pageCount}
        </span>
        <IconButton icon="right" label="Next page" onClick={() => onPage(page + 1)} disabled={page >= source.pageCount - 1} />
      </div>
    </div>
  );
}
