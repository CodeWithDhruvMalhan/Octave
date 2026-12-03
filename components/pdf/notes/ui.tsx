"use client";

/** Building blocks shared by the Clean notes pages. */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/pdf/icons";

export function Section({ id, title, help, action, children }: { id?: string; title: string; help?: string; action?: ReactNode; children: ReactNode }) {
  const heading = useId();
  return (
    <section className="sec" id={id} aria-labelledby={heading}>
      <header>
        <div>
          <h2 id={heading}>{title}</h2>
          {help && <p>{help}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** A row of large choices where exactly one is selected. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string; hint?: string; art?: ReactNode }[];
  onChange: (v: T) => void;
  compact?: boolean;
}) {
  return (
    <div className={`choice${compact ? " compact" : ""}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.art}
          <span>{o.label}</span>
          {o.hint && <small>{o.hint}</small>}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  return (
    <div className="stepper">
      <span>{label}</span>
      <button type="button" className="icon-btn" aria-label={`Less: ${label}`} onClick={() => set(value - step)} disabled={value <= min}>
        <Icon name="minus" size={16} />
      </button>
      <label>
        <input
          type="number"
          inputMode="decimal"
          aria-label={label}
          min={min}
          max={max}
          step="any"
          value={value}
          onChange={(e) => e.target.value !== "" && Number.isFinite(Number(e.target.value)) && set(Number(e.target.value))}
        />
        {unit}
      </label>
      <button type="button" className="icon-btn" aria-label={`More: ${label}`} onClick={() => set(value + step)} disabled={value >= max}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

/** A full screen dialog. Escape and the close button both close it. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog ref={ref} className="modal" aria-label={title} onClose={onClose}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
