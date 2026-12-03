"use client";

/** Drag on the page to mark areas that should be covered on every page. */
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { IconButton } from "@/components/pdf/controls";
import type { PageRef } from "@/lib/pdf/export";
import type { Area } from "@/lib/pdf/filters";
import { PREVIEW_SIZE, originalPage, pageKey } from "../preview";
import { Modal, Switch } from "../ui";

const LIMIT = 6;
/** edges this close to the page edge jump onto it */
const SNAP = 0.035;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function snapArea(a: Area): Area {
  const left = a.x < SNAP ? 0 : a.x;
  const top = a.y < SNAP ? 0 : a.y;
  const right = a.x + a.w > 1 - SNAP ? 1 : a.x + a.w;
  const bottom = a.y + a.h > 1 - SNAP ? 1 : a.y + a.h;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

const percent = (v: number) => `${Math.round(v * 100)}%`;
export const describeArea = (a: Area) => `${percent(a.w)} wide and ${percent(a.h)} tall, ${percent(a.x)} from the left, ${percent(a.y)} from the top`;
const box = (a: Area) => ({ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` });

const CORNERS: { label: string; area: Area }[] = [
  { label: "Top left", area: { x: 0, y: 0, w: 0.18, h: 0.12 } },
  { label: "Top right", area: { x: 0.82, y: 0, w: 0.18, h: 0.12 } },
  { label: "Bottom left", area: { x: 0, y: 0.88, w: 0.18, h: 0.12 } },
  { label: "Bottom right", area: { x: 0.82, y: 0.88, w: 0.18, h: 0.12 } },
];

export default function AreaEditor({ page, areas, onChange, onClose }: { page: PageRef; areas: Area[]; onChange: (a: Area[]) => void; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [snap, setSnap] = useState(true);
  const [draft, setDraft] = useState<Area | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const key = pageKey(page.source, page.page);

  useEffect(() => {
    let alive = true;
    originalPage(page, PREVIEW_SIZE).then(
      (c) => alive && setUrl(c.toDataURL("image/jpeg", 0.9)),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [key]);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const between = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const area = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
    return snap ? snapArea(area) : area;
  };
  const add = (a: Area) => onChange([...areas, a].slice(-LIMIT));

  return (
    <Modal title="Choose what to cover" onClose={onClose}>
      <p className="muted">Drag a box around the logo or mark. It is filled with the colour around it on every page.</p>
      <div className="modal-stage">
        {url ? (
          <div
            className="area-page"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = point(e);
            }}
            onPointerMove={(e) => start.current && setDraft(between(start.current, point(e)))}
            onPointerUp={(e) => {
              if (!start.current) return;
              const area = between(start.current, point(e));
              start.current = null;
              setDraft(null);
              if (area.w > 0.015 && area.h > 0.015) add(area);
            }}
            onPointerCancel={() => {
              start.current = null;
              setDraft(null);
            }}
          >
            <img src={url} alt="Page to mark" draggable={false} />
            {areas.map((a, i) => (
              <span key={i} className="area" style={box(a)}>
                <b>{i + 1}</b>
              </span>
            ))}
            {draft && <span className="area draft" style={box(draft)} />}
          </div>
        ) : (
          <p role="status">Drawing page…</p>
        )}
      </div>

      <div className="area-tools">
        <div className="chips" role="group" aria-label="Add a box in a corner">
          <span>Add a corner box:</span>
          {CORNERS.map((c) => (
            <button key={c.label} type="button" onClick={() => add(c.area)}>
              {c.label}
            </button>
          ))}
        </div>
        <Switch label="Snap to page edges" checked={snap} onChange={setSnap} />
        {areas.length > 0 && (
          <ul className="area-list">
            {areas.map((a, i) => (
              <li key={i}>
                <span>
                  Box {i + 1}: {describeArea(a)}
                </span>
                <IconButton icon="trash" label={`Delete box ${i + 1}`} onClick={() => onChange(areas.filter((_, n) => n !== i))} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="modal-foot">
        <button type="button" className="xbtn primary big" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
