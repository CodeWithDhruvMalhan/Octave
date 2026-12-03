import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument, degrees } from "pdf-lib";
import { NEUTRAL, applyFilters, findFigures, inkCoverage, isDarkPage, isNeutral, thickenInk, withDefaults } from "./filters.ts";
import { PRESETS, matchPreset, presetById } from "./presets.ts";
import { exportPdf, qualityFor, QUALITIES } from "./export.ts";
import { DEFAULT_LAYOUT, LAYOUT_TEMPLATES, PER_SHEET, migrateLayout, notesProblem, overlayMarks, paperMarks, planSheet } from "./layout.ts";
import { addPageNumbers, assemble, crop, displayToPage, loadPdf, unrotateMargins } from "./ops.ts";
import { parseRanges, toRangeText } from "./ranges.ts";

function image(bg, fg) {
  const d = new Uint8ClampedArray(20 * 20 * 4);
  for (let i = 0; i < 400; i++) d.set([...i < 60 ? fg : bg, 255], i * 4);
  return d;
}
const pixel = (d, i) => [...d.slice(i * 4, i * 4 + 3)];

test("lecture preset turns a dark slide white and keeps text dark", () => {
  const d = image([20, 24, 36], [255, 255, 255]);
  assert.ok(isDarkPage(d));
  const before = inkCoverage(d);
  applyFilters(d, 20, 20, presetById("lecture").settings);
  assert.deepEqual(pixel(d, 399), [255, 255, 255]);
  assert.ok(pixel(d, 0)[0] < 40);
  assert.ok(inkCoverage(d) < before / 3);
});

test("auto invert leaves light pages alone", () => {
  const d = image([255, 255, 255], [0, 0, 0]);
  applyFilters(d, 20, 20, { ...NEUTRAL, invert: "auto" });
  assert.deepEqual(pixel(d, 0), [0, 0, 0]);
  assert.deepEqual(pixel(d, 399), [255, 255, 255]);
});

test("smart invert keeps hue and keeps yellow readable", () => {
  const red = image([0, 0, 0], [255, 0, 0]);
  applyFilters(red, 20, 20, { ...NEUTRAL, invert: "smart" });
  assert.deepEqual(pixel(red, 0), [255, 0, 0]);
  const yellow = image([0, 0, 0], [255, 255, 0]);
  applyFilters(yellow, 20, 20, { ...NEUTRAL, invert: "smart" });
  const [r, g, b] = pixel(yellow, 0);
  assert.ok(r > b && g > b && r < 200);
});

test("black and white output has only two values, for every preset that asks for it", () => {
  const d = image([30, 60, 40], [220, 230, 200]);
  applyFilters(d, 20, 20, presetById("bw").settings);
  assert.ok(d.every((v, i) => i % 4 === 3 || v === 0 || v === 255));
  assert.deepEqual(pixel(d, 399), [255, 255, 255]);
  assert.deepEqual(pixel(d, 0), [0, 0, 0]);
});

test("every preset runs and preset ids are unique", () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  for (const p of PRESETS) applyFilters(image([20, 24, 36], [240, 240, 240]), 20, 20, p.settings);
});

test("there are six presets: the three classics first, then three for slides, papers and scans", () => {
  assert.deepEqual(PRESETS.map((p) => p.id), ["color", "gray", "bw", "lecture", "paper", "scan"]);
  assert.ok(isNeutral(presetById("color").settings));
  // links on the home page used these older names
  assert.equal(presetById("invert").id, "lecture");
  assert.equal(presetById("clear").id, "lecture");
});

test("looks from older versions still resolve", () => {
  for (const old of ["inksaver", "blackboard", "whiteboard", "textbook", "handwritten", "photo", "code", "faint"]) {
    assert.ok(PRESETS.some((p) => p.id === presetById(old).id), old);
  }
  assert.equal(presetById("original").id, "color");
  assert.equal(presetById("nonsense").id, "lecture");
});

test("scan preset brightens a grey, shadowed page to white paper", () => {
  const d = new Uint8ClampedArray(40 * 40 * 4);
  for (let i = 0; i < 1600; i++) {
    const shade = 170 + Math.round((i % 40) * 1.5); // paper darkens toward the left edge
    d.set([shade, shade, shade - 6, 255], i * 4);
  }
  d.set([30, 30, 30, 255], 820 * 4);
  applyFilters(d, 40, 40, presetById("scan").settings);
  assert.deepEqual(pixel(d, 1599), [255, 255, 255]);
  assert.ok(pixel(d, 820)[0] < 120);
});

