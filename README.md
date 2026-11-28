# StudyForge – Next.js app

StudyForge is a Next.js App Router application with a browser-based PDF Studio.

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
  pdf-studio/       tool directory, dedicated tool pages, and notes workflow
components/
  Header.tsx        sticky nav, theme toggle, mobile drawer          (client)
  Hero.tsx          hero, layered parallax, interactive CBT preview   (client)
  ExamSelector.tsx  Class 11 / 12 / JEE / NEET picker                 (client)
  PdfStudio.tsx     PDF Studio launch link
  pdf/              browser UI for tool directory, utilities, and guided workflow
  Effects.tsx       scroll progress, reveal-on-scroll, card spotlight (client)
  Sections.tsx      all other sections                                (server)
  Footer.tsx, Icon.tsx
lib/content.ts      all copy and data in one place
lib/pdf/            shared PDF processing and output validation
```

## PDF Studio

Open `/pdf-studio` to search the PDF tools. Each tool card opens its own browser tab.
The guided notes workflow is at `/pdf-studio/notes`.

The current browser-side processing includes:

- Merge, extract, split-every-page, and split-every-N PDF operations.
- Lossless structural save and explicitly rasterized JPEG compression.
- Reorder, rotate, and remove pages.
- PDF-to-PNG/JPG/WebP ZIP export and JPG/PNG/WebP-to-A4-PDF conversion.
- Page numbering with six placements, Arabic/Roman formats, and prefix/suffix; per-edge crop-box
  margins with page-range selection and a live preview of the resulting page.
- Standard inversion, grayscale, and thresholded black-and-white transforms.
- A five-stage notes workflow with page thumbnails and selection, document/page ordering,
  A4/A5/Letter output, 1/2/4 slides per sheet, notes space, and PDF validation.

Files are handled in the browser; this feature does not send documents to the StudyForge
server. Structural operations preserve PDF page objects where supported. Raster operations
and enhancement presets explicitly warn that selectable text, vector graphics, and annotations
will not be preserved. The raster renderer rejects individual pages that would exceed its
40-megapixel canvas safety limit.

The following advanced requirements from the master prompt are not yet implemented:
content-aware dark-background cleanup, image/diagram protection regions, region cleanup,
lossless target-size compression, complete layout/numbering controls, and full
individual-image previews/downloads. These are intentionally not represented as working
controls yet.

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
- CBT preview palette now updates when you answer; PDF Studio has dedicated local-processing routes.
- Pricing section is now a 3-step timeline (still no invented prices).
- Fixes: duplicated safe-area padding removed, theme resolves before first paint (no flash), drawer closes on Escape / backdrop and is not focusable while hidden, content stays visible with JS disabled, `prefers-reduced-motion` respected.
- Dropped the per-card scroll tilt from the old script. It fought with the reveal animation and was heavy on mobile.
