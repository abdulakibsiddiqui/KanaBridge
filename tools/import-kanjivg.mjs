import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const revision = process.argv[2] ?? "9b39713b8901dbd8ac7fc69d27935168e3e44553";
if (!/^[a-f0-9]{40}$/i.test(revision)) {
  throw new Error("Provide a full 40-character KanjiVG commit hash.");
}

const kana = JSON.parse(await readFile(`${root}/data/kana.json`, "utf8"));
const strokesDir = `${root}/data/strokes`;
await mkdir(strokesDir, { recursive: true });

const assets = [];
const hashes = {};
const queue = [...kana.items];
const workers = Array.from({ length: 5 }, async () => {
  while (queue.length > 0) {
    const item = queue.shift();
    const hex = Number.parseInt(item.codepoint.slice(2), 16).toString(16).padStart(5, "0");
    const name = `${hex}.svg`;
    const url = `https://raw.githubusercontent.com/KanjiVG/kanjivg/${revision}/kanji/${name}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`KanjiVG returned ${response.status} for ${name}`);

    const svg = await response.text();
    if (!svg.includes(`<svg `) || !svg.includes(`StrokePaths_${hex.toUpperCase()}`) &&
        !svg.includes(`StrokePaths_${hex}`)) {
      throw new Error(`Unexpected or missing stroke paths in ${name}`);
    }

    const bytes = Buffer.from(svg, "utf8");
    await writeFile(`${strokesDir}/${name}`, bytes);
    assets.push(`./data/strokes/${name}`);
    hashes[name] = createHash("sha256").update(bytes).digest("hex").toUpperCase();
  }
});

await Promise.all(workers);
assets.sort();

const mapping = Object.fromEntries(
  kana.items.map((item) => {
    const hex = Number.parseInt(item.codepoint.slice(2), 16).toString(16).padStart(5, "0");
    return [item.id, `strokes/${hex}.svg`];
  })
);

await writeFile(
  `${root}/data/kanjivg.json`,
  `${JSON.stringify({
    schemaVersion: 1,
    source: "KanjiVG",
    revision,
    license: "CC BY-SA 3.0",
    strokes: mapping,
    sha256: hashes
  }, null, 2)}\n`,
  "utf8"
);
await writeFile(
  `${root}/data/manifest.json`,
  `${JSON.stringify({
    schemaVersion: 1,
    assets: [
      "./data/kana.json",
      "./data/lessons.json",
      "./data/meet-words.json",
      "./data/MEET-WORDS-REVIEW.md",
      "./data/mnemonics.json",
      "./data/sources.json",
      "./data/kanjivg.json",
      "./data/manifest.json",
      "./data/NOTICE.md",
      ...assets
    ]
  }, null, 2)}\n`,
  "utf8"
);

console.log(`Imported ${assets.length} KanjiVG stroke SVGs from ${revision}.`);
