"use client";

/**
 * The Enhance settings column: one calm, scrolling list of sections, top to bottom.
 * Presets first, then the switches behind them, then paper, layout, notes, numbers and quality.
 */
import { useState, type ReactNode } from 'react';
import { MAX_DPI, MIN_DPI, qualityFor } from '@/lib/pdf/export';
import type { FilterSettings, InvertMode, WipeRegion } from '@/lib/pdf/filters';
import {
  LAYOUT_TEMPLATES,
  PAPERS,
  type LayoutSettings,
  type LayoutTemplate,
  type NotesStyle,
  type PageNumberFormat,
  type PageNumberPosition,
  type PaperId,
  type PaperStyle,
  type Separation,
  type SlideNumberFormat,
} from '@/lib/pdf/layout';
import { matchPreset, PRESETS } from '@/lib/pdf/presets';
import { Select, Slider } from '@/components/pdf/controls';

/* ---------- small building blocks ---------- */

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="esec">
      <header>
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </header>
      {children}
    </section>
  );
}

function SwitchRow({ title, hint, checked, onChange, children }: { title: string; hint: string; checked: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className={`erow${checked ? ' on' : ''}`}>
      <label className="erow-main">
        <span>
          <strong>{title}</strong>
          <small>{hint}</small>
        </span>
        <input type="checkbox" role="switch" className="eswitch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      </label>
      {checked && children && <div className="erow-more">{children}</div>}
    </div>
  );
}

function Choices<T extends string | number>({ label, value, options, onChange, columns }: { label: string; value: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void; columns?: number }) {
  return (
    <div className="echoices" role="radiogroup" aria-label={label} style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
          {o.hint && <small>{o.hint}</small>}
        </button>
      ))}
    </div>
  );
}

function Stepper({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  return (
    <div className="estepper">
      <span>{label}</span>
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => set(value - step)} disabled={value <= min}>
        −
      </button>
      <input
        type="number"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) set(v);
        }}
      />
      {unit && <em>{unit}</em>}
      <button type="button" aria-label={`Increase ${label}`} onClick={() => set(value + step)} disabled={value >= max}>
        +
      </button>
    </div>
  );
}

/* ---------- mini pictures ---------- */

function TemplateCard({ t, selected, onPick }: { t: LayoutTemplate; selected: boolean; onPick: () => void }) {
  return (
    <button type="button" className="tcard" aria-pressed={selected} onClick={onPick} aria-label={t.label}>
      <span className="tsheet">
        <span className="tgrid" style={{ gridTemplateColumns: `repeat(${t.cols}, 1fr)`, gridTemplateRows: `repeat(${t.rows}, 1fr)` }}>
          {Array.from({ length: t.rows * t.cols }, (_, i) => (
            <i key={i}>{t.rows * t.cols <= 9 ? i + 1 : ''}</i>
          ))}
        </span>
        {t.notes && <span className="tnotes" />}
      </span>
      <small>{t.label}</small>
    </button>
  );
}

const PAPER_STYLES: { value: PaperStyle; label: string }[] = [
  { value: 'blank', label: 'Blank' },
  { value: 'dots', label: 'Dot Grid' },
  { value: 'squared', label: 'Squared' },
  { value: 'narrow', label: 'Narrow Ruled' },
  { value: 'wide', label: 'Wide Ruled' },
];

const INK_STOPS = [
  { label: 'Fine', px: '~5px' },
  { label: 'Standard', px: '~7px' },
  { label: 'Deep', px: '~9px' },
];

const NOTE_TITLES = ['Notes', 'Extra Notes', 'Key Takeaways', 'Summary'];

const pct = (v: number) => `${Math.round(v * 100)}%`;
export const describeRegion = (r: WipeRegion) => `Rectangle at ${pct(r.x)}, ${pct(r.y)} (${pct(r.w)} × ${pct(r.h)})`;

/* ---------- the panel ---------- */

