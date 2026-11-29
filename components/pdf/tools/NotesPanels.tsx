"use client";

import { useState } from 'react';
import { NEUTRAL, type FilterSettings, type InvertMode, type Tone } from '@/lib/pdf/filters';
import { PRESETS } from '@/lib/pdf/presets';
import { QUALITIES, type Quality } from '@/lib/pdf/export';
import { PAPERS, PER_SHEET, type LayoutSettings, type PaperId } from '@/lib/pdf/layout';
import { parseRanges } from '@/lib/pdf/ranges';
import type { Source } from '@/lib/pdf/source';
import { ACCEPT_BOTH, FileDrop, Segmented, Select, Slider, Toggle } from '@/components/pdf/controls';
import { FileList } from '@/components/pdf/FileList';
import { errorText, toast } from '@/components/pdf/toast';

export function LookPanel({ presetId, filters, onPreset, onChange }: { presetId: string | null; filters: FilterSettings; onPreset: (id: string) => void; onChange: (patch: Partial<FilterSettings>) => void }) {
  const preset = PRESETS.find((p) => p.id === presetId);
  return (
    <>
      <div className="presets" role="group" aria-label="Ready-made looks">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === presetId} onClick={() => onPreset(p.id)}>
            {p.name}
          </button>
        ))}
      </div>
      <p className="muted">{preset ? preset.hint : 'Your own settings'}</p>

      <details className="xfine">
        <summary>Fine-tune</summary>
        <Segmented<InvertMode>
          label="Invert"
          value={filters.invert}
          onChange={(invert) => onChange({ invert })}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'auto', label: 'Dark pages' },
            { value: 'smart', label: 'All, keep hues' },
            { value: 'negative', label: 'Negative' },
          ]}
        />
        <Segmented<Tone>
          label="Colour"
          value={filters.tone}
          onChange={(tone) => onChange({ tone })}
          options={[
            { value: 'color', label: 'Colour' },
            { value: 'gray', label: 'Grey' },
            { value: 'bw', label: 'Black and white' },
          ]}
        />
        <Slider label="Clear background" min={0} max={100} value={filters.clearBackground} onChange={(clearBackground) => onChange({ clearBackground })} />
        <Slider label="Darken text" min={0} max={100} value={filters.textBoost} onChange={(textBoost) => onChange({ textBoost })} />
        <Slider label="Sharpen" min={0} max={100} value={filters.sharpen} onChange={(sharpen) => onChange({ sharpen })} />
        <Slider label="Brightness" min={-100} max={100} value={filters.brightness} onChange={(brightness) => onChange({ brightness })} />
        <Slider label="Contrast" min={-100} max={100} value={filters.contrast} onChange={(contrast) => onChange({ contrast })} />
        {filters.tone === 'color' && <Slider label="Colour strength" min={-100} max={100} value={filters.saturation} onChange={(saturation) => onChange({ saturation })} />}
        {filters.tone === 'bw' && <Slider label="Black cut-off" min={0} max={240} value={filters.threshold} format={(v) => (v ? String(v) : 'Auto')} onChange={(threshold) => onChange({ threshold })} />}
        <Toggle label="Remove shadows (photos and scans)" checked={filters.evenLighting} onChange={(evenLighting) => onChange({ evenLighting })} />
        <button type="button" className="xbtn small" onClick={() => onChange(preset?.settings ?? NEUTRAL)}>
          Reset
        </button>
      </details>
    </>
  );
}

