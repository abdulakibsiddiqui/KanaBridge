/**
 * KanaBridge translation proxy example (Node 18+)
 *
 * Purpose:
 * - Hide API keys from the browser
 * - Provide a stable /api/translate endpoint for the frontend
 * - Add caching/rate-limiting later as needed
 *
 * Run locally:
 *   set GEMINI_API_KEY=your_key_here   (Windows PowerShell: $env:GEMINI_API_KEY="...")
 *   node server/translate-proxy.example.mjs
 *
 * Then set window.KANABRIDGE_CONFIG.translateApi = "http://localhost:8787/api/translate"
 * (or serve frontend from same origin and use "/api/translate").
 */
import http from "node:http";

const PORT = process.env.PORT || 8787;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";

function sendJson(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(json);
}

async function readBody(req) {
  let data = "";
  for await (const chunk of req) data += chunk;
  return data ? JSON.parse(data) : {};
}

async function translateWithGemini(text, direction) {
  if (!GEMINI_API_KEY) throw new Error("Missing GEMINI_API_KEY");
  const target = direction === "en-ja" ? "Japanese" : "English";
  const prompt = `Translate the following text to ${target}. Return ONLY valid JSON with keys: "translation" (string), "romaji" (Japanese romaji reading, or empty string if target is English), "note" (brief 1-sentence grammar/usage tip for a Japanese learner), "englishMeaning" (natural English meaning when target is Japanese, else empty string). Text: ${JSON.stringify(text)}`;

  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    }
  );
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
  const data = await r.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(raw);
  return {
    translation: parsed.translation || "",
    romaji: parsed.romaji || "",
    note: parsed.note || "",
    englishMeaning: parsed.englishMeaning || "",
    source: "Backend (Gemini)"
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return sendJson(res, 204, {});
  if (req.method === "POST" && req.url === "/api/translate") {
    try {
      const { text, direction } = await readBody(req);
      if (!text || !direction) return sendJson(res, 400, { error: "Missing text or direction" });
      const result = await translateWithGemini(String(text), direction === "ja-en" ? "ja-en" : "en-ja");
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Translation failed" });
    }
  }
  return sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, () => {
  console.log(`KanaBridge translate proxy listening on http://localhost:${PORT}`);
});