export interface EnhancePanelProps {
  presetId: string | null;
  filters: FilterSettings;
  onPreset: (id: string) => void;
  onFilters: (patch: Partial<FilterSettings>) => void;
  layout: LayoutSettings;
  onLayout: (patch: Partial<LayoutSettings>) => void;
  dpi: number;
  onDpi: (dpi: number) => void;
  /** a remembered logo region, shown when the switch is off */
  remembered: WipeRegion | null;
  onPickRegion: () => void;
  onWipeOff: () => void;
  onWipeOn: () => void;
  notesWarning: string | null;
}

export function EnhancePanel(p: EnhancePanelProps) {
  const { filters, layout } = p;
  const [mode, setMode] = useState<'simple' | 'advanced'>('simple');
  const [count, setCount] = useState<'popular' | '1' | '2' | '3' | '4' | '6'>('popular');
  const matched = matchPreset(filters);
  const activePreset = p.presetId && PRESETS.some((x) => x.id === p.presetId) ? p.presetId : matched?.id ?? null;
  const q = qualityFor(p.dpi);
  const onA4 = layout.paper === 'source' ? 'a4' : layout.paper;

  const templates = LAYOUT_TEMPLATES.filter((t) => {
    const n = t.rows * t.cols;
    return count === 'popular' ? t.popular : count === '6' ? n >= 6 : n === Number(count);
  });
  const chosenTemplate = LAYOUT_TEMPLATES.find((t) => t.rows === layout.rows && t.cols === layout.cols && t.notes === (layout.notes !== 'off'));

  const grid = (rows: number, cols: number, extra: Partial<LayoutSettings> = {}) => p.onLayout({ rows, cols, perSheet: rows * cols, paper: onA4, ...extra });
  const pickTemplate = (t: LayoutTemplate) =>
    grid(t.rows, t.cols, t.notes ? { notes: layout.notes === 'off' ? 'sharp' : layout.notes, alignH: layout.alignH === 'center' ? 'left' : layout.alignH } : { notes: 'off' });

  return (
    <div className="enh">
      <Section title="Preset">
        <div className="epresets" role="radiogroup" aria-label="Preset">
          {PRESETS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={activePreset === x.id} onClick={() => p.onPreset(x.id)}>
              <i aria-hidden="true" />
              <span>
                <strong>{x.name}</strong>
                <small>{x.hint}</small>
              </span>
            </button>
          ))}
        </div>
        {!activePreset && <p className="muted">Using your own settings.</p>}
      </Section>

      <Section title="Adjust">
        <SwitchRow title="Invert Colors" hint="Dark to light" checked={filters.invert !== 'off'} onChange={(on) => p.onFilters({ invert: on ? 'auto' : 'off' })}>
          <Choices<InvertMode>
            label="Invert mode"
            value={filters.invert}
            onChange={(invert) => p.onFilters({ invert })}
            options={[
              { value: 'auto', label: 'Dark pages only' },
              { value: 'smart', label: 'All, keep hues' },
              { value: 'negative', label: 'Negative' },
            ]}
          />
        </SwitchRow>
        <SwitchRow title="Clear PDF Background" hint="Remove background noise" checked={filters.clearBackground > 0} onChange={(on) => p.onFilters({ clearBackground: on ? 45 : 0 })}>
          <Slider label="Strength" min={5} max={100} value={filters.clearBackground} onChange={(clearBackground) => p.onFilters({ clearBackground })} />
        </SwitchRow>
        <SwitchRow title="Grayscale" hint="Shades of gray" checked={filters.tone === 'gray'} onChange={(on) => p.onFilters({ tone: on ? 'gray' : 'color' })} />
        <SwitchRow title="Black & White" hint="Pure black & white" checked={filters.tone === 'bw'} onChange={(on) => p.onFilters({ tone: on ? 'bw' : 'color' })}>
          <div className="eink">
            <div className="eink-head">
              <span>Ink weight / stroke density</span>
              <b>
                {INK_STOPS[filters.inkWeight]?.label} ({INK_STOPS[filters.inkWeight]?.px})
              </b>
            </div>
            <input type="range" min={0} max={2} step={1} value={filters.inkWeight} aria-label="Ink weight" onChange={(e) => p.onFilters({ inkWeight: Number(e.target.value) })} />
            <div className="eink-stops" aria-hidden="true">
              {INK_STOPS.map((s) => (
                <span key={s.label}>
                  {s.label} <small>({s.px})</small>
                </span>
              ))}
            </div>
          </div>
          <Slider label="Black cut-off" min={0} max={240} value={filters.threshold} format={(v) => (v ? String(v) : 'Auto')} onChange={(threshold) => p.onFilters({ threshold })} />
        </SwitchRow>
        <details className="xfine">
          <summary>More adjustments</summary>
          <Slider label="Darken text" min={0} max={100} value={filters.textBoost} onChange={(textBoost) => p.onFilters({ textBoost })} />
          <Slider label="Sharpen" min={0} max={100} value={filters.sharpen} onChange={(sharpen) => p.onFilters({ sharpen })} />
          <Slider label="Brightness" min={-100} max={100} value={filters.brightness} onChange={(brightness) => p.onFilters({ brightness })} />
          <Slider label="Contrast" min={-100} max={100} value={filters.contrast} onChange={(contrast) => p.onFilters({ contrast })} />
          {filters.tone === 'color' && <Slider label="Colour strength" min={-100} max={100} value={filters.saturation} onChange={(saturation) => p.onFilters({ saturation })} />}
          <SwitchRow title="Remove shadows" hint="For photos and scans" checked={filters.evenLighting} onChange={(evenLighting) => p.onFilters({ evenLighting })} />
        </details>
      </Section>

      <Section title="Preserve images" hint="Keep charts, formulas and diagrams as they are">
        <SwitchRow title="Preserve Diagrams & Question Boxes" hint="Keep charts, formulas, and diagrams unchanged without dark inverted blocks" checked={filters.preserveImages} onChange={(preserveImages) => p.onFilters({ preserveImages })} />
      </Section>

      <Section title="Remove logo / watermark">
        <div className={`erow wipe${filters.wipe ? ' on' : ''}`}>
          <label className="erow-main">
            <span>
              <strong>Remove Institute Logo or Watermark</strong>
              <small>Select a region on the page to fill with pure white across all pages</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="eswitch"
              checked={!!filters.wipe}
              onChange={(e) => (e.target.checked ? p.onWipeOn() : p.onWipeOff())}
            />
          </label>
          {(filters.wipe ?? p.remembered) && (
            <div className="erow-more wipe-info">
              <span>
                <i className={filters.wipe ? 'dot on' : 'dot'} aria-hidden="true" />
                {describeRegion((filters.wipe ?? p.remembered)!)}
                <em>Auto-snap</em>
              </span>
              <button type="button" className="linkbtn" onClick={p.onPickRegion}>
                Change region →
              </button>
            </div>
          )}
          {!filters.wipe && !p.remembered && (
            <div className="erow-more">
              <button type="button" className="xbtn small" onClick={p.onPickRegion}>
                Select region
              </button>
            </div>
          )}
        </div>
      </Section>

      <Section title="Paper style" hint="Writing guides in the margins and the notes box">
        <div className="epapers" role="radiogroup" aria-label="Paper style">
          {PAPER_STYLES.map((s) => (
            <button key={s.value} type="button" role="radio" aria-checked={layout.paperStyle === s.value} onClick={() => p.onLayout({ paperStyle: s.value, ...(s.value !== 'blank' ? { paper: onA4 } : {}) })}>
              <i className={`paper-${s.value}`} aria-hidden="true" />
              {s.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Choose slide layout">
        <div className="eseg2" role="tablist" aria-label="Layout mode">
          {(['simple', 'advanced'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}>
              {m === 'simple' ? 'Simple Mode' : 'Advanced Mode'}
            </button>
          ))}
        </div>

        <div className="eline">
          <span className="elabel">Orientation</span>
          <Choices<LayoutSettings['orientation']>
            label="Orientation"
            value={layout.orientation}
            onChange={(orientation) => p.onLayout({ orientation })}
            options={[
              { value: 'auto', label: 'Best fit' },
              { value: 'portrait', label: 'Portrait' },
              { value: 'landscape', label: 'Landscape' },
            ]}
          />
        </div>

        {mode === 'simple' ? (
          <>
            <div className="eline">
              <span className="elabel">Slides</span>
              <Choices
                label="Slides per page"
                value={count}
                onChange={setCount}
                options={[
                  { value: 'popular' as const, label: '★' },
                  { value: '1' as const, label: '1' },
                  { value: '2' as const, label: '2' },
                  { value: '3' as const, label: '3' },
                  { value: '4' as const, label: '4' },
                  { value: '6' as const, label: '6+' },
                ]}
              />
            </div>
            <div className="etemplates">
              {templates.map((t) => (
                <TemplateCard key={t.id} t={t} selected={chosenTemplate?.id === t.id || (!chosenTemplate && layout.perSheet === t.rows * t.cols && !t.notes && layout.rows === 0)} onPick={() => pickTemplate(t)} />
              ))}
            </div>
          </>
        ) : (
          <div className="egrid2">
            <Select<string>
              label="Rows"
              value={String(layout.rows || (layout.perSheet >= 1 ? layout.perSheet : 1))}
              options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'Row' : 'Rows'}` }))}
              onChange={(v) => grid(Number(v), layout.cols || 1)}
            />
            <Select<string>
              label="Columns"
              value={String(layout.cols || 1)}
              options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n} Col` }))}
              onChange={(v) => grid(layout.rows || layout.perSheet || 1, Number(v))}
            />
          </div>
        )}

        <Select<PaperId>
          label="Paper"
          value={layout.paper}
          options={[
            ...(layout.perSheet === 1 && layout.notes === 'off' && layout.paperStyle === 'blank' ? [{ value: 'source' as const, label: 'Same as original' }] : []),
            ...Object.entries(PAPERS).map(([value, x]) => ({ value: value as PaperId, label: x.name })),
          ]}
          onChange={(paper) => p.onLayout({ paper })}
        />
      </Section>

      <Section title="Slide alignment" hint="Where the slides sit on the sheet">
        <div className="egrid2">
          <div>
            <span className="elabel">Vertical position</span>
            <Choices<LayoutSettings['alignV']>
              label="Vertical position"
              value={layout.alignV}
              onChange={(alignV) => p.onLayout({ alignV })}
              options={[
                { value: 'top', label: 'Top' },
                { value: 'center', label: 'Center' },
                { value: 'bottom', label: 'Bottom' },
              ]}
            />
          </div>
          <div>
            <span className="elabel">Horizontal position</span>
            <Choices<LayoutSettings['alignH']>
              label="Horizontal position"
              value={layout.alignH}
              onChange={(alignH) => p.onLayout({ alignH })}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Center' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title="Notes box" hint="Uses the space the slides leave over">
        <Choices<NotesStyle>
          label="Notes box"
          value={layout.notes}
          onChange={(notes) => p.onLayout({ notes, ...(notes !== 'off' && layout.alignH === 'center' ? { alignH: 'left' as const } : {}) })}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'sharp', label: 'Sharp' },
            { value: 'rounded', label: 'Rounded' },
          ]}
        />
        {layout.notes !== 'off' && (
          <>
            <label className="field etitle">
              <span>Box title</span>
              <input type="text" value={layout.notesTitle} maxLength={40} placeholder="Leave blank for untitled" onChange={(e) => p.onLayout({ notesTitle: e.target.value })} />
            </label>
            <div className="echips">
              {NOTE_TITLES.map((t) => (
                <button key={t} type="button" aria-pressed={layout.notesTitle === t} onClick={() => p.onLayout({ notesTitle: t })}>
                  {t}
                </button>
              ))}
            </div>
            {p.notesWarning && (
              <p className="ewarn" role="status">
                {p.notesWarning}
              </p>
            )}
          </>
        )}
      </Section>

      <Section title="Page margin">
        <div className="emargin">
          <Stepper label="All sides" value={layout.marginMm} min={0} max={25} step={0.5} unit="mm" onChange={(marginMm) => p.onLayout({ marginMm })} />
          {[
            { mm: 2.5, label: 'Tight' },
            { mm: 5, label: 'Compact' },
            { mm: 10, label: 'Standard' },
          ].map((m) => (
            <button key={m.mm} type="button" aria-pressed={layout.marginMm === m.mm} onClick={() => p.onLayout({ marginMm: m.mm })}>
              {m.mm} mm
              <small>{m.label}</small>
            </button>
          ))}
        </div>
        {layout.perSheet > 1 && <Slider label="Gap between slides" min={0} max={20} value={layout.gapMm} format={(v) => `${v} mm`} onChange={(gapMm) => p.onLayout({ gapMm })} />}
      </Section>

      <Section title="Separation of slides">
        <div className="eseps" role="radiogroup" aria-label="Separation of slides">
          {(
            [
              { value: 'none', label: 'None' },
              { value: 'lines', label: 'Add lines' },
              { value: 'sharp', label: 'Sharp Border' },
              { value: 'rounded', label: 'Rounded Border' },
            ] as { value: Separation; label: string }[]
          ).map((s) => (
            <button key={s.value} type="button" role="radio" aria-checked={layout.separation === s.value} onClick={() => p.onLayout({ separation: s.value })}>
              <i className={`sep-${s.value}`} aria-hidden="true" />
              {s.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Slide number">
        <Choices<SlideNumberFormat>
          label="Slide number"
          value={layout.slideNumber}
          onChange={(slideNumber) => p.onLayout({ slideNumber })}
          options={[
            { value: 'none', label: 'None' },
            { value: 'n', label: '1' },
            { value: 'of', label: '1 / n' },
            { value: 'slide', label: 'Slide 1' },
            { value: 'hash', label: '#1' },
          ]}
        />
      </Section>

      <Section title="Page number">
        <div className="epage">
          <Stepper label="Starts at" value={layout.pageNumberStart} min={1} max={9999} onChange={(pageNumberStart) => p.onLayout({ pageNumberStart })} />
          <Select<PageNumberPosition>
            label="Position"
            value={layout.pageNumberPosition}
            onChange={(pageNumberPosition) => p.onLayout({ pageNumberPosition })}
            options={[
              { value: 'bottom-center', label: 'Bottom Center' },
              { value: 'bottom-left', label: 'Bottom Left' },
              { value: 'bottom-right', label: 'Bottom Right' },
              { value: 'top-center', label: 'Top Center' },
              { value: 'top-left', label: 'Top Left' },
              { value: 'top-right', label: 'Top Right' },
            ]}
          />
          <Choices<PageNumberFormat>
            label="Page number format"
            value={layout.pageNumber}
            onChange={(pageNumber) => p.onLayout({ pageNumber })}
            options={[
              { value: 'none', label: 'None' },
              { value: 'n', label: '1' },
              { value: 'of', label: '1 / n' },
            ]}
          />
        </div>
      </Section>

      <Section title="Quality vs time">
        <div className="equality">
          <div className="equality-head">
            <span>Print resolution</span>
            <b>
              {q.dpi} DPI · {q.name}
            </b>
          </div>
          <input type="range" min={MIN_DPI} max={MAX_DPI} step={10} value={p.dpi} aria-label="Quality versus time" onChange={(e) => p.onDpi(Number(e.target.value))} />
          <div className="equality-stops" aria-hidden="true">
            <span>Fastest ({MIN_DPI} DPI)</span>
            <span>Balanced (200 DPI)</span>
            <span>High quality ({MAX_DPI} DPI)</span>
          </div>
        </div>
      </Section>
    </div>
  );
}
