"use client";

/** How slides are placed on paper, and what goes around them. */
import { useState } from "react";
import { Select } from "@/components/pdf/controls";
import { DPI } from "@/lib/pdf/export";
import { isNeutral } from "@/lib/pdf/filters";
import {
  LAYOUT_CHOICES,
  PAPERS,
  chooseLayout,
  isChoice,
  keepsOwnSize,
  perSheet,
  type LayoutSettings,
  type PageNumber,
  type PagePosition,
  type PaperId,
  type PaperStyle,
  type Separation,
  type SlideNumber,
} from "@/lib/pdf/layout";
import { useNotes } from "../NotesProvider";
import { Choice, Section, Stepper } from "../ui";
import { LayoutArt, PaperArt, SeparationArt } from "./art";

type Filter = "popular" | 1 | 2 | 3 | 4 | "more";

const PAPER_STYLES: { value: PaperStyle; label: string }[] = [
  { value: "blank", label: "Blank" },
  { value: "dots", label: "Dot grid" },
  { value: "squared", label: "Squared" },
  { value: "narrow", label: "Narrow ruled" },
  { value: "wide", label: "Wide ruled" },
];

const SEPARATIONS: { value: Separation; label: string }[] = [
  { value: "none", label: "None" },
  { value: "lines", label: "Lines" },
  { value: "sharp", label: "Square border" },
  { value: "rounded", label: "Round border" },
];

const POSITIONS: { value: PagePosition; label: string }[] = [
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "top-left", label: "Top left" },
];

const NOTE_TITLES = ["Notes", "Extra notes", "Key points", "Summary"];

const count = (n: number, word: string) => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: `${i + 1} ${word}${i ? "s" : ""}` }));

