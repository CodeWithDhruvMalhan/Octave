"use client";

import { NEUTRAL, type FilterSettings, type InvertMode, type Tone } from '@/lib/pdf/filters';
import { findPreset, ORIGINAL, PRESETS } from '@/lib/pdf/presets';
import { QUALITIES, type Quality } from '@/lib/pdf/export';
import { PAPERS, PER_SHEET, type LayoutSettings, type PaperId } from '@/lib/pdf/layout';
import { Segmented, Select, Slider, Toggle } from '@/components/pdf/controls';

export function LookPanel({ presetId, filters, onPreset, onChange }: { presetId: string | null; filters: FilterSettings; onPreset: (id: string) => void; onChange: (patch: Partial<FilterSettings>) => void }) {
  const preset = findPreset(presetId);
  return (
    <>
      <div className="presets cards" role="group" aria-label="Ready-made looks">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === presetId} onClick={() => onPreset(p.id)}>
            <strong>{p.name}</strong>
            <span>{p.hint}</span>
          </button>
        ))}
      </div>
      <p className="muted lookline">
        {preset ? (preset.id === ORIGINAL.id ? 'Colours are left as they are.' : `Using “${preset.name}”.`) : 'Using your own settings.'}{' '}
        {preset?.id !== ORIGINAL.id && (
          <button type="button" className="linkbtn" onClick={() => onPreset(ORIGINAL.id)}>
            No changes
          </button>
        )}
      </p>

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