test("layout cells stay inside the sheet and do not overlap", () => {
  for (const perSheet of PER_SHEET) {
    for (const sample2 of [{ w: 960, h: 540 }, { w: 595, h: 842 }]) {
      const plan = planSheet({ ...DEFAULT_LAYOUT, perSheet, paper: "a4", pageNumber: "of", slideNumber: "n", notes: "sharp", alignH: "left" }, sample2);
      assert.equal(plan.cells.length, perSheet);
      for (const [i, c] of plan.cells.entries()) {
        assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= plan.width + 0.01 && c.y + c.h <= plan.height + 0.01);
        for (const o of plan.cells.slice(i + 1)) {
          assert.ok(c.x + c.w <= o.x + 0.01 || o.x + o.w <= c.x + 0.01 || c.y + c.h <= o.y + 0.01 || o.y + o.h <= c.y + 0.01);
        }
      }
    }
  }
});

test("two landscape slides stack on a portrait sheet", () => {
  const plan = planSheet({ ...DEFAULT_LAYOUT, perSheet: 2, paper: "a4" }, { w: 960, h: 540 });
  assert.ok(plan.height > plan.width);
  assert.ok(plan.cells[0].y > plan.cells[1].y);
});

test("ink weight thickens black strokes and only in black and white", () => {
  const w = 40;
  const d = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let y = 0; y < w; y++) d.set([0, 0, 0, 255], (y * w + 20) * 4); // one-pixel line
  const count = (a) => a.filter((v, i) => i % 4 === 0 && v === 0).length;
  const thin = count(d);
  thickenInk(d, w, w, 1);
  assert.ok(count(d) > thin * 2);
  // the thickness setting is ignored outside black and white: grey pages keep their tones
  const gray = image([200, 200, 200], [90, 90, 90]);
  applyFilters(gray, 20, 20, { ...NEUTRAL, tone: "gray", inkWeight: 2 });
  assert.deepEqual(pixel(gray, 399), [200, 200, 200]);
});

test("the logo region is painted white on top of everything", () => {
  const d = image([255, 255, 255], [0, 0, 0]);
  const settings = { ...NEUTRAL, wipe: { x: 0, y: 0, w: 0.5, h: 0.5 } };
  assert.ok(!isNeutral(settings));
  applyFilters(d, 20, 20, settings);
  assert.deepEqual(pixel(d, 0), [255, 255, 255]); // was black ink, in the wiped corner
  applyFilters(d, 20, 20, { ...presetById("bw").settings, wipe: { x: 0.9, y: 0.9, w: 0.1, h: 0.1 } });
  assert.deepEqual(pixel(d, 399), [255, 255, 255]);
});

test("preserve diagrams keeps a shaded figure while still inverting the dark page", () => {
  const w = 120;
  const h = 120;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([15, 18, 30, 255], i * 4);
  // a colourful gradient figure in the middle
  for (let y = 30; y < 90; y++) for (let x = 30; x < 90; x++) d.set([40 + x, 120, 200 - y, 255], (y * w + x) * 4);
  assert.ok(findFigures(d, w, h).length >= 1);
  const kept = new Uint8ClampedArray(d);
  const plain = new Uint8ClampedArray(d);
  applyFilters(kept, w, h, { ...NEUTRAL, invert: "auto", preserveImages: true });
  applyFilters(plain, w, h, { ...NEUTRAL, invert: "auto" });
  const mid = (60 * w + 60) * 4;
  assert.deepEqual([...kept.slice(mid, mid + 3)], [...d.slice(mid, mid + 3)]);
  assert.notDeepEqual([...plain.slice(mid, mid + 3)], [...d.slice(mid, mid + 3)]);
  assert.deepEqual(pixel(kept, 0), [225, 228, 240]); // the page itself is inverted
});

