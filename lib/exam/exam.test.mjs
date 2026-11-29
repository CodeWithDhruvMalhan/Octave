import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPool, filterPool, pickQuestions } from "./custom.ts";
import { buildQuestions, inkBox } from "./import.ts";
import { applyAnswer, parseNumericKey, parseTypedKey, usesNumberLabels } from "./keys.ts";
import { grade, summarize } from "./score.ts";
import { newAttempt, openQuestion, phase, resume, setValue, spend, startWriting, submit, timeLeft, toggleMark } from "./session.ts";
import { PRESETS } from "./types.ts";
import { applyAi, needsAi, numberingIssues } from "./ai/merge.ts";
import { parseAiPage } from "./ai/parse.ts";
import { assemblePaper, bandAt, buildRegions, sortMarkers } from "./detect/paper.ts";

const marking = { correct: 4, wrong: 1, numericWrong: 0, partial: false };
const q = (patch = {}) => ({ id: "a", num: 1, section: "", type: "single", options: 4, answer: ["B"], image: new Blob(), width: 1, height: 1, ...patch });

test("single answers: right, wrong, skipped, unknown and bonus", () => {
  assert.equal(grade(q(), ["B"], marking).marks, 4);
  assert.equal(grade(q(), ["A"], marking).marks, -1);
  assert.deepEqual(grade(q(), [], marking), { outcome: "skipped", marks: 0, max: 4 });
  assert.deepEqual(grade(q({ answer: [] }), ["A"], marking), { outcome: "ungraded", marks: 0, max: 0 });
  assert.equal(grade(q({ answer: ["*"] }), [], marking).marks, 4);
  assert.equal(grade(q({ answer: ["B", "C"] }), ["C"], marking).outcome, "correct");
  assert.equal(grade(void 0, ["C"], marking).outcome, "ungraded");
});

test("multiple answers, with and without part marks", () => {
  const m = q({ type: "multiple", answer: ["A", "C", "D"] });
  assert.equal(grade(m, ["A", "C", "D"], marking).marks, 4);
  assert.equal(grade(m, ["A", "C"], marking).marks, -1);
  assert.deepEqual(grade(m, ["A", "C"], { ...marking, partial: true }), { outcome: "partial", marks: 2, max: 4 });
  assert.equal(grade(m, ["A", "B"], { ...marking, partial: true }).outcome, "wrong");
});

test("number answers accept equal values, alternatives and ranges", () => {
  const n = q({ type: "numeric", answer: ["2.5", "10..12"] });
  for (const v of ["2.50", "10", "11.3", "12"]) assert.equal(grade(n, [v], marking).outcome, "correct", v);
  for (const v of ["2.4", "12.1", "-2.5"]) assert.deepEqual(grade(n, [v], marking), { outcome: "wrong", marks: 0, max: 4 }, v);
  assert.deepEqual(parseNumericKey("2 to 3, -1.5"), ["2..3", "-1.5"]);
  assert.deepEqual(parseNumericKey("abc"), []);
});

test("typed and scanned answers", () => {
  assert.deepEqual([...parseTypedKey("1-B 2) AC, 3: 12.5\nQ4 (d) 5 = -3 6. bonus")], [
    [1, ["B"]],
    [2, ["AC"]],
    [3, ["12.5"]],
    [4, ["d"]],
    [5, ["-3"]],
    [6, ["bonus"]]
  ]);
  assert.deepEqual([...parseTypedKey("BDAC", 11).values()], [["B"], ["D"], ["A"], ["C"]]);
  assert.deepEqual([...parseTypedKey("B AC D").values()], [["B"], ["AC"], ["D"]]);
  assert.deepEqual(applyAnswer(q({ answer: [] }), ["AC"], false).type, "multiple");
  assert.deepEqual(applyAnswer(q(), ["3"], true).answer, ["C"]);
  assert.equal(applyAnswer(q(), ["3"], false).type, "numeric");
  assert.equal(applyAnswer(q(), ["24"], true).type, "numeric");
  assert.deepEqual(applyAnswer(q({ type: "numeric" }), ["3"], true).answer, ["3"]);
  assert.deepEqual(applyAnswer(q(), ["bonus"], false).answer, ["*"]);
  assert.ok(usesNumberLabels([["1"], ["3"], ["4"], ["2"], ["25"]]));
  assert.ok(!usesNumberLabels([["A"], ["C"], ["4"], ["2"], ["1"]]));
});

