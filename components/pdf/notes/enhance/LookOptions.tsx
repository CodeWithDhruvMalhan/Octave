"use client";

/** Colours: the six presets, the switches behind them, pictures and covered areas. */
import { useRef, useState } from "react";
import { Slider } from "@/components/pdf/controls";
import { WipeCompare } from "@/components/pdf/WipeCompare";
import type { Area, FilterSettings } from "@/lib/pdf/filters";
import { PRESETS, matchPreset, withPreset } from "@/lib/pdf/presets";
import { useNotes } from "../NotesProvider";
import { pageKey, useCompare, usePresetThumbs } from "../preview";
import { Choice, Section, Switch } from "../ui";
import AreaEditor, { describeArea } from "./AreaEditor";

const signed = (v: number) => (v > 0 ? `+${v}` : String(v));

export default function LookOptions() {
  const { chosen, current, filters, setFilters } = useNotes();
  const page = chosen.find((r) => pageKey(r.source, r.page) === current) ?? chosen[0];
  const thumbs = usePresetThumbs(page, filters);
  const compare = useCompare(page, filters).value;
  const active = matchPreset(filters);
  const set = (patch: Partial<FilterSettings>) => setFilters(patch);

  const [editing, setEditing] = useState(false);
  // boxes are remembered while the switch is off
  const parked = useRef<Area[]>([]);
  const covering = filters.covers.length > 0;

  return (
    <>
      <Section id="sec-look" title="Preset" help="Pick the look that is closest to what you want. The small pictures show your own page.">
        <div className="presets" role="group" aria-label="Preset">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={active?.id === p.id} onClick={() => setFilters((f) => withPreset(f, p.id))}>
              <span className="swatch">{thumbs?.[p.id] ? <img src={thumbs[p.id]} alt="" /> : null}</span>
              <strong>{p.name}</strong>
              <small>{p.hint}</small>
            </button>
          ))}
        </div>
        {!active && <p className="note">Custom look: you changed some settings. Tap a preset to go back.</p>}

        {filters.tone === "bw" && (
          <div className="sub">
            <h3>Ink weight</h3>
            <Choice
              label="Ink weight"
              compact
              value={filters.inkWeight}
              onChange={(inkWeight) => set({ inkWeight })}
              options={[
                { value: "fine", label: "Fine", hint: "Thin strokes" },
                { value: "standard", label: "Standard", hint: "Balanced" },
                { value: "bold", label: "Bold", hint: "For faint writing" },
              ]}
            />
          </div>
        )}

        {compare && (
          <figure className="compare">
            <WipeCompare before={compare.before} after={compare.after} ratio={compare.ratio} />
            <figcaption>Drag the line to compare the original with your look.</figcaption>
          </figure>
        )}

        <details className="advanced">
          <summary>Advanced settings</summary>
          <Switch
            label="Invert colours"
            hint="Dark pages become light"
            checked={filters.invert !== "off"}
            onChange={(on) => set({ invert: on ? "dark" : "off" })}
          />
          {filters.invert !== "off" && (
            <Switch
              label="Also flip light pages"
              hint="Swaps light and dark on every page"
              checked={filters.invert === "all"}
              onChange={(on) => set({ invert: on ? "all" : "dark" })}
            />
          )}
          <Switch
            label="Clear background"
            hint="Makes tinted or grey paper pure white"
            checked={filters.clearBackground}
            onChange={(clearBackground) => set({ clearBackground })}
          />
          <Switch label="Greyscale" hint="Shades of grey" checked={filters.tone === "gray"} onChange={(on) => set({ tone: on ? "gray" : "color" })} />
          <Switch label="Black and white" hint="Pure black and white only" checked={filters.tone === "bw"} onChange={(on) => set({ tone: on ? "bw" : "color" })} />
          <Switch
            label="Remove shadows"
            hint="For photos taken with a phone"
            checked={filters.evenLighting}
            onChange={(evenLighting) => set({ evenLighting })}
          />
          <Slider label="Writing darkness" value={filters.darkenText} min={-50} max={100} format={signed} onChange={(darkenText) => set({ darkenText })} />
          <Slider label="Sharpness" value={filters.sharpen} min={0} max={100} onChange={(sharpen) => set({ sharpen })} />
          <Slider label="Brightness" value={filters.brightness} min={-60} max={60} format={signed} onChange={(brightness) => set({ brightness })} />
          <Slider label="Contrast" value={filters.contrast} min={-60} max={80} format={signed} onChange={(contrast) => set({ contrast })} />
        </details>
      </Section>

      <Section id="sec-extras" title="Pictures" help="Use these if a diagram or photo looks wrong, or a page has heavy dark boxes.">
        <Switch
          label="Keep pictures and question boxes"
          hint="Photos, diagrams and light boxes stay as they are instead of being inverted"
          checked={filters.keepPictures}
          onChange={(keepPictures) => set({ keepPictures })}
        />
        <Switch
          label="Turn dark boxes light"
          hint="Saves ink on header bars and dark panels"
          checked={filters.flipDarkBoxes}
          onChange={(flipDarkBoxes) => set({ flipDarkBoxes })}
        />
      </Section>

      <Section title="Cover a logo or mark" help="Mark an area once and it is painted over on every page. Only share files you have the right to change.">
        <Switch
          label="Cover areas on every page"
          checked={covering}
          onChange={(on) => {
            if (!on) {
              parked.current = filters.covers;
              set({ covers: [] });
            } else if (parked.current.length) set({ covers: parked.current });
            else setEditing(true);
          }}
        />
        {covering && (
          <ul className="area-list">
            {filters.covers.map((a, i) => (
              <li key={i}>
                <span>
                  Box {i + 1}: {describeArea(a)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="xbtn" onClick={() => setEditing(true)} disabled={!page}>
          {covering ? "Change areas" : "Choose area"}
        </button>
        {editing && page && (
          <AreaEditor
            page={page}
            areas={filters.covers}
            onChange={(covers) => {
              parked.current = covers;
              set({ covers });
            }}
            onClose={() => setEditing(false)}
          />
        )}
      </Section>
    </>
  );
}
