import assert from "node:assert/strict";
import { test } from "node:test";
import { findKeyRuns, findSolutionAnswers, findSplit, optionLabels, optionSet, readStructure, typeFromWording } from "./structure.ts";

const W = 600;
const H = 800;
const H_LINE = 10;
const GAP = 14;

/** Lays text out like a printed paper. Each item is a string, or [text, column] for two column pages. */
function paginate(items, { columns = 1, header = "JEE Main 2024 | Shift 1", per = 46 } = {}) {
  const pages = [];
  let page = null;
  const y = [0, 0];
  const newPage = () => {
    page = { w: W, h: H, lines: [{ text: header, x: 40, y: 18, w: 200, h: H_LINE }] };
    pages.push(page);
    y[0] = y[1] = 60;
  };
  newPage();
  let col = 0;
  for (const item of items) {
    if (item === "<page>") {
      newPage();
      col = 0;
      continue;
    }
    const text = typeof item === "string" ? item : item[0];
    const wide = typeof item !== "string" && item[1] === "wide";
    if (wide) {
      const top = Math.max(y[0], y[1]);
      page.lines.push({ text, x: 40, y: top, w: 520, h: H_LINE });
      y[0] = y[1] = top + GAP + 6;
      continue;
    }
    if (y[col] > 60 + per * GAP * (columns === 2 ? 0.85 : 1)) {
      if (columns === 2 && col === 0) col = 1;
      else {
        newPage();
        col = 0;
      }
    }
    const x = columns === 2 ? (col === 0 ? 40 : 320) : 40;
    const w = columns === 2 ? 240 : 500;
    // indent the options so they look like options
    const indent = /^\(?[A-D1-4]\)/.test(text) ? 16 : /^\s{3}/.test(text) ? 24 : 0;
    page.lines.push({ text, x: x + indent, y: y[col], w: w - indent, h: H_LINE });
    y[col] += GAP;
  }
  pages.forEach((p, i) => p.lines.push({ text: String(i + 1), x: 295, y: 780, w: 10, h: H_LINE }));
  return pages;
}

const instructions = [
  "GENERAL INSTRUCTIONS",
  "1. Do not open the test booklet until you are asked to do so.",
  "2. Candidates must fill in the particulars on the OMR answer sheet carefully.",
  "3. Use only a blue or black ball point pen to darken the bubbles.",
  "4. Rough work is to be done on the space provided in the test booklet.",
  "5. Negative marking applies. See the marking scheme below.",
  "6. Mobile phones and electronic devices are not allowed in the hall.",
  "7. Candidates should not leave the hall before the invigilator permits.",
  "<page>",
];

const mcq = (n, ans = "options") => [
  `${n}. A body of mass ${n} kg is thrown with a speed of ${n} m/s. Find the height reached.`,
  "(A) 1 m   (B) 2 m",
  "(C) 3 m   (D) 4 m",
];

const numeric = (n) => [`${n}. The value of the integer x such that x squared equals ${n * n} is`];

function jeePaper({ withKey = true, columns = 1 } = {}) {
  const items = [...instructions, ["PHYSICS", "wide"], "SECTION-A", "This section contains 20 Multiple Choice Questions. Each question has four options (A), (B), (C) and (D). ONLY ONE option is correct."];
  for (let n = 1; n <= 20; n++) items.push(...mcq(n));
  items.push("SECTION-B", "This section contains 5 questions. The answer to each question is a numerical value. Enter the integer answer.");
  for (let n = 21; n <= 25; n++) items.push(...numeric(n));
  if (withKey) {
    items.push("<page>", "ANSWER KEY");
    const letters = "BCADBACDBBADCABDCABD";
    for (let r = 0; r < 5; r++) {
      const row = [];
      for (let k = 1; k <= 5; k++) {
        const n = r * 5 + k;
        row.push(`${n}. ${n <= 20 ? `(${letters[n - 1]})` : String(n - 18)}`);
      }
      items.push(row.join("   "));
    }
  }
  return paginate(items, { columns });
}

const questionsOf = (d) => d.markers.filter((m) => m.type === "question");