export default function LayoutOptions() {
  const { layout, setLayout, filters, dpi, setDpi } = useNotes();
  const [advanced, setAdvanced] = useState(false);
  const [filter, setFilter] = useState<Filter>("popular");
  const set = (patch: Partial<LayoutSettings>) => setLayout(patch);
  const own = keepsOwnSize(layout);
  /** options that only make sense on a sheet of paper move the layout onto A4 */
  const onPaper = (patch: Partial<LayoutSettings>) => setLayout((l) => ({ ...l, ...patch, paper: l.paper === "source" ? "a4" : l.paper }));

  const shown = LAYOUT_CHOICES.filter((c) =>
    filter === "popular" ? c.popular : filter === "more" ? c.count > 4 : c.count === filter,
  );
  const paperSize = layout.paper === "source" ? "a4" : layout.paper;

  const quality = dpi <= 125 ? "Fastest" : dpi < 200 ? "Light" : dpi === 200 ? "Balanced" : dpi < 300 ? "Sharp" : "Best quality";
  const vector = isNeutral(filters);

  return (
    <>
      <Section
        id="sec-layout"
        title="Slides on each sheet"
        help={own ? "Pages keep their own size. Pick another layout to print several on one sheet." : `Printed on ${PAPERS[paperSize].name} paper.`}
        action={
          <div className="segmented" role="group" aria-label="Layout mode">
            <button type="button" aria-pressed={!advanced} onClick={() => setAdvanced(false)}>
              Simple
            </button>
            <button type="button" aria-pressed={advanced} onClick={() => setAdvanced(true)}>
              Advanced
            </button>
          </div>
        }
      >
        {!advanced ? (
          <>
            <div className="chips" role="group" aria-label="Slides per sheet">
              {(["popular", 1, 2, 3, 4, "more"] as Filter[]).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === "popular" ? "Popular" : f === "more" ? "6 or more" : f}
                </button>
              ))}
            </div>
            <div className="choice layouts" role="group" aria-label="Layout">
              {shown.map((c) => (
                <button key={c.id} type="button" aria-pressed={isChoice(layout, c)} onClick={() => setLayout((l) => chooseLayout(l, c))}>
                  <LayoutArt choice={c} />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="fields">
            <Select
              label="Rows"
              value={String(layout.rows)}
              options={count(6, "row")}
              onChange={(v) => onPaper({ rows: Number(v) })}
            />
            <Select label="Columns" value={String(layout.cols)} options={count(4, "column")} onChange={(v) => onPaper({ cols: Number(v) })} />
            <Select<LayoutSettings["orientation"]>
              label="Orientation"
              value={layout.orientation}
              options={[
                { value: "auto", label: "Best fit" },
                { value: "portrait", label: "Portrait (tall)" },
                { value: "landscape", label: "Landscape (wide)" },
              ]}
              onChange={(orientation) => onPaper({ orientation })}
            />
            <Select<PaperId>
              label="Paper"
              value={layout.paper}
              options={[
                ...(perSheet(layout) === 1 && layout.notes === "off" ? [{ value: "source" as const, label: "Same as original" }] : []),
                ...Object.entries(PAPERS).map(([id, p]) => ({ value: id as PaperId, label: p.name })),
              ]}
              onChange={(paper) => set({ paper })}
            />
            {!own && (
              <>
                <Select<LayoutSettings["order"]>
                  label="Reading order"
                  value={layout.order}
                  options={[
                    { value: "across", label: "Left to right" },
                    { value: "down", label: "Top to bottom" },
                  ]}
                  onChange={(order) => set({ order })}
                />
                <Stepper label="Space between slides" unit="mm" value={layout.gapMm} min={0} max={20} onChange={(gapMm) => set({ gapMm })} />
              </>
            )}
          </div>
        )}
      </Section>

      <Section title="Notes box" help="Uses the empty part of the sheet as a place to write.">
        <Choice
          label="Notes box"
          compact
          value={layout.notes}
          onChange={(notes) => (notes === "off" ? set({ notes }) : onPaper({ notes }))}
          options={[
            { value: "off", label: "Off" },
            { value: "sharp", label: "Square corners" },
            { value: "rounded", label: "Round corners" },
          ]}
        />
        {layout.notes !== "off" && (
          <>
            <label className="field">
              <span>Box title (leave empty for none)</span>
              <input type="text" maxLength={30} value={layout.notesTitle} onChange={(e) => set({ notesTitle: e.target.value })} />
            </label>
            <div className="chips" role="group" aria-label="Title suggestions">
              {NOTE_TITLES.map((t) => (
                <button key={t} type="button" aria-pressed={layout.notesTitle === t} onClick={() => set({ notesTitle: t })}>
                  {t}
                </button>
              ))}
            </div>
            <p className="muted">To move the box, change the slide position below. Left puts the box on the right, and right puts it on the left.</p>
          </>
        )}
      </Section>

      <Section title="Paper style" help="A light pattern in the empty space, for writing by hand.">
        <div className="choice papers" role="group" aria-label="Paper style">
          {PAPER_STYLES.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={layout.paperStyle === s.value}
              onClick={() => (s.value === "blank" || !own ? set({ paperStyle: s.value }) : onPaper({ paperStyle: s.value, notes: "sharp" }))}
            >
              <PaperArt style={s.value} />
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      </Section>

      {!own && (
        <>
          <Section title="Slide position" help="Where the slides sit when there is spare room.">
            <div className="two">
              <div className="sub">
                <h3>Up and down</h3>
                <Choice
                  label="Vertical position"
                  compact
                  value={layout.alignV}
                  onChange={(alignV) => set({ alignV })}
                  options={[
                    { value: "top", label: "Top" },
                    { value: "center", label: "Middle" },
                    { value: "bottom", label: "Bottom" },
                  ]}
                />
              </div>
              <div className="sub">
                <h3>Left and right</h3>
                <Choice
                  label="Horizontal position"
                  compact
                  value={layout.alignH}
                  onChange={(alignH) => set({ alignH })}
                  options={[
                    { value: "left", label: "Left" },
                    { value: "center", label: "Centre" },
                    { value: "right", label: "Right" },
                  ]}
                />
              </div>
            </div>
          </Section>

          <Section title="Page margin" help="The white edge around the sheet. Most home printers need at least 5 mm.">
            <Stepper label="All sides" unit="mm" value={layout.marginMm} min={0} max={30} onChange={(marginMm) => set({ marginMm })} />
            <Choice
              label="Margin presets"
              compact
              value={layout.marginMm}
              onChange={(marginMm) => set({ marginMm })}
              options={[
                { value: 2.5, label: "2.5 mm", hint: "Tight" },
                { value: 5, label: "5 mm", hint: "Small" },
                { value: 7, label: "7 mm", hint: "Normal" },
                { value: 10, label: "10 mm", hint: "Wide" },
              ]}
            />
          </Section>

          <Section title="Between slides">
            <div className="choice" role="group" aria-label="Separation of slides">
              {SEPARATIONS.map((s) => (
                <button key={s.value} type="button" aria-pressed={layout.separation === s.value} onClick={() => set({ separation: s.value })}>
                  <SeparationArt kind={s.value} />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </Section>
        </>
      )}

      <Section id="sec-numbers" title="Slide number" help="A small label in the corner of each slide.">
        <Choice<SlideNumber>
          label="Slide number"
          compact
          value={layout.slideNumber}
          onChange={(slideNumber) => set({ slideNumber })}
          options={[
            { value: "none", label: "None" },
            { value: "plain", label: "1" },
            { value: "of", label: "1 / n" },
            { value: "word", label: "Slide 1" },
            { value: "hash", label: "#1" },
          ]}
        />
      </Section>

      <Section title="Page number" help="Printed once on every sheet.">
        <Choice<PageNumber>
          label="Page number"
          compact
          value={layout.pageNumber}
          onChange={(pageNumber) => set({ pageNumber })}
          options={[
            { value: "none", label: "None" },
            { value: "plain", label: "1" },
            { value: "of", label: "1 / n" },
          ]}
        />
        {layout.pageNumber !== "none" && (
          <div className="fields">
            <Stepper label="Starts at" value={layout.pageStart} min={1} max={9999} onChange={(v) => set({ pageStart: Math.round(v) })} />
            <Select<PagePosition> label="Position" value={layout.pagePosition} options={POSITIONS} onChange={(pagePosition) => set({ pagePosition })} />
          </div>
        )}
      </Section>

      <Section
        id="sec-quality"
        title="Quality and speed"
        help={vector ? "Your pages are copied unchanged, so text stays perfectly sharp at any setting." : "Higher quality gives sharper print, but takes longer and makes a bigger file."}
        action={
          <output className="badge">
            {dpi} DPI · {quality}
          </output>
        }
      >
        <input
          type="range"
          className="quality"
          min={DPI.min}
          max={DPI.max}
          step={DPI.step}
          value={dpi}
          aria-label="Quality in dots per inch"
          onChange={(e) => setDpi(Number(e.target.value))}
        />
        <div className="scale" aria-hidden="true">
          <span>Fastest (100)</span>
          <span>Balanced (200)</span>
          <span>Best (300)</span>
        </div>
      </Section>
    </>
  );
}

/** a short description used on the download page */
export function describeLayout(l: LayoutSettings): string {
  if (keepsOwnSize(l)) return "Original pages";
  const paper = PAPERS[l.paper === "source" ? "a4" : l.paper].name;
  return `${perSheet(l)} per ${paper} sheet${l.notes === "off" ? "" : ", with notes box"}`;
}