const config = { minutes: 10, readingMinutes: 15, marking };
const refs = ["a", "b", "c"].map((qid) => ({ paperId: "p", qid }));
const MIN = 6e4;

test("reading time locks answers, can be ended early, and the clock follows", () => {
  let a = newAttempt({ id: "x", title: "t", kind: "paper", refs, config }, 0);
  assert.equal(phase(a, 1), "reading");
  assert.equal(timeLeft(a, MIN), 14 * MIN);
  a = openQuestion(a, 2, MIN);
  assert.equal(setValue(a, ["A"], MIN).responses[2].value.length, 0);
  assert.equal(a.responses[2].visited, false);
  a = startWriting(a, 2 * MIN);
  assert.equal(phase(a, 2 * MIN), "writing");
  assert.equal(a.endsAt, 12 * MIN);
  a = setValue(a, ["A"], 3 * MIN);
  assert.deepEqual(a.responses[2], { value: ["A"], marked: false, visited: true, ms: MIN });
});

test("without reading time the exam starts at once and submits at the end", () => {
  let a = newAttempt({ id: "x", title: "t", kind: "paper", refs, config: { ...config, readingMinutes: 0 } }, 0);
  assert.equal(phase(a, 0), "writing");
  assert.ok(a.responses[0].visited);
  a = openQuestion(a, 1, 2 * MIN);
  a = toggleMark(a, 2 * MIN);
  assert.equal(phase(a, 10 * MIN), "over");
  assert.equal(setValue(a, ["A"], 11 * MIN), a);
  a = submit(a, 99 * MIN);
  assert.equal(a.submittedAt, 10 * MIN);
  assert.deepEqual(a.responses.map((r) => r.ms), [2 * MIN, 8 * MIN, 0]);
  assert.equal(submit(a, 100 * MIN), a);
});

test("time away from the screen can be left out, and reading time is never counted", () => {
  let a = newAttempt({ id: "x", title: "t", kind: "paper", refs, config }, 0);
  a = spend(a, 16 * MIN);
  assert.equal(a.responses[0].ms, MIN);
  a = spend(resume(a, 20 * MIN), 21 * MIN);
  assert.equal(a.responses[0].ms, 2 * MIN);
});
function paper() {
  return {
    id: "p",
    name: "P",
    created: 0,
    updated: 0,
    status: "ready",
    labels: "letters",
    config: PRESETS[0].config,
    questions: [q({ id: "a", section: "Physics" }), q({ id: "b", num: 2, section: "Physics" }), q({ id: "c", num: 3, section: "Maths", answer: [] })]
  };
}
function finished() {
  let a = newAttempt({ id: "x", title: "t", kind: "paper", refs, config: { ...config, readingMinutes: 0 } }, 0);
  a = setValue(a, ["B"], 1);
  a = setValue(openQuestion(a, 1, 2), ["A"], 3);
  return { ...submit(a, 4), notes: { 1: { tag: "calculation" } } };
}

test("results add up by section and change when the key is corrected", () => {
  const p = paper();
  const s = summarize(finished(), p.questions);
  assert.deepEqual([s.score, s.max, s.correct, s.wrong, s.ungraded, s.accuracy, s.attempted], [3, 8, 1, 1, 1, 50, 2]);
  assert.deepEqual(s.sections.map((x) => [x.name, x.score, x.max]), [["Physics", 3, 8], ["Maths", 0, 0]]);
  p.questions[1] = { ...p.questions[1], answer: ["A"] };
  assert.equal(summarize(finished(), p.questions).score, 8);
});

