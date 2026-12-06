# KanaBridge Course Plan

**Status:** Phase 1 approved and in progress. Implement Hiragana only; Katakana, First words, and sentences remain out of scope until the user reviews Phase 1.

## 1. Product direction

Turn KanaBridge from a collection of practice demos into a sequential Japanese course. The course path is the primary experience; lookup and translation are secondary tools. Every Japanese word, sentence, reading, and stroke illustration shown as course content must have a verified source and recorded license. Do not generate or invent Japanese course content. Kana characters come from Unicode and use standard Hepburn romanization; English memory tips are original text for the user to review.

The current app is a static HTML/CSS/JavaScript app. Its learning content is currently embedded in `data.js` as starter/demo arrays, progress is stored in browser storage, and `server/` contains a translation-proxy example rather than a production service. The course data must be separated from application logic.

## 2. Course structure and progression

Every scored Test contains exactly five prompts and passes at **80% or higher (at least 4 of 5 correct)**. In `/data/lessons.json`, keep each lesson's `newItems` (3–5 newly introduced stable IDs) separate from `testPrompts` (exactly five stable IDs). Test prompts may include the current lesson's new items and items introduced by earlier lessons; they must never reference items from locked later lessons. The validator must enforce these constraints and valid, unique references. Kana lessons introduce 3–5 new kana/forms at a time, grouped by natural rows or kana families. Word lessons, when built later, introduce five new words and test those five. The first Hiragana lesson is initially unlocked. A lesson unlocks only after the preceding lesson passes; the next unit unlocks after the current unit's final lesson passes. Failed lessons remain available to retry.

| Unit | Unique learning items | Lesson layout |
|---|---:|---|
| Hiragana | Basic kana, dakuten/handakuten forms, small っ, and a combo-kana pattern | Teach basic kana in natural rows, then voiced/semi-voiced forms and small forms. Teach combo kana as one pattern with a few examples, not as 33 separate learning items. Each lesson introduces 3–5 items. |
| Katakana | Basic kana, dakuten/handakuten forms, small ッ, and a combo-kana pattern | Same progression and lesson sizing as Hiragana, using natural rows/families. Build only after Hiragana is reviewed. |
| First words | 50 sourced words | 10 lessons of five unique words. Only use readings made from kana already taught. |
| Core vocab 300 | 300 sourced words | 60 lessons of five unique words. Present words in kana first; defer kanji spellings to a later stage. |

Review prompts reuse original stable IDs; they do not create duplicate learning items. Kana lessons follow natural rows for the base script and group voiced forms by their corresponding kana row. Small っ and small や/ゆ/よ are introduced before the combo-kana pattern. Teach that pattern with a few examples; do not create 33 separate combo learning IDs. Each newly introduced kana/form may have a Meet example word sourced from JMdict whose reading uses only kana already taught (including the current lesson); if a suitable sourced word is unavailable, omit it and report the gap rather than inventing one.

The daily new-item limit is a learner setting of **5, 10, or 20**, defaulting to **10**, across the entire course, not per unit or deck. Count a new item when its Meet step starts, at most once per stable ID per learner-local study day; persist that start even if the learner leaves or fails the lesson. Repeatedly opening the same item's Meet on the same day does not count it twice. Once the limit is reached, the learner can still complete due reviews or explicitly choose **Practice anyway** to continue into otherwise unlocked new lessons; those Meet starts count toward a visible over-limit total. The override does not bypass lesson prerequisites. Dictionary lookup alone does not mark an item seen or consume the allowance.

Each unit offers **Test out**. It assesses the unit's complete set of itemized learning IDs, requires 80% to pass, and can unlock the next unit without passing every lesson. On a passing Test out, correctly answered new items become Learning with their initial Good interval; missed items remain New. Test out has no Meet step, so it does not create daily Meet starts.

## 3. Content files and stable identity

Serve course content from versioned JSON under `/data/`. The app must load content from these files; course words, examples, lessons, and other demo content must not be hardcoded in `app.js`, `index.html`, or replacement demo arrays.

