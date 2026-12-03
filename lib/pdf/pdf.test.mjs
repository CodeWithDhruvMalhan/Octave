import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument, degrees } from "pdf-lib";
import { inflateSync } from "node:zlib";
import { NEUTRAL, applyFilters, inkCoverage, isDarkPage, isNeutral } from "./filters.ts";
import { PRESETS, filtersFromLink, matchPreset, presetById, withPreset } from "./presets.ts";
import { drawEncoded, exportPdf } from "./export.ts";
import { encodeLossless } from "./encode.ts";
import { DEFAULT_LAYOUT, LAYOUT_CHOICES, chooseLayout, isChoice, mm, placeSlide, planSheet } from "./layout.ts";
import { overMarks, underMarks } from "./marks.ts";
import { addPageNumbers, assemble, crop, displayToPage, loadPdf, unrotateMargins } from "./ops.ts";
import { parseRanges, toRangeText } from "./ranges.ts";

function image(bg, fg) {
  const d = new Uint8ClampedArray(20 * 20 * 4);
  for (let i = 0; i < 400; i++) d.set([...i < 60 ? fg : bg, 255], i * 4);
  return d;
}
const pixel = (d, i) => [...d.slice(i * 4, i * 4 + 3)];

/** an RGBA page of one colour with rectangles painted on it */
function page(w, h, bg, ...rects) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([...bg, 255], i * 4);
  for (const [x, y, rw, rh, color] of rects) {
    for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) d.set([...(typeof color === "function" ? color(xx, yy) : color), 255], (yy * w + xx) * 4);
  }
  return d;
}
const at = (d, w, x, y) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];

test("there are six presets, including colour, greyscale and black and white", () => {
  assert.equal(PRESETS.length, 6);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, 6);
  assert.deepEqual(PRESETS.slice(0, 3).map((p) => p.name), ["Colour", "Greyscale", "Black and white"]);
  assert.ok(isNeutral(presetById("color").settings));
  for (const p of PRESETS) applyFilters(image([20, 24, 36], [240, 240, 240]), 20, 20, p.settings);
});

test("changing preset keeps the student's own extras, and old links still work", () => {
  const mine = { ...NEUTRAL, inkWeight: "bold", keepPictures: true, covers: [{ x: 0, y: 0, w: 0.1, h: 0.1 }] };
  const next = withPreset(mine, "bw");
  assert.equal(next.tone, "bw");
  assert.equal(next.inkWeight, "bold");
  assert.ok(next.keepPictures && next.covers.length === 1);
  assert.equal(matchPreset(next).id, "bw");
  assert.equal(matchPreset({ ...next, brightness: 4 }), null);
  assert.equal(matchPreset(filtersFromLink(NEUTRAL, "lecture")).id, "bright");
  assert.equal(filtersFromLink(NEUTRAL, "invert").invert, "all");
});

test("greyscale turns a dark slide white with dark writing", () => {
  const d = image([20, 24, 36], [255, 255, 255]);
  assert.ok(isDarkPage(d));
  const before = inkCoverage(d);
  applyFilters(d, 20, 20, presetById("gray").settings);
  assert.deepEqual(pixel(d, 399), [255, 255, 255]);
  assert.ok(pixel(d, 0)[0] < 40);
  assert.ok(inkCoverage(d) < before / 3);
});

test("invert on dark pages leaves light pages alone", () => {
  const d = image([255, 255, 255], [0, 0, 0]);
  applyFilters(d, 20, 20, { ...NEUTRAL, invert: "dark" });
  assert.deepEqual(pixel(d, 0), [0, 0, 0]);
  assert.deepEqual(pixel(d, 399), [255, 255, 255]);
});

test("inverting keeps hue and keeps yellow readable", () => {
  const red = image([0, 0, 0], [255, 0, 0]);
  applyFilters(red, 20, 20, { ...NEUTRAL, invert: "dark" });
  assert.deepEqual(pixel(red, 0), [255, 0, 0]);
  const yellow = image([0, 0, 0], [255, 255, 0]);
  applyFilters(yellow, 20, 20, { ...NEUTRAL, invert: "dark" });
  const [r, g, b] = pixel(yellow, 0);
  assert.ok(r > b && g > b && r < 200);
});

test("clear background whitens tinted paper but keeps the writing and colour fills", () => {
  const d = page(200, 200, [226, 232, 214], [10, 10, 60, 6, [30, 30, 30]], [100, 100, 60, 60, [200, 60, 60]]);
  applyFilters(d, 200, 200, { ...NEUTRAL, clearBackground: true });
  assert.deepEqual(at(d, 200, 190, 20), [255, 255, 255]);
  assert.ok(at(d, 200, 20, 12)[0] < 40);
  const [r, g] = at(d, 200, 130, 130);
  assert.ok(r > 150 && g < 110);
});