test("instruction lists are not questions, and instruction pages are left out", () => {
  const r = readStructure(jeePaper());
  assert.ok(r);
  const nums = questionsOf(r.detection).map((m) => m.num);
  assert.deepEqual(nums, Array.from({ length: 25 }, (_, i) => i + 1));
  assert.equal(r.detection.pages[0].role, "skip");
  assert.equal(r.confidence, "high");
});

test("multiple choice questions are single, and numerical ones are numeric, whatever the key says", () => {
  const r = readStructure(jeePaper({ withKey: false }));
  const qs = questionsOf(r.detection);
  assert.ok(qs.slice(0, 20).every((m) => m.meta.type === "single" && m.meta.options === 4 && m.meta.sure));
  assert.ok(qs.slice(20).every((m) => m.meta.type === "numeric" && m.meta.sure), "no options and a numerical section: numeric");
  assert.equal(qs[0].meta.section, "Physics Section A");
  assert.equal(qs[20].meta.section, "Physics Section B");
});

test("the answer key fills in answers and does not turn integer answers into options", () => {
  const r = readStructure(jeePaper());
  const qs = questionsOf(r.detection);
  assert.deepEqual(qs[0].meta.answer, ["B"]);
  assert.deepEqual(qs[19].meta.answer, ["D"]);
  assert.deepEqual(qs[20].meta.answer, ["3"]);
  assert.equal(qs[20].meta.type, "numeric");
  assert.equal(r.detection.pages.at(-1).role, "key");
  assert.equal(r.detection.key.size, 25);
});

test("a question with no options and no section wording is numeric but flagged for checking", () => {
  const items = [];
  for (let n = 1; n <= 6; n++) items.push(...mcq(n));
  items.push("7. A quantity of gas is heated slowly and then cooled again. How much work is done?");
  for (let n = 8; n <= 10; n++) items.push(...mcq(n));
  const r = readStructure(paginate(items));
  const q7 = questionsOf(r.detection).find((m) => m.num === 7);
  assert.equal(q7.meta.type, "numeric");
  assert.equal(q7.meta.sure, false);
});

test("one or more correct is read from the question or the section", () => {
  const items = ["SECTION-C", "This section has questions with ONE OR MORE correct options."];
  for (let n = 1; n <= 5; n++) items.push(...mcq(n));
  const r = readStructure(paginate(items));
  assert.ok(questionsOf(r.detection).every((m) => m.meta.type === "multiple"));
  const own = paginate([...mcq(1), "2. Which of the following are true? One or more options may be correct.", "(A) a", "(B) b", "(C) c", "(D) d", ...mcq(3), ...mcq(4)]);
  assert.equal(questionsOf(readStructure(own).detection).find((m) => m.num === 2).meta.type, "multiple");
});

