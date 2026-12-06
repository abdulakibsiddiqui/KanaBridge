import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const sourcePath = process.argv[2];

if (!sourcePath) {
  console.error("Usage: node tools/import-jmdict-meets.mjs <JMdict_e.gz|JMdict_e.xml>");
  process.exit(1);
}

function decodeXml(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'");
}

function elements(xml, tag) {
  const expression = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "g");
  return Array.from(xml.matchAll(expression), (match) => decodeXml(match[1].trim()));
}

function blocks(xml, tag) {
  const expression = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "g");
  return Array.from(xml.matchAll(expression), (match) => match[1]);
}

function parseEntry(xml) {
  const entrySeq = Number(elements(xml, "ent_seq")[0]);
  if (!Number.isSafeInteger(entrySeq) || entrySeq <= 0) return null;

  const priorities = [
    ...elements(xml, "ke_pri"),
    ...elements(xml, "re_pri")
  ];
  const commonTags = priorities.filter((tag) =>
    /^(ichi[12]|news[12]|spec[12]|gai[12])$/.test(tag)
  );
  if (commonTags.length === 0) return null;

  const gloss = blocks(xml, "sense")
    .flatMap((sense) => elements(sense, "gloss"))
    .find((value) => value.length > 0);
  if (!gloss) return null;

  const readings = blocks(xml, "r_ele")
    .flatMap((reading) => elements(reading, "reb"))
    .filter((reading) => /^[\u3041-\u3096]+$/u.test(reading));
  if (readings.length === 0) return null;

  return {
    id: `word:jmdict:${entrySeq}`,
    entrySeq,
    readings: [...new Set(readings)],
    gloss,
    commonTags: [...new Set(commonTags)]
  };
}

function commonRank(tags) {
  if (tags.includes("ichi1")) return 0;
  if (tags.includes("news1")) return 1;
  if (tags.includes("ichi2")) return 2;
  if (tags.includes("news2")) return 3;
  if (tags.includes("spec1")) return 4;
  if (tags.includes("gai1")) return 5;
  return 6;
}

const sourceBytes = await readFile(sourcePath);
const sourceHash = createHash("sha256").update(sourceBytes).digest("hex").toUpperCase();
const xmlBytes = sourceBytes[0] === 0x1f && sourceBytes[1] === 0x8b
  ? gunzipSync(sourceBytes)
  : sourceBytes;
const xml = xmlBytes.toString("utf8");
const kana = JSON.parse(await readFile(`${root}/data/kana.json`, "utf8"));
const lessonsData = JSON.parse(await readFile(`${root}/data/lessons.json`, "utf8"));
const unit = lessonsData.units.find((candidate) => candidate.id === "unit:hiragana");

if (!unit) throw new Error("Hiragana unit not found in data/lessons.json");

const itemById = new Map(kana.items.map((item) => [item.id, item]));
const candidateEntries = [];
for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
  const entry = parseEntry(match[1]);
  if (entry) candidateEntries.push(entry);
}

const preferredMeetExamples = new Map([
  ["kana:hiragana:304f", { sourceId: "1578850", reading: "いく" }]
]);
const wordsById = new Map();
const examples = [];
const missing = [];
const selected = new Set();
const introduced = new Set();

for (const lesson of unit.lessons) {
  for (const id of lesson.newItems) introduced.add(id);
  const allowedCharacters = new Set(
    [...introduced].map((id) => itemById.get(id)?.character).filter(Boolean)
  );

  for (const id of lesson.newItems) {
    const item = itemById.get(id);
    if (!item) throw new Error(`Unknown kana item in lesson: ${id}`);

    const options = [];
    for (const entry of candidateEntries) {
      for (const reading of entry.readings) {
        if (!reading.includes(item.character)) continue;
        if ([...reading].some((character) => !allowedCharacters.has(character))) continue;
        if ([...reading].length < 2) continue;

        options.push({ entry, reading });
      }
    }

    options.sort((a, b) =>
      commonRank(a.entry.commonTags) - commonRank(b.entry.commonTags) ||
      [...a.reading].length - [...b.reading].length ||
      a.entry.entrySeq - b.entry.entrySeq
    );

    const preferred = preferredMeetExamples.get(id);
    const choice = preferred
      ? options.find((option) =>
        option.entry.entrySeq === Number(preferred.sourceId) &&
        option.reading === preferred.reading &&
        !selected.has(`${option.entry.id}:${option.reading}`)
      )
      : options.find((option) => !selected.has(`${option.entry.id}:${option.reading}`));
    if (preferred && !choice) {
      throw new Error(`Preferred JMdict example is no longer eligible for ${id}: ${preferred.reading}`);
    }
    if (!choice) {
      missing.push({ kanaId: id, character: item.character });
      continue;
    }

    const { entry, reading } = choice;
    selected.add(`${entry.id}:${reading}`);
    wordsById.set(entry.id, {
      id: entry.id,
      sourceId: String(entry.entrySeq),
      sourceDataset: "JMdict_e",
      readings: entry.readings,
      gloss: entry.gloss,
      commonTags: entry.commonTags,
      license: "CC BY-SA 4.0",
      attribution: "JMdict/EDICT project; The Electronic Dictionary Research and Development Group (EDRDG); James William Breen"
    });
    examples.push({ kanaId: id, wordId: entry.id, reading });
  }
}

const output = {
  schemaVersion: 1,
  source: {
    name: "JMdict_e",
    url: "https://www.edrdg.org/jmdict/j_jmdict.html",
    sha256: sourceHash,
    license: "CC BY-SA 4.0"
  },
  words: [...wordsById.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId, "en", { numeric: true })),
  examples
};

await writeFile(`${root}/data/meet-words.json`, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`Imported ${examples.length} Meet examples from ${wordsById.size} common JMdict entries.`);
console.log(`JMdict_e SHA-256: ${sourceHash}`);
if (missing.length > 0) {
  console.warn("No eligible JMdict Meet word was found for:");
  for (const item of missing) console.warn(`- ${item.character} (${item.kanaId})`);
}