test("black and white is pure, and thick shapes stay filled instead of becoming outlines", () => {
  const d = page(400, 300, [30, 60, 40], [60, 60, 200, 150, [235, 235, 225]]);
  applyFilters(d, 400, 300, presetById("bw").settings);
  assert.ok(d.every((v, i) => i % 4 === 3 || v === 0 || v === 255));
  assert.deepEqual(at(d, 400, 5, 5), [255, 255, 255]);
  assert.deepEqual(at(d, 400, 160, 135), [0, 0, 0]);
});

test("coloured pen survives black and white, and bold is heavier than fine", () => {
  const colours = [[220, 40, 40], [30, 90, 200], [240, 200, 0], [20, 140, 60]];
  const d = page(200, 200, [255, 255, 255], ...colours.map((c, i) => [20, 20 + i * 40, 120, 8, c]));
  applyFilters(d, 200, 200, presetById("bw").settings);
  colours.forEach((_, i) => assert.deepEqual(at(d, 200, 60, 23 + i * 40), [0, 0, 0], `colour ${i}`));
  const ink = (inkWeight) => {
    const p = page(1000, 100, [255, 255, 255], [50, 40, 900, 3, [60, 60, 60]], [50, 60, 900, 3, [205, 205, 205]]);
    applyFilters(p, 1000, 100, { ...presetById("bw").settings, clearBackground: false, inkWeight });
    return inkCoverage(p);
  };
  assert.ok(ink("bold") > ink("standard"));
  assert.ok(ink("standard") >= ink("fine"));
});

test("keep pictures leaves a light question box on a dark slide as it was", () => {
  const make = () => page(480, 270, [18, 22, 34], [40, 30, 300, 6, [240, 240, 240]], [80, 100, 260, 130, [250, 250, 250]], [100, 130, 180, 5, [10, 10, 10]]);
  const plain = make();
  applyFilters(plain, 480, 270, { ...NEUTRAL, invert: "dark" });
  assert.ok(at(plain, 480, 200, 180)[0] < 60, "without the option the box turns dark");
  const kept = make();
  applyFilters(kept, 480, 270, { ...NEUTRAL, invert: "dark", keepPictures: true });
  assert.deepEqual(at(kept, 480, 200, 180), [250, 250, 250]);
  assert.deepEqual(at(kept, 480, 200, 132), [10, 10, 10]);
  assert.ok(at(kept, 480, 20, 250)[0] > 200, "the rest of the slide is still inverted");
});

test("keep pictures leaves a photo unchanged", () => {
  let seed = 7;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return [seed % 256, (seed >> 8) % 256, (seed >> 16) % 256];
  };
  const d = page(480, 270, [15, 15, 20], [120, 60, 200, 140, noise]);
  const before = at(d, 480, 220, 130);
  applyFilters(d, 480, 270, { ...NEUTRAL, invert: "dark", keepPictures: true });
  assert.deepEqual(at(d, 480, 220, 130), before);
});

test("dark boxes on a light page can be turned light", () => {
  const d = page(480, 270, [255, 255, 255], [40, 30, 400, 70, [20, 30, 60]], [60, 55, 120, 8, [240, 240, 240]]);
  const before = inkCoverage(d);
  applyFilters(d, 480, 270, { ...NEUTRAL, flipDarkBoxes: true });
  assert.ok(at(d, 480, 300, 80)[0] > 190);
  assert.ok(at(d, 480, 100, 58)[0] < 70);
  assert.ok(inkCoverage(d) < before / 3);
});

test("a covered area takes the colour around it", () => {
  const d = page(200, 200, [250, 250, 244], [160, 10, 30, 20, [200, 0, 0]]);
  applyFilters(d, 200, 200, { ...NEUTRAL, covers: [{ x: 0.78, y: 0, w: 0.22, h: 0.2 }] });
  assert.deepEqual(at(d, 200, 175, 20), [250, 250, 244]);
});

test("page pictures are stored without loss: 1 bit, grey or colour", async () => {
  for (const [name, d, channels, bits] of [
    ["bw", page(21, 9, [255, 255, 255], [2, 2, 9, 3, [0, 0, 0]]), 1, 1],
    ["gray", page(21, 9, [255, 255, 255], [2, 2, 9, 3, [120, 120, 120]]), 1, 8],
    ["color", page(21, 9, [255, 255, 255], [2, 2, 9, 3, [200, 20, 40]]), 3, 8],
  ]) {
    const image = await encodeLossless(d, 21, 9);
    assert.deepEqual([image.channels, image.bits], [channels, bits], name);
    const raw = inflateSync(image.data);
    if (bits === 1) {
      assert.equal(raw.length, 3 * 9);
      assert.equal(raw[2 * 3], 0b11000000);
    } else {
      // undo the PNG "up" filter and compare every pixel
      const row = 21 * channels;
      const out = new Uint8Array(row * 9);
      for (let y = 0; y < 9; y++) {
        assert.equal(raw[y * (row + 1)], 2);
        for (let x = 0; x < row; x++) out[y * row + x] = (raw[y * (row + 1) + 1 + x] + (y ? out[(y - 1) * row + x] : 0)) & 255;
      }
      for (let p = 0; p < 21 * 9; p++) for (let c = 0; c < channels; c++) assert.equal(out[p * channels + c], d[p * 4 + c], name);
    }
    const doc = await PDFDocument.create();
    drawEncoded(doc, doc.addPage([100, 100]), image, { x: 0, y: 0, w: 100, h: 50 });
    assert.equal((await PDFDocument.load(await doc.save())).getPageCount(), 1);
  }
});

