(() => {
  "use strict";

  // =========================
  // Storage (backend-ready seam)
  // =========================
  const STORE = {
    ui: "kanabridge_v1_ui",
    srs: "kanabridge_v1_srs",
    stats: "kanabridge_v1_stats",
    history: "nihongo_history",
    saved: "nihongo_saved_cards",
    theme: "nihongo_theme",
    gemini: "nihongo_gemini_key"
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }
  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  // =========================
  // State
  // =========================
  const uiSaved = loadJSON(STORE.ui, {});
  const state = {
    direction: uiSaved.direction || "en-ja",
    kanaMode: uiSaved.kanaMode || "hiragana",
    selectedKanaIndex: 0,
    deckKey: uiSaved.deckKey || "greetings",
    studyMode: uiSaved.studyMode || "due",
    answerMode: uiSaved.answerMode || "self-rate",
    cardIndex: 0,
    lastTranslation: null,
    history: loadJSON(STORE.history, []),
    savedCards: loadJSON(STORE.saved, []),
    geminiKey: localStorage.getItem(STORE.gemini) || "",
    quiz: {
      streak: 0, score: 0, total: 0,
      current: null, locked: false,
      type: uiSaved.kanaQuizType || "kana-to-romaji",
      script: uiSaved.kanaScript || "both"
    },
    srs: loadJSON(STORE.srs, {}),
    stats: loadJSON(STORE.stats, { days: {}, lastStudyDate: null, streak: 0 }),
    session: null // { active, total, reviewed, correct, again, startedAt, deckKey }
  };

  // =========================
  // Helpers
  // =========================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const byId = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  function speakJapanese(text, rate = 1.0) {
    if (!text || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "ja-JP";
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const jaVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ja"));
    if (jaVoice) utter.voice = jaVoice;
    window.speechSynthesis.speak(utter);
  }

  function hasKanji(str) { return /[\u4e00-\u9faf]/.test(str); }
  function hasJapaneseChars(str) { return /[\u3040-\u30ff\u4e00-\u9faf]/.test(str); }

  function kanaToRomaji(input) {
    const map = {};
    KANA_DATA.forEach((item) => {
      if (!item) return;
      map[item.h] = item.r;
      map[item.k] = item.r;
    });
    const extra = {
      "が":"ga","ぎ":"gi","ぐ":"gu","げ":"ge","ご":"go",
      "ざ":"za","じ":"ji","ず":"zu","ぜ":"ze","ぞ":"zo",
      "だ":"da","ぢ":"ji","づ":"zu","で":"de","ど":"do",
      "ば":"ba","び":"bi","ぶ":"bu","べ":"be","ぼ":"bo",
      "ぱ":"pa","ぴ":"pi","ぷ":"pu","ぺ":"pe","ぽ":"po",
      "ガ":"ga","ギ":"gi","グ":"gu","ゲ":"ge","ゴ":"go",
      "ザ":"za","ジ":"ji","ズ":"zu","ゼ":"ze","ゾ":"zo",
      "ダ":"da","ヂ":"ji","ヅ":"zu","デ":"de","ド":"do",
      "バ":"ba","ビ":"bi","ブ":"bu","ベ":"be","ボ":"bo",
      "パ":"pa","ピ":"pi","プ":"pu","ペ":"pe","ポ":"po",
      "ー":"-","。":".","、":",","？":"?","！":"!","　":" "
    };
    Object.assign(map, extra);
    let out = "";
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      const nextCh = input[i + 1];
      if ((ch === "っ" || ch === "ッ") && nextCh) {
        const next = map[nextCh];
        if (next && /^[a-z]/.test(next)) { out += next[0]; continue; }
      }
      out += map[ch] ?? ch;
    }
    return out;
  }

  function saveUI() {
    saveJSON(STORE.ui, {
      direction: state.direction,
      deckKey: state.deckKey,
      studyMode: state.studyMode,
      answerMode: state.answerMode,
      kanaMode: state.kanaMode,
      kanaQuizType: state.quiz.type,
      kanaScript: state.quiz.script
    });
  }
  function saveSRS() { saveJSON(STORE.srs, state.srs); }
  function saveStats() { saveJSON(STORE.stats, state.stats); }

  // =========================
  // SRS
  // =========================
  function cardId(deckKey, card) {
    if (card.id) return String(card.id);
    // Stable fallback for saved cards / legacy
    const base = `${deckKey}::${card.jp}::${card.en}`;
    return base;
  }

  function getSrsEntry(deckKey, card) {
    const id = cardId(deckKey, card);
    if (!state.srs[deckKey]) state.srs[deckKey] = {};
    if (!state.srs[deckKey][id]) {
      state.srs[deckKey][id] = {
        ease: 2.3,
        intervalDays: 0,
        dueAt: Date.now(),
        reps: 0,
        lapses: 0,
        lastReviewedAt: null
      };
      saveSRS();
    }
    return state.srs[deckKey][id];
  }

  function isDue(entry) { return !entry || entry.dueAt <= Date.now(); }
  function isMastered(entry) { return !!entry && entry.intervalDays >= 21 && entry.reps >= 3; }

  function formatDue(entry) {
    if (!entry) return "New";
    if (entry.dueAt <= Date.now()) return "Due now";
    const diffMs = entry.dueAt - Date.now();
    const mins = Math.round(diffMs / 60000);
    if (mins < 60) return `Due in ${mins}m`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `Due in ${hrs}h`;
    const days = Math.round(hrs / 24);
    return `Due in ${days}d`;
  }

  function scheduleCard(deckKey, card, rating) {
    const entry = getSrsEntry(deckKey, card);
    const now = Date.now();
    let ease = entry.ease ?? 2.3;
    let interval = entry.intervalDays ?? 0;
    let reps = entry.reps ?? 0;
    let lapses = entry.lapses ?? 0;

    if (rating === "again") {
      reps = 0;
      lapses += 1;
      ease = Math.max(1.3, ease - 0.2);
      interval = 0;
      entry.dueAt = now; // due immediately
    } else if (rating === "hard") {
      reps += 1;
      ease = Math.max(1.3, ease - 0.15);
      interval = interval <= 0 ? 1 : Math.max(1, Math.round(interval * 1.2));
      entry.dueAt = now + interval * 24 * 60 * 60 * 1000;
    } else if (rating === "good") {
      reps += 1;
      if (interval <= 0) interval = 1;
      else if (reps === 2) interval = 3;
      else interval = Math.max(1, Math.round(interval * ease));
      entry.dueAt = now + interval * 24 * 60 * 60 * 1000;
    } else if (rating === "easy") {
      reps += 1;
      ease = Math.min(3.0, ease + 0.1);
      if (interval <= 0) interval = 2;
      else if (reps === 2) interval = 4;
      else interval = Math.max(1, Math.round(interval * ease * 1.3));
      entry.dueAt = now + interval * 24 * 60 * 60 * 1000;
    }

    entry.ease = ease;
    entry.intervalDays = interval;
    entry.reps = reps;
    entry.lapses = lapses;
    entry.lastReviewedAt = now;
    entry.lastRating = rating;

    if (!state.srs[deckKey]) state.srs[deckKey] = {};
    state.srs[deckKey][cardId(deckKey, card)] = entry;
    saveSRS();
    recordStudy(rating !== "again");
    return entry;
  }

  // =========================
  // Stats
  // =========================
  function ensureStatsDay(day) {
    if (!state.stats.days) state.stats.days = {};
    if (!state.stats.days[day]) state.stats.days[day] = { reviews: 0, correct: 0 };
    return state.stats.days[day];
  }

  function recordStudy(correct) {
    const day = todayKey();
    const bucket = ensureStatsDay(day);
    bucket.reviews += 1;
    if (correct) bucket.correct += 1;

    // streak
    const last = state.stats.lastStudyDate;
    if (last !== day) {
      if (last) {
        const prev = new Date(last + "T00:00:00");
        const cur = new Date(day + "T00:00:00");
        const diffDays = Math.round((cur - prev) / 86400000);
        state.stats.streak = diffDays === 1 ? (state.stats.streak || 0) + 1 : 1;
      } else {
        state.stats.streak = 1;
      }
      state.stats.lastStudyDate = day;
    } else if (!state.stats.streak) {
      state.stats.streak = 1;
    }
    saveStats();
    renderStats();
  }

  function getReviewedToday() {
    const bucket = state.stats.days?.[todayKey()];
    return bucket ? bucket.reviews : 0;
  }
  function getStreak() {
    // If last study was not today or yesterday, streak is broken (unless already today)
    const last = state.stats.lastStudyDate;
    if (!last) return 0;
    const cur = new Date(todayKey() + "T00:00:00");
    const prev = new Date(last + "T00:00:00");
    const diff = Math.round((cur - prev) / 86400000);
    if (diff === 0 || diff === 1) return state.stats.streak || 0;
    return 0;
  }

  function getDeckCards(deckKey) {
    if (deckKey === "saved") return state.savedCards;
    return VOCAB_DECKS[deckKey] || [];
  }

  function getDueCount(deckKey) {
    const cards = getDeckCards(deckKey);
    return cards.filter((c) => isDue(state.srs?.[deckKey]?.[cardId(deckKey, c)])).length;
  }
  function getMasteredCount(deckKey) {
    const cards = getDeckCards(deckKey);
    return cards.filter((c) => isMastered(state.srs?.[deckKey]?.[cardId(deckKey, c)])).length;
  }
  function getTotalDueCount() {
    const keys = Object.keys(VOCAB_DECKS).concat(state.savedCards.length ? ["saved"] : []);
    return keys.reduce((sum, k) => sum + getDueCount(k), 0);
  }
  function getTotalMasteredCount() {
    const keys = Object.keys(VOCAB_DECKS).concat(state.savedCards.length ? ["saved"] : []);
    return keys.reduce((sum, k) => sum + getMasteredCount(k), 0);
  }

  function renderStats() {
    const streakEl = byId("stat-streak");
    const dueEl = byId("stat-due");
    const reviewedEl = byId("stat-reviewed");
    const masteredEl = byId("stat-mastered");
    if (streakEl) streakEl.textContent = String(getStreak());
    if (dueEl) dueEl.textContent = String(getTotalDueCount());
    if (reviewedEl) reviewedEl.textContent = String(getReviewedToday());
    if (masteredEl) masteredEl.textContent = String(getTotalMasteredCount());
  }

  // =========================
  // Theme & Settings
  // =========================
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = byId("theme-toggle");
    if (btn) btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#11141D" : "#FAF6EE");
  }
  const savedTheme = localStorage.getItem(STORE.theme) || "light";
  applyTheme(savedTheme === "dark" ? "dark" : "light");

  const calmKey = "kanabridge_calm_mode";
  let calmMode = localStorage.getItem(calmKey) === "true";
  const calmToggle = byId("calm-mode-toggle");
  if (calmToggle) calmToggle.checked = calmMode;
  document.documentElement.classList.toggle("calm-mode", calmMode);
  calmToggle?.addEventListener("change", () => {
    calmMode = calmToggle.checked;
    localStorage.setItem(calmKey, String(calmMode));
    document.documentElement.classList.toggle("calm-mode", calmMode);
  });

  byId("theme-toggle")?.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const next = isDark ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem(STORE.theme, next);
  });

  function updateEngineStatus() {
    const input = byId("gemini-key-input");
    const badge = byId("engine-status");
    if (input) input.value = state.geminiKey;
    if (badge) {
      badge.textContent = state.geminiKey
        ? "Active: Gemini API (with grammar notes)"
        : "Active: Built-in phrasebook + free translation APIs";
    }
  }
  updateEngineStatus();

  byId("settings-toggle")?.addEventListener("click", () => {
    byId("settings-drawer")?.classList.toggle("hidden");
  });
  byId("save-key-btn")?.addEventListener("click", () => {
    state.geminiKey = (byId("gemini-key-input")?.value || "").trim();
    localStorage.setItem(STORE.gemini, state.geminiKey);
    updateEngineStatus();
  });
  byId("clear-key-btn")?.addEventListener("click", () => {
    state.geminiKey = "";
    localStorage.removeItem(STORE.gemini);
    updateEngineStatus();
  });
  byId("reset-progress-btn")?.addEventListener("click", () => {
    const ok = window.confirm("Reset study progress (SRS schedule, stats, streak)? Your saved phrases and history will stay.");
    if (!ok) return;
    state.srs = {};
    state.stats = { days: {}, lastStudyDate: null, streak: 0 };
    saveSRS();
    saveStats();
    renderStats();
    renderFlashcards();
    showFooterStatus("Progress reset.");
  });

  // Export / Import
  function buildExportPayload() {
    return {
      app: "KanaBridge",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        ui: loadJSON(STORE.ui, {}),
        srs: state.srs,
        stats: state.stats,
        history: state.history,
        savedCards: state.savedCards,
        theme: localStorage.getItem(STORE.theme) || "light"
      }
    };
  }

  byId("export-data-btn")?.addEventListener("click", () => {
    const payload = buildExportPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = todayKey();
    a.href = url;
    a.download = `kanabridge-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showFooterStatus("Export downloaded.");
  });

  byId("import-data-btn")?.addEventListener("click", () => {
    byId("import-data-input")?.click();
  });

  byId("import-data-input")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data = parsed?.data || parsed;
      const ok = window.confirm("Import this backup? This will replace your current local progress/settings on this device.");
      if (!ok) return;

      if (data.srs && typeof data.srs === "object") { state.srs = data.srs; saveSRS(); }
      if (data.stats && typeof data.stats === "object") { state.stats = data.stats; saveStats(); }
      if (Array.isArray(data.history)) { state.history = data.history.slice(0, 20); saveJSON(STORE.history, state.history); }
      if (Array.isArray(data.savedCards)) { state.savedCards = data.savedCards; saveJSON(STORE.saved, state.savedCards); }
      if (data.ui && typeof data.ui === "object") {
        saveJSON(STORE.ui, data.ui);
        state.direction = data.ui.direction || state.direction;
        state.deckKey = data.ui.deckKey || state.deckKey;
        state.studyMode = data.ui.studyMode || state.studyMode;
        state.answerMode = data.ui.answerMode || state.answerMode;
        state.kanaMode = data.ui.kanaMode || state.kanaMode;
        state.quiz.type = data.ui.kanaQuizType || state.quiz.type;
        state.quiz.script = data.ui.kanaScript || state.quiz.script;
      }
      if (typeof data.theme === "string") {
        localStorage.setItem(STORE.theme, data.theme);
        applyTheme(data.theme === "dark" ? "dark" : "light");
      }

      // refresh UI
      updateDirectionUI();
      const deckSel = byId("deck-select"); if (deckSel) deckSel.value = state.deckKey;
      const modeSel = byId("study-mode-select"); if (modeSel) modeSel.value = state.studyMode;
      const ansSel = byId("answer-mode-select"); if (ansSel) ansSel.value = state.answerMode;
      const quizType = byId("kana-quiz-type"); if (quizType) quizType.value = state.quiz.type;
      const scriptSel = byId("kana-script-select"); if (scriptSel) scriptSel.value = state.quiz.script;
      renderHistory();
      setKanaMode(state.kanaMode);
      renderFlashcards();
      renderStats();
      syncAnswerModeUI();
      showFooterStatus("Backup imported.");
    } catch (err) {
      window.alert("Could not import that file. Make sure it's a valid KanaBridge backup JSON.");
    } finally {
      e.target.value = "";
    }
  });

  // =========================
  // Navigation
  // =========================
  function setActiveTab(tabName) {
    $$(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
  }
  $$(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
  });
  $$("[data-open-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.openTab));
  });

  // =========================
  // Translator
  // =========================
  const inputEl = byId("translate-input");
  const outputEl = byId("translate-output");
  const romajiEl = byId("romaji-output");
  const meaningEl = byId("meaning-output");
  const notesEl = byId("notes-output");
  const sourceEl = byId("translation-source");
  const savePhraseBtn = byId("save-phrase-btn");
  const translateBtn = byId("translate-btn");

  function updateDirectionUI() {
    const enToJa = state.direction === "en-ja";
    const src = byId("src-lang-label");
    const tgt = byId("tgt-lang-label");
    const inLabel = byId("input-label");
    const outLabel = byId("output-label");
    if (src) src.textContent = enToJa ? "English" : "日本語 (Japanese)";
    if (tgt) tgt.textContent = enToJa ? "日本語 (Japanese)" : "English";
    if (inLabel) inLabel.textContent = enToJa ? "Type English" : "Type Japanese";
    if (outLabel) outLabel.textContent = enToJa ? "Japanese Translation" : "English Translation";
    if (inputEl) {
      inputEl.placeholder = enToJa
        ? 'Try: "Excuse me, where is the train station?" or "I am learning Japanese."'
        : "例: 日本語を勉強しています。";
    }
  }

  function setTranslating(isLoading) {
    if (!translateBtn) return;
    translateBtn.disabled = isLoading;
    const text = translateBtn.querySelector(".btn-text");
    if (text) text.textContent = isLoading ? "Translating..." : "Translate";
    else translateBtn.textContent = isLoading ? "Translating..." : "Translate →";
  }

  function clearTranslationOutput() {
    if (outputEl) outputEl.innerHTML = '<span class="placeholder-text">Translation will appear here...</span>';
    romajiEl?.classList.add("hidden");
    meaningEl?.classList.add("hidden");
    notesEl?.classList.add("hidden");
    if (romajiEl) romajiEl.textContent = "";
    if (meaningEl) meaningEl.textContent = "";
    if (notesEl) notesEl.textContent = "";
    if (sourceEl) sourceEl.textContent = "Ready";
    if (savePhraseBtn) { savePhraseBtn.disabled = true; savePhraseBtn.textContent = "+ Save to Flashcards"; }
    state.lastTranslation = null;
  }

  byId("swap-lang-btn")?.addEventListener("click", () => {
    state.direction = state.direction === "en-ja" ? "ja-en" : "en-ja";
    // swap text if there is a result
    const inputVal = inputEl?.value || "";
    const outVal = outputEl?.textContent || "";
    const hasResult = state.lastTranslation && outVal && !outVal.includes("Translation will appear here");
    if (hasResult) {
      if (inputEl) inputEl.value = outVal;
      clearTranslationOutput();
      // show swapped input as plain text; user can re-translate
    } else {
      // just swap direction
    }
    updateDirectionUI();
    if (inputEl) updateCharCount();
    saveUI();
  });

  function updateCharCount() {
    const el = byId("char-count");
    if (el && inputEl) el.textContent = `${inputEl.value.length} / 500`;
  }
  inputEl?.addEventListener("input", updateCharCount);

  byId("clear-input-btn")?.addEventListener("click", () => {
    if (inputEl) inputEl.value = "";
    updateCharCount();
    clearTranslationOutput();
  });

  $$(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (state.direction !== "en-ja") {
        state.direction = "en-ja";
        updateDirectionUI();
        saveUI();
      }
      if (inputEl) inputEl.value = chip.dataset.phrase || chip.textContent;
      updateCharCount();
      runTranslation();
    });
  });

  // ---- Translation providers (backend-ready seam) ----
  async function translateWithGemini(text, direction) {
    const target = direction === "en-ja" ? "Japanese" : "English";
    const prompt = `Translate the following text to ${target}. Return ONLY valid JSON with keys: "translation" (string), "romaji" (Japanese romaji reading, or empty string if target is English), "note" (brief 1-sentence grammar/usage tip for a Japanese learner). Text: ${JSON.stringify(text)}`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.geminiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const parsed = JSON.parse(raw);
    return {
      translation: parsed.translation || "",
      romaji: parsed.romaji || "",
      note: parsed.note || "",
      source: "Gemini API"
    };
  }

  async function translateWithGoogleGTX(text, direction) {
    const sl = direction === "en-ja" ? "en" : "ja";
    const tl = direction === "en-ja" ? "ja" : "en";
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Translate HTTP ${res.status}`);
    const data = await res.json();
    const segments = Array.isArray(data?.[0]) ? data[0] : [];
    const translation = segments.filter((s) => Array.isArray(s) && typeof s[0] === "string").map((s) => s[0]).join("");
    let romaji = "";
    if (direction === "en-ja") {
      romaji = segments.map((s) => (Array.isArray(s) && typeof s[2] === "string" ? s[2] : "")).join(" ").trim();
    } else {
      romaji = segments.map((s) => (Array.isArray(s) && typeof s[3] === "string" ? s[3] : "")).join(" ").trim();
    }
    if (!translation) throw new Error("Empty translation");
    let englishMeaning = "";
    if (direction === "en-ja") {
      try {
        const backUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=en&dt=t&q=${encodeURIComponent(translation)}`;
        const backRes = await fetch(backUrl);
        if (backRes.ok) {
          const backData = await backRes.json();
          const backSegs = Array.isArray(backData?.[0]) ? backData[0] : [];
          englishMeaning = backSegs.filter((s) => Array.isArray(s) && typeof s[0] === "string").map((s) => s[0]).join("").trim();
        }
      } catch { /* ignore */ }
    }
    return { translation, romaji, englishMeaning, note: "", source: "Google Translate" };
  }

  async function translateWithMyMemory(text, direction) {
    const pair = direction === "en-ja" ? "en|ja" : "ja|en";
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${pair}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    const data = await res.json();
    let translated = data?.responseData?.translatedText || "";
    if (direction === "en-ja" && !hasJapaneseChars(translated) && Array.isArray(data?.matches)) {
      const better = data.matches.find((m) => m?.translation && m["created-by"] !== "demo" && hasJapaneseChars(m.translation));
      if (better) translated = better.translation;
    }
    const romaji = direction === "en-ja" && hasJapaneseChars(translated) && !hasKanji(translated)
      ? kanaToRomaji(translated)
      : "";
    return {
      translation: translated,
      romaji,
      note: direction === "en-ja" && hasKanji(translated)
        ? "Tip: click Listen for pronunciation, or add a Gemini key in Settings for richer notes."
        : "",
      source: "MyMemory"
    };
  }

  function getAppConfig() {
    return window.KANABRIDGE_CONFIG || {};
  }

  async function translateViaBackend(text, direction) {
    const cfg = getAppConfig();
    const endpoint = cfg.translateApi;
    if (!endpoint) throw new Error("No backend configured");
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, direction })
    });
    if (!res.ok) throw new Error(`Backend HTTP ${res.status}`);
    const data = await res.json();
    return {
      translation: data.translation || "",
      romaji: data.romaji || "",
      note: data.note || "",
      englishMeaning: data.englishMeaning || "",
      source: data.source || "Backend API"
    };
  }

  async function translateText(text, direction) {
    // Backend-ready seam:
    // - If window.KANABRIDGE_CONFIG.translateApi is set, use your backend proxy.
    // - Otherwise use built-in providers (phrasebook/Gemini/free APIs).
    const normalized = text.toLowerCase().trim();
    const cfg = getAppConfig();

    if (cfg.translateApi) {
      return await translateViaBackend(text, direction);
    }
    if (state.geminiKey) {
      return await translateWithGemini(text, direction);
    }
    if (direction === "en-ja" && BUILTIN_PHRASES[normalized]) {
      const hit = BUILTIN_PHRASES[normalized];
      return { translation: hit.jp, romaji: hit.romaji, note: hit.note, source: "Built-in phrasebook" };
    }
    try {
      return await translateWithGoogleGTX(text, direction);
    } catch {
      return await translateWithMyMemory(text, direction);
    }
  }

  async function runTranslation() {
    const text = (inputEl?.value || "").trim();
    if (!text) return;
    if (sourceEl) sourceEl.textContent = "Translating...";
    if (outputEl) outputEl.textContent = "…";
    romajiEl?.classList.add("hidden");
    meaningEl?.classList.add("hidden");
    notesEl?.classList.add("hidden");
    setTranslating(true);
    try {
      const result = await translateText(text, state.direction);
      displayTranslation(text, result);
    } catch (err) {
      if (outputEl) outputEl.innerHTML = '<span class="placeholder-text">Could not translate right now. Check your connection and try again.</span>';
      if (sourceEl) sourceEl.textContent = `Error: ${err.message}`;
      if (savePhraseBtn) savePhraseBtn.disabled = true;
    } finally {
      setTranslating(false);
    }
  }

  function displayTranslation(originalText, result) {
    if (outputEl) outputEl.textContent = result.translation || "";
    if (result.romaji) {
      if (romajiEl) { romajiEl.textContent = `Romaji: ${result.romaji}`; romajiEl.classList.remove("hidden"); }
    } else {
      romajiEl?.classList.add("hidden");
    }

    const englishText = state.direction === "en-ja" ? (result.englishMeaning || originalText) : result.translation;
    if (meaningEl) {
      meaningEl.textContent = state.direction === "en-ja"
        ? `In English: "${englishText}"`
        : `Japanese input: ${originalText}`;
      meaningEl.classList.remove("hidden");
    }

    if (result.note) {
      if (notesEl) { notesEl.textContent = result.note; notesEl.classList.remove("hidden"); }
    } else {
      notesEl?.classList.add("hidden");
    }

    if (sourceEl) sourceEl.textContent = `Source: ${result.source}`;

    const jpText = state.direction === "en-ja" ? result.translation : originalText;
    const enText = state.direction === "en-ja" ? originalText : result.translation;
    state.lastTranslation = { jp: jpText, en: enText, romaji: result.romaji || "", note: result.note || "" };

    if (savePhraseBtn) {
      savePhraseBtn.disabled = false;
      savePhraseBtn.textContent = "+ Save to Flashcards";
    }

    state.history.unshift({
      src: originalText,
      tgt: result.translation,
      romaji: result.romaji || "",
      direction: state.direction,
      ts: Date.now()
    });
    state.history = state.history.slice(0, 10);
    saveJSON(STORE.history, state.history);
    renderHistory();
  }

  byId("translate-btn")?.addEventListener("click", runTranslation);
  inputEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      runTranslation();
    }
  });

  byId("speak-btn")?.addEventListener("click", () => {
    const jp = state.direction === "en-ja" ? (outputEl?.textContent || "") : (inputEl?.value || "");
    speakJapanese(jp, 1.0);
  });
  byId("speak-slow-btn")?.addEventListener("click", () => {
    const jp = state.direction === "en-ja" ? (outputEl?.textContent || "") : (inputEl?.value || "");
    speakJapanese(jp, 0.65);
  });
  byId("copy-btn")?.addEventListener("click", async () => {
    const txt = outputEl?.textContent || "";
    if (!txt || txt.includes("Translation will appear here")) return;
    try {
      await navigator.clipboard.writeText(txt);
      const copyBtn = byId("copy-btn");
      if (copyBtn) { copyBtn.textContent = "Copied!"; setTimeout(() => { copyBtn.textContent = "Copy"; }, 1200); }
    } catch {
      showFooterStatus("Copy failed (clipboard not available).");
    }
  });

  savePhraseBtn?.addEventListener("click", () => {
    if (!state.lastTranslation) return;
    const exists = state.savedCards.some((c) => c.jp === state.lastTranslation.jp && c.en === state.lastTranslation.en);
    if (!exists) {
      state.savedCards.unshift({
        id: `saved-${uid()}`,
        jp: state.lastTranslation.jp,
        romaji: state.lastTranslation.romaji,
        en: state.lastTranslation.en,
        note: state.lastTranslation.note || "Saved from translator."
      });
      saveJSON(STORE.saved, state.savedCards);
    }
    savePhraseBtn.textContent = "✓ Saved!";
    savePhraseBtn.disabled = true;
    renderStats();
    if (state.deckKey === "saved") renderFlashcards();
  });

  function renderHistory() {
    const list = byId("history-list");
    if (!list) return;
    if (!state.history.length) {
      list.innerHTML = '<p class="muted small">Your recent translations will appear here.</p>';
      return;
    }
    list.innerHTML = "";
    state.history.forEach((item) => {
      const row = document.createElement("div");
      row.className = "history-item";
      row.innerHTML = `
        <div class="history-main">
          <div class="history-src">${escapeHtml(item.src)}</div>
          <div class="history-tgt jp-text">${escapeHtml(item.tgt)}</div>
          ${item.romaji ? `<div class="history-romaji">${escapeHtml(item.romaji)}</div>` : ""}
        </div>
        <span class="history-meta">${item.direction === "en-ja" ? "EN→JA" : "JA→EN"}</span>
      `;
      row.addEventListener("click", () => {
        state.direction = item.direction || "en-ja";
        updateDirectionUI();
        if (inputEl) inputEl.value = item.src;
        if (outputEl) outputEl.textContent = item.tgt;
        if (item.romaji && romajiEl) {
          romajiEl.textContent = `Romaji: ${item.romaji}`;
          romajiEl.classList.remove("hidden");
        } else {
          romajiEl?.classList.add("hidden");
        }
        meaningEl?.classList.add("hidden");
        notesEl?.classList.add("hidden");
        if (sourceEl) sourceEl.textContent = "Loaded from history";
        updateCharCount();
        saveUI();
      });
      list.appendChild(row);
    });
  }

  byId("clear-history-btn")?.addEventListener("click", () => {
    state.history = [];
    localStorage.removeItem(STORE.history);
    renderHistory();
  });

  // =========================
  // Kana Lab
  // =========================
  function getKanaChar(item, mode) {
    if (mode === "katakana") return item.k;
    if (mode === "hiragana") return item.h;
    // quiz: depends on script selection
    return item.h;
  }

  function renderKanaGrid() {
    const grid = byId("kana-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const isKatakana = state.kanaMode === "katakana";
    const title = byId("kana-grid-title");
    if (title) title.textContent = isKatakana ? "Katakana chart" : "Hiragana chart";

    KANA_DATA.forEach((item, idx) => {
      const cell = document.createElement("button");
      cell.type = "button";
      if (!item) {
        cell.className = "kana-cell empty";
        cell.disabled = true;
        cell.setAttribute("aria-hidden", "true");
        grid.appendChild(cell);
        return;
      }
      const ch = isKatakana ? item.k : item.h;
      cell.className = `kana-cell ${idx === state.selectedKanaIndex ? "selected" : ""}`;
      cell.setAttribute("aria-label", `${item.r} ${ch}`);
      cell.innerHTML = `
        <span class="kana-char jp-text">${ch}</span>
        <span class="kana-sub">${escapeHtml(item.r)}</span>
      `;
      cell.addEventListener("click", () => {
        state.selectedKanaIndex = idx;
        renderKanaGrid();
        renderKanaDetail();
        speakJapanese(ch, 0.9);
      });
      grid.appendChild(cell);
    });
  }

  function renderKanaDetail() {
    const item = KANA_DATA[state.selectedKanaIndex] || KANA_DATA[0];
    const useKatakana = state.kanaMode === "katakana";
    const ch = useKatakana ? item.k : item.h;
    const detailChar = byId("detail-char");
    const detailRomaji = byId("detail-romaji");
    const detailTip = byId("detail-tip");
    const detailExample = byId("detail-example");
    if (detailChar) detailChar.textContent = ch;
    if (detailRomaji) detailRomaji.textContent = item.r;
    if (detailTip) detailTip.textContent = item.tip;
    if (detailExample) detailExample.textContent = item.ex;
  }

  byId("detail-speak-btn")?.addEventListener("click", () => {
    const el = byId("detail-char");
    if (el) speakJapanese(el.textContent, 0.9);
  });

  // ---- Kana quiz (Phase 2 upgrade) ----
  function kanaPoolForScript(script) {
    const base = KANA_DATA.filter(Boolean);
    if (script === "hiragana") return base.map((k) => ({ ...k, char: k.h, script: "hiragana" }));
    if (script === "katakana") return base.map((k) => ({ ...k, char: k.k, script: "katakana" }));
    // both
    return base.flatMap((k) => ([
      { ...k, char: k.h, script: "hiragana" },
      { ...k, char: k.k, script: "katakana" }
    ]));
  }

  function nextQuizQuestion() {
    state.quiz.locked = false;
    const feedback = byId("quiz-feedback");
    if (feedback) { feedback.textContent = ""; feedback.className = "quiz-feedback"; }

    const pool = kanaPoolForScript(state.quiz.script);
    const answer = pool[Math.floor(Math.random() * pool.length)];
    const type = state.quiz.type;
    state.quiz.current = { ...answer, type };

    const options = [];
    const used = new Set([answer.r + "|" + answer.char]);
    // build option objects
    const makeOpt = (item) => {
      if (type === "romaji-to-kana") {
        return { key: item.r + "|" + item.char, label: item.char, value: item.char, isCorrect: item.r === answer.r && item.char === answer.char, jp: true };
      }
      return { key: item.r + "|" + item.char, label: item.r, value: item.r, isCorrect: item.r === answer.r, jp: false };
    };
    options.push(makeOpt(answer));
    while (options.length < 4) {
      const cand = pool[Math.floor(Math.random() * pool.length)];
      const opt = makeOpt(cand);
      if (used.has(opt.key)) continue;
      // avoid duplicate labels
      if (options.some((o) => o.label === opt.label)) continue;
      used.add(opt.key);
      options.push(opt);
    }
    options.sort(() => Math.random() - 0.5);

    // prompt
    const prompt = byId("quiz-prompt");
    const title = byId("quiz-title");
    const subtitle = byId("quiz-subtitle");
    if (type === "romaji-to-kana") {
      if (prompt) { prompt.textContent = answer.r; prompt.classList.remove("jp-text"); }
      if (title) title.textContent = "Pick the matching kana";
      if (subtitle) subtitle.textContent = `Choose the correct ${answer.script} for this romaji.`;
    } else {
      if (prompt) { prompt.textContent = answer.char; prompt.classList.add("jp-text"); }
      if (title) title.textContent = "Identify the sound";
      if (subtitle) subtitle.textContent = "Pick the correct romaji for this character.";
    }

    const optsEl = byId("quiz-options");
    if (!optsEl) return;
    optsEl.innerHTML = "";
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-opt" + (opt.jp ? " jp-text" : "");
      btn.textContent = opt.label;
      btn.addEventListener("click", () => handleQuizAnswer(btn, opt.isCorrect, opt));
      optsEl.appendChild(btn);
    });
  }

  function handleQuizAnswer(btn, isCorrect) {
    if (state.quiz.locked) return;
    state.quiz.locked = true;
    state.quiz.total += 1;
    const feedback = byId("quiz-feedback");
    const current = state.quiz.current;

    // mark correct option
    $$(".quiz-opt").forEach((b) => {
      b.disabled = true;
      const label = b.textContent;
      const correctLabel = state.quiz.type === "romaji-to-kana" ? current.char : current.r;
      if (label === correctLabel) b.classList.add("correct");
    });

    if (isCorrect) {
      state.quiz.score += 1;
      state.quiz.streak += 1;
      btn.classList.add("correct");
      if (feedback) {
        feedback.textContent = `Correct! ${current.char} = "${current.r}"`;
        feedback.className = "quiz-feedback good";
      }
      speakJapanese(current.char, 0.95);
    } else {
      state.quiz.streak = 0;
      btn.classList.add("wrong");
      if (feedback) {
        feedback.textContent = `Not quite — ${current.char} is "${current.r}".`;
        feedback.className = "quiz-feedback bad";
      }
    }

    const scoreEl = byId("quiz-score");
    const totalEl = byId("quiz-total");
    const streakEl = byId("quiz-streak");
    if (scoreEl) scoreEl.textContent = String(state.quiz.score);
    if (totalEl) totalEl.textContent = String(state.quiz.total);
    if (streakEl) streakEl.textContent = String(state.quiz.streak);

    setTimeout(nextQuizQuestion, 1100);
  }

  function setKanaMode(mode) {
    state.kanaMode = mode;
    $$(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.kanaMode === mode));
    const chart = byId("kana-chart-view");
    const quiz = byId("kana-quiz-view");
    if (mode === "quiz") {
      chart?.classList.add("hidden");
      quiz?.classList.remove("hidden");
      nextQuizQuestion();
    } else {
      chart?.classList.remove("hidden");
      quiz?.classList.add("hidden");
      renderKanaGrid();
      renderKanaDetail();
    }
    saveUI();
  }

  $$(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => setKanaMode(btn.dataset.kanaMode));
  });

  byId("kana-quiz-type")?.addEventListener("change", (e) => {
    state.quiz.type = e.target.value;
    saveUI();
    if (state.kanaMode === "quiz") nextQuizQuestion();
  });
  byId("kana-script-select")?.addEventListener("change", (e) => {
    state.quiz.script = e.target.value;
    saveUI();
    if (state.kanaMode === "quiz") nextQuizQuestion();
  });

  // =========================
  // Flashcards + SRS
  // =========================
  function getActiveDeckCards() {
    if (state.deckKey === "saved") {
      return state.savedCards.length
        ? state.savedCards
        : [{ id: "saved-empty", jp: "まだありません", romaji: "Mada arimasen", en: "No saved phrases yet", note: "Translate something and click “+ Save to Flashcards” to build your own deck." }];
    }
    return VOCAB_DECKS[state.deckKey] || [];
  }

  function getStudyQueue() {
    const cards = getActiveDeckCards();
    if (state.studyMode !== "due") return cards;
    const due = cards.filter((c) => isDue(state.srs?.[state.deckKey]?.[cardId(state.deckKey, c)]));
    return due.length ? due : cards; // fallback to all if nothing due
  }

  function clampCardIndex() {
    const q = getStudyQueue();
    if (!q.length) { state.cardIndex = 0; return; }
    if (state.cardIndex >= q.length) state.cardIndex = 0;
    if (state.cardIndex < 0) state.cardIndex = q.length - 1;
  }

  function currentCard() {
    const q = getStudyQueue();
    if (!q.length) return null;
    clampCardIndex();
    return q[state.cardIndex];
  }

  function updateDeckPills() {
    const duePill = byId("due-pill");
    const masteredPill = byId("mastered-pill");
    const due = getDueCount(state.deckKey);
    const mastered = getMasteredCount(state.deckKey);
    if (duePill) duePill.textContent = `${due} due`;
    if (masteredPill) masteredPill.textContent = `${mastered} mastered`;
  }

  function normalizeAnswer(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[()]/g, " ")
      .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isAnswerCorrect(input, card) {
    const n = normalizeAnswer(input);
    if (!n) return false;
    const candidates = [card.en, card.romaji, card.jp]
      .filter(Boolean)
      .flatMap((v) => String(v).split(/[\/;,|]/))
      .map(normalizeAnswer)
      .filter(Boolean);
    // accept exact or contained (for short answers) / contains input
    return candidates.some((c) => n === c || (c.length >= 4 && n === c.replace(/\s+/g, "")) || (c.length >= 4 && c.includes(n) && n.length >= 3) || (n.length >= 4 && n.includes(c) && c.length >= 3));
  }

  function syncAnswerModeUI() {
    const panel = byId("answer-panel");
    if (!panel) return;
    const on = state.answerMode === "type";
    panel.classList.toggle("hidden", !on);
    const feedback = byId("answer-feedback");
    if (feedback) { feedback.textContent = on ? "Type your answer, then check it. You can still rate the card." : ""; feedback.className = "answer-feedback muted small"; }
    const input = byId("answer-input");
    if (input) input.value = "";
  }

  function checkTypedAnswer() {
    const card = currentCard();
    const input = byId("answer-input");
    const feedback = byId("answer-feedback");
    if (!card || !input || !feedback) return;
    const val = input.value.trim();
    if (!val) { feedback.textContent = "Type an answer first."; feedback.className = "answer-feedback bad"; return; }
    const ok = isAnswerCorrect(val, card);
    // reveal card so user sees the answer
    byId("flashcard")?.classList.add("flipped");
    if (ok) {
      feedback.textContent = `Correct — ${card.en}${card.romaji ? ` (${card.romaji})` : ""}`;
      feedback.className = "answer-feedback good";
    } else {
      feedback.textContent = `Not quite. Answer: ${card.en}${card.romaji ? ` (${card.romaji})` : ""}`;
      feedback.className = "answer-feedback bad";
    }
    // store last check result for session auto-scoring hint
    state._lastAnswerCorrect = ok;
  }

  function renderFlashcards() {
    const deck = getActiveDeckCards();
    const queue = getStudyQueue();
    const card = currentCard();

    const cardEl = byId("flashcard");
    const categoryEl = byId("fc-category");
    const jpEl = byId("fc-jp");
    const romajiElFc = byId("fc-romaji");
    const enEl = byId("fc-en");
    const noteEl = byId("fc-note");
    const counterEl = byId("deck-counter");
    const progressEl = byId("deck-progress-bar");

    if (cardEl) cardEl.classList.remove("flipped");

    if (!card) {
      if (jpEl) jpEl.textContent = "—";
      if (romajiElFc) romajiElFc.textContent = "";
      if (enEl) enEl.textContent = "No cards in this deck.";
      if (noteEl) noteEl.textContent = "";
      if (counterEl) counterEl.textContent = "No cards";
      if (progressEl) progressEl.style.width = "0%";
      renderVocabList();
      updateDeckPills();
      renderStats();
      return;
    }

    const deckName = byId("deck-select")?.selectedOptions?.[0]?.text || state.deckKey;
    const isDueMode = state.studyMode === "due";
    const dueCount = getDueCount(state.deckKey);
    const showingDueFallback = isDueMode && dueCount === 0 && deck.length > 0;

    if (categoryEl) categoryEl.textContent = deckName;
    if (jpEl) jpEl.textContent = card.jp;
    if (romajiElFc) romajiElFc.textContent = card.romaji || "";
    if (enEl) enEl.textContent = card.en;
    if (noteEl) noteEl.textContent = card.note || "";

    const pos = queue.length ? (state.cardIndex + 1) : 0;
    const total = queue.length;
    if (counterEl) {
      const modeLabel = isDueMode ? (showingDueFallback ? "All caught up · showing all" : "Due today") : "All cards";
      counterEl.textContent = `Card ${pos} of ${total} · ${modeLabel}`;
    }
    if (progressEl) {
      const pct = total ? ((pos) / total) * 100 : 0;
      progressEl.style.width = `${pct}%`;
    }

    // SRS feedback
    const entry = state.srs?.[state.deckKey]?.[cardId(state.deckKey, card)];
    const feedback = byId("srs-feedback");
    if (feedback) {
      if (showingDueFallback) {
        feedback.textContent = "Nothing due right now. You’re reviewing all cards — nice work.";
      } else if (entry) {
        feedback.textContent = `Last: ${entry.lastRating || "—"} · ${formatDue(entry)} · Ease ${Number(entry.ease || 2.3).toFixed(2)}`;
      } else {
        feedback.textContent = "New card. Flip it, then rate how well you knew it.";
      }
    }

    // Clear SRS button selected state
    $$(".srs-btn").forEach((b) => b.classList.remove("selected"));

    // Reset answer mode UI for new card
    const answerInput = byId("answer-input");
    if (answerInput) answerInput.value = "";
    const answerFeedback = byId("answer-feedback");
    if (answerFeedback && state.answerMode === "type") {
      answerFeedback.textContent = "Type your answer, then check it. You can still rate the card.";
      answerFeedback.className = "answer-feedback muted small";
    }
    state._lastAnswerCorrect = undefined;

    updateDeckPills();
    renderStats();
    renderVocabList();
    renderSessionUI();
  }

  function renderVocabList() {
    const table = byId("vocab-table");
    if (!table) return;
    const deck = getActiveDeckCards();
    const q = getStudyQueue();
    const current = currentCard();
    const currentId = current ? cardId(state.deckKey, current) : null;
    const filter = (byId("vocab-search")?.value || "").trim().toLowerCase();

    const items = deck.filter((item) => {
      if (!filter) return true;
      const hay = `${item.jp} ${item.romaji || ""} ${item.en} ${item.note || ""}`.toLowerCase();
      return hay.includes(filter);
    });

    table.innerHTML = "";
    if (!items.length) {
      table.innerHTML = '<div class="empty-state">No cards match your search.</div>';
      return;
    }

    items.forEach((item) => {
      const id = cardId(state.deckKey, item);
      const entry = state.srs?.[state.deckKey]?.[id];
      const due = isDue(entry);
      const mastered = isMastered(entry);
      const inQueue = q.some((c) => cardId(state.deckKey, c) === id);
      const isCurrent = id === currentId;

      const row = document.createElement("div");
      row.className = `vocab-row ${isCurrent ? "is-current" : ""} ${due && !mastered ? "is-due" : ""}`;
      row.innerHTML = `
        <span class="vocab-jp jp-text">${escapeHtml(item.jp)}</span>
        <span class="vocab-romaji">${escapeHtml(item.romaji || "")}</span>
        <span class="vocab-en">${escapeHtml(item.en)}</span>
        <span class="vocab-meta">
          ${mastered ? '<span class="due-badge ok">Mastered</span>' : (due ? '<span class="due-badge">Due</span>' : `<span class="due-badge ok">${escapeHtml(formatDue(entry))}</span>`)}
        </span>
      `;
      row.title = entry ? `${formatDue(entry)} · ease ${Number(entry.ease || 2.3).toFixed(2)}` : "New card";
      row.addEventListener("click", () => {
        // If in current queue, jump to it; otherwise switch to all mode and find it
        let queueIndex = q.findIndex((c) => cardId(state.deckKey, c) === id);
        if (queueIndex === -1) {
          state.studyMode = "all";
          const modeSel = byId("study-mode-select");
          if (modeSel) modeSel.value = "all";
          saveUI();
          const allQ = getStudyQueue();
          queueIndex = allQ.findIndex((c) => cardId(state.deckKey, c) === id);
        }
        if (queueIndex >= 0) state.cardIndex = queueIndex;
        renderFlashcards();
        speakJapanese(item.jp, 0.95);
      });
      table.appendChild(row);
    });
  }

  // Session
  function startSession(size = 10) {
    const q = getStudyQueue();
    const total = Math.min(size, q.length);
    if (total <= 0) { showFooterStatus("No cards available for a session."); return; }
    state.session = {
      active: true,
      total,
      reviewed: 0,
      correct: 0,
      again: 0,
      startedAt: Date.now(),
      deckKey: state.deckKey
    };
    state.cardIndex = 0;
    saveUI();
    byId("session-summary")?.classList.add("hidden");
    renderFlashcards();
    showFooterStatus(`Session started (${total} cards).`);
  }

  function endSession(showSummary = true) {
    if (!state.session) return;
    const s = state.session;
    state.session = { ...s, active: false, endedAt: Date.now() };
    renderSessionUI();
    if (showSummary) renderSessionSummary(s);
  }

  function renderSessionSummary(s) {
    const el = byId("session-summary");
    if (!el) return;
    const mins = Math.max(1, Math.round(((Date.now() - s.startedAt) / 60000)));
    const accuracy = s.reviewed ? Math.round((s.correct / s.reviewed) * 100) : 0;
    el.innerHTML = `
      <strong>Session complete</strong>
      <div class="muted small">You reviewed ${s.reviewed} card${s.reviewed === 1 ? "" : "s"} in about ${mins} min.</div>
      <div class="summary-grid">
        <div class="sum-item"><span class="sum-val">${s.reviewed}</span><span class="sum-lbl">Reviewed</span></div>
        <div class="sum-item"><span class="sum-val">${accuracy}%</span><span class="sum-lbl">Accuracy</span></div>
        <div class="sum-item"><span class="sum-val">${s.correct}</span><span class="sum-lbl">Correct</span></div>
        <div class="sum-item"><span class="sum-val">${s.again}</span><span class="sum-lbl">Again</span></div>
      </div>
    `;
    el.classList.remove("hidden");
  }

  function renderSessionUI() {
    const status = byId("session-status");
    const startBtn = byId("start-session-btn");
    const endBtn = byId("end-session-btn");
    const summary = byId("session-summary");
    const s = state.session;
    if (!status || !startBtn || !endBtn) return;
    if (s && s.active) {
      status.textContent = `${s.reviewed} / ${s.total} reviewed`;
      startBtn.classList.add("hidden");
      endBtn.classList.remove("hidden");
      summary?.classList.add("hidden");
    } else {
      status.textContent = "No active session";
      startBtn.classList.remove("hidden");
      endBtn.classList.add("hidden");
    }
  }

  function trackSessionRating(rating) {
    const s = state.session;
    if (!s || !s.active) return;
    s.reviewed += 1;
    if (rating === "again") s.again += 1;
    if (rating === "good" || rating === "easy") s.correct += 1;
    // in type mode, if user checked answer, use that as correctness signal for "hard"
    if (rating === "hard" && state._lastAnswerCorrect === true) s.correct += 1;
    if (s.reviewed >= s.total) {
      endSession(true);
      showFooterStatus("Session complete!");
    } else {
      renderSessionUI();
    }
  }

  function goToNextCard() {
    const q = getStudyQueue();
    if (!q.length) return;
    state.cardIndex = (state.cardIndex + 1) % q.length;
    renderFlashcards();
  }
  function goToPrevCard() {
    const q = getStudyQueue();
    if (!q.length) return;
    state.cardIndex = (state.cardIndex - 1 + q.length) % q.length;
    renderFlashcards();
  }

  function rateCurrentCard(rating) {
    const card = currentCard();
    if (!card) return;
    // Don't rate the placeholder "no saved phrases" card
    if (state.deckKey === "saved" && state.savedCards.length === 0) return;

    const entry = scheduleCard(state.deckKey, card, rating);
    trackSessionRating(rating);

    // Visual selection
    $$(".srs-btn").forEach((b) => b.classList.toggle("selected", b.dataset.srsRating === rating));

    const feedback = byId("srs-feedback");
    if (feedback) {
      const label = rating === "again" ? "Will show again soon." :
        rating === "hard" ? `Scheduled: ${formatDue(entry)}.` :
        rating === "good" ? `Scheduled: ${formatDue(entry)}.` :
        `Scheduled: ${formatDue(entry)}. Nice!`;
      feedback.textContent = label;
    }

    // Move forward after a short pause so the user sees feedback
    setTimeout(() => {
      // If session just completed, don't auto-advance
      if (state.session && state.session.active === false && state.session.endedAt && Date.now() - state.session.endedAt < 1000) {
        renderFlashcards();
        return;
      }
      const q = getStudyQueue();
      if (!q.length) { state.cardIndex = 0; renderFlashcards(); return; }
      // Prefer staying at same index (next due card slides in); but if all-caught-up fallback happened, advance.
      if (state.studyMode === "due") {
        const due = getDueCount(state.deckKey);
        if (due === 0) {
          // all caught up, advance through all
          state.cardIndex = state.cardIndex % q.length;
        } else {
          // keep index in range (current card may have left due queue)
          if (state.cardIndex >= q.length) state.cardIndex = 0;
        }
      } else {
        state.cardIndex = (state.cardIndex + 1) % q.length;
      }
      renderFlashcards();
    }, 450);
  }

  // Event wiring
  byId("deck-select")?.addEventListener("change", (e) => {
    state.deckKey = e.target.value;
    state.cardIndex = 0;
    saveUI();
    renderFlashcards();
  });
  byId("study-mode-select")?.addEventListener("change", (e) => {
    state.studyMode = e.target.value;
    state.cardIndex = 0;
    saveUI();
    renderFlashcards();
  });

  byId("answer-mode-select")?.addEventListener("change", (e) => {
    state.answerMode = e.target.value;
    saveUI();
    syncAnswerModeUI();
  });

  byId("check-answer-btn")?.addEventListener("click", checkTypedAnswer);
  byId("answer-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); checkTypedAnswer(); }
  });

  byId("start-session-btn")?.addEventListener("click", () => startSession(10));
  byId("end-session-btn")?.addEventListener("click", () => { endSession(true); showFooterStatus("Session ended."); });

  byId("flashcard")?.addEventListener("click", () => {
    byId("flashcard")?.classList.toggle("flipped");
  });
  byId("flashcard")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); byId("flashcard")?.classList.toggle("flipped"); }
  });

  byId("fc-flip-btn")?.addEventListener("click", () => byId("flashcard")?.classList.toggle("flipped"));
  byId("fc-next-btn")?.addEventListener("click", goToNextCard);
  byId("fc-prev-btn")?.addEventListener("click", goToPrevCard);
  byId("fc-speak-btn")?.addEventListener("click", () => {
    const card = currentCard();
    if (card) speakJapanese(card.jp, 0.95);
  });
  byId("fc-shuffle-btn")?.addEventListener("click", () => {
    // shuffle within current mode by rotating to a random index
    const q = getStudyQueue();
    if (q.length < 2) return;
    let next = state.cardIndex;
    let tries = 0;
    while (next === state.cardIndex && tries < 10) { next = Math.floor(Math.random() * q.length); tries++; }
    state.cardIndex = next;
    renderFlashcards();
    showFooterStatus("Shuffled.");
  });

  $$(".srs-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rating = btn.dataset.srsRating;
      if (rating) rateCurrentCard(rating);
    });
  });

  byId("vocab-search")?.addEventListener("input", () => renderVocabList());

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const vocabActive = byId("tab-vocab")?.classList.contains("active");
    if (!vocabActive) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable) return;
    if (e.code === "Space") { e.preventDefault(); byId("flashcard")?.classList.toggle("flipped"); }
    else if (e.code === "ArrowRight") { e.preventDefault(); goToNextCard(); }
    else if (e.code === "ArrowLeft") { e.preventDefault(); goToPrevCard(); }
    else if (e.key === "1") { rateCurrentCard("again"); }
    else if (e.key === "2") { rateCurrentCard("hard"); }
    else if (e.key === "3") { rateCurrentCard("good"); }
    else if (e.key === "4") { rateCurrentCard("easy"); }
  });

  // =========================
  // Footer status
  // =========================
  function showFooterStatus(msg) {
    const el = byId("footer-status");
    if (!el) return;
    el.textContent = msg;
    clearTimeout(showFooterStatus._t);
    showFooterStatus._t = setTimeout(() => { el.textContent = "Ready to study."; }, 2500);
  }

  // =========================
  // Init
  // =========================
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    // Service workers require http/https (or localhost). This will no-op on file://.
    if (location.protocol !== "http:" && location.protocol !== "https:") return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Silent fail: app still works without offline cache.
      });
    });
  }

  function initLivingPage() {
    const canvas = byId("living-page");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let particles = [];
    let hidden = document.hidden;
    let frame = 0;
    let lastFrame = 0;
    const mouse = { x: -9999, y: -9999 };

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(innerWidth * dpr);
      canvas.height = Math.floor(innerHeight * dpr);
      canvas.style.width = `${innerWidth}px`;
      canvas.style.height = `${innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = calmMode ? 0 : (innerWidth < 720 ? 8 : 14);
      particles = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * innerWidth,
        y: Math.random() * innerHeight,
        vx: (Math.random() - .5) * .25,
        vy: document.documentElement.getAttribute("data-theme") === "dark" ? -.25 - Math.random() * .35 : .15 + Math.random() * .35,
        size: 4 + Math.random() * 5,
        spin: Math.random() * Math.PI * 2,
        char: ["あ","ア","か","カ"][i % 4]
      }));
    }

    function draw(now) {
      if (hidden || calmMode || reduced.matches) { frame = 0; return; }
      if (now - lastFrame < 16) { frame = requestAnimationFrame(draw); return; }
      lastFrame = now;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      particles.forEach((p) => {
        const dx = p.x - mouse.x;
        const dy = p.y - mouse.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 96) {
          p.vx += (dx / Math.max(dist, 1)) * .08;
          p.vy += (dy / Math.max(dist, 1)) * .08;
        }
        p.vx *= .98;
        p.vy = dark ? Math.max(-.7, p.vy) : Math.min(.7, p.vy);
        p.x += p.vx + Math.sin(now / 1800 + p.spin) * .18;
        p.y += p.vy;
        p.spin += .008;
        if (p.y > innerHeight + 16) { p.y = -16; p.x = Math.random() * innerWidth; }
        if (p.y < -16) { p.y = innerHeight + 16; p.x = Math.random() * innerWidth; }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        if (dark) {
          ctx.globalAlpha = .55;
          ctx.fillStyle = "#F6C86B";
          ctx.beginPath();
          ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = .7;
          ctx.fillStyle = "#F2B8C6";
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * .5, p.size, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
      frame = requestAnimationFrame(draw);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
    window.addEventListener("mouseleave", () => { mouse.x = -9999; mouse.y = -9999; });
    document.addEventListener("visibilitychange", () => {
      hidden = document.hidden;
      if (!hidden && !frame) frame = requestAnimationFrame(draw);
    });
    calmToggle?.addEventListener("change", () => {
      if (calmMode) { cancelAnimationFrame(frame); frame = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
      else resize();
      if (!calmMode && !frame) frame = requestAnimationFrame(draw);
    });
    resize();
    frame = requestAnimationFrame(draw);
  }

  function init() {
    // restore UI
    setActiveTab("home");
    updateDirectionUI();
    updateCharCount();

    const deckSel = byId("deck-select");
    if (deckSel) {
      const valid = (state.deckKey === "saved") || !!VOCAB_DECKS[state.deckKey];
      deckSel.value = valid ? state.deckKey : "greetings";
      state.deckKey = deckSel.value;
    }
    const modeSel = byId("study-mode-select");
    if (modeSel) modeSel.value = state.studyMode || "due";
    const ansSel = byId("answer-mode-select");
    if (ansSel) ansSel.value = state.answerMode || "self-rate";
    const quizType = byId("kana-quiz-type");
    if (quizType) quizType.value = state.quiz.type;
    const scriptSel = byId("kana-script-select");
    if (scriptSel) scriptSel.value = state.quiz.script;

    renderHistory();
    setKanaMode(state.kanaMode || "hiragana");
    syncAnswerModeUI();
    renderFlashcards();
    renderStats();
    renderSessionUI();
    initLivingPage();
    const homeDue = byId("home-due-copy");
    if (homeDue) homeDue.textContent = `${getTotalDueCount()} cards due today`;
    registerServiceWorker();

    // ensure voices load (some browsers async)
    if ("speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = () => {};
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
