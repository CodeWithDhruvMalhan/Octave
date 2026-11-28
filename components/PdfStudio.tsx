"use client";

import { useState } from "react";

const OPTIONS = [1, 2, 3, 4, 6, 8] as const;

// Sheet layout (columns) for each slides-per-page choice
const COLS: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 2, 6: 2, 8: 2 };

export default function PdfStudio() {
  const [raw, setRaw] = useState("150");
  const [n, setN] = useState<number>(4);

  const pages = Math.max(1, Math.min(2000, Number(raw) || 1));
  const out = Math.ceil(pages / n);
  const saved = pages - out;
  const pct = Math.round((saved / pages) * 100);

  const cols = COLS[n] ?? 2;
  const rows = Math.ceil(n / cols);

  return (
    <div className="studio">
      <div>
        <label htmlFor="pg">Pages in your PDF</label>
        <input
          id="pg"
          type="number"
          inputMode="numeric"
          min={1}
          max={2000}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />

        <label id="spp-label">Slides per page</label>
        <div className="seg" role="group" aria-labelledby="spp-label">
          {OPTIONS.map((v) => (
            <button key={v} aria-pressed={v === n} onClick={() => setN(v)}>
              {v}
            </button>
          ))}
        </div>

        <label style={{ marginTop: 18 }}>Pages to print</label>
        <div className="save" aria-live="polite">
          {out}
        </div>
        <div className="savebar" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="mut" style={{ fontSize: ".85rem", marginTop: 8 }}>
          Saves {saved} pages ({pct}%) versus one slide per page.
        </p>
      </div>

      <div className="sheet-wrap">
        <div
          className="sheet"
          style={{
            gridTemplateColumns: `repeat(${cols}, 1fr)`,
            gridTemplateRows: `repeat(${rows}, 1fr)`,
          }}
          aria-hidden="true"
        >
          {Array.from({ length: n }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
