"use client";

import { useState } from 'react';

/** Before and after on one sheet, split by a draggable highlighter line. */
export function WipeCompare({ before, after, ratio }: { before: string; after: string; ratio: number }) {
  const [split, setSplit] = useState(50);
  return (
    <div className="wipe" style={{ aspectRatio: String(ratio), ['--ratio' as string]: ratio, ['--split' as string]: `${split}%` }}>
      <img src={after} alt="Page after cleaning" draggable={false} />
      <img src={before} alt="Original page" className="wipe-before" draggable={false} />
      <span className="wipe-line" aria-hidden="true">
        <span />
      </span>
      <span className="wipe-tag left" style={{ opacity: split > 16 ? 1 : 0 }}>
        Before
      </span>
      <span className="wipe-tag right" style={{ opacity: split < 84 ? 1 : 0 }}>
        After
      </span>
      <input type="range" min={0} max={100} value={split} aria-label="Drag to compare before and after" onChange={(e) => setSplit(Number(e.target.value))} />
    </div>
  );
}
