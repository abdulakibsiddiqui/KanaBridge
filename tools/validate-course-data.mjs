import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const readJson = async (name) =>
  JSON.parse(await readFile(`${root}/data/${name}`, "utf8"));
const kana = await readJson("kana.json");
const lessonsData = await readJson("lessons.json");
const meetData = await readJson("meet-words.json");
const mnemonicsData = await readJson("mnemonics.json");
const kanjivg = await readJson("kanjivg.json");
const sources = await readJson("sources.json");
const manifest = await readJson("manifest.json");
const registry = await readJson("courses.json");
const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

const items = new Map();
for (const item of kana.items) {
  check(!items.has(item.id), `Duplicate kana ID: ${item.id}`);
  items.set(item.id, item);
  check(/^kana:hiragana:[0-9a-f]+$/.test(item.id), `Invalid globally namespaced item ID: ${item.id}`);
  check(item.id === `kana:hiragana:${item.codepoint.slice(2)}`, `Unexpected kana ID: ${item.id}`);
  check(item.character.codePointAt(0).toString(16) === item.codepoint.slice(2), `Code point mismatch: ${item.id}`);
  check(item.kind === "sokuon" ? item.hepburn === null : typeof item.hepburn === "string", `Invalid Hepburn value: ${item.id}`);
  check(typeof kanjivg.strokes[item.id] === "string", `Missing KanjiVG mapping: ${item.id}`);
}
check(Array.isArray(registry.courses), "Course registry must contain courses");
const courseIds = new Set();
for (const course of registry.courses ?? []) {
  check(/^course:[a-z0-9-]+$/.test(course.id), `Invalid course ID: ${course.id}`);
  check(!courseIds.has(course.id), `Duplicate course ID: ${course.id}`);
  courseIds.add(course.id);
  check(typeof course.displayName === "string" && Boolean(course.description), `Missing course metadata: ${course.id}`);
  if (course.available) check(Boolean(course.content?.kana && course.content?.lessons), `Available course is missing content references: ${course.id}`);
}
check(courseIds.has("course:hiragana"), "Existing Hiragana course is not registered");

const lessonsById = new Map();
const itemLessonIndex = new Map();
const allUnitItems = new Set();
const unitLessons = new Map();

for (const unit of lessonsData.units) {
  const seenBefore = new Set();
  const unitItems = new Set();
  check(unit.testOut?.itemSet === "all-new-items", `Invalid Test out item set: ${unit.id}`);
  check(unit.testOut?.passPercent === 80, `Test out must use 80%: ${unit.id}`);

  for (const [lessonIndex, lesson] of unit.lessons.entries()) {
    check(!lessonsById.has(lesson.id), `Duplicate lesson ID: ${lesson.id}`);
    lessonsById.set(lesson.id, lesson);
    unitLessons.set(lesson.id, { unit, lessonIndex });
    check(lesson.newItems.length >= 3 && lesson.newItems.length <= 5, `Lesson must introduce 3–5 items: ${lesson.id}`);
    check(lesson.testPrompts.length === 5, `Lesson must contain exactly five test prompts: ${lesson.id}`);
    check(new Set(lesson.newItems).size === lesson.newItems.length, `Duplicate new item in ${lesson.id}`);
    check(new Set(lesson.testPrompts).size === lesson.testPrompts.length, `Duplicate test prompt in ${lesson.id}`);

    for (const itemId of lesson.newItems) {
      check(items.has(itemId), `Unknown new item ${itemId} in ${lesson.id}`);
      check(!unitItems.has(itemId), `Item introduced more than once in ${unit.id}: ${itemId}`);
      unitItems.add(itemId);
      allUnitItems.add(itemId);
      itemLessonIndex.set(itemId, lessonIndex);
    }

    const available = new Set([...seenBefore, ...lesson.newItems]);
    for (const promptId of lesson.testPrompts) {
      check(items.has(promptId), `Unknown test prompt ${promptId} in ${lesson.id}`);
      check(available.has(promptId), `Test prompt references locked future content: ${promptId} in ${lesson.id}`);
    }
    for (const itemId of lesson.newItems) {
      check(lesson.testPrompts.includes(itemId), `Test does not assess new item ${itemId} in ${lesson.id}`);
    }

    for (const pattern of lesson.patterns ?? []) {
      check(Array.isArray(pattern.examples) && pattern.examples.length >= 1 && pattern.examples.length <= 5, `Invalid pattern examples in ${lesson.id}`);
      for (const example of pattern.examples ?? []) {
        for (const character of [...example]) {
          const item = [...items.values()].find((candidate) => candidate.character === character);
          check(Boolean(item), `Pattern example uses unknown kana ${character} in ${lesson.id}`);
          if (item) {
            const introducedAt = itemLessonIndex.get(item.id);
            check(introducedAt !== undefined && introducedAt <= lessonIndex, `Pattern example uses untaught kana ${character} in ${lesson.id}`);
          }
        }
      }
    }

    seenBefore.clear();
    for (const [priorIndex, priorLesson] of unit.lessons.entries()) {
      if (priorIndex > lessonIndex) break;
      for (const id of priorLesson.newItems) seenBefore.add(id);
    }
  }

  check(unit.testOut.itemSet === "all-new-items" && unit.lessons.flatMap((lesson) => lesson.newItems).every((id) => unitItems.has(id)), `Test out does not cover the unit items: ${unit.id}`);
}