const inside = (a, b) => a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;
const apart = (a, b) => a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;

test("every layout stays on the sheet, whatever the alignment, notes box and numbers", () => {
  for (const choice of LAYOUT_CHOICES) {
    for (const sample2 of [{ w: 960, h: 540 }, { w: 595, h: 842 }]) {
      for (const alignH of ["left", "center", "right"]) {
        for (const alignV of ["top", "center", "bottom"]) {
          for (const notes of ["off", "sharp"]) {
            for (const marginMm of [0, 7, 30]) {
              const l = { ...chooseLayout(DEFAULT_LAYOUT, choice), alignH, alignV, notes, marginMm, pageNumber: "of", paper: "a4" };
              const plan = planSheet(l, sample2);
              const sheet = { x: 0, y: 0, w: plan.width, h: plan.height };
              const where = `${choice.id} ${alignH} ${alignV} ${notes} ${marginMm}`;
              assert.equal(plan.cells.length, l.rows * l.cols);
              const slides = plan.cells.map((c) => placeSlide(l, c, sample2));
              for (const [i, c] of slides.entries()) {
                assert.ok(c.w > 10 && c.h > 10 && inside(c, sheet), where);
                for (const o of slides.slice(i + 1)) assert.ok(apart(c, o), where);
                if (plan.notes) assert.ok(apart(c, plan.notes), where);
              }
              assert.equal(Boolean(plan.notes), notes !== "off", where);
              if (plan.notes) assert.ok(inside(plan.notes, plan.content) && plan.notes.w > 40 && plan.notes.h > 40, where);
            }
          }
        }
      }
    }
  }
});

test("three slides with notes: portrait sheet, slides left, a useful writing column on the right", () => {
  const l = chooseLayout(DEFAULT_LAYOUT, LAYOUT_CHOICES.find((c) => c.id === "3-notes"));
  assert.ok(isChoice(l, LAYOUT_CHOICES.find((c) => c.id === "3-notes")));
  const plan = planSheet(l, { w: 960, h: 540 });
  assert.ok(plan.height > plan.width);
  assert.ok(plan.notes.x > plan.cells[0].x && plan.notes.w > mm(55) && plan.notes.h > mm(250));
  const other = planSheet({ ...l, alignH: "right" }, { w: 960, h: 540 });
  assert.ok(other.notes.x < other.cells[0].x);
});

test("two landscape slides stack on a portrait sheet, and alignment moves them", () => {
  const l = chooseLayout(DEFAULT_LAYOUT, LAYOUT_CHOICES.find((c) => c.id === "2-stack"));
  const sample2 = { w: 960, h: 540 };
  const plan = planSheet(l, sample2);
  assert.ok(plan.height > plan.width);
  assert.ok(plan.cells[0].y > plan.cells[1].y);
  const top = planSheet({ ...l, alignV: "top" }, sample2).cells;
  const bottom = planSheet({ ...l, alignV: "bottom" }, sample2).cells;
  assert.ok(top[1].y > bottom[1].y);
});

test("numbers, borders and paper patterns are produced as asked", () => {
  const l = { ...chooseLayout(DEFAULT_LAYOUT, LAYOUT_CHOICES.find((c) => c.id === "3-notes")), slideNumber: "word", pageNumber: "of", pageStart: 5, paperStyle: "dots", notesTitle: "Summary" };
  const plan = planSheet(l, { w: 960, h: 540 });
  const under = underMarks(l, plan);
  assert.ok(under.some((m) => m.kind === "dot") && under.some((m) => m.text === "Summary"));
  const placed = plan.cells.map((c) => placeSlide(l, c, { w: 960, h: 540 }));
  const over = overMarks(l, plan, placed, { firstSlide: 4, slides: 9, sheet: 1, sheets: 3 });
  assert.deepEqual(over.filter((m) => m.kind === "text").map((m) => m.text), ["Slide 4", "Slide 5", "Slide 6", "6 / 7"]);
  assert.equal(over.filter((m) => m.kind === "rect" && m.radius === 0).length, 3);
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
    {
      filters: NEUTRAL,
      layout: { ...DEFAULT_LAYOUT, rows: 2, cols: 2, paper: "a4", separation: "rounded", notes: "rounded", paperStyle: "squared", slideNumber: "of", pageNumber: "plain" },
    }
  );
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
});