test("filters saved by an older version get the new fields", () => {
  const old = { invert: "auto", tone: "gray" };
  assert.deepEqual(withDefaults(old).wipe, null);
  assert.equal(withDefaults(old).inkWeight, 0);
  assert.ok(matchPreset(presetById("gray").settings)?.id === "gray");
  assert.equal(matchPreset({ ...presetById("gray").settings, brightness: 40 }), null);
  assert.equal(matchPreset({ ...presetById("gray").settings, wipe: { x: 0, y: 0, w: 0.1, h: 0.1 } })?.id, "gray");
});

test("three slides with notes: slides left, notes box fills the leftover width", () => {
  const layout = { ...DEFAULT_LAYOUT, perSheet: 3, rows: 3, cols: 1, paper: "a4", orientation: "portrait", notes: "sharp", alignH: "left" };
  const plan = planSheet(layout, { w: 960, h: 540 });
  assert.equal(plan.cells.length, 3);
  assert.ok(plan.notes, "notes box present");
  assert.ok(plan.notes.x >= plan.cells[0].x + plan.cells[0].w);
  assert.ok(plan.notes.x + plan.notes.w <= plan.width + 0.01);
  assert.equal(notesProblem(layout, plan), null);
  const centred = planSheet({ ...layout, alignH: "center" }, { w: 960, h: 540 });
  assert.equal(centred.notes, null);
  assert.match(notesProblem({ ...layout, alignH: "center" }, centred), /Left or Right/);
});

test("vertical and horizontal alignment move the block", () => {
  const base = { ...DEFAULT_LAYOUT, perSheet: 2, rows: 2, cols: 1, paper: "a4", orientation: "portrait" };
  const wide = { w: 600, h: 300 }; // width-limited: spare room above and below
  const top = planSheet({ ...base, alignV: "top" }, wide).block;
  const middle = planSheet({ ...base, alignV: "center" }, wide).block;
  const bottom = planSheet({ ...base, alignV: "bottom" }, wide).block;
  assert.ok(top.y > middle.y && middle.y > bottom.y);
  const tall = { w: 300, h: 600 }; // height-limited: spare room at the sides
  const left = planSheet({ ...base, alignH: "left" }, tall).block;
  const centre = planSheet({ ...base, alignH: "center" }, tall).block;
  const right = planSheet({ ...base, alignH: "right" }, tall).block;
  assert.ok(left.x < centre.x && centre.x < right.x);
});

test("a fixed grid is respected and every template fits on A4", () => {
  for (const t of LAYOUT_TEMPLATES) {
    const layout = { ...DEFAULT_LAYOUT, perSheet: t.rows * t.cols, rows: t.rows, cols: t.cols, paper: "a4", orientation: "portrait", notes: t.notes ? "sharp" : "off", alignH: t.notes ? "left" : "center" };
    const plan = planSheet(layout, { w: 960, h: 540 });
    assert.equal(plan.rows, t.rows, t.id);
    assert.equal(plan.cols, t.cols, t.id);
    for (const c of plan.cells) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= plan.width + 0.01 && c.y + c.h <= plan.height + 0.01, t.id);
    if (t.notes) assert.ok(plan.notes, t.id);
  }
});

test("marks: borders, numbers and writing guides", () => {
  const layout = { ...DEFAULT_LAYOUT, perSheet: 2, rows: 2, cols: 1, paper: "a4", orientation: "portrait", separation: "rounded", slideNumber: "slide", pageNumber: "of", pageNumberStart: 5 };
  const plan = planSheet(layout, { w: 960, h: 540 });
  const marks = overlayMarks(layout, plan, { sheet: 1, sheets: 3, count: 1 }, 5);
  assert.equal(marks.filter((m) => m.kind === "rect").length, 1); // only the slide that exists
  const texts = marks.filter((m) => m.kind === "text").map((m) => m.text);
  assert.ok(texts.includes("Slide 3"), "second sheet starts at slide 3");
  assert.ok(texts.includes("6 / 7"), "page number starts at 5, second sheet is 6 of 5..7");
  assert.equal(paperMarks("blank", 595, 842, 20).length, 0);
  for (const style of ["dots", "squared", "narrow", "wide"]) assert.ok(paperMarks(style, 595, 842, 20).length > 10, style);
  assert.ok(overlayMarks({ ...layout, separation: "lines", slideNumber: "none", pageNumber: "none" }, plan, { sheet: 0, sheets: 1, count: 2 }, 2).some((m) => m.kind === "line"));
});