const words = new Map();
for (const word of meetData.words) {
  check(!words.has(word.id), `Duplicate Meet word ID: ${word.id}`);
  words.set(word.id, word);
  check(word.id === `word:jmdict:${word.sourceId}`, `Invalid JMdict stable ID: ${word.id}`);
  check(word.license === "CC BY-SA 4.0", `Missing JMdict license: ${word.id}`);
  check(Boolean(word.attribution), `Missing JMdict attribution: ${word.id}`);
}

const mnemonicById = new Map();
for (const entry of mnemonicsData.items) {
  check(!mnemonicById.has(entry.kanaId), `Duplicate mnemonic: ${entry.kanaId}`);
  mnemonicById.set(entry.kanaId, entry);
  check(items.has(entry.kanaId), `Mnemonic references unknown kana: ${entry.kanaId}`);
  check(typeof entry.tip === "string" && entry.tip.trim().length > 0, `Empty mnemonic: ${entry.kanaId}`);
}
check(mnemonicById.size === kana.items.length, "Every kana must have exactly one mnemonic");
for (const item of kana.items) {
  check(mnemonicById.has(item.id), `Missing mnemonic: ${item.id}`);
}

const hiraUnit = lessonsData.units.find((unit) => unit.id === "unit:hiragana");
const introducedByLesson = new Map();
const visibleKana = new Set();
for (const lesson of hiraUnit.lessons) {
  for (const id of lesson.newItems) visibleKana.add(items.get(id).character);
  for (const id of lesson.newItems) introducedByLesson.set(id, new Set(visibleKana));
}
for (const example of meetData.examples) {
  const item = items.get(example.kanaId);
  const word = words.get(example.wordId);
  check(Boolean(item), `Meet example references unknown kana: ${example.kanaId}`);
  check(Boolean(word), `Meet example references unknown word: ${example.wordId}`);
  if (item && word) {
    check(example.reading.includes(item.character), `Meet reading does not contain its kana: ${example.kanaId}`);
    check([...example.reading].every((character) => introducedByLesson.get(example.kanaId)?.has(character)), `Meet reading includes untaught kana: ${example.reading}`);
    check(word.readings.includes(example.reading), `Meet reading is not a JMdict reading: ${example.reading}`);
  }
}
check(meetData.source.sha256 === sources.sources.find((source) => source.id === "jmdict-e")?.sha256, "JMdict checksum mismatch");
check(meetData.examples.length <= items.size, "Too many Meet examples");
const kuExample = meetData.examples.find((example) => example.kanaId === "kana:hiragana:304f");
const kuWord = words.get(kuExample?.wordId);
check(kuExample?.reading === "いく" && kuWord?.gloss === "to go", "く should use the curated JMdict example いく (to go)");

const meetReview = await readFile(`${root}/data/MEET-WORDS-REVIEW.md`, "utf8");
const reviewRows = meetReview.match(/^\| [^|]+ \| [^|]+ \| [^|]+ \| \d+ \|$/gm) ?? [];
check(reviewRows.length === meetData.examples.length, "Meet word review list does not contain every example");
for (const example of meetData.examples) {
  const item = items.get(example.kanaId);
  const word = words.get(example.wordId);
  if (!item || !word) continue;
  const row = `| ${item.character} | ${example.reading} | ${word.gloss.replace(/\|/g, "\\|")} | ${word.sourceId} |`;
  check(meetReview.includes(row), `Meet word review list is missing ${example.reading}: ${word.sourceId}`);
}

const manifestAssets = new Set(manifest.assets);
for (const required of [
  "./data/kana.json",
  "./data/lessons.json",
  "./data/meet-words.json",
  "./data/mnemonics.json",
  "./data/MEET-WORDS-REVIEW.md",
  "./data/sources.json",
  "./data/kanjivg.json",
  "./data/manifest.json",
  "./data/courses.json",
  "./data/NOTICE.md"
]) {
  check(manifestAssets.has(required), `Offline manifest is missing ${required}`);
}

for (const [itemId, relativePath] of Object.entries(kanjivg.strokes)) {
  const path = `${root}/data/${relativePath}`;
  const bytes = await readFile(path).catch(() => null);
  check(Boolean(bytes), `Missing stroke SVG for ${itemId}: ${relativePath}`);
  check(manifestAssets.has(`./data/${relativePath}`), `Offline manifest is missing stroke SVG: ${relativePath}`);
  if (bytes) {
    const name = relativePath.split("/").pop();
    const expectedHash = kanjivg.sha256[name];
    check(createHash("sha256").update(bytes).digest("hex").toUpperCase() === expectedHash, `Stroke SVG checksum mismatch: ${name}`);
    check(bytes.toString("utf8").includes("StrokePaths_"), `Stroke SVG has no ordered paths: ${name}`);
  }
}

const notice = await readFile(`${root}/data/NOTICE.md`, "utf8");
check(notice.includes("CC BY-SA 4.0") && notice.includes("CC BY-SA 3.0"), "License notice is missing required attributions");
check(notice.includes("original text for learner review"), "License notice is missing mnemonic authorship details");
check(kanjivg.revision === sources.sources.find((source) => source.id === "kanjivg")?.revision, "KanjiVG revision mismatch");
check(allUnitItems.size === kana.items.length, "Some kana are not assigned to a lesson");

if (errors.length > 0) {
  console.error(`Course data validation failed (${errors.length} errors):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Validated ${kana.items.length} kana, ${hiraUnit.lessons.length} lessons, ${meetData.examples.length} sourced Meet examples, and ${Object.keys(kanjivg.strokes).length} stroke SVGs.`);
}
