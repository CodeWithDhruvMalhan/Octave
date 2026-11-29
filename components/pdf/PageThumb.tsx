"use client";

import { useEffect, useRef, useState } from 'react';
import type { Source } from '@/lib/pdf/source';

const cache = new Map<string, string>();
const WIDTH = 240;

/** Page thumbnail rendered only when it scrolls near the screen. */
export function PageThumb({ source, page, rotate = 0, alt }: { source: Source; page: number; rotate?: number; alt?: string }) {
  const key = `${source.id}:${page}`;
  const box = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState(() => cache.get(key));

  useEffect(() => {
    const cached = cache.get(key);
    setUrl(cached);
    if (cached || !box.current) return;
    let alive = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        void (async () => {
          try {
            const size = await source.size(page);
            if (!alive) return;
            const canvas = await source.render(page, WIDTH / Math.max(size.w, size.h));
            const data = canvas.toDataURL('image/jpeg', 0.8);
            cache.set(key, data);
            if (cache.size > 600) cache.delete(cache.keys().next().value!);
            if (alive) setUrl(data);
          } catch {
            /* the file was removed while rendering */
          }
        })();
      },
      { rootMargin: '300px' },
    );
    observer.observe(box.current);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [key, source, page]);

  return (
    <span ref={box} className="thumb">
      {url ? <img src={url} alt={alt ?? `Page ${page + 1}`} style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined} draggable={false} /> : <span className="thumb-wait" />}
    </span>
  );
}
