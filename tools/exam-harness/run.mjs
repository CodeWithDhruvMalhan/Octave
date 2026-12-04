import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.resolve(process.argv[2] ?? path.join(tmpdir(), 'exam-harness'));
mkdirSync(out, { recursive: true });
const globalModules = execSync('npm root -g').toString().trim();
const modules = [path.join(root, 'node_modules'), globalModules, '/opt/npm-tools/node_modules'];
const require = createRequire(import.meta.url);
const load = (name) => require(require.resolve(name, { paths: modules }));
const esbuild = load('esbuild');
const { chromium } = load('playwright');

/* ---- bundle ---- */
const stubs = {
  'next/link': `export default function Link({ href, children, ...rest }) { return <a href={String(href)} {...rest}>{children}</a>; }`,
  'next/navigation': `export const useRouter = () => ({ push: (u) => window.navigate(u), replace: (u) => window.navigate(u) });`,
};
const common = { bundle: true, format: 'esm', write: false, jsx: 'automatic', nodePaths: modules, tsconfig: path.join(root, 'tsconfig.json'), define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error' };
const app = await esbuild.build({
  ...common,
  entryPoints: [path.join(here, 'entry.tsx')],
  external: ['pdfjs-dist/*'],
  plugins: [{
    name: 'stubs',
    setup(b) {
      b.onResolve({ filter: /^next\/(link|navigation)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'jsx', resolveDir: here }));
    },
  }],
});
const worker = await esbuild.build({ ...common, format: 'iife', entryPoints: [path.join(root, 'lib/exam/detect/worker.ts')] });
const files = {
  '/app.js': app.outputFiles[0].text.replaceAll('"./worker.ts"', '"./worker.js"'),
  '/worker.js': worker.outputFiles[0].text,
  '/exam.css': readFileSync(path.join(root, 'app/exam-studio/exam.css'), 'utf8'),
  '/': '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/exam.css"><body style="font-family:sans-serif;margin:0;background:#fff"><div id="root"></div><script type="module" src="/app.js"></script>',
};