- `/data/kana.json` — Unicode code points/sequences, script, standard Hepburn reading, lesson grouping, and KanjiVG stroke-art references.
- `/data/words.json` — selected headwords, readings, senses, and provenance.
- `/data/sentences.json` — sourced sentence text, translations, contributor, and license metadata.
- `/data/lessons.json` — unit/lesson order, each lesson's 3–5 `newItems`, separate five-entry `testPrompts`, Test out item set, and unlock sequence.
- `/data/sources.json` — dataset versions, source URLs, licenses, attribution text, retrieval date, and source-file checksums.
- `/data/kanjivg.json` (or an equivalent asset manifest) — KanjiVG character-to-stroke-art references for kana and, later, kanji.
- `/data/manifest.json` — offline asset list covering every course JSON file and stroke SVG.
- `/data/NOTICE.md` — visible/source-package license and attribution notice.
- `/tools/` — reproducible content import and validation scripts; do not put these in `/data/`.

IDs are permanent, namespaced, and independent of display text or ordering:

- Kana: `kana:<script>:<stable-key>`
- Words: `word:jmdict:<JMdict-entry-id>`
- Sentences: `sentence:tatoeba:<Tatoeba-sentence-id>`
- Lessons: `lesson:<unit-key>:<stable-sequence>`

Keep the upstream source ID and per-record attribution alongside each sourced record. Store license and version metadata per source/record rather than treating mixed-source files as having one implicit license. Validate required fields, unique IDs, valid lesson references, 3–5 `newItems`, exactly five `testPrompts`, prompt eligibility by lesson order, and provenance before publishing data.

Use Unicode code points/sequences as the canonical kana identity and standard Hepburn romanization for readings; do not copy a third-party kana chart. English memory tips must be original and reviewed by the user. Do not carry forward unsourced demo mnemonics or examples. KanjiVG is the separate, licensed source for stroke-order artwork, not for the kana inventory or romanization.

## 4. Content sources, licenses, and attribution

Only import the fields and records whose license can be verified. Preserve source IDs and attribution in the JSON and display the appropriate credit where the content appears.

### JMdict