test("custom tests can pick mistakes, skipped and new questions", () => {
  const other = { ...paper(), id: "o", questions: [q({ id: "z" })] };
  const pool = buildPool([paper(), other, { ...other, id: "draft", status: "answers" }], [finished()]);
  assert.deepEqual(pool.map((i) => i.last), ["correct", "wrong", "skipped", "new"]);
  const find = (patch) => filterPool(pool, { papers: [], sections: [], which: "all", tag: "", ...patch }).map((i) => i.qid);
  assert.deepEqual(find({ which: "wrong" }), ["b"]);
  assert.deepEqual(find({ which: "new" }), ["z"]);
  assert.deepEqual(find({ tag: "calculation" }), ["b"]);
  assert.deepEqual(find({ papers: ["p"], sections: ["Maths"] }), ["c"]);
  assert.deepEqual(pickQuestions([1, 2, 3], 2, false), [1, 2]);
  assert.deepEqual(pickQuestions([1, 2, 3], 9, true, () => 0).sort(), [1, 2, 3]);
});
const page = { w: 1e3, h: 1400, splits: [500], top: 100, bottom: 1300, role: "questions" };
const mark = (id, p, column, y, num, type = "question") => ({ id, page: p, column, y, num, type });

test("a question continues into the next column and page, and stops at an end line", () => {
  const pages = [page, { ...page, role: "key" }, page];
  const regions = buildRegions(pages, [mark("1", 0, 0, 200, 1), mark("2", 0, 1, 900, 2), mark("3", 2, 0, 400, 3), mark("s", 2, 0, 800, 0, "stop")]);
  assert.deepEqual(regions[0].segments.map((s) => [s.page, s.x, s.y, s.h]), [[0, 0, 200, 1100], [0, 500, 100, 800]]);
  assert.deepEqual(regions[1].segments.map((s) => [s.page, s.x, s.y, s.h]), [[0, 500, 900, 400], [2, 0, 100, 300]]);
  assert.deepEqual(regions[2].segments.map((s) => [s.y, s.h]), [[400, 400]]);
});

test("a full-width banner starts a new band: its columns are read after the columns above it", () => {
  const banner = { ...page, breaks: [{ top: 700, bottom: 760 }] };
  assert.equal(bandAt(banner.breaks, 300), 0);
  assert.equal(bandAt(banner.breaks, 900), 1);
  // 3 and 4 sit above the banner (left and right column), 5 below it in the left column
  const markers = [mark("5", 0, 0, 800, 5), mark("4", 0, 1, 150, 4), mark("3", 0, 0, 150, 3)];
  assert.deepEqual(sortMarkers(markers, [banner]).map((m) => m.num), [3, 4, 5]);
  const regions = buildRegions([banner], markers);
  // question 3 runs on to the top of the right column above the banner; question 4 ends at the banner and
  // resumes below it, where the banner itself (700-760) is left out
  assert.deepEqual(regions[0].segments.map((s) => [s.x, s.y, s.h]), [[0, 150, 550], [500, 100, 50]]);
  assert.deepEqual(regions[1].segments.map((s) => [s.x, s.y, s.h]), [[500, 150, 550], [0, 760, 40]]);
  assert.deepEqual(regions[2].segments.map((s) => [s.x, s.y, s.h]), [[0, 800, 500]]);
});

