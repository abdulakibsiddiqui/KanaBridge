# KanaBridge (日本語 Bridge)

A lightweight Japanese learning web app (static HTML/CSS/JS) with translation, kana practice, and spaced-repetition flashcards.

## Features
- **Smart Translator (`翻訳`)**: English ↔ Japanese translation with romaji, English meaning, TTS (Listen / Slow), quick phrases, history, and “Save to Flashcards”.
  - Works out of the box using a built-in phrasebook + free translation APIs.
  - Optional Gemini API key (stored locally in your browser) for richer notes.
  - Backend-ready: frontend can call a configured `/api/translate` proxy when deployed.
- **Kana Lab (`仮名`)**: Hiragana/Katakana chart with click-to-hear pronunciation, memory tips, and quiz modes (Kana→Romaji / Romaji→Kana, script filter).
- **Study / SRS (`学習`)**: Flashcard decks (Greetings, Travel, Food, Numbers, Daily Life, Verbs, Saved Phrases) with spaced repetition ratings (Again/Hard/Good/Easy), due-today mode, progress stats, search, and typing-answer mode.
- **Review session**: start a 10-card session and get a summary (reviewed, accuracy, correct, again).
- **Progress & backup**: local progress persistence (`localStorage`) + Export/Import JSON backup.
- **PWA-ready**: manifest + service worker for install/offline app-shell caching (translation still needs internet).

## Run Locally
```bash
python -m http.server 4173
```
Then open `http://localhost:4173`.

> Tip: use a local server (not `file://`) so the service worker / PWA features can register.

## Backend (deploy prep)
The frontend supports an optional backend translation endpoint via `window.KANABRIDGE_CONFIG`.

1. Copy `config.example.js` to `config.js` and set your API URL.
2. Include `config.js` before `app.js` in `index.html`.
3. Implement `POST /api/translate` that accepts:
   ```json
   { "text": "hello", "direction": "en-ja" }
   ```
   and returns:
   ```json
   { "translation": "...", "romaji": "...", "note": "...", "englishMeaning": "...", "source": "Backend" }
   ```

See `server/translate-proxy.example.mjs` for a minimal Node example (Gemini proxy).

## Project structure
- `index.html` — UI structure
- `styles.css` — styles/theme
- `app.js` — app logic (translator, kana, SRS, sessions, backup, PWA registration)
- `data.js` — kana + vocab decks + phrasebook
- `sw.js` / `manifest.webmanifest` / `icons/` — PWA assets
- `server/` — backend proxy example (deploy prep)