test("list items inside a matching question are not questions", () => {
  const items = [];
  for (let n = 1; n <= 3; n++) items.push(...mcq(n));
  items.push("4. Match List-I with List-II.", "List-I", "   1. Alpha", "   2. Beta", "   3. Gamma", "(A) 1-P  (B) 2-Q", "(C) 3-R  (D) 4-S");
  for (let n = 5; n <= 9; n++) items.push(...mcq(n));
  const nums = questionsOf(readStructure(paginate(items)).detection).map((m) => m.num);
  assert.deepEqual(nums, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("a paragraph starts the question after it, not the one before", () => {
  const items = [];
  for (let n = 1; n <= 4; n++) items.push(...mcq(n));
  items.push("Paragraph for Questions 5 and 6", "A projectile is launched from the ground with speed u at an angle theta.");
  items.push(...mcq(5), ...mcq(6), ...mcq(7));
  const r = readStructure(paginate(items));
  const qs = questionsOf(r.detection);
  const q4 = qs.find((m) => m.num === 4);
  const q5 = qs.find((m) => m.num === 5);
  assert.ok(q5.y < q4.y + 4 * GAP + 1 && q5.y > q4.y, "question 5 starts at the paragraph, below the end of question 4");
});

test("two columns with a full width section banner", () => {
  const items = [["PART-I (PHYSICS)", "wide"]];
  for (let n = 1; n <= 16; n++) items.push(...mcq(n));
  const r = readStructure(paginate(items, { columns: 2 }));
  assert.ok(r);
  assert.equal(r.detection.pages[0].splits.length, 1);
  assert.deepEqual(
    questionsOf(r.detection).map((m) => m.num),
    Array.from({ length: 16 }, (_, i) => i + 1),
  );
});

test("numbering that restarts in a new subject keeps the right answers", () => {
  const items = [];
  for (const subject of ["PHYSICS", "CHEMISTRY"]) {
    items.push([`${subject}`, "wide"], "SECTION-A");
    for (let n = 1; n <= 5; n++) items.push(...mcq(n));
  }
  items.push("<page>", "ANSWER KEY", "PHYSICS", "1. (A)   2. (B)   3. (C)   4. (D)   5. (A)", "CHEMISTRY", "1. (D)   2. (C)   3. (B)   4. (A)   5. (B)");
  const r = readStructure(paginate(items));
  const qs = questionsOf(r.detection);
  assert.equal(qs.length, 10);
  assert.deepEqual(qs[0].meta.answer, ["A"]);
  assert.deepEqual(qs[5].meta.answer, ["D"], "chemistry question 1 takes the chemistry answer");
  assert.equal(qs[5].meta.section, "Chemistry Section A");
});

test("option labelled 1 to 4 are recognised, and a key of 1 to 4 stays options", () => {
  const items = [];
  for (let n = 1; n <= 8; n++) items.push(`${n}. Which of these is a vector quantity of the kind shown?`, "(1) Speed", "(2) Mass", "(3) Velocity", "(4) Energy");
  items.push("<page>", "ANSWER KEY", "1 3 2 4 1", "1. 3   2. 3   3. 1   4. 4   5. 2   6. 3   7. 3   8. 1");
  const r = readStructure(paginate(items));
  const qs = questionsOf(r.detection);
  assert.ok(qs.every((m) => m.meta.type === "single" && m.meta.labels === "numbers"));
  assert.deepEqual(qs[0].meta.answer, ["3"]);
});

test("a paper without text, or without numbered questions, is left to the other reader", () => {
  assert.equal(readStructure([{ w: W, h: H, lines: [] }]), null);
  assert.equal(readStructure(paginate(["Just some text with no questions in it at all. ".repeat(3), "More text. ".repeat(10)])), null);
});

test("a separate answer file supplies the key", () => {
  const questions = paginate([...mcq(1), ...mcq(2), ...mcq(3), ...mcq(4)]);
  const key = paginate(["ANSWER KEY", "1. (C)   2. (A)   3. (D)   4. (B)   5. (A)"]);
  const r = readStructure([...questions, ...key], { keyFromPage: questions.length });
  assert.deepEqual(
    questionsOf(r.detection).map((m) => m.meta.answer),
    [["C"], ["A"], ["D"], ["B"]],
  );
});

test("answers written under worked solutions are read", () => {
  const rows = ["1. A body of mass 2 kg", "Sol. Using F = ma", "Ans. (B)", "2. Find the work done", "Sol. W = Fd", "Ans. 12.5", "3. Which is correct", "Ans. (A, C)"].map((text) => ({ text }));
  const got = findSolutionAnswers(rows);
  assert.deepEqual(
    got.map((e) => [e.num, e.answer[0]]),
    [[1, "B"], [2, "12.5"], [3, "AC"]],
  );
});

test("key tables made of a row of numbers and a row of answers", () => {
  const rows = [
    { text: "Q. 1 2 3 4 5 6", y: 10 },
    { text: "Ans. B C A D 12 2.5", y: 24 },
  ];
  const [run] = findKeyRuns(rows);
  assert.deepEqual(
    run.entries.map((e) => e.answer[0]),
    ["B", "C", "A", "D", "12", "2.5"],
  );
});

test("option rows are never mistaken for an answer key", () => {
  const rows = ["(A) 1 (B) 2 (C) 3 (D) 4", "(A) 2 (B) 4 (C) 6 (D) 8", "(A) 1 (B) 2 (C) 3 (D) 4"].map((text, i) => ({ text, y: i * 14 }));
  assert.equal(findKeyRuns(rows).length, 0);
});

test("small helpers", () => {
  assert.deepEqual(optionLabels(["(A) x (b) y", "C. text"]), ["A", "B", "C"]);
  assert.deepEqual(optionSet(["A", "B", "C", "D"]), { count: 4, kind: "letters" });
  assert.deepEqual(optionSet(["1", "2", "3", "4", "5"]), { count: 5, kind: "numbers" });
  assert.equal(optionSet(["A", "B"]), null);
  assert.equal(typeFromWording("The answer to each question is a numerical value"), "numeric");
  assert.equal(typeFromWording("ONLY ONE option is correct"), "single");
  assert.equal(typeFromWording("one or more options may be correct"), "multiple");
  assert.equal(typeFromWording("Physics"), null);
  const lines = [];
  for (let i = 0; i < 12; i++) lines.push({ text: "left text here", x: 40, y: 60 + i * 14, w: 200, h: 10 }, { text: "right text here", x: 320, y: 60 + i * 14, w: 200, h: 10 });
  assert.ok(Math.abs(findSplit(lines, 600) - 280) < 30);
  assert.equal(findSplit(lines.filter((l) => l.x < 100), 600), null);
});

test("pieces of one line are joined, columns are not", async () => {
  const { groupItems } = await import("./pdf-text.ts");
  const out = groupItems([
    { text: "(A)", x: 40, y: 100, w: 18, h: 10 },
    { text: "12", x: 62, y: 100, w: 12, h: 10 },
    { text: "m", x: 76, y: 100, w: 8, h: 10 },
    { text: "(B)", x: 300, y: 100, w: 18, h: 10 },
    { text: "next line", x: 40, y: 114, w: 50, h: 10 },
  ]);
  assert.deepEqual(out.map((l) => l.text), ["(A) 12 m", "(B)", "next line"]);
});

test("the AI reading keeps question type, text and answer, and drops bad values", async () => {
  const { parseAiPage } = await import("../ai/parse.ts");
  const page = parseAiPage(
    JSON.stringify({
      role: "questions",
      key: [],
      questions: [
        { num: 3, box_2d: [100, 50, 120, 80], type: "numeric", text: "∫₀^π sin x dx", answer: "(2)" },
        { num: 4, box_2d: [300, 50, 320, 80], type: "bogus", options: 7, section: "Maths A" },
      ],
    }),
  );
  assert.equal(page.questions[0].type, "numeric");
  assert.equal(page.questions[0].text, "∫₀^π sin x dx");
  assert.equal(page.questions[0].answer, "2");
  assert.equal(page.questions[1].type, undefined);
  assert.equal(page.questions[1].options, undefined);
  assert.equal(page.questions[1].section, "Maths A");
});

test("maths written by the AI keeps integrals and shows anything unknown as its source", async () => {
  const { parseRich } = await import("../maths.ts");
  const r = parseRich("Find $\\int_0^{\\pi} \\frac{x \\sin x}{1+\\cos^2 x}\\,dx$.");
  assert.equal(r.length, 3);
  const json = JSON.stringify(r[1]);
  for (const part of ["∫", "π", "msubsup", "mfrac"]) assert.ok(json.includes(part), part);
  assert.ok(parseRich("$\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}$ and $\\sqrt[3]{x}$, $\\lim_{x \\to 0} x$, cost \\$5"));
  const drawn = (t) => parseRich(t).every((p) => typeof p === "string" || "math" in p);
  for (const t of [
    String.raw`$\binom{n}{r}$, $x \in \mathbb{R}$, $\mathbf{\hat{i}}$`,
    String.raw`$A \xrightarrow{\Delta} B$, $\ce{2H2 + O2 -> 2H2O}$, $\ce{SO4^2-}$, $a \not= b$`,
    String.raw`$\oint \vec{B}\cdot d\vec{l}$, $\iint_S dA$, $\sum_{n=1}^{\infty} \frac{1}{n^2}$`,
  ]) assert.ok(drawn(t), t);
  for (const t of [String.raw`$\unknowncommand{x}$`, String.raw`\frac{1}{2} without dollar signs`, "$x^{2$"]) assert.deepEqual(parseRich(t), [{ source: t }]);
  assert.equal(parseRich(String.raw`Given $\unknown$ find $x$`).length, 4);
});

test("the AI text is used only when the whole question is there, with diagrams kept apart", async () => {
  const { parseAiPage } = await import("../ai/parse.ts");
  const { addAiContent } = await import("../ai/merge.ts");
  const q = (num, extra) => ({ num, box_2d: [100, 50, 120, 80], type: "single", text: "Find $x$", choices: ["1", "2", "3", "4"], figures: [], complete: true, ...extra });
  const page = parseAiPage(JSON.stringify({ role: "questions", key: [], questions: [q(1, { figures: [{ box_2d: [200, 100, 400, 500] }] }), q(2, { complete: false }), q(3, { choices: ["1"] }), q(4, { figures: [{ box_2d: [5] }] })] }));
  const marker = (num) => ({ id: `m${num}`, page: 0, column: 0, y: num * 100, type: "question", num, meta: { type: "numeric", options: 4, labels: "letters", section: "", sure: false } });
  const out = addAiContent({ pages: [], key: new Map(), guessed: false, markers: [1, 2, 3, 4].map(marker) }, [page]);
  const [a, b, c, d] = out.markers.map((m) => m.meta);
  assert.equal(a.type, "single");
  assert.equal(a.choices.length, 4);
  assert.deepEqual(a.figures, [{ page: 0, box: [200, 100, 400, 500] }]);
  for (const m of [b, c, d]) assert.equal(m.text, undefined);
});

test("a single backslash from the model does not destroy the maths", async () => {
  const { parseAiPage } = await import("../ai/parse.ts");
  const raw = String.raw`{"role":"questions","key":[],"questions":[{"num":1,"box_2d":[1,1,9,9],"text":"Find $\int \frac{\theta}{\beta} \times \rho$\nThen $\{x\}$ and $\\sqrt{2}$","choices":[],"complete":true}]}`;
  const { text } = parseAiPage(raw).questions[0];
  assert.equal(text, String.raw`Find $\int \frac{\theta}{\beta} \times \rho$` + "\n" + String.raw`Then $\{x\}$ and $\sqrt{2}$`);
});

test("the question type is chosen from the question itself", async () => {
  const { readContent } = await import("../ai/merge.ts");
  const of = (extra) => readContent({ num: 1, x: 0, y: 0, text: "Find x", choices: [], ...extra }, 0);
  assert.equal(of({ type: "single" }).type, "numeric");
  assert.equal(of({ type: "numeric", choices: ["1", "2", "3", "4"] }).type, "single");
  assert.equal(of({ text: "One or more options may be correct.", choices: ["a", "b", "c", "d"] }).type, "multiple");
  assert.equal(of({ choices: ["True", "False"] }).options, 2);
  assert.equal(of({ type: "single", options: 4 }), null);
});

test("a question running onto the next page is joined, and stays a picture if the rest is missing", async () => {
  const { joinPages } = await import("../ai/merge.ts");
  const first = { role: "questions", key: [], questions: [{ num: 7, x: 0, y: 900, text: "A ball is", choices: ["1", "2"], figures: [], partial: true }] };
  const second = { role: "questions", key: [], questions: [], continued: { text: "thrown up.", choices: ["3", "4"], figures: [[10, 10, 100, 100]] } };
  const [[q]] = joinPages([first, second]);
  assert.equal(q.text, "A ball is\nthrown up.");
  assert.equal(q.choices.length, 4);
  assert.deepEqual(q.more, [{ page: 1, box: [10, 10, 100, 100] }]);
  assert.equal(joinPages([first, null])[0][0].text, undefined);
});

test("cuts move into blank space and diagram boxes grow past sliced lines", async () => {
  const { growBox, snapToGap } = await import("../crop.ts");
  const rows = new Uint32Array(200);
  rows.fill(9, 40, 60); // previous line
  rows.fill(9, 80, 130); // a line whose integral sign starts above the question number
  const cut = snapToGap(rows, 92);
  assert.ok(cut > 60 && cut < 80, String(cut));
  const inGap = snapToGap(rows, 70);
  assert.ok(inGap > 60 && inGap <= 70, String(inGap));
  const [w, h] = [100, 100];
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let x = 20; x <= 70; x++) data.set([0, 0, 0], (50 * w + x) * 4);
  const box = growBox(data, w, h, { x: 30, y: 40, w: 30, h: 20 });
  assert.ok(box.x <= 20 && box.x + box.w > 70, JSON.stringify(box));
});
