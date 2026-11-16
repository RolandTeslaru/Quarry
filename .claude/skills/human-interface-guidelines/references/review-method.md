# How to judge a UI

Reading code tells you what was intended; using the screen tells you what's there. Every real problem found so far (stacked icons in selects, errors that never cleared, 14px step titles, grey table text, a scrollbar floating in padding, placeholders mistaken for values) was found by looking, not by reading.

## 1. Walk it as a newcomer

Someone who has never seen Quarry or Foundry, doesn't know what "primary key", "foreign key" or "API name" mean.

For each flow (create object type, link type, action type, …):

- Open it from where a user would (the New menu), not a direct URL.
- On each step, before touching anything: what does this step want? Is that said? Which word would I not understand? Is there a `?` for it?
- Press Next with nothing filled in. Are the errors next to the fields, worded as what to do? Then fix one field: does its error clear immediately?
- Look for traps: placeholders that look like values, controls that are empty without saying why, two things saying the same, a banner on arrival, buttons that look like text, a long list cut off.
- Note what's pre-filled and whether it's what you'd want (names from the dataset, location, default mapping).
- Stop at the last step; Cancel. Don't create unless asked — test data clutters the user's ontology.

Write findings as: step, what a newcomer sees, why it trips them, the fix.

## 2. Close-ups

- `computer` `zoom` with a region and `save_to_disk: true`; the result path is in the tool output (a temp folder) — copy keepers into `~/Desktop/Quarry Gallery/Close-ups/` with a number and a description; mark later ones `AFTER`.
- Zoom tight: a label and its field, one row, a header. Full screenshots hide 1px and 1-weight differences.
- Take the same region before and after a fix.

## 3. Measure Quarry

- `scripts/type-scan.js`: paste into `javascript_tool` on the page (or inside an open dialog by scoping to `[role=dialog]`). Lists each distinct font/size/weight/line-height/colour with sample text. A healthy screen has few rows; titles at body size, three greys, 10px text show up immediately.
- Computed style of one element: `getComputedStyle(el)` for `fontSize`, `fontWeight`, `color`, `lineHeight`.
- Role sanity check: create a `<p>` with a class, read its computed style, remove it — proves a utility is generated and what wins when combined.
- Scroll and layout: `scrollWidth` vs `clientWidth` for overflow; `getBoundingClientRect()` for sticky positions (e.g. header top = toolbar bottom).
- Network: `read_network_requests` with a URL pattern to prove what a screen loads (meta vs full lists).
- Test states the data doesn't have: inject DOM (a 1200px filler to test scrolling, a font comparison panel), screenshot, remove it. Or temporarily lower a page size (e.g. 50 → 5) to test infinite loading, then restore it.

## 4. Measure Foundry

- Screenshots: `~/Desktop/Palantir Foundry Gallery/` — the user's captures, plus `(docs)` folders scraped from palantir.com docs (fetch a docs page's HTML from a tab on palantir.com, collect `img` srcs under `/docs/resources/foundry/`, `curl` them).
- `scripts/measure_text.py`: give it an image, a scale, and named boxes around single words. It finds the ink rows (text height) and samples the glyph colour (the most saturated fifth of the ink) and the background.
  - Scale: from a known Blueprint dimension in the same image — an input is 30px tall (find its border rows), or 2 for a retina capture.
  - Size: cap height / 0.66 (Source Sans) ≈ font size. Choose words without descenders (or capitals only) so the ink height is the cap height.
  - Overlay a coordinate grid (`--grid`) first to place boxes.
- Treat sizes as ±1px; colours are exact. Foundry's are Blueprint's: `#1C2127`, `#5F6B7C`, `#2D72D2`, `#F6F7F9`, selected `#F0F1F4`, hover `#F7F8FA`.
- Blueprint's own source for defaults: `unpkg.com/@blueprintjs/core@<v>/src/common/_variables.scss` (14px base, 12 small, 16 large, 18px line height, system font).

## 5. Comparison sheets

`scripts/compare_sheets.py <spec.json>`: columns (Foundry, Quarry before, Quarry after), each a list of captioned crops (image path + optional crop box). Captions state the measurable difference ("Labels 12 medium grey" vs "Labels 14 dark"). Read the sheet back to check crops landed. Output to `~/Desktop/Quarry Gallery/Comparisons/` or `Typography/`.

## 6. Fix order

1. Tokens (`libraries/standard-ui/src/styles.css`) — colours, tints, roles.
2. Shared components (standard-ui foundations, DialogSDK templates, AppKit home/nav) — one fix reaches every app.
3. SDK-level shared UI (OntologySDK `ui/`).
4. The screen.

Then: `npx tsc --noEmit` in `platform/frontend` (and the service if touched), verify in the browser, after close-ups, update `docs/design/typography.md` if it's a pattern (stage `.md`), never commit unless asked.

## 7. Report

Lead with what the user will see. One finding = the close-up, the Foundry counterpart, the measured difference, the fix. Separate "fixed" from "still open". When a fix changes a shared component, say which other screens it reaches.
