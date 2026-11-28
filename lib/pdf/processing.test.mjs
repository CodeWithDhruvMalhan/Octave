import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { degrees, PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import {
  addPageNumbers,
  createStudyNotes,
  cropPdf,
  mergePdfs,
  organizePdf,
  parsePageSelection,
  splitPdfEveryNPages,
} from "./processing.ts";

async function createPdf(pageSizes) {
  const document = await PDFDocument.create();
  pageSizes.forEach(([width, height]) => document.addPage([width, height]));
  const bytes = await document.save();
  return new File([new Uint8Array(bytes)], "sample.pdf", { type: "application/pdf" });
}

describe("PDF page selection", () => {
  it("parses, sorts, and deduplicates selected pages", () => {
    assert.deepEqual(parsePageSelection("3, 1-2, 2", 5), [0, 1, 2]);
  });

  it("rejects malformed or out-of-range selections", () => {
    assert.throws(() => parsePageSelection("2-1", 5), /outside/);
    assert.throws(() => parsePageSelection("1, six", 5), /not a valid/);
  });
});

describe("PDF structural operations", () => {
  it("merges documents without dropping pages", async () => {
    const first = await createPdf([[300, 400], [400, 500]]);
    const second = await createPdf([[500, 600]]);
    const merged = await mergePdfs([first, second]);
    const reopened = await PDFDocument.load(await merged.arrayBuffer());
    assert.equal(reopened.getPageCount(), 3);
  });

  it("reorders pages and preserves the requested count", async () => {
    const source = await createPdf([[300, 400], [400, 500], [500, 600]]);
    const organized = await organizePdf(source, [2, 0], { 2: 90 });
    const reopened = await PDFDocument.load(await organized.arrayBuffer());
    assert.equal(reopened.getPageCount(), 2);
    assert.equal(reopened.getPage(0).getWidth(), 500);
    assert.equal(reopened.getPage(0).getRotation().angle, 90);
  });

  it("adds user rotations without discarding existing page rotation", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([300, 400]);
    page.setRotation(degrees(90));
    const source = new File([new Uint8Array(await document.save())], "rotated.pdf", { type: "application/pdf" });
    const result = await organizePdf(source, [0], { 0: 90 });
    const reopened = await PDFDocument.load(await result.arrayBuffer());
    assert.equal(reopened.getPage(0).getRotation().angle, 180);
  });

  it("splits into N-page files and keeps the incomplete final group", async () => {
    const source = await createPdf([[300, 400], [300, 400], [300, 400], [300, 400], [300, 400]]);
    const archive = await splitPdfEveryNPages(source, 2);
    const zip = await JSZip.loadAsync(await archive.arrayBuffer());
    const entries = Object.values(zip.files).filter((entry) => !entry.dir);
    const counts = await Promise.all(entries.map(async (entry) => {
      const bytes = await entry.async("uint8array");
      return (await PDFDocument.load(bytes)).getPageCount();
    }));
    assert.deepEqual(counts, [2, 2, 1]);
  });

  it("sets a visible crop box and rejects removal of nearly the entire page", async () => {
    const source = await createPdf([[600, 800]]);
    const cropped = await cropPdf(source, { top: 10, right: 10, bottom: 10, left: 10 });
    const reopened = await PDFDocument.load(await cropped.arrayBuffer());
    assert.ok(reopened.getPage(0).getCropBox().width < 600);
    await assert.rejects(
      cropPdf(source, { top: 200, right: 200, bottom: 200, left: 200 }),
      /too small/,
    );
  });

  it("crops only the requested pages and preserves the others", async () => {
    const source = await createPdf([[600, 800], [700, 900]]);
    const cropped = await cropPdf(source, { top: 10, right: 10, bottom: 10, left: 10 }, [0]);
    const reopened = await PDFDocument.load(await cropped.arrayBuffer());
    assert.ok(reopened.getPage(0).getCropBox().width < 600);
    assert.equal(reopened.getPage(1).getCropBox().width, 700);
  });

  it("adds page labels and produces a readable PDF", async () => {
    const source = await createPdf([[300, 400], [400, 500]]);
    const numbered = await addPageNumbers(source, {
      startAt: 4,
      position: "bottom-center",
      format: "fraction",
    });
    const reopened = await PDFDocument.load(await numbered.arrayBuffer());
    assert.equal(reopened.getPageCount(), 2);
    assert.deepEqual(reopened.getPage(0).getSize(), { width: 300, height: 400 });
  });

  it("rejects Roman numeral page numbering outside its supported range", async () => {
    const source = await createPdf([[300, 400]]);
    await assert.rejects(
      addPageNumbers(source, { startAt: 0, position: "bottom-center", format: "roman-lower" }),
      /from 1 to 3,999/,
    );
  });
});

describe("print-sheet output", () => {
  it("creates and validates the expected number of sheets", async () => {
    const source = await createPdf([[300, 400], [400, 500], [500, 600]]);
    const result = await createStudyNotes(
      [{ id: "source-1", file: source }],
      [0, 1, 2].map((pageIndex) => ({ sourceId: "source-1", pageIndex })),
      {
        slidesPerSheet: 2,
        paper: "A4",
        orientation: "portrait",
        notesArea: true,
        paperStyle: "ruled",
        preset: "original",
      },
    );
    const reopened = await PDFDocument.load(await result.arrayBuffer());
    assert.equal(reopened.getPageCount(), 2);
    assert.ok(Math.abs(reopened.getPage(0).getSize().width - 595.28) < 0.1);
  });
});
