# StudyForge – Next.js app

StudyForge is a Next.js App Router application for student study tools, including PDF Studio and Exam Studio.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
npm test           # Node 22.6+ for built-in TypeScript stripping
```

Needs Node 20.9+ (Node 22+ recommended).

## Neon Postgres

The app uses Neon's pooled `DATABASE_URL` for server-side queries. Run `neon deploy`
to provision the Postgres service and populate `.env.local`. The connection check
at `/api/health/database` runs a live `SELECT 1` against the configured database.
After the Better Auth migration, the onboarding profile schema is in `db/student_profile.sql`.

## Structure

```
app/
  layout.tsx        fonts (next/font), metadata, no-flash theme script
  page.tsx          page composition
  globals.css       design tokens, light/dark themes, all styles
  pdf-studio/       PDF tools home page and one page per tool
  exam-studio/      Paper to CBT, Custom test, the test screen and results
components/
  Header.tsx        sticky nav, theme toggle, mobile drawer          (client)
  Hero.tsx          hero, layered parallax, interactive CBT preview   (client)
  ExamSelector.tsx  Class 11 / 12 / JEE / NEET picker                 (client)
  pdf/              browser UI for PDF Studio                         (client)
  exam/             browser UI for Exam Studio                        (client)
  Effects.tsx       scroll progress, reveal-on-scroll, card spotlight (client)
  Sections.tsx      all other sections                                (server)
  Footer.tsx, Icon.tsx
lib/content.ts      all copy and data in one place
lib/pdf/            colour filters (filters.ts), presets, page layout and drawing marks (layout.ts), PDF writing (export.ts)
lib/exam/           scanned paper reading, scoring, timing and on-device storage
```

## PDF Studio

Open `/pdf-studio`. It is open to everyone; to limit it to subscribers and trial users, call
`requireAccess()` in `app/pdf-studio/layout.tsx` as Exam Studio does.

- Clean notes works in three pages:
  1. `/pdf-studio/notes`: add, delete and order PDFs or photos. At least one is needed to continue.
  2. `/pdf-studio/notes/pages`: remove any pages you do not need.
  3. `/pdf-studio/notes/edit` (Enhance): one scrolling column of settings with a live before/after and
     printed-sheet preview. From top to bottom: six presets (Color, Grayscale, Black & White, Dark to white,
     Question paper, Scan or photo); switches for invert, clear background, grayscale and black & white
     (with ink weight); Preserve Diagrams & Question Boxes; Remove logo / watermark (drag a region, it is
     painted white on every page); paper style (blank, dot grid, squared, narrow or wide ruled); slide layout
     (Simple templates or Advanced rows x columns, orientation, paper); slide alignment; notes box; page
     margin; separation of slides; slide and page numbers; quality vs time (100 to 300 DPI).

  The files are held by `components/pdf/notes/NotesProvider.tsx` while moving between these pages.
  Refreshing the browser or leaving Clean notes clears them.
- Merge, split, organise (reorder, rotate, copy, delete), compress, crop, page numbers,
  PDF to JPG/PNG and JPG to PDF.

Files are processed in the browser and are not uploaded. Colour changes and the stronger compression
levels turn pages into pictures, so their text is no longer selectable. Cropping hides content but
does not erase it. Password-protected PDFs cannot be opened.

The tool list is in `lib/pdf/tools.ts`. To add a tool, create its component in
`components/pdf/tools`, add it to that list and map it in `components/pdf/ToolView.tsx`.

## AI help for hard-to-read papers (Exam Studio)

Exam Studio reads papers on the device first. When the question numbers or the answer key look wrong
(gaps in the numbering, or fewer answers than questions), the page pictures are sent one page at a time to
`/api/exam/ai-page`, which asks a Gemini vision model for each page's role, the start of every question and
any answer table. Clean papers never leave the device.

Set these in your hosting environment (and `.env.local` for development):

| Variable | Purpose | Default |
| --- | --- | --- |
| `GEMINI_API_KEY` | Google AI Studio key. Without it the AI step is skipped and the on-device result is used. | none |
| `GEMINI_MODEL` | Model name, so it can be changed without code. Use a Flash class model. | `gemini-2.5-flash` |
| `EXAM_AI_PAGES_PER_MINUTE` | Pages one user may send per minute. | `90` |
| `EXAM_AI_PAGES_PER_DAY` | Pages one user may send per day. | `600` |

The route needs a signed-in user with an active trial or subscription. The per-user limits are counted by each
server instance, so on serverless hosting they are a guard against runaway use, not an exact quota; for a hard
quota keep a counter in Postgres. Busy replies (429 / 503) are retried by the browser with a delay.

## Exam Studio

Open `/exam-studio`. Like other paid tools it calls `requireAccess()`, so it needs a signed-in
student with a subscription or a running free trial. To open it to everyone, remove that call and
its import from `app/exam-studio/layout.tsx`.

- Paper to CBT: upload a scanned or photographed question paper (PDF or images), check where each
  question starts, confirm the answer key, then sit it as a timed test.
- The student sets the total time, the marking scheme and an optional question reading time before
  the test (including none).
- Results show the score, section and time breakdown, and each question beside the correct answer.
- Custom test builds a new test from saved papers, for example from questions answered wrongly.

Papers are read on the device and are not uploaded. Papers and results are stored in the browser
(IndexedDB), so they do not follow the account to another device. Automatic reading can be wrong,
especially on blurred or skewed scans, which is why the student checks questions and answers before
the test. If a paper has no readable answer key, the test can still be taken without a score.

## Editing

- **Copy**: almost all text lives in `lib/content.ts` (exams, problems, steps, FAQ, footer links) and `components/Sections.tsx`.
- **Brand name**: change `BRAND` in `lib/content.ts`, plus the title and description in `app/layout.tsx`.
- **Colours**: edit the tokens at the top of `app/globals.css` (`:root` for light, `:root[data-theme="dark"]` for dark).

## Before launch

- Sign-in and free-trial buttons lead to `/login`. Configure Google OAuth credentials to enable Google sign-in.
- Footer legal and company links are `#top` placeholders.

## What changed vs. the original

- Same content, sections, themes and demo tools, now as React components.
- New look: aurora-blob hero, gradient accents, stats strip, glass header, cursor-spotlight cards, step timeline, gradient final CTA.
- Pricing section is now a 3-step timeline (still no invented prices).
- Fixes: duplicated safe-area padding removed, theme resolves before first paint (no flash), drawer closes on Escape / backdrop and is not focusable while hidden, content stays visible with JS disabled, `prefers-reduced-motion` respected.
- Dropped the per-card scroll tilt from the old script. It fought with the reveal animation and was heavy on mobile.
