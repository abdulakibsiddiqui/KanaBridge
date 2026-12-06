# KanaBridge — Hiragana course

KanaBridge is a phone-first Japanese course. Phase 1 implements the Hiragana unit: Meet, tracing practice, five-prompt Tests, Test out, spaced review, progress, and source credits. Course content is loaded from `/data`; the app does not bundle demo lesson arrays in its JavaScript.

The Translator is currently a small external side-tool link. It is not part of the course or required to use it. If an API-backed translator is integrated later, API credentials must stay on the server and requests should go through `/server`.

## Run locally

Serve the repository over HTTP so ES modules and the service worker work:

```powershell
python -m http.server 4173
```

Open `http://localhost:4173`. On the first online visit, the service worker caches the app shell, course JSON, license notice, and KanjiVG stroke SVGs for offline lessons.

## Course data

- `data/kana.json` — stable Unicode-based Hiragana IDs and standard Hepburn readings.
- `data/lessons.json` — ordered lessons, new item IDs, separate five-item test prompts, and unit Test out rules.
- `data/meet-words.json` — sourced JMdict example words and lesson-specific readings.
- `data/mnemonics.json` — original English memory-tip drafts for review.
- `data/MEET-WORDS-REVIEW.md` — the complete sourced Meet-word list and meanings for review.
- `data/kanjivg.json` and `data/strokes/` — licensed stroke-order mappings and SVGs.
- `data/sources.json`, `data/NOTICE.md` — versions, attribution, and license details.
- `data/manifest.json` — offline precache list.

Run the checks after changing course content or progress logic:

```powershell
node tools/validate-course-data.mjs
node --test tools/course-core.test.mjs
node --check app.js
```

`tools/import-jmdict-meets.mjs` and `tools/import-kanjivg.mjs` are reproducible import tools. They keep source data and licensing metadata explicit; review generated content before publishing it.

## Progress and privacy

Progress and preferences stay in browser `localStorage`. Each new item's daily allowance is consumed when its Meet step starts. A passed Test schedules correctly answered new items for their first review; Good/Easy reviews on three distinct study days make an item Known. No learner progress is sent to a server.

## Main files

- `index.html`, `styles.css`, `app.js` — course UI and interactions.
- `course-core.mjs` — daily Meet accounting, unlocks, assessment, and review scheduling.
- `data/` — sourced content and licenses.
- `tools/` — content import, validation, and focused tests.
- `sw.js`, `manifest.webmanifest`, `icons/` — offline/PWA support.