test("layouts saved by an older version are converted", () => {
  const l = migrateLayout({ perSheet: 4, border: true, sheetNumbers: true, marginMm: 6 });
  assert.equal(l.separation, "sharp");
  assert.equal(l.pageNumber, "of");
  assert.equal(l.perSheet, 4);
  assert.equal(l.notes, "off");
  assert.deepEqual(migrateLayout(null), DEFAULT_LAYOUT);
});

test("quality slider runs from fastest to high quality", () => {
  assert.equal(qualityFor(100).name, "Fastest");
  assert.equal(qualityFor(200).name, "Balanced");
  assert.equal(qualityFor(300).name, "High quality");
  assert.equal(qualityFor(50).dpi, 100);
  assert.ok(qualityFor(300).jpeg > qualityFor(100).jpeg);
});

test("page ranges", () => {
  assert.deepEqual(parseRanges("1-3, 5, 8-", 9), [[0, 1, 2], [4], [7, 8]]);
  assert.deepEqual(parseRanges("3-1", 3), [[2, 1, 0]]);
  for (const bad of ["", "0", "10", "a", "1 2", "-"]) assert.throws(() => parseRanges(bad, 9), bad);
  assert.equal(toRangeText([6, 0, 1, 2]), "1-3, 7");
});
async function sample(pages, rotation = 0) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([200 + i, 300]);
    p.drawText(`page ${i + 1}`, { x: 20, y: 20 });
    p.setRotation(degrees(rotation));
  }
  return doc.save();
}

test("assemble reorders, rotates, duplicates and merges", async () => {
  const a = await loadPdf(await sample(3));
  const b = await loadPdf(await sample(1, 90));
  const out = await PDFDocument.load(
    await assemble([a, b], [{ source: 0, page: 2 }, { source: 1, page: 0, rotate: 90 }, { source: 0, page: 0 }, { source: 0, page: 0 }])
  );
  assert.deepEqual(out.getPages().map((p) => p.getWidth()), [202, 200, 200, 200]);
  assert.equal(out.getPage(1).getRotation().angle, 180);
});

test("damaged files give a readable error", async () => {
  await assert.rejects(loadPdf(new TextEncoder().encode("not a pdf"), "x.pdf"), /x\.pdf/);
});

test("crop respects rotation", async () => {
  assert.deepEqual(unrotateMargins({ top: 0.1, right: 0.2, bottom: 0.3, left: 0.4 }, 90), { left: 0.1, top: 0.2, right: 0.3, bottom: 0.4 });
  const doc = await loadPdf(await sample(1, 90));
  const out = await PDFDocument.load(await crop(doc, { top: 0.1, right: 0, bottom: 0, left: 0 }, [0]));
  const box = out.getPage(0).getCropBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [20, 0, 180, 300]);
});

test("display coordinates map into the page for every rotation", () => {
  for (const angle of [0, 90, 180, 270]) {
    const p = displayToPage(angle, 200, 300, 10, 20);
    assert.ok(p.x >= 0 && p.x <= 200 && p.y >= 0 && p.y <= 300);
  }
});

test("page numbers are added and unsupported text is refused", async () => {
  const o = { format: "Page {n} of {total}", vertical: "bottom", horizontal: "center", startAt: 1, skip: 1, size: 10, marginMm: 8 };
  const bytes = await addPageNumbers(await loadPdf(await sample(3, 270)), o);
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 3);
  await assert.rejects(addPageNumbers(await loadPdf(await sample(2)), { ...o, format: "पृष्ठ {n}" }), /English/);
});

test("the Original look keeps pages as text, without turning them into pictures", async () => {
  const file = new File([await sample(5, 90)], "a.pdf");
  const source = {
    id: "a",
    name: "a",
    file,
    kind: "pdf",
    pageCount: 5,
    size: async () => ({ w: 300, h: 202 }),
    render: async () => assert.fail("page was rasterised")
  };
  const bytes = await exportPdf(
    [0, 1, 2, 3, 4].map((page) => ({ source, page })),
    { filters: NEUTRAL, layout: { ...DEFAULT_LAYOUT, perSheet: 4, paper: "a4" }, quality: QUALITIES[1] }
  );
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
});
