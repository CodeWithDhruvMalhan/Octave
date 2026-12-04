# Exam Studio browser check

Runs the real upload screen and import code in Chromium on a two page test paper, with the AI replaced by a
fixed answer, then draws every imported question. No API key, database or Next.js server is needed.

    node tools/exam-harness/run.mjs [output-folder]

Needs `react`, `react-dom`, `esbuild` and `playwright`, installed in this project or globally. It writes
screenshots and prints a pass or fail line for each check. It does not test how well a real AI model reads a page.