- **Use:** Japanese-English headwords, readings, and senses for First words and Core vocab.
- **License:** Creative Commons Attribution-ShareAlike 4.0 International (**CC BY-SA 4.0**), per [EDRDG's dictionary license statement](https://www.edrdg.org/edrdg/licence.html).
- **Attribution:** Identify the JMdict/EDICT project, The Electronic Dictionary Research and Development Group (EDRDG), and James William Breen; link to the [JMdict project](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) and the [CC BY-SA 4.0 license](https://creativecommons.org/licenses/by-sa/4.0/). Provide the license/source documentation in the app's Sources/Credits and include the required acknowledgment on screens displaying dictionary entries.
- **Handling:** Use the Japanese-English components only unless separate language-specific permissions are reviewed. Keep adapted JMdict-derived data identifiable and under compatible share-alike terms; do not imply EDRDG endorsement.
- **Word selection:** Select the 350-word set using JMdict common-word tags, then have the user review the candidate list before import. Keep First words limited to readings made only from kana taught at that point. Initially display selected words in kana; kanji spellings are deferred to a later stage.

### Tatoeba

- **Use:** Japanese example sentences and their linked translations, not generated examples.
- **License:** Tatoeba's terms describe **CC BY 2.0 France** as the default for textual sentences, while allowing sentence-level licenses such as **CC0**; the license must be checked for each imported record. See [Tatoeba Terms of Use, section 6](https://tatoeba.org/en/terms_of_use).
- **Attribution:** For CC BY records, include the sentence contributor/author, Tatoeba, the sentence ID or individual source link, and the [CC BY 2.0 France license](https://creativecommons.org/licenses/by/2.0/fr/). Retain source links for CC0 records as provenance even where attribution is not legally required.
- **Handling:** Use only short sentences whose words have already been taught, and initially import only records with an explicit CC BY 2.0 France or CC0 license and complete contributor metadata. Exclude unknown or incompatible licenses. Do not import audio; audio has separate, potentially different licensing.

### KanjiVG

- **Use:** Stroke-order SVGs for Hiragana and Katakana items, including voiced/small forms, and later for kanji associated with sourced vocabulary. Verified examples include Hiragana [あ](https://github.com/KanjiVG/kanjivg/blob/master/kanji/03042.svg), [が](https://github.com/KanjiVG/kanjivg/blob/master/kanji/0304c.svg), and small [っ](https://github.com/KanjiVG/kanjivg/blob/master/kanji/03063.svg), plus Katakana [ア](https://github.com/KanjiVG/kanjivg/blob/master/kanji/030a2.svg), [ガ](https://github.com/KanjiVG/kanjivg/blob/master/kanji/030ac.svg), and small [ッ](https://github.com/KanjiVG/kanjivg/blob/master/kanji/030c3.svg). Combo kana are sequences, not a single combined character; animate the component kana in order using their individual diagrams rather than inventing a combined stroke diagram.
- **License:** Creative Commons Attribution-ShareAlike 3.0 Unported (**CC BY-SA 3.0**), per the [KanjiVG project](https://kanjivg.tagaini.net/).
- **Attribution:** Credit Ulrich Apel and KanjiVG, link to the [KanjiVG source](https://kanjivg.tagaini.net/) and the [CC BY-SA 3.0 license](https://creativecommons.org/licenses/by-sa/3.0/), and identify modifications to SVGs. Keep redistributed or adapted KanjiVG artwork under compatible share-alike terms.
- **Verification:** KanjiVG includes ordered stroke paths for both Hiragana and Katakana. Preserve stroke order from the SVG path metadata. The SVGs are third-party artwork and retain their attribution and share-alike requirements even though Unicode kana and Hepburn readings have no third-party licensing requirement.

### Kana and memory tips

- **Use:** Unicode characters/sequences and standard Hepburn romanization for the kana inventory and readings. Kana character data and the romanization mapping do not introduce a third-party content license.
- **Memory tips:** Write original English tips only; the user will review them. Do not copy or adapt mnemonic text from other learning products.

### Audio

- **Use:** Browser text-to-speech (`speechSynthesis`) for Japanese prompts; select an available Japanese voice and handle asynchronously loaded voices.
- **Fallback:** If no Japanese voice is available, show a clear message that Japanese audio is unavailable on this device/browser and continue to allow the lesson without audio. Do not silently substitute another language voice or bundle unlicensed recordings.

Before release, audit the combined data package and visible credits against each source's current license. Keep third-party data/art separate from app code and publish the applicable source/license notices. Recheck source terms whenever datasets are refreshed.

## 5. Progress and review model

Persist progress by stable item ID, not array index or translated text. Each item has one of three states:

- **New:** never attempted; no review date yet.
- **Learning:** attempted but not yet mastered; has a `nextReviewAt` date.
- **Known:** mastered; continues to receive spaced reviews and retains a `nextReviewAt` date. A lapse returns the item to Learning.

Move an item to Known after **three successful Good/Easy reviews on three different study days**. Again/Hard do not count toward mastery; a failed/Again response returns the item to Learning. A new item remains New until its lesson Test is passed. Only after a passing lesson Test, each correctly answered new item becomes Learning and gets its first review at the Good interval (3 days); missed items remain New. Use the existing later review ratings/interval growth with a 180-day cap and persist the actual next review timestamp. The selected 5/10/20 new-item limit is keyed to the learner's study-day boundary (device-local timezone by default) and counts each Meet-started stable item ID at most once per day; Practice anyway records and displays any over-limit Meet starts.

Persist lesson attempts, score, pass timestamp, and item progress in a versioned progress record. Derive unlocks from passed lessons so changing course ordering cannot silently grant access. Migrate existing progress only where it can be mapped to stable item IDs; keep saved translator phrases separate from the curated course.

## 6. Screens

1. **Path (home):** The course map, unit and lesson states, Continue action, today's new-item allowance, and due-review count.
2. **Lesson:** Meet → Practice → scored Test. For each kana item, Meet shows the large character, Japanese audio, KanjiVG stroke-order animation, and one real JMdict word; Practice reinforces taught items; the five-prompt Test shows score and pass/retry result. Word lessons show sourced word content and short eligible Tatoeba examples where available.
3. **Review:** Due Learning/Known items, rating controls, next-review timing, and a separate indication of remaining new-item capacity.
4. **Dictionary:** Searchable sourced words and linked sentences. Show record-level attribution/license and link to source.
5. **Progress:** New/Learning/Known totals, per-unit/lesson completion, lesson pass history, next reviews, and study-day statistics.

## 7. Lesson experience details

- **Meet:** Introduce each kana/form with a large character, audio, stroke-order animation, and one sourced real word. Meet examples must obey the already-taught-kana constraint. In word lessons, introduce sourced word forms in kana first.
- **Practice:** Rehearse lesson material before the scored Test. Practice does not count as a pass; the Test is the gate for unlocking subsequent lessons.
- **Test:** Five scored prompts. Pass at 4/5 or better (80%); otherwise keep the lesson available to retry. Use taught review items to fill test slots when a kana lesson introduces fewer than five new items.
- **Stroke animation:** Use the ordered paths from the relevant KanjiVG SVG. For combo kana, play the component kana in sequence. Do not draw or approximate missing artwork.
- **Audio behavior:** Use Japanese browser TTS where available; show the stated fallback when no Japanese voice is installed.
- **Meet-start accounting:** Persist the daily new-item count when each item's Meet begins, not when the lesson or Test finishes. A failed Test does not erase the count.
- **Progress on Test:** Do not create a review date or Learning state on Meet/Practice. After the lesson Test passes, assign a 3-day Good-sized first review only to new items answered correctly in that Test.
- **Test out:** Offer a cumulative assessment for the unit's itemized IDs at the same 80% threshold. Record the assessment result; on pass, schedule correctly answered new items as Learning at the initial Good interval and unlock the next unit.
- **Offline:** The service worker must precache all `/data` JSON assets and every referenced KanjiVG stroke SVG, using `/data/manifest.json` as the asset list so lessons remain available offline.

## 8. Translator and legacy demo scope

Move Translator out of the primary course path and present it as an optional side tool. It must not be required to complete lessons or unlock units. Remove embedded demo phrasebook/course content as curated course data is introduced; retain user-saved translator phrases only as personal content.

If translation uses a provider API key, the browser must never store or send the secret. Route requests through a production `/server` endpoint, read credentials only from server environment configuration, validate and rate-limit requests, and return explicit errors. The current proxy example is not production-ready and must not be treated as the server implementation.

## 9. Delivery sequence and approval gates

1. Implement only Hiragana for this phase. Lock source versions and verify provenance, licenses, and attribution before importing records. Use Unicode/Hepburn for kana, KanjiVG for stroke art, and JMdict for any Meet words.
2. Build the Hiragana unit end to end: data, Meet, Practice, Test, Review, Progress, and Path. Add Test out, the `/data` license notice, `/tools` import/validation scripts, and offline caching of data and stroke SVGs.
3. Validate stable IDs and data provenance; `newItems`/`testPrompts` shape; lesson prerequisites; 80% pass and Test out; Meet-start daily accounting; first-review timing; Known-state rules; audio fallback; and offline loading.
4. Show Hiragana to the user and pause. Do not begin Katakana, First words, or sentences until the user reviews and approves the Hiragana phase.
5. After that approval, add Katakana, then First words, then Core vocab 300, preserving the same sourcing and validation requirements.
6. Keep Translator as a small side-tool link and route any required API key through `/server`, never browser storage.
