(() => {
  // ===== State =====
  const state = {
    direction: "en-ja", // "en-ja" or "ja-en"
    kanaMode: "hiragana", // "hiragana" | "katakana" | "quiz"
    selectedKanaIndex: 0,
    deckKey: "greetings",
    cardIndex: 0,
    lastTranslation: null,
    history: JSON.parse(localStorage.getItem("nihongo_history") || "[]"),
    savedCards: JSON.parse(localStorage.getItem("nihongo_saved_cards") || "[]"),
    geminiKey: localStorage.getItem("nihongo_gemini_key") || "",
    quiz: { streak: 0, score: 0, total: 0, current: null, locked: false }
  };

  // ===== Helpers =====
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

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

  // Basic Hiragana/Katakana -> Romaji converter for kana strings
  function kanaToRomaji(input) {
    const map = {};
    KANA_DATA.forEach((item) => {
      if (!item) return;
      map[item.h] = item.r;
      map[item.k] = item.r;
    });
    const extra = {
      "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
      "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
      "だ": "da", "ぢ": "ji", "づ": "zu", "で": "de", "ど": "do",
      "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
      "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
      "ガ": "ga", "ギ": "gi", "グ": "gu", "ゲ": "ge", "ゴ": "go",
      "ザ": "za", "ジ": "ji", "ズ": "zu", "ゼ": "ze", "ゾ": "zo",
      "ダ": "da", "ヂ": "ji", "ヅ": "zu", "デ": "de", "ド": "do",
      "バ": "ba", "ビ": "bi", "ブ": "bu", "ベ": "be", "ボ": "bo",
      "パ": "pa", "ピ": "pi", "プ": "pu", "ペ": "pe", "ポ": "po",
      "ー": "-", "。": ".", "、": ",", "？": "?", "！": "!"
    };
    Object.assign(map, extra);

    let out = "";
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if ((ch === "っ" || ch === "ッ") && i + 1 < input.length) {
        const next = map[input[i + 1]];
        if (next && /^[a-z]/.test(next)) {
          out += next[0];
          continue;
        }
      }
      out += map[ch] ?? ch;
    }
    return out;
  }

  function hasKanji(str) {
    return /[\u4e00-\u9faf]/.test(str);
  }

  // ===== Theme & Settings =====
  const savedTheme = localStorage.getItem("nihongo_theme");
  if (savedTheme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
    $("#theme-toggle").textContent = "☀";
  }

  $("#theme-toggle").addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "light" : "dark");
    $("#theme-toggle").textContent = isDark ? "☾" : "☀";
    localStorage.setItem("nihongo_theme", isDark ? "light" : "dark");
  });

  function updateEngineStatus() {
    $("#gemini-key-input").value = state.geminiKey;
    $("#engine-status").textContent = state.geminiKey
      ? "Active: Gemini API (with Romaji & Grammar Notes)"
      : "Active: Built-in Phrasebook + MyMemory API";
  }
  updateEngineStatus();

  $("#settings-toggle").addEventListener("click", () => {
    $("#settings-drawer").classList.toggle("hidden");
  });

  $("#save-key-btn").addEventListener("click", () => {
    state.geminiKey = $("#gemini-key-input").value.trim();
    localStorage.setItem("nihongo_gemini_key", state.geminiKey);
    updateEngineStatus();
  });

  $("#clear-key-btn").addEventListener("click", () => {
    state.geminiKey = "";
    localStorage.removeItem("nihongo_gemini_key");
    updateEngineStatus();
  });

  // ===== Navigation Tabs =====
  $$(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".nav-tab").forEach((b) => b.classList.remove("active"));
      $$(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(`#tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  // ===== Translator =====
  const inputEl = $("#translate-input");
  const outputEl = $("#translate-output");
  const romajiEl = $("#romaji-output");
  const meaningEl = $("#meaning-output");
  const notesEl = $("#notes-output");
  const sourceEl = $("#translation-source");
  const savePhraseBtn = $("#save-phrase-btn");

  function updateDirectionUI() {
    const enToJa = state.direction === "en-ja";
    $("#src-lang-label").textContent = enToJa ? "English" : "日本語 (Japanese)";
    $("#tgt-lang-label").textContent = enToJa ? "日本語 (Japanese)" : "English";
    $("#input-label").textContent = enToJa ? "Type English" : "Type Japanese";
    $("#output-label").textContent = enToJa ? "Japanese Translation" : "English Translation";
    inputEl.placeholder = enToJa
      ? 'Try: "Excuse me, where is the train station?" or "I am learning Japanese."'
      : "例: 日本語を勉強しています。";
  }

  $("#swap-lang-btn").addEventListener("click", () => {
    state.direction = state.direction === "en-ja" ? "ja-en" : "en-ja";
    updateDirectionUI();
  });

  inputEl.addEventListener("input", () => {
    $("#char-count").textContent = `${inputEl.value.length} / 500`;
  });

  $("#clear-input-btn").addEventListener("click", () => {
    inputEl.value = "";
    $("#char-count").textContent = "0 / 500";
    outputEl.innerHTML = '<span class="placeholder-text">Translation will appear here...</span>';
    romajiEl.classList.add("hidden");
    meaningEl.classList.add("hidden");
    notesEl.classList.add("hidden");
    sourceEl.textContent = "Ready";
    savePhraseBtn.disabled = true;
    state.lastTranslation = null;
  });

  $$(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (state.direction !== "en-ja") {
        state.direction = "en-ja";
        updateDirectionUI();
      }
      inputEl.value = chip.dataset.phrase;
      $("#char-count").textContent = `${inputEl.value.length} / 500`;
      runTranslation();
    });
  });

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
    const translation = segments
      .filter((s) => Array.isArray(s) && typeof s[0] === "string")
      .map((s) => s[0])
      .join("");

    // dt=rm provides romaji in segment[2] for ja target (or segment[3] for ja source)
    let romaji = "";
    if (direction === "en-ja") {
      romaji = segments.map((s) => (Array.isArray(s) && typeof s[2] === "string" ? s[2] : "")).join(" ").trim();
    } else {
      romaji = segments.map((s) => (Array.isArray(s) && typeof s[3] === "string" ? s[3] : "")).join(" ").trim();
    }

    if (!translation) throw new Error("Empty translation");

    // Back-translate Japanese -> English so the learner sees what the translation means in English
    let englishMeaning = "";
    if (direction === "en-ja") {
      try {
        const backUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=en&dt=t&q=${encodeURIComponent(translation)}`;
        const backRes = await fetch(backUrl);
        if (backRes.ok) {
          const backData = await backRes.json();
          const backSegs = Array.isArray(backData?.[0]) ? backData[0] : [];
          englishMeaning = backSegs
            .filter((s) => Array.isArray(s) && typeof s[0] === "string")
            .map((s) => s[0])
            .join("")
            .trim();
        }
      } catch {
        // Ignore back-translation failure and fall back to original English text
      }
    }

    return {
      translation,
      romaji,
      englishMeaning,
      note: "",
      source: "Google Translate"
    };
  }

  function hasJapaneseChars(str) {
    return /[\u3040-\u30ff\u4e00-\u9faf]/.test(str);
  }

  async function translateWithMyMemory(text, direction) {
    const pair = direction === "en-ja" ? "en|ja" : "ja|en";
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${pair}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    const data = await res.json();

    let translated = data?.responseData?.translatedText || "";
    if (direction === "en-ja" && !hasJapaneseChars(translated) && Array.isArray(data?.matches)) {
      const better = data.matches.find(
        (m) => m?.translation && m["created-by"] !== "demo" && hasJapaneseChars(m.translation)
      );
      if (better) translated = better.translation;
    }

    const romaji = direction === "en-ja" && hasJapaneseChars(translated) && !hasKanji(translated)
      ? kanaToRomaji(translated)
      : "";
    return {
      translation: translated,
      romaji,
      note: direction === "en-ja" && hasKanji(translated)
        ? "Tip: Click 'Listen' to hear kanji pronunciation, or add a Gemini key in Engine for full furigana & grammar notes."
        : "",
      source: "MyMemory Translation API"
    };
  }

  async function runTranslation() {
    const text = inputEl.value.trim();
    if (!text) return;

    sourceEl.textContent = "Translating...";
    outputEl.textContent = "...";
    romajiEl.classList.add("hidden");
    meaningEl.classList.add("hidden");
    notesEl.classList.add("hidden");

    try {
      let result = null;
      const normalized = text.toLowerCase();

      if (state.geminiKey) {
        result = await translateWithGemini(text, state.direction);
      } else if (state.direction === "en-ja" && BUILTIN_PHRASES[normalized]) {
        const hit = BUILTIN_PHRASES[normalized];
        result = {
          translation: hit.jp,
          romaji: hit.romaji,
          note: hit.note,
          source: "Built-in Phrasebook"
        };
      } else {
        try {
          result = await translateWithGoogleGTX(text, state.direction);
        } catch {
          result = await translateWithMyMemory(text, state.direction);
        }
      }

      displayTranslation(text, result);
    } catch (err) {
      outputEl.textContent = "Could not reach translation service. Try one of the quick phrases or check your connection.";
      sourceEl.textContent = `Error: ${err.message}`;
      savePhraseBtn.disabled = true;
    }
  }

  function displayTranslation(originalText, result) {
    outputEl.textContent = result.translation;
    if (result.romaji) {
      romajiEl.textContent = `Romaji: ${result.romaji}`;
      romajiEl.classList.remove("hidden");
    } else {
      romajiEl.classList.add("hidden");
    }

    const englishText = state.direction === "en-ja"
      ? (result.englishMeaning || originalText)
      : result.translation;
    meaningEl.textContent = state.direction === "en-ja"
      ? `In English: "${englishText}"`
      : `Japanese input: ${originalText}`;
    meaningEl.classList.remove("hidden");

    if (result.note) {
      notesEl.textContent = result.note;
      notesEl.classList.remove("hidden");
    } else {
      notesEl.classList.add("hidden");
    }

    sourceEl.textContent = `Source: ${result.source}`;
    const jpText = state.direction === "en-ja" ? result.translation : originalText;
    const enText = state.direction === "en-ja" ? originalText : result.translation;

    state.lastTranslation = {
      jp: jpText,
      en: enText,
      romaji: result.romaji || "",
      note: result.note || ""
    };
    savePhraseBtn.disabled = false;
    savePhraseBtn.textContent = "+ Save to Flashcards";

    // Add to recent history
    state.history.unshift({
      src: originalText,
      tgt: result.translation,
      romaji: result.romaji || "",
      direction: state.direction
    });
    state.history = state.history.slice(0, 8);
    localStorage.setItem("nihongo_history", JSON.stringify(state.history));
    renderHistory();
  }

  $("#translate-btn").addEventListener("click", runTranslation);
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      runTranslation();
    }
  });

  $("#speak-btn").addEventListener("click", () => {
    const jp = state.direction === "en-ja" ? outputEl.textContent : inputEl.value;
    speakJapanese(jp, 1.0);
  });

  $("#speak-slow-btn").addEventListener("click", () => {
    const jp = state.direction === "en-ja" ? outputEl.textContent : inputEl.value;
    speakJapanese(jp, 0.65);
  });

  $("#copy-btn").addEventListener("click", async () => {
    const txt = outputEl.textContent;
    if (!txt || txt.includes("will appear here")) return;
    await navigator.clipboard.writeText(txt);
    $("#copy-btn").textContent = "Copied!";
    setTimeout(() => { $("#copy-btn").textContent = "Copy"; }, 1200);
  });

  savePhraseBtn.addEventListener("click", () => {
    if (!state.lastTranslation) return;
    const exists = state.savedCards.some((c) => c.jp === state.lastTranslation.jp);
    if (!exists) {
      state.savedCards.unshift(state.lastTranslation);
      localStorage.setItem("nihongo_saved_cards", JSON.stringify(state.savedCards));
    }
    savePhraseBtn.textContent = "✓ Saved!";
    savePhraseBtn.disabled = true;
    if (state.deckKey === "saved") renderFlashcards();
  });

  function renderHistory() {
    const list = $("#history-list");
    if (!state.history.length) {
      list.innerHTML = '<p class="muted small">Your recent translations will appear here.</p>';
      return;
    }
    list.innerHTML = "";
    state.history.forEach((item) => {
      const row = document.createElement("div");
      row.className = "history-item";
      row.innerHTML = `
        <div>
          <div class="small muted">${escapeHtml(item.src)}</div>
          <div class="jp-text"><strong>${escapeHtml(item.tgt)}</strong></div>
        </div>
        <span class="small muted">${item.direction === "en-ja" ? "EN→JA" : "JA→EN"}</span>
      `;
      row.addEventListener("click", () => {
        state.direction = item.direction;
        updateDirectionUI();
        inputEl.value = item.src;
        outputEl.textContent = item.tgt;
        if (item.romaji) {
          romajiEl.textContent = `Romaji: ${item.romaji}`;
          romajiEl.classList.remove("hidden");
        } else {
          romajiEl.classList.add("hidden");
        }
      });
      list.appendChild(row);
    });
  }

  $("#clear-history-btn").addEventListener("click", () => {
    state.history = [];
    localStorage.removeItem("nihongo_history");
    renderHistory();
  });

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  renderHistory();

  // ===== Kana Lab =====
  function renderKanaGrid() {
    const grid = $("#kana-grid");
    grid.innerHTML = "";
    const isHiragana = state.kanaMode === "hiragana";

    KANA_DATA.forEach((item, idx) => {
      const cell = document.createElement("button");
      if (!item) {
        cell.className = "kana-cell empty";
        cell.disabled = true;
        grid.appendChild(cell);
        return;
      }
      const ch = isHiragana ? item.h : item.k;
      cell.className = `kana-cell ${idx === state.selectedKanaIndex ? "selected" : ""}`;
      cell.innerHTML = `
        <span class="kana-char jp-text">${ch}</span>
        <span class="kana-sub">${item.r}</span>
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
    const ch = state.kanaMode === "katakana" ? item.k : item.h;
    $("#detail-char").textContent = ch;
    $("#detail-romaji").textContent = item.r;
    $("#detail-tip").textContent = item.tip;
    $("#detail-example").textContent = item.ex;
  }

  $("#detail-speak-btn").addEventListener("click", () => {
    speakJapanese($("#detail-char").textContent, 0.9);
  });

  function nextQuizQuestion() {
    state.quiz.locked = false;
    $("#quiz-feedback").textContent = "";
    const pool = KANA_DATA.filter(Boolean);
    const answer = pool[Math.floor(Math.random() * pool.length)];
    const useKatakana = Math.random() > 0.5;
    state.quiz.current = { ...answer, char: useKatakana ? answer.k : answer.h };

    // Pick 3 distractors
    const distractors = [];
    while (distractors.length < 3) {
      const cand = pool[Math.floor(Math.random() * pool.length)];
      if (cand.r !== answer.r && !distractors.some((d) => d.r === cand.r)) {
        distractors.push(cand);
      }
    }
    const options = [answer, ...distractors].sort(() => Math.random() - 0.5);

    $("#quiz-prompt").textContent = state.quiz.current.char;
    const optsEl = $("#quiz-options");
    optsEl.innerHTML = "";
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.className = "quiz-opt";
      btn.textContent = opt.r;
      btn.addEventListener("click", () => handleQuizAnswer(btn, opt.r === answer.r));
      optsEl.appendChild(btn);
    });
  }

  function handleQuizAnswer(btn, isCorrect) {
    if (state.quiz.locked) return;
    state.quiz.locked = true;
    state.quiz.total += 1;

    if (isCorrect) {
      state.quiz.score += 1;
      state.quiz.streak += 1;
      btn.classList.add("correct");
      $("#quiz-feedback").textContent = `Correct! ${state.quiz.current.char} = "${state.quiz.current.r}"`;
      speakJapanese(state.quiz.current.char, 0.95);
    } else {
      state.quiz.streak = 0;
      btn.classList.add("wrong");
      $("#quiz-feedback").textContent = `Not quite — ${state.quiz.current.char} is "${state.quiz.current.r}"`;
    }

    $("#quiz-score").textContent = state.quiz.score;
    $("#quiz-total").textContent = state.quiz.total;
    $("#quiz-streak").textContent = state.quiz.streak;

    setTimeout(nextQuizQuestion, 1100);
  }

  $$(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.kanaMode = btn.dataset.kanaMode;

      if (state.kanaMode === "quiz") {
        $("#kana-chart-view").classList.add("hidden");
        $("#kana-quiz-view").classList.remove("hidden");
        nextQuizQuestion();
      } else {
        $("#kana-chart-view").classList.remove("hidden");
        $("#kana-quiz-view").classList.add("hidden");
        renderKanaGrid();
        renderKanaDetail();
      }
    });
  });

  renderKanaGrid();
  renderKanaDetail();

  // ===== Flashcards =====
  function getActiveDeck() {
    if (state.deckKey === "saved") {
      return state.savedCards.length
        ? state.savedCards
        : [{ jp: "まだありません", romaji: "Mada arimasen", en: "No saved phrases yet", note: "Translate something and click '+ Save to Flashcards'!" }];
    }
    return VOCAB_DECKS[state.deckKey] || VOCAB_DECKS.greetings;
  }

  function renderFlashcards() {
    const deck = getActiveDeck();
    if (state.cardIndex >= deck.length) state.cardIndex = 0;
    const card = deck[state.cardIndex];

    $("#flashcard").classList.remove("flipped");
    $("#fc-category").textContent = $("#deck-select").selectedOptions[0].text;
    $("#fc-jp").textContent = card.jp;
    $("#fc-romaji").textContent = card.romaji || "";
    $("#fc-en").textContent = card.en;
    $("#fc-note").textContent = card.note || "";

    $("#deck-counter").textContent = `Card ${state.cardIndex + 1} of ${deck.length}`;
    $("#deck-progress-bar").style.width = `${((state.cardIndex + 1) / deck.length) * 100}%`;

    // Render full list below
    const table = $("#vocab-table");
    table.innerHTML = "";
    deck.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "vocab-row";
      row.innerHTML = `
        <span class="jp-text"><strong>${escapeHtml(item.jp)}</strong></span>
        <span class="muted small">${escapeHtml(item.romaji || "")}</span>
        <span>${escapeHtml(item.en)}</span>
        <span class="small muted">🔊</span>
      `;
      row.addEventListener("click", () => {
        state.cardIndex = idx;
        renderFlashcards();
        speakJapanese(item.jp, 0.95);
      });
      table.appendChild(row);
    });
  }

  $("#deck-select").addEventListener("change", (e) => {
    state.deckKey = e.target.value;
    state.cardIndex = 0;
    renderFlashcards();
  });

  $("#flashcard").addEventListener("click", () => {
    $("#flashcard").classList.toggle("flipped");
  });

  $("#fc-flip-btn").addEventListener("click", () => {
    $("#flashcard").classList.toggle("flipped");
  });

  $("#fc-speak-btn").addEventListener("click", () => {
    const deck = getActiveDeck();
    speakJapanese(deck[state.cardIndex].jp, 0.95);
  });

  $("#fc-next-btn").addEventListener("click", () => {
    const deck = getActiveDeck();
    state.cardIndex = (state.cardIndex + 1) % deck.length;
    renderFlashcards();
  });

  $("#fc-prev-btn").addEventListener("click", () => {
    const deck = getActiveDeck();
    state.cardIndex = (state.cardIndex - 1 + deck.length) % deck.length;
    renderFlashcards();
  });

  document.addEventListener("keydown", (e) => {
    if (!$("#tab-vocab").classList.contains("active")) return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
    if (e.code === "Space") {
      e.preventDefault();
      $("#flashcard").classList.toggle("flipped");
    } else if (e.code === "ArrowRight") {
      $("#fc-next-btn").click();
    } else if (e.code === "ArrowLeft") {
      $("#fc-prev-btn").click();
    }
  });

  renderFlashcards();
})();