test("numbered instruction lists before the first question are left out, wherever they are", () => {
  const analysis = (nums) => ({
    w: 1e3, h: 1400, textHeight: 14, columns: [{ x0: 0, x1: 1e3 }], top: 50, bottom: 1350, rows: [], breaks: [], key: [], keyStart: null,
    candidates: nums.map((num, i) => ({ num, sure: 0.9, column: 0, y: 100 + i * 150, indent: 0 })),
  });
  const detection = assemblePaper([analysis([1, 2, 3]), analysis([1, 2, 3, 4, 5, 6, 7]), analysis([1, 2, 3, 4, 5, 6, 7, 8]), analysis([9, 10, 11, 12, 13])]);
  assert.deepEqual(detection.pages.map((p) => p.role), ["skip", "skip", "questions", "questions"]);
  assert.deepEqual(detection.markers.map((m) => m.num), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
});

test("question pictures are trimmed to the ink", () => {
  const data = new Uint8ClampedArray(100 * 60 * 4).fill(255);
  for (let y = 20; y < 30; y++) for (let x = 30; x < 70; x++) data.set([0, 0, 0, 255], (y * 100 + x) * 4);
  assert.deepEqual(inkBox(data, 100, 60), { x: 20, y: 10, w: 60, h: 30 });
  assert.equal(inkBox(new Uint8ClampedArray(400).fill(255), 10, 10), null);
});

test("rebuilding questions keeps edited answers and fills new ones from the key", () => {
  const crop = { image: new Blob(), width: 5, height: 5 };
  const markers = [mark("a", 0, 0, 1, 1), mark("n", 0, 0, 2, 2), mark("r", 0, 0, 3, 1)];
  const before = { ...paper(), questions: [q({ id: "a", answer: ["D"] })] };
  const key = /* @__PURE__ */ new Map([[1, { num: 1, answer: ["B"], sure: true }], [2, { num: 2, answer: ["C"], sure: false }]]);
  const built = buildQuestions(before, markers, key, new Map(markers.map((m) => [m.id, crop])));
  assert.deepEqual(built.questions.map((x) => [x.num, x.answer.join(""), !!x.unsure]), [[1, "D", false], [2, "C", true], [1, "", false]]);
});

test("AI page replies are parsed strictly", () => {
  const page = parseAiPage(JSON.stringify({
    role: "questions",
    questions: [{ num: 41, box_2d: [200, 520, 215, 545] }, { num: 41, box_2d: [1, 1, 1, 1] }, { num: "x", box_2d: [1, 2, 3, 4] }, { num: 42, box_2d: [] }],
    key: [{ num: 5, answer: "(A, C, D)" }, { num: 8, answer: "2.50" }, { num: 9, answer: 7 }],
  }));
  assert.deepEqual(page.questions, [{ num: 41, x: 532.5, y: 200 }]);
  assert.deepEqual(page.key, [{ num: 5, answer: "ACD" }, { num: 8, answer: "2.50" }]);
  assert.equal(parseAiPage("not json"), null);
  assert.equal(parseAiPage(JSON.stringify({ role: "menu", questions: [], key: [] })), null);
});

test("the AI is only used when numbering or the key looks wrong", () => {
  const pages = [{ ...page }];
  const m = (nums) => nums.map((n, i) => mark("m" + n + i, 0, 0, 100 + i * 50, n));
  const det = (nums, patch = {}) => ({ pages, markers: m(nums), key: new Map(), guessed: false, ...patch });
  assert.equal(needsAi(det([1, 2, 3, 4])), false);
  assert.equal(needsAi(det([1, 2, 4, 5])), true);
  assert.equal(needsAi(det([1, 2, 3, 1, 2, 3])), false);
  assert.equal(needsAi(det([1, 2, 3, 4], { guessed: true })), true);
  assert.equal(needsAi(det([1, 2, 3, 4], { key: new Map([[1, { num: 1, answer: ["A"], sure: true }]]) })), true);
  assert.equal(numberingIssues(m([1, 2])), 100);
});

test("AI results give pages roles and question starts, and fill in missing answers", () => {
  const layout = { ...page, role: "questions" };
  const local = { pages: [layout, layout, layout], markers: [mark("a", 0, 0, 100, 1), mark("b", 0, 0, 300, 2), mark("c", 0, 0, 500, 3), mark("d", 0, 0, 700, 4)], key: new Map([[1, { num: 1, answer: ["B"], sure: true }]]), guessed: false };
  const ai = [
    { role: "instructions", questions: [], key: [] },
    { role: "questions", questions: [{ num: 1, x: 100, y: 100 }, { num: 2, x: 120, y: 400 }, { num: 3, x: 800, y: 100 }], key: [] },
    { role: "answer_key", questions: [], key: [{ num: 1, answer: "C" }, { num: 2, answer: "AD" }] },
  ];
  const out = applyAi(local, ai);
  assert.deepEqual(out.pages.map((p) => p.role), ["skip", "questions", "key"]);
  assert.deepEqual(out.markers.map((x) => [x.page, x.column, x.num]), [[1, 0, 1], [1, 0, 2], [1, 1, 3]]);
  // the answer read locally with confidence is kept; the AI adds question 2
  assert.deepEqual([...out.key.values()].map((e) => [e.num, e.answer.join("")]), [[1, "B"], [2, "AD"]]);
  // when the AI numbering is worse than the local one, the local questions stay
  const worse = applyAi(local, [{ role: "questions", questions: [{ num: 1, x: 1, y: 1 }, { num: 9, x: 1, y: 500 }, { num: 4, x: 1, y: 900 }], key: [] }, ai[0], ai[0]]);
  assert.deepEqual(worse.markers.map((x) => x.num), [1, 2, 3, 4]);
});