export function LayoutPanel({ layout, onChange, quality, onQuality }: { layout: LayoutSettings; onChange: (patch: Partial<LayoutSettings>) => void; quality: Quality; onQuality: (q: Quality) => void }) {
  const keepsOwnSize = layout.perSheet === 1 && layout.paper === 'source';
  const paperOptions: { value: PaperId; label: string }[] = [
    ...(layout.perSheet === 1 ? [{ value: 'source' as const, label: 'Same as original' }] : []),
    ...Object.entries(PAPERS).map(([value, p]) => ({ value: value as PaperId, label: p.name })),
  ];
  return (
    <>
      <Segmented
        label="Slides on each sheet"
        value={layout.perSheet}
        options={PER_SHEET.map((n) => ({ value: n as number, label: String(n) }))}
        onChange={(perSheet) => onChange({ perSheet, paper: perSheet > 1 && layout.paper === 'source' ? 'a4' : layout.paper })}
      />
      <Select<PaperId> label="Paper" value={layout.paper} options={paperOptions} onChange={(paper) => onChange({ paper })} />
      {!keepsOwnSize && (
        <>
          <Segmented<LayoutSettings['orientation']>
            label="Orientation"
            value={layout.orientation}
            onChange={(orientation) => onChange({ orientation })}
            options={[
              { value: 'auto', label: 'Best fit' },
              { value: 'portrait', label: 'Portrait' },
              { value: 'landscape', label: 'Landscape' },
            ]}
          />
          {layout.perSheet > 1 && (
            <Segmented<LayoutSettings['order']>
              label="Reading order"
              value={layout.order}
              onChange={(order) => onChange({ order })}
              options={[
                { value: 'across', label: 'Across' },
                { value: 'down', label: 'Down' },
              ]}
            />
          )}
          <Slider label="Page margin" min={0} max={25} value={layout.marginMm} format={(v) => `${v} mm`} onChange={(marginMm) => onChange({ marginMm })} />
          {layout.perSheet > 1 && <Slider label="Gap between slides" min={0} max={20} value={layout.gapMm} format={(v) => `${v} mm`} onChange={(gapMm) => onChange({ gapMm })} />}
        </>
      )}
      <Toggle label="Border around each slide" checked={layout.border} onChange={(border) => onChange({ border })} />
      <Toggle label="Number the sheets" checked={layout.sheetNumbers} onChange={(sheetNumbers) => onChange({ sheetNumbers })} />
      <Segmented
        label="Print quality"
        value={quality.id}
        options={QUALITIES.map((q) => ({ value: q.id, label: q.name }))}
        onChange={(id) => onQuality(QUALITIES.find((q) => q.id === id)!)}
      />
    </>
  );
}

export function PagesPanel({
  sources,
  total,
  selected,
  onAdd,
  onMove,
  onRemove,
  onSet,
}: {
  sources: Source[];
  total: number;
  selected: number;
  onAdd: (files: File[]) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  /** page numbers count across all files in order */
  onSet: (change: { type: 'all' | 'invert' } | { type: 'remove' | 'keep'; pages: number[] }) => void;
}) {
  const [text, setText] = useState('');
  const apply = (type: 'remove' | 'keep') => {
    try {
      onSet({ type, pages: parseRanges(text, total).flat() });
      setText('');
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };
  return (
    <>
      <p>
        {selected} of {total} pages selected. Tick or untick pages in the strip under the preview, or type them here.
      </p>
      <label className="field">
        <span>Page numbers</span>
        <input type="text" value={text} placeholder="e.g. 1-3, 8" onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="row">
        <button type="button" className="xbtn small" onClick={() => apply('remove')} disabled={!text.trim()}>
          Remove these
        </button>
        <button type="button" className="xbtn small" onClick={() => apply('keep')} disabled={!text.trim()}>
          Keep only these
        </button>
      </div>
      <div className="row">
        <button type="button" className="xbtn small" onClick={() => onSet({ type: 'all' })}>
          Select all
        </button>
        <button type="button" className="xbtn small" onClick={() => onSet({ type: 'invert' })}>
          Invert selection
        </button>
      </div>
      <h3>Files, in print order</h3>
      <FileList sources={sources} onMove={onMove} onRemove={onRemove} />
      <FileDrop compact multiple accept={ACCEPT_BOTH} title="Add files" onFiles={onAdd} />
    </>
  );
}
