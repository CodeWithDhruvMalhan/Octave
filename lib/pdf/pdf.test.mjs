import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument, degrees } from "pdf-lib";
import { NEUTRAL, applyFilters, inkCoverage, isDarkPage } from "./filters.ts";
import { PRESETS, presetById } from "./presets.ts";
import { exportPdf, QUALITIES } from "./export.ts";
import { DEFAULT_LAYOUT, PER_SHEET, planSheet } from "./layout.ts";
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

test("there are six presets, including the three links used on the PDF Studio home page", () => {
  assert.equal(PRESETS.length, 6);
  for (const id of ["invert", "lecture", "bw", "clear"]) assert.equal(presetById(id).id, id);
});

test("looks from older versions still resolve", () => {
  for (const old of ["inksaver", "blackboard", "whiteboard", "textbook", "handwritten", "photo", "code", "faint"]) {
    assert.ok(PRESETS.some((p) => p.id === presetById(old).id), old);
  }
  assert.equal(presetById("original").id, "original");
  assert.equal(presetById("nonsense").id, PRESETS[0].id);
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
      const plan = planSheet({ ...DEFAULT_LAYOUT, perSheet, paper: "a4", sheetNumbers: true }, sample2);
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