/* ---- test paper ---- */
const browser = await chromium.launch();
const integral = '<math display="inline" displaystyle="true"><mrow><msubsup><mo largeop="true">∫</mo><mn>0</mn><mi>π</mi></msubsup><mfrac><mrow><mi>x</mi><mi>sin</mi><mi>x</mi></mrow><mrow><mn>1</mn><mo>+</mo><msup><mi>cos</mi><mn>2</mn></msup><mi>x</mi></mrow></mfrac><mi>d</mi><mi>x</mi></mrow></math>';
const circuit = '<svg id="fig" width="560" height="220" style="display:block;margin:10px 0 10px 120px" fill="none" stroke="#000" stroke-width="4"><path d="M20 110H120l20-30 30 60 30-60 30 60 20-30H420M420 110h60v90H20V110"/><text x="170" y="55" font-size="34" fill="#000" stroke="none">R = 6 Ω</text></svg>';
const opts = (list) => `<div class="o">${list.map((o, i) => `<span>(${'ABCD'[i]}) ${o}</span>`).join('')}</div>`;
const q = (n, body) => `<div class="q"><span class="n" id="n${n}">${n}.</span><div>${body}</div></div>`;
const sheet = (body) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:90px 100px;font:34px/1.5 serif;width:1300px}.q{display:flex;gap:20px;margin-bottom:56px;align-items:baseline}.n{font-weight:bold;min-width:50px}.o{display:grid;grid-template-columns:1fr 1fr;gap:8px 60px;margin-top:10px;width:900px}h2{text-align:center;margin:0 0 50px}</style>${body}`;
const sheets = [
  { height: 2120, html: sheet(`<h2>MATHEMATICS</h2>${q(1, `The value of ${integral} is${opts(['π²/4', 'π²/2', 'π/4', 'π'])}`)}${q(2, `In the circuit shown, a cell of 12 V is connected. Find the current in amperes.${circuit}`)}${q(3, `Which of the following are prime? One or more options may be correct.${opts(['2', '9', '11', '15'])}`)}${q(4, `A particle moves with velocity v = 3t². Which statement about its motion is correct?<div class="o"><span>(A) It starts from rest</span><span>(B) Its speed is constant</span></div>`)}`) },
  { height: 2118, html: sheet(`<div class="o" style="margin:0 0 56px 70px"><span>(C) It never accelerates</span><span>(D) It moves backwards</span></div>${q(5, `The set of real numbers is uncountable.<div class="o"><span>(A) True</span><span>(B) False</span></div>`)}${q(6, `Find the value of the line integral ∮ dθ over the unit circle, divided by π.`)}`) },
];
const boxes = [];
const pngs = [];
for (const [i, s] of sheets.entries()) {
  const page = await browser.newPage({ viewport: { width: 1500, height: s.height } });
  await page.setContent(s.html);
  boxes.push(await page.evaluate((h) => Object.fromEntries([...document.querySelectorAll('[id]')].map((e) => {
    const r = e.getBoundingClientRect();
    return [e.id, [r.top / h, r.left / 1500, r.bottom / h, r.right / 1500].map((v) => Math.round(v * 1000))];
  })), s.height));
  const file = path.join(out, `page-${i + 1}.png`);
  await page.screenshot({ path: file });
  pngs.push(file);
  await page.close();
}

/* ---- what the AI "says": page 1 has single backslashes, as models often write them ---- */
const item = (page, num, extra) => ({ num, box_2d: boxes[page][`n${num}`], section: 'Maths', figures: [], complete: true, choices: [], ...extra });
const answers = [
  JSON.stringify({
    role: 'questions',
    key: [],
    questions: [
      item(0, 1, { type: 'single', options: 4, text: 'The value of @@ is', choices: ['$@f{\\pi^2}{4}$', '$\\frac{\\pi^2}{2}$', '$\\frac{\\pi}{4}$', '$\\pi$'] }),
      // the box is drawn a little too small on purpose, to check that the diagram is not sliced
      item(0, 2, { type: 'numeric', text: 'In the circuit shown, a cell of 12 V is connected. Find the current in amperes.', figures: [{ box_2d: boxes[0].fig.map((v, k) => v + (k < 2 ? 8 : -8)) }] }),
      item(0, 3, { type: 'single', options: 4, text: 'Which of the following are prime? One or more options may be correct.', choices: ['2', '9', '11', '15'] }),
      item(0, 4, { type: 'single', options: 4, complete: false, text: 'A particle moves with velocity $v = 3t^2$. Which statement about its motion is correct?', choices: ['It starts from rest', 'Its speed is constant'] }),
    ],
  })
    .replace('@@', () => String.raw`$\int_0^{\pi} \frac{x \sin x}{1+\cos^2 x}\,dx$`)
    .replace('@f', () => String.raw`\frac`),
  JSON.stringify({
    role: 'questions',
    key: [],
    continued: { text: '', choices: ['It never accelerates', 'It moves backwards'], figures: [] },
    questions: [
      item(1, 5, { type: 'single', options: 2, text: 'The set $\\mathbb{R}$ of real numbers is uncountable.', choices: ['True', 'False'] }),
      item(1, 6, { type: 'single', text: 'Find $\\frac{1}{\\pi}\\oint d\\theta$ over the unit circle.' }),
    ],
  }),
];
/* ---- run ---- */
const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'generativelanguage.googleapis.com') {
    const image = Buffer.from(route.request().postDataJSON().contents[0].parts[1].inlineData.data, 'base64');
    // pages are shrunk to a long side of 1600 before sending, so the shorter test page is a pixel narrower
    const width = image.readUInt16BE(image.indexOf(Buffer.from([0xff, 0xc0])) + 7);
    const text = answers[width === Math.round((1500 * 1600) / 2120) ? 0 : 1];
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text }] } }] }, headers: { 'access-control-allow-origin': '*' } });
  }
  const body = files[url.pathname];
  if (body === undefined) return route.fulfill({ status: 404, body: '' });
  const type = url.pathname.endsWith('.js') ? 'text/javascript' : url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
  return route.fulfill({ body, contentType: `${type}; charset=utf-8` });
});
await page.addInitScript(() => localStorage.setItem('octave-exam-ai', JSON.stringify({ provider: 'gemini', key: 'test-key-not-real' })));
await page.goto('http://harness.test/');
await page.locator('input[type=file]').first().setInputFiles(pngs);
await page.getByRole('button', { name: 'Read question paper' }).click();
await page.waitForFunction(() => window.result, null, { timeout: 60_000 }).catch(async (e) => {
  await page.screenshot({ path: path.join(out, 'failed.png') });
  console.log(errors);
  throw e;
});
const result = await page.evaluate(() => window.result);
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(out, 'questions.png'), fullPage: true });
await browser.close();
writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2));

const by = Object.fromEntries(result.questions.map((x) => [x.num, x]));
const checks = {
  'six questions imported': result.questions.length === 6,
  'skipped the edge checking step': result.pushed.includes('answers') && result.status === 'answers',
  'every question is text': result.questions.every((x) => x.text),
  'types: single, numeric, multiple, single, single, numeric': result.questions.map((x) => x.type).join() === 'single,numeric,multiple,single,single,numeric',
  'integral kept with both limits': by[1]?.text.includes(String.raw`\int_0^{\pi}`) && by[1]?.choices[0] === String.raw`$\frac{\pi^2}{4}$`,
  'only question 2 has a diagram': result.questions.map((x) => x.figures.length).join() === '0,1,0,0,0,0',
  'diagram not sliced by the small box': by[2]?.figures[0]?.[0] > 440 && by[2]?.figures[0]?.[1] > 180,
  'question split over two pages joined': by[4]?.choices.length === 4,
  'true or false kept with 2 options': by[5]?.options === 2,
  'no sign sliced at the top of any picture': result.questions.every((x) => x.topInk === 0),
  'no errors in the browser': errors.length === 0,
};
for (const [name, ok] of Object.entries(checks)) console.log(ok ? 'pass' : 'FAIL', name);
if (errors.length) console.log(errors);
console.log(`Screenshots and result.json are in ${out}`);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
