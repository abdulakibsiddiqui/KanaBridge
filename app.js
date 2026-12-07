import {
  applyReviewRating,
  createProgress,
  formatReviewTime,
  getDueItemIds,
  getCombinedDueItems,
  getMeetStartCount,
  gradeLessonTest,
  gradeUnitTestOut,
  isLessonUnlocked,
  localDayKey,
  migrateProgress,
  recordStudyDay,
  startMeet
} from "./course-core.mjs";

const STORAGE_KEY = "kanabridge_course_v1";
const THEME_KEY = "nihongo_theme";
const APP_SCREENS = ["path", "lesson", "result", "review", "progress", "settings"];
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const byId = (id) => document.getElementById(id);

let kanaData;
let lessonsData;
let meetWordsData;
let mnemonicsData;
let kanjiVGData;
let sourcesData;
let courseRegistry;
let activeCourseId = "course:hiragana";
let progress;
let activeScreen = "path";
let reviewSession = null;
let lastResult = null;
let dataById;
let wordsById;
let meetExamplesByKana;
let mnemonicsById;
let unit;
let lessonById;
let strokeInline;
let strokeRequestId = 0;
let traceContext;
let traceDrawing = false;
let traceHasInk = false;
let calmMode = false;
let reducedMotion;
let backgroundFrame = 0;
let backgroundLastFrame = 0;
let backgroundSlowFrames = 0;
let backgroundParticles = [];
let backgroundMarks = [];
let backgroundHidden = document.hidden;
let backgroundDark = false;
let backgroundFocus = false;
const mouse = { x: -9999, y: -9999 };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function showAppStatus(message, isError = false) {
  const status = byId("app-status");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("status-error", isError);
}

function normalizeProgress(saved) {
  if (!saved || typeof saved !== "object" || ![1, 2].includes(saved.version)) {
    throw new Error("Saved course progress has an unsupported format.");
  }
  const fresh = createProgress();
  const merged = { ...fresh, ...saved };
  merged.items = saved.items && typeof saved.items === "object" ? saved.items : {};
  merged.passedLessons = saved.passedLessons && typeof saved.passedLessons === "object" ? saved.passedLessons : {};
  merged.passedUnits = saved.passedUnits && typeof saved.passedUnits === "object" ? saved.passedUnits : {};
  merged.unitTestOutAttempts = saved.unitTestOutAttempts && typeof saved.unitTestOutAttempts === "object" ? saved.unitTestOutAttempts : {};
  merged.lessonAttempts = saved.lessonAttempts && typeof saved.lessonAttempts === "object" ? saved.lessonAttempts : {};
  merged.dailyMeetStarts = saved.dailyMeetStarts && typeof saved.dailyMeetStarts === "object" ? saved.dailyMeetStarts : {};
  merged.studyDays = Array.isArray(saved.studyDays)
    ? [...new Set(saved.studyDays.filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)))].sort()
    : [];
  merged.settings = { ...fresh.settings, ...(saved.settings ?? {}) };
  if (![5, 10, 20].includes(Number(merged.settings.dailyNewLimit))) merged.settings.dailyNewLimit = 10;
  merged.settings.dailyNewLimit = Number(merged.settings.dailyNewLimit);
  merged.settings.practiceAnyway = Boolean(merged.settings.practiceAnyway);
  merged.settings.calmMode = Boolean(merged.settings.calmMode);
  if (!merged.lessonSession || typeof merged.lessonSession !== "object") merged.lessonSession = null;
  return merged;
}

function loadProgress() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    showAppStatus(`Saved progress is unavailable in this browser: ${error.message}`, true);
    return createProgress();
  }
  if (!raw) return createProgress();
  try {
    const parsed = JSON.parse(raw);
    if (parsed.version === 1) {
      const backupKey = `${STORAGE_KEY}_backup_v1`;
      if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey, raw);
      const migrated = normalizeProgress(migrateProgress(parsed));
      const serialized = JSON.stringify(migrated);
      // Validate before replacing the legacy record; backup remains available.
      normalizeProgress(JSON.parse(serialized));
      localStorage.setItem(STORAGE_KEY, serialized);
      return migrated;
    }
    return normalizeProgress(parsed);
  } catch (error) {
    showAppStatus(`Saved progress could not be read: ${error.message}. New progress will be kept separately.`, true);
    return createProgress();
  }
}

function saveProgress() {
  try {
    progress.courseProgress ??= {};
    progress.courseProgress[activeCourseId] ??= { items: {} };
    progress.courseProgress[activeCourseId].items = Object.fromEntries(
      Object.entries(progress.items).filter(([id]) => dataById?.has(id))
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch (error) {
    showAppStatus(`Progress could not be saved: ${error.message}`, true);
    return false;
  }
}

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  return response.json();
}

function itemState(itemId) {
  return progress.items[itemId]?.state ?? "new";
}

function itemFor(itemId) {
  const item = dataById.get(itemId);
  if (!item) throw new Error(`Course data is missing kana item ${itemId}.`);
  return item;
}

function currentLesson() {
  const session = progress.lessonSession;
  if (!session || session.type !== "lesson" || (session.courseId && session.courseId !== activeCourseId)) return null;
  return lessonById.get(session.lessonId) ?? null;
}

function nextLesson() {
  if (progress.lessonSession?.type === "lesson") {
    const active = lessonById.get(progress.lessonSession.lessonId);
    if (active) return active;
  }
  const index = unit.lessons.findIndex((lesson, lessonIndex) =>
    !progress.passedLessons[lesson.id] && isLessonUnlocked(unit, lessonIndex, progress)
  );
  return index < 0 ? null : unit.lessons[index];
}

function setScreen(screen) {
  if (!APP_SCREENS.includes(screen)) return;
  activeScreen = screen;
  document.documentElement.dataset.screen = screen;
  window.scrollTo(0, 0);
  for (const candidate of APP_SCREENS) {
    const panel = byId(`screen-${candidate}`);
    panel?.classList.toggle("active", candidate === screen);
    panel?.setAttribute("aria-hidden", candidate === screen ? "false" : "true");
  }
  const navScreen = screen === "result" ? "path" : screen;
  for (const button of $$("[data-screen-target]")) {
    const selected = button.dataset.screenTarget === navScreen;
    button.classList.toggle("active", selected);
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (screen === "path") renderPath();
  if (screen === "review") renderReview();
  if (screen === "progress") renderProgress();
  if (screen === "settings") renderSettings();
  updateBackgroundScene();
}

function getPassedCount() {
  return Object.values(progress.items).filter((entry) =>
    entry.state === "learning" || entry.state === "known"
  ).length;
}

function renderPath() {
  const course = courseRegistry?.courses.find((entry) => entry.id === activeCourseId);
  if (course) {
    byId("path-title").textContent = course.displayName;
    byId("course-select").value = course.id;
    const label = course.displayName;
    byId("path-progressbar").setAttribute("aria-label", `${label} item progress`);
    byId("lesson-unit-label").textContent = label.toUpperCase();
    byId("course-select").replaceChildren(...courseRegistry.courses.map((entry) => {
      const option = document.createElement("option");
      option.value = entry.id;
      option.textContent = entry.available ? entry.displayName : `${entry.displayName} (coming soon)`;
      option.disabled = !entry.available;
      return option;
    }));
    byId("course-select").value = course.id;
  }
  const limit = progress.settings.dailyNewLimit;
  const dailyCount = getMeetStartCount(progress);
  const dueItems = getDueItemIds(progress);
  const passedCount = getPassedCount();
  const isResumingTestOut = progress.lessonSession?.type === "test-out";
  const upcoming = nextLesson();
  const upcomingItem = upcoming ? itemFor(upcoming.newItems[0]) : kanaData.items[0];

  byId("path-kana").textContent = upcomingItem.character;
  byId("path-due-count").textContent = String(dueItems.length);
  byId("path-new-count").textContent = String(dailyCount);
  byId("path-new-limit").textContent = String(limit);
  byId("path-progress-label").textContent = `${passedCount} of ${kanaData.items.length}`;
  byId("path-progress-fill").style.width = `${(passedCount / kanaData.items.length) * 100}%`;
  byId("path-progressbar").setAttribute("aria-valuenow", String(passedCount));
  byId("continue-btn").textContent = isResumingTestOut
    ? "Continue Test out"
    : upcoming ? "Continue" : dueItems.length ? "Review due kana" : "Path complete";
  byId("test-out-btn").disabled = Boolean(progress.passedUnits[unit.id]);

  const map = byId("lesson-map");
  map.innerHTML = unit.lessons.map((lesson, index) => {
    const passed = Boolean(progress.passedLessons[lesson.id]);
    const unlocked = isLessonUnlocked(unit, index, progress);
    const selected = progress.lessonSession?.lessonId === lesson.id;
    const characters = lesson.newItems.map((itemId) => itemFor(itemId).character).join(" ");
    const status = passed ? "Passed" : selected ? "In progress" : unlocked ? "Ready" : "Locked";
    return `<button class="lesson-tile${passed ? " is-passed" : ""}${selected ? " is-current" : ""}" type="button" data-lesson-id="${escapeHtml(lesson.id)}"${unlocked ? "" : " disabled"} aria-label="Lesson ${index + 1}: ${escapeHtml(lesson.title)}, ${status}">
      <span class="lesson-number">${String(index + 1).padStart(2, "0")}</span>
      <span><span class="lesson-name">${escapeHtml(lesson.title)}</span><span class="lesson-items">${escapeHtml(characters)}</span></span>
      ${passed ? '<span class="hanko-stamp" aria-label="Passed">PASSED</span>' : `<span class="lesson-lock">${status}</span>`}
    </button>`;
  }).join("");

  for (const button of map.querySelectorAll("[data-lesson-id]")) {
    button.addEventListener("click", () => startLesson(button.dataset.lessonId));
  }
}

function renderSettings() {
  byId("daily-limit").value = String(progress.settings.dailyNewLimit);
  byId("practice-anyway-toggle").checked = progress.settings.practiceAnyway;
  byId("calm-mode-toggle").checked = progress.settings.calmMode;
}

function newLessonSession(lessonId) {
  return {
    type: "lesson",
    lessonId,
    phase: "meet",
    meetIndex: 0,
    practiceIndex: 0,
    testIndex: 0,
    responses: {},
    choices: {}
  };
}

function startLesson(lessonId, retry = false) {
  const lesson = lessonById.get(lessonId);
  if (!lesson) {
    showAppStatus(`Lesson data is missing: ${lessonId}`, true);
    return;
  }
  const index = unit.lessons.findIndex((candidate) => candidate.id === lessonId);
  if (!isLessonUnlocked(unit, index, progress) && !retry) {
    showAppStatus("Pass the previous lesson before starting this one.", true);
    return;
  }
  if (!retry && progress.lessonSession?.lessonId === lessonId) {
    progress.lessonSession = normalizeLessonSession(progress.lessonSession, lesson);
  } else {
    progress.lessonSession = newLessonSession(lessonId);
  }
  progress.lessonSession.courseId = activeCourseId;
  saveProgress();
  setScreen("lesson");
  renderLesson();
}

function normalizeLessonSession(session, lesson) {
  const normalized = { ...newLessonSession(lesson.id), ...session };
  normalized.responses = session.responses && typeof session.responses === "object" ? session.responses : {};
  normalized.choices = session.choices && typeof session.choices === "object" ? session.choices : {};
  if (!["meet", "practice", "test"].includes(normalized.phase)) normalized.phase = "meet";
  normalized.meetIndex = Math.min(Math.max(0, normalized.meetIndex), lesson.newItems.length - 1);
  normalized.practiceIndex = Math.min(Math.max(0, normalized.practiceIndex), lesson.newItems.length - 1);
  normalized.testIndex = Math.min(Math.max(0, normalized.testIndex), lesson.testPrompts.length - 1);
  return normalized;
}

function updateLessonProgress() {
  const session = progress.lessonSession;
  const lesson = currentLesson();
  if (!session || !lesson) return;
  const stepCount = session.phase === "meet"
    ? lesson.newItems.length
    : session.phase === "practice"
      ? lesson.newItems.length
      : lesson.testPrompts.length;
  const stepIndex = session.phase === "meet"
    ? session.meetIndex
    : session.phase === "practice"
      ? session.practiceIndex
      : session.testIndex;
  const overallPhaseIndex = session.phase === "meet"
    ? stepIndex
    : session.phase === "practice"
      ? lesson.newItems.length + stepIndex
      : lesson.newItems.length * 2 + stepIndex;
  const overallTotal = lesson.newItems.length * 2 + lesson.testPrompts.length;
  const percentage = (overallPhaseIndex / overallTotal) * 100;
  byId("lesson-title").textContent = lesson.title;
  byId("lesson-position").textContent = `Lesson ${unit.lessons.indexOf(lesson) + 1} of ${unit.lessons.length}`;
  byId("lesson-phase-label").textContent = session.phase === "test" ? "Test" : `${session.phase[0].toUpperCase()}${session.phase.slice(1)}`;
  byId("lesson-step-count").textContent = `${stepIndex + 1} of ${stepCount}`;
  byId("lesson-progress-fill").style.width = `${percentage}%`;
  byId("lesson-progressbar").setAttribute("aria-valuemax", String(overallTotal));
  byId("lesson-progressbar").setAttribute("aria-valuenow", String(overallPhaseIndex));

  for (const phase of ["meet", "practice", "test"]) {
    byId(`${phase}-step`)?.classList.toggle("hidden", session.phase !== phase);
  }
}

function renderLesson() {
  const session = progress.lessonSession;
  if (!session) {
    setScreen("path");
    return;
  }
  if (session.type === "test-out") {
    renderTestOut();
    return;
  }
  const lesson = currentLesson();
  if (!lesson) {
    showAppStatus("The active lesson could not be restored.", true);
    progress.lessonSession = null;
    saveProgress();
    setScreen("path");
    return;
  }
  updateLessonProgress();
  if (session.phase === "meet") renderMeet(lesson, session);
  if (session.phase === "practice") renderPractice(lesson, session);
  if (session.phase === "test") renderTest(lesson.testPrompts, session, "lesson");
}

function showMeetGate() {
  byId("meet-learning-content").classList.add("hidden");
  byId("meet-cap-gate").classList.remove("hidden");
  byId("meet-next").classList.add("hidden");
}

function hideMeetGate() {
  byId("meet-learning-content").classList.remove("hidden");
  byId("meet-cap-gate").classList.add("hidden");
  byId("meet-next").classList.remove("hidden");
}

function renderMeet(lesson, session) {
  const itemId = lesson.newItems[session.meetIndex];
  const item = itemFor(itemId);
  const meetStart = startMeet(
    progress,
    itemId,
    progress.settings.dailyNewLimit,
    progress.settings.practiceAnyway
  );
  if (!meetStart.started) {
    showMeetGate();
    byId("meet-kana").textContent = item.character;
    byId("meet-romaji").textContent = item.hepburn ?? "";
    byId("meet-mnemonic").textContent = mnemonicsById.get(itemId);
    byId("meet-small-use").classList.toggle("hidden", item.kind !== "sokuon");
    byId("meet-small-use").textContent = item.kind === "sokuon" ? "This small mark doubles the consonant that follows." : "";
    byId("meet-word").classList.add("hidden");
    byId("pattern-card").classList.toggle("hidden", !(lesson.patterns?.length));
    setStroke(itemId);
    return;
  }
  hideMeetGate();
  const studyDayRecorded = recordStudyDay(progress);
  if (meetStart.counted || studyDayRecorded) saveProgress();

  byId("meet-kana").textContent = item.character;
  byId("meet-romaji").textContent = item.hepburn ?? "";
  byId("meet-mnemonic").textContent = mnemonicsById.get(itemId);
  byId("meet-small-use").classList.toggle("hidden", item.kind !== "sokuon");
  byId("meet-small-use").textContent = item.kind === "sokuon" ? "This small mark doubles the consonant that follows." : "";
  const example = meetExamplesByKana.get(itemId);
  const word = example ? wordsById.get(example.wordId) : null;
  byId("meet-word").classList.toggle("hidden", !example || !word);
  if (example && word) {
    byId("meet-word-reading").textContent = example.reading;
    byId("meet-word-gloss").textContent = word.gloss;
  }

  const pattern = lesson.patterns?.[0];
  byId("pattern-card").classList.toggle("hidden", !pattern);
  if (pattern) {
    byId("pattern-instruction").textContent = pattern.instruction;
    byId("pattern-examples").textContent = pattern.examples.join("　");
  }

  byId("meet-next").textContent = session.meetIndex + 1 < lesson.newItems.length ? "Next kana" : "Start Practice";
  setStroke(itemId);
}

async function setStroke(itemId) {
  const requestId = ++strokeRequestId;
  strokeInline = byId("stroke-inline");
  const stage = byId("meet-glyph-stage");
  strokeInline.replaceChildren();
  stage.classList.remove("has-stroke-art");
  byId("stroke-status").textContent = "";
  const relativePath = kanjiVGData.strokes[itemId];
  strokeInline.setAttribute("aria-label", `Animated stroke order for ${itemFor(itemId).character}`);
  if (!relativePath) {
    byId("stroke-status").textContent = "Stroke order isn't available here, but the kana is ready to study.";
    return;
  }
  try {
    const response = await fetch(`./data/${relativePath}`);
    if (!response.ok) throw new Error(`Stroke artwork returned ${response.status}.`);
    const source = await response.text();
    const svgStart = source.indexOf("<svg");
    const svgMarkup = svgStart < 0 ? "" : source.slice(svgStart).trimStart();
    if (!svgMarkup.startsWith("<svg")) throw new Error("Stroke artwork has no SVG root.");
    const parsed = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
    const svg = parsed.documentElement;
    if (svg.localName !== "svg" || parsed.querySelector("parsererror")) {
      throw new Error("Stroke artwork is not valid SVG.");
    }
    const paths = [...svg.querySelectorAll("path[id]")].filter((path) => /-s\d+$/.test(path.id));
    if (paths.length === 0) throw new Error("Stroke artwork has no ordered paths.");
    if (requestId !== strokeRequestId) return;
    strokeInline.replaceChildren(document.importNode(svg, true));
    stage.classList.add("has-stroke-art");
    animateStrokeOrder();
  } catch (error) {
    if (requestId !== strokeRequestId) return;
    console.error("Could not load KanjiVG stroke artwork.", error);
    strokeInline.replaceChildren();
    stage.classList.remove("has-stroke-art");
    byId("stroke-status").textContent = "Stroke order couldn't load. Your kana is still here to study.";
  }
}

function animateStrokeOrder() {
  const paths = [...strokeInline.querySelectorAll("path[id]")].filter((path) => /-s\d+$/.test(path.id));
  if (paths.length === 0) {
    byId("meet-glyph-stage").classList.remove("has-stroke-art");
    strokeInline.replaceChildren();
    byId("stroke-status").textContent = "Stroke order couldn't load. Your kana is still here to study.";
    return;
  }
  try {
    const shouldReduceMotion = calmMode || reducedMotion?.matches;
    paths.forEach((path, index) => {
      const length = path.getTotalLength();
      path.style.transition = "none";
      path.style.strokeDasharray = `${length}`;
      path.style.strokeDashoffset = `${length}`;
      if (shouldReduceMotion) {
        path.style.strokeDasharray = "none";
        path.style.strokeDashoffset = "0";
        return;
      }
      requestAnimationFrame(() => {
        window.setTimeout(() => {
          path.style.transition = "stroke-dashoffset 560ms ease-out";
          path.style.strokeDashoffset = "0";
        }, index * 480);
      });
    });
    byId("stroke-status").textContent = "";
  } catch (error) {
    console.error("Could not animate KanjiVG stroke artwork.", error);
    byId("meet-glyph-stage").classList.remove("has-stroke-art");
    strokeInline.replaceChildren();
    byId("stroke-status").textContent = "Stroke order couldn't load. Your kana is still here to study.";
  }
}

function renderPractice(lesson, session) {
  const itemId = lesson.newItems[session.practiceIndex];
  const item = itemFor(itemId);
  byId("trace-target").textContent = item.character;
  byId("trace-status").textContent = "Draw the character, then check your trace.";
  byId("trace-self-check").classList.add("hidden");
  byId("trace-finish").classList.remove("hidden");
  resetTraceCanvas();
}

function resetTraceCanvas() {
  const canvas = byId("trace-canvas");
  if (!canvas || !traceContext) return;
  traceHasInk = false;
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.height = Math.max(1, Math.round(rect.height * ratio));
  traceContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  traceContext.clearRect(0, 0, rect.width, rect.height);
  traceContext.lineCap = "round";
  traceContext.lineJoin = "round";
  traceContext.lineWidth = 6;
  traceContext.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
}

function setupTraceCanvas() {
  const canvas = byId("trace-canvas");
  traceContext = canvas?.getContext("2d") ?? null;
  if (!canvas || !traceContext) return;
  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    traceDrawing = true;
    traceHasInk = true;
    canvas.setPointerCapture(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    traceContext.beginPath();
    traceContext.moveTo(event.clientX - rect.left, event.clientY - rect.top);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!traceDrawing) return;
    const rect = canvas.getBoundingClientRect();
    traceContext.lineTo(event.clientX - rect.left, event.clientY - rect.top);
    traceContext.stroke();
  });
  canvas.addEventListener("pointerup", () => { traceDrawing = false; });
  canvas.addEventListener("pointercancel", () => { traceDrawing = false; });
}

function availableItemsForLesson(lesson) {
  const lessonIndex = unit.lessons.indexOf(lesson);
  return unit.lessons
    .slice(0, lessonIndex + 1)
    .flatMap((candidate) => candidate.newItems)
    .map(itemFor);
}

function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function testChoices(item, availableItems) {
  if (item.kind === "sokuon") {
    return [
      "Doubles the next consonant",
      "Extends the vowel",
      "Starts a new syllable",
      "Marks the end of a word"
    ];
  }
  const answer = item.hepburn;
  const readings = [...new Set(availableItems.map((candidate) => candidate.hepburn).filter(Boolean))]
    .filter((reading) => reading !== answer);
  return shuffled([answer, ...shuffled(readings).slice(0, 3)]);
}

function renderTest(promptIds, session, type) {
  const promptId = promptIds[session.testIndex];
  const item = itemFor(promptId);
  const lesson = type === "lesson" ? currentLesson() : null;
  const availableItems = type === "lesson" ? availableItemsForLesson(lesson) : kanaData.items;
  const expectedAnswer = item.kind === "sokuon" ? "Doubles the next consonant" : item.hepburn;
  session.choices ??= {};
  if (!Array.isArray(session.choices[promptId])) {
    session.choices[promptId] = testChoices(item, availableItems);
  }
  const choices = session.choices[promptId];
  const savedResponse = session.responses[promptId];

  byId("test-eyebrow").textContent = type === "test-out" ? "UNIT TEST OUT" : "SCORED TEST";
  byId("test-instruction").textContent = item.kind === "sokuon"
    ? "What does this small mark do?"
    : "Which sound is this?";
  byId("test-kana").textContent = item.character;
  byId("test-listen").disabled = item.kind === "sokuon";
  byId("test-options").innerHTML = choices.map((choice) => {
    const isRight = choice === expectedAnswer;
    const isSelectedWrong = savedResponse && !savedResponse.correct && savedResponse.selected === choice;
    const stateClass = !savedResponse ? "" : isRight ? " correct" : isSelectedWrong ? " wrong" : "";
    const stateText = !savedResponse ? "" : isRight ? " · Correct answer" : isSelectedWrong ? " · Your answer" : "";
    return `<button class="test-option${stateClass}" type="button" data-answer="${escapeHtml(choice)}"${savedResponse ? " disabled" : ""}>${escapeHtml(choice)}${stateText ? `<span class="answer-state">${escapeHtml(stateText)}</span>` : ""}</button>`;
  }).join("");
  byId("test-feedback").textContent = savedResponse
    ? savedResponse.correct ? "✓ Correct." : `✕ Not quite. The answer is ${expectedAnswer}.`
    : "";
  byId("test-feedback").classList.toggle("is-correct", Boolean(savedResponse?.correct));
  byId("test-feedback").classList.toggle("is-wrong", Boolean(savedResponse && !savedResponse.correct));
  byId("test-next").classList.toggle("hidden", !savedResponse);
  byId("test-next").textContent = session.testIndex + 1 < promptIds.length ? "Next" : "See results";
  byId("test-step").classList.remove("hidden");
  byId("meet-step").classList.add("hidden");
  byId("practice-step").classList.add("hidden");
  const courseName = courseRegistry.courses.find((course) => course.id === activeCourseId)?.displayName ?? "Course";
  byId("lesson-title").textContent = type === "test-out" ? `${courseName} test out` : lesson.title;
  byId("lesson-phase-label").textContent = type === "test-out" ? "Test out" : "Test";
  byId("lesson-step-count").textContent = `${session.testIndex + 1} of ${promptIds.length}`;
  byId("lesson-position").textContent = type === "test-out"
    ? "Unit assessment"
    : `Lesson ${unit.lessons.indexOf(lesson) + 1} of ${unit.lessons.length}`;
  const progressValue = session.testIndex;
  const progressTotal = promptIds.length;
  byId("lesson-progress-fill").style.width = `${(progressValue / progressTotal) * 100}%`;
  byId("lesson-progressbar").setAttribute("aria-valuemax", String(progressTotal));
  byId("lesson-progressbar").setAttribute("aria-valuenow", String(progressValue));

  for (const button of byId("test-options").querySelectorAll("[data-answer]")) {
    button.addEventListener("click", () => {
      const answer = button.dataset.answer;
      session.responses[promptId] = {
        correct: answer === expectedAnswer,
        selected: answer
      };
      recordStudyDay(progress);
      saveProgress();
      renderTest(promptIds, session, type);
    });
  }
}

function renderTestOut() {
  const session = progress.lessonSession;
  if (!session || session.type !== "test-out") return;
  const promptIds = unit.lessons.flatMap((lesson) => lesson.newItems);
  renderTest(promptIds, session, "test-out");
}

function finishCurrentTest() {
  const session = progress.lessonSession;
  if (!session) return;
  const lesson = session.type === "lesson" ? currentLesson() : null;
  const promptIds = session.type === "test-out"
    ? unit.lessons.flatMap((candidate) => candidate.newItems)
    : lesson.testPrompts;
  const answers = Object.fromEntries(promptIds.map((id) => [id, session.responses[id]?.correct === true]));
  const result = session.type === "test-out"
    ? gradeUnitTestOut(progress, unit, answers)
    : gradeLessonTest(progress, lesson, answers);
  const missedItemIds = promptIds.filter((id) => answers[id] !== true);
  lastResult = {
    type: session.type,
    lessonId: lesson?.id ?? null,
    correct: result.correct,
    total: result.total,
    passed: result.passed,
    missedItemIds
  };
  saveProgress();
  renderResult();
  setScreen("result");
}

function renderResult() {
  if (!lastResult) return;
  const isTestOut = lastResult.type === "test-out";
  byId("result-eyebrow").textContent = isTestOut ? "UNIT TEST OUT" : "LESSON RESULT";
  byId("result-title").textContent = lastResult.passed ? "A strong step forward" : "Keep practicing";
  byId("result-score").textContent = `${lastResult.correct} of ${lastResult.total} correct`;
  byId("result-stamp").classList.toggle("hidden", !lastResult.passed);
  byId("result-message").textContent = lastResult.passed
    ? "Passed. Correct new items are now Learning and their first review is scheduled in 3 days."
    : `You need ${Math.ceil(lastResult.total * 0.8)} correct to pass. Your Meet starts still count for today.`;
  const missed = byId("missed-kana");
  missed.innerHTML = lastResult.missedItemIds.length
    ? lastResult.missedItemIds.map((id) => {
      const item = itemFor(id);
      return `<div class="missed-item"><strong lang="ja">${escapeHtml(item.character)}</strong><span>${escapeHtml(item.hepburn ?? "small mark")}</span></div>`;
    }).join("")
    : '<p class="muted">No misses this time.</p>';
  byId("result-retry").textContent = isTestOut ? "Retry Test out" : "Retry";
}

function startTestOut() {
  progress.lessonSession = {
    type: "test-out",
    unitId: unit.id,
    testIndex: 0,
    responses: {},
    choices: {}
  };
  recordStudyDay(progress);
  saveProgress();
  setScreen("lesson");
  renderTestOut();
}

function currentPromptIds() {
  const session = progress.lessonSession;
  if (session?.type === "test-out") return unit.lessons.flatMap((lesson) => lesson.newItems);
  const lesson = currentLesson();
  return lesson?.testPrompts ?? [];
}

function moveToNextTestPrompt() {
  const session = progress.lessonSession;
  const prompts = currentPromptIds();
  if (!session || !prompts.length) return;
  if (session.testIndex + 1 >= prompts.length) {
    finishCurrentTest();
    return;
  }
  session.testIndex += 1;
  saveProgress();
  renderLesson();
}

function goToNextMeet() {
  const session = progress.lessonSession;
  const lesson = currentLesson();
  if (!session || !lesson) return;
  if (session.meetIndex + 1 < lesson.newItems.length) {
    session.meetIndex += 1;
    saveProgress();
    renderLesson();
  } else {
    session.phase = "practice";
    session.practiceIndex = 0;
    saveProgress();
    renderLesson();
  }
}

function continuePractice() {
  const session = progress.lessonSession;
  const lesson = currentLesson();
  if (!session || !lesson) return;
  if (session.practiceIndex + 1 < lesson.newItems.length) {
    session.practiceIndex += 1;
    saveProgress();
    renderLesson();
    return;
  }
  session.phase = "test";
  session.testIndex = 0;
  session.responses = {};
  saveProgress();
  renderLesson();
}

function revealStrokeReplay() {
  if (strokeInline?.querySelector("path[id$='-s1']")) animateStrokeOrder();
}

function dueReviewItems() {
  const eligible = [{ id: activeCourseId, items: kanaData.items }];
  return getCombinedDueItems(progress, eligible)
    .sort((left, right) => left.progress.nextReviewAt - right.progress.nextReviewAt)
    .map((record) => record.itemId);
}

function renderReview() {
  const dueIds = dueReviewItems();
  byId("review-due-count").textContent = String(dueIds.length);
  byId("review-new-allowance").textContent =
    `New items today: ${getMeetStartCount(progress)} of ${progress.settings.dailyNewLimit}`;
  const hasSession = Boolean(reviewSession && reviewSession.itemIds[reviewSession.index]);
  byId("review-start").disabled = dueIds.length === 0 && !hasSession;
  byId("review-start").textContent = hasSession ? "Reviewing" : "Start review";
  byId("review-active").classList.toggle("hidden", !hasSession);
  byId("review-empty").classList.toggle("hidden", hasSession || dueIds.length > 0);

  if (!hasSession) {
    if (dueIds.length > 0) {
      byId("review-empty").innerHTML = `<p>${dueIds.length} kana ${dueIds.length === 1 ? "is" : "are"} due for review.</p>`;
    } else if (reviewSession) {
      byId("review-empty").innerHTML = "<p>Review complete. Nothing else is due.</p>";
    } else {
      byId("review-empty").innerHTML = "<p>No kana are due right now.</p>";
    }
    return;
  }

  const itemId = reviewSession.itemIds[reviewSession.index];
  const item = itemFor(itemId);
  const entry = progress.items[itemId];
  byId("review-index").textContent = `Item ${reviewSession.index + 1} of ${reviewSession.itemIds.length}`;
  byId("review-state").textContent = entry.state === "known" ? "Known" : "Learning";
  byId("review-state").classList.toggle("known-pill", entry.state === "known");
  byId("review-kana").textContent = item.character;
  byId("review-answer").classList.toggle("hidden", !reviewSession.revealed);
  byId("review-reveal").classList.toggle("hidden", reviewSession.revealed);
  byId("review-reading").textContent = item.hepburn ?? "Doubles the next consonant";
  byId("review-next-time").textContent = `Current schedule: ${formatReviewTime(entry.nextReviewAt)}`;
}

function beginReview() {
  const itemIds = dueReviewItems();
  if (itemIds.length === 0) return;
  reviewSession = { itemIds, index: 0, revealed: false };
  byId("review-feedback").textContent = "";
  renderReview();
}

function rateReview(rating) {
  if (!reviewSession) return;
  const itemId = reviewSession.itemIds[reviewSession.index];
  try {
    applyReviewRating(progress, itemId, rating);
  } catch (error) {
    byId("review-feedback").textContent = error.message;
    return;
  }
  recordStudyDay(progress);
  saveProgress();
  reviewSession.index += 1;
  reviewSession.revealed = false;
  if (!reviewSession.itemIds[reviewSession.index]) {
    reviewSession = null;
    byId("review-feedback").textContent = "Review complete. Your next reviews are scheduled.";
  }
  renderReview();
}

function renderProgress() {
  const states = kanaData.items.reduce((counts, item) => {
    counts[itemState(item.id)] += 1;
    return counts;
  }, { new: 0, learning: 0, known: 0 });
  const summary = byId("progress-summary");
  summary.innerHTML = [
    ["New", states.new],
    ["Learning", states.learning],
    ["Known", states.known]
  ].map(([label, count]) => `<div class="progress-stat"><span>${label}</span><strong>${count}</strong><span>${courseRegistry.courses.find((course) => course.id === activeCourseId)?.displayName ?? "Course"} items</span></div>`).join("");

  const studyDays = new Set(progress.studyDays);
  let streak = 0;
  const streakDay = new Date();
  if (!studyDays.has(localDayKey(streakDay))) streakDay.setDate(streakDay.getDate() - 1);
  while (studyDays.has(localDayKey(streakDay))) {
    streak += 1;
    streakDay.setDate(streakDay.getDate() - 1);
  }
  byId("study-day-total").textContent = String(studyDays.size);
  byId("study-day-streak").textContent = String(streak);
  byId("study-week").innerHTML = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const day = localDayKey(date);
    const studied = studyDays.has(day);
    const label = date.toLocaleDateString(undefined, { weekday: "short" });
    const today = day === localDayKey();
    return `<div class="week-day${studied ? " is-studied" : ""}${today ? " is-today" : ""}" role="listitem" aria-label="${escapeHtml(label)}${today ? ", today" : ""}${studied ? ", studied" : ", no study"}"><span>${escapeHtml(label)}</span><i aria-hidden="true"></i></div>`;
  }).join("");

  byId("progress-items").innerHTML = kanaData.items.map((item) => {
    const entry = progress.items[item.id];
    const state = itemState(item.id);
    const stamp = state === "known" ? '<span class="hanko-stamp" aria-label="Known">KNOWN</span>' : "";
    const detail = entry?.nextReviewAt ? formatReviewTime(entry.nextReviewAt) : state;
    return `<div class="progress-item"><span class="jp-text" lang="ja">${escapeHtml(item.character)}</span><span class="item-state">${escapeHtml(detail)}</span>${stamp}</div>`;
  }).join("");

  byId("progress-lessons").innerHTML = unit.lessons.map((lesson, index) => {
    const passed = Boolean(progress.passedLessons[lesson.id]);
    const unlocked = isLessonUnlocked(unit, index, progress);
    return `<div class="progress-lesson"><span>${String(index + 1).padStart(2, "0")} · ${escapeHtml(lesson.title)}</span><span>${passed ? "Passed" : unlocked ? "Available" : "Locked"}</span></div>`;
  }).join("");
  const testOutAttempt = progress.unitTestOutAttempts[unit.id];
  byId("progress-testout-status").textContent = testOutAttempt
    ? `Test out: ${testOutAttempt.lastScore} of ${testOutAttempt.total} · ${testOutAttempt.lastPassed ? "Passed" : "Not passed"} · ${testOutAttempt.count} ${testOutAttempt.count === 1 ? "attempt" : "attempts"}`
    : "Test out has not been attempted.";
}

function renderCredits() {
  byId("credits-source-list").innerHTML = sourcesData.sources.map((source) => `
    <article class="credit-card card">
      <h2>${escapeHtml(source.name)}</h2>
      <p>${escapeHtml(source.use)}</p>
      <p class="license-line">License: ${escapeHtml(source.license)}</p>
      ${source.attribution ? `<p>Attribution: ${escapeHtml(source.attribution)}</p>` : ""}
      ${source.revision ? `<p>Revision: <code>${escapeHtml(source.revision)}</code></p>` : ""}
      ${source.sha256 ? `<p>Source SHA-256: <code>${escapeHtml(source.sha256)}</code></p>` : ""}
      <p><a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">Source details ↗</a>${source.licenseUrl ? ` · <a href="${escapeHtml(source.licenseUrl)}" target="_blank" rel="noreferrer">License ↗</a>` : ""}</p>
    </article>
  `).join("");
}

function exportProgress() {
  try {
    const blob = new Blob([`${JSON.stringify(progress, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "kanabridge-progress.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    byId("settings-status").textContent = "Progress exported to a JSON file.";
  } catch (error) {
    byId("settings-status").textContent = `Progress could not be exported: ${error.message}`;
    byId("settings-status").classList.add("status-error");
  }
}

async function importProgress(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const status = byId("settings-status");
  status.classList.remove("status-error");
  try {
    const imported = normalizeProgress(JSON.parse(await file.text()));
    const unknownItems = Object.keys(imported.items).filter((id) => !dataById.has(id));
    if (unknownItems.length) throw new Error(`Unknown kana item: ${unknownItems[0]}`);
    for (const entry of Object.values(imported.items)) {
      if (!["learning", "known"].includes(entry?.state)) throw new Error("An item has an invalid learning state.");
    }
    if (imported.lessonSession?.type === "lesson" && !lessonById.has(imported.lessonSession.lessonId)) {
      throw new Error("The backup refers to a lesson that is not in this course.");
    }
    if (imported.lessonSession?.type === "test-out" && imported.lessonSession.unitId !== unit.id) {
      throw new Error("The backup refers to a unit that is not in this course.");
    }
    if (imported.lessonSession && !["lesson", "test-out"].includes(imported.lessonSession.type)) {
      throw new Error("The backup has an invalid active session.");
    }
    progress = imported;
    if (!saveProgress()) throw new Error("The browser could not save the imported progress.");
    applyCalmMode();
    renderPath();
    renderSettings();
    status.textContent = "Progress imported and saved in this browser.";
  } catch (error) {
    status.textContent = `Progress could not be imported: ${error.message}`;
    status.classList.add("status-error");
  } finally {
    event.target.value = "";
  }
}

function resetProgress() {
  if (!window.confirm("Reset all KanaBridge course progress and preferences saved in this browser?")) return;
  progress = createProgress();
  lastResult = null;
  reviewSession = null;
  if (!saveProgress()) {
    byId("settings-status").textContent = "Progress was reset for this page, but the browser could not save it.";
    byId("settings-status").classList.add("status-error");
    return;
  }
  applyCalmMode();
  renderPath();
  renderSettings();
  updateBackgroundScene();
  byId("settings-status").classList.remove("status-error");
  byId("settings-status").textContent = "Progress and preferences have been reset.";
}

function updateAudioAvailability() {
  const status = byId("audio-availability-note");
  if (!status) return;
  const voices = "speechSynthesis" in window ? window.speechSynthesis.getVoices() : [];
  const hasJapanese = voices.some((voice) => voice.lang?.toLowerCase().startsWith("ja"));
  status.textContent = "No Japanese voice is available on this device. Audio playback needs a Japanese system voice.";
  status.classList.toggle("hidden", hasJapanese);
}

function speakJapanese(text) {
  if (!("speechSynthesis" in window)) {
    updateAudioAvailability();
    return;
  }
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find((candidate) => candidate.lang?.toLowerCase().startsWith("ja"));
  if (!voice) {
    updateAudioAvailability();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
}

function applyTheme(theme) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = nextTheme;
  byId("theme-toggle").setAttribute("aria-label", `Switch to ${nextTheme === "light" ? "dark" : "light"} theme`);
  try {
    localStorage.setItem(THEME_KEY, nextTheme);
  } catch (error) {
    showAppStatus(`Theme changed, but could not be saved: ${error.message}`, true);
  }
  if (kanjiVGData && progress) {
    window.setTimeout(() => {
      const activeItem = currentLesson()?.newItems[progress.lessonSession?.meetIndex ?? 0];
      if (activeItem && activeScreen === "lesson" && progress.lessonSession?.phase === "meet") setStroke(activeItem);
    }, 0);
  }
}

function applyCalmMode() {
  calmMode = progress.settings.calmMode;
  document.body.classList.toggle("calm-mode", calmMode);
  if (calmMode || reducedMotion.matches || backgroundHidden) {
    cancelAnimationFrame(backgroundFrame);
    backgroundFrame = 0;
    const canvas = byId("living-page");
    const context = canvas?.getContext("2d");
    if (context) context.clearRect(0, 0, canvas.width, canvas.height);
  } else {
    resizeBackground();
    if (!backgroundFrame) backgroundFrame = requestAnimationFrame(drawBackground);
  }
  if ((calmMode || reducedMotion.matches) && activeScreen === "lesson" && progress.lessonSession?.phase === "meet") {
    animateStrokeOrder();
  }
}

function updateBackgroundScene() {
  if (!kanaData) return;
  const nextFocus = activeScreen === "lesson" || activeScreen === "review";
  const nextDark = document.documentElement.dataset.theme === "dark";
  if (nextFocus !== backgroundFocus || nextDark !== backgroundDark) {
    backgroundFocus = nextFocus;
    backgroundDark = nextDark;
    resizeBackground();
  }
}

function resizeBackground() {
  const canvas = byId("living-page");
  const context = canvas?.getContext("2d");
  if (!canvas || !context || !kanaData) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * ratio);
  canvas.height = Math.floor(window.innerHeight * ratio);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const requestedCount = window.innerWidth < 720 ? 8 : 14;
  const count = calmMode || reducedMotion?.matches
    ? 0
    : backgroundFocus
      ? Math.ceil(requestedCount / 2)
      : requestedCount;
  backgroundParticles = Array.from({ length: count }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    vx: (Math.random() - 0.5) * 0.25,
    vy: backgroundDark ? -0.3 - Math.random() * 0.25 : 0.15 + Math.random() * 0.25,
    size: 4 + Math.random() * 4,
    spin: Math.random() * Math.PI * 2
  }));
  backgroundMarks = kanaData.items.slice(0, 4).map((item, index) => ({
    character: item.character,
    x: window.innerWidth * (0.18 + index * 0.22),
    y: window.innerHeight * (0.2 + (index % 2) * 0.46),
    phase: index * 1.7
  }));
}

function drawBackground(now) {
  if (backgroundHidden || calmMode || reducedMotion?.matches) {
    backgroundFrame = 0;
    return;
  }
  if (now - backgroundLastFrame < 1000 / 60) {
    backgroundFrame = requestAnimationFrame(drawBackground);
    return;
  }
  if (backgroundLastFrame && now - backgroundLastFrame > 34) {
    backgroundSlowFrames += 1;
    if (backgroundSlowFrames >= 8 && backgroundParticles.length > 4) {
      backgroundParticles.length = Math.max(4, Math.floor(backgroundParticles.length / 2));
      backgroundSlowFrames = 0;
    }
  } else {
    backgroundSlowFrames = 0;
  }
  backgroundLastFrame = now;
  const context = byId("living-page").getContext("2d");
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const speed = backgroundFocus ? 0.5 : 1;
  context.save();
  context.globalAlpha = 0.04;
  context.fillStyle = backgroundDark ? "#F4EFE6" : "#6F675B";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = '72px "Klee One", "Noto Sans JP", sans-serif';
  for (const mark of backgroundMarks) {
    context.fillText(mark.character, mark.x, mark.y + Math.sin(now / 8000 + mark.phase) * 10);
  }
  context.restore();

  for (const particle of backgroundParticles) {
    const dx = particle.x - mouse.x;
    const dy = particle.y - mouse.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < 96) {
      particle.vx += (dx / Math.max(distance, 1)) * 0.08;
      particle.vy += (dy / Math.max(distance, 1)) * 0.08;
    }
    particle.vx *= 0.98;
    particle.vy = backgroundDark ? Math.min(-0.15, particle.vy) : Math.max(0.15, particle.vy);
    particle.x += (particle.vx + Math.sin(now / 1800 + particle.spin) * 0.18) * speed;
    particle.y += particle.vy * speed;
    particle.spin += 0.008 * speed;
    if (particle.y > window.innerHeight + 16) {
      particle.y = -16;
      particle.x = Math.random() * window.innerWidth;
    }
    if (particle.y < -16) {
      particle.y = window.innerHeight + 16;
      particle.x = Math.random() * window.innerWidth;
    }

    context.save();
    context.translate(particle.x, particle.y);
    context.rotate(particle.spin);
    if (backgroundDark) {
      context.globalAlpha = 0.45 + (Math.sin(now / 700 + particle.spin) + 1) * 0.25;
      context.fillStyle = "#F6C86B";
      context.shadowColor = "#F6C86B";
      context.shadowBlur = 10;
      context.beginPath();
      context.arc(0, 0, 2.8, 0, Math.PI * 2);
      context.fill();
    } else {
      context.globalAlpha = 0.85;
      context.fillStyle = "#F2B8C6";
      context.beginPath();
      context.ellipse(0, 0, particle.size * 0.5, particle.size, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
  backgroundFrame = requestAnimationFrame(drawBackground);
}

function initBackground() {
  reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  window.addEventListener("resize", resizeBackground);
  window.addEventListener("mousemove", (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });
  window.addEventListener("mouseleave", () => { mouse.x = -9999; mouse.y = -9999; });
  document.addEventListener("visibilitychange", () => {
    backgroundHidden = document.hidden;
    if (backgroundHidden) {
      cancelAnimationFrame(backgroundFrame);
      backgroundFrame = 0;
    } else if (!calmMode && !reducedMotion?.matches && !backgroundFrame) {
      backgroundLastFrame = 0;
      backgroundFrame = requestAnimationFrame(drawBackground);
    }
  });
  reducedMotion.addEventListener?.("change", applyCalmMode);
  updateBackgroundScene();
}

async function startServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    showAppStatus("Offline caching is unavailable in this browser.");
    return;
  }
  if (!["http:", "https:"].includes(location.protocol)) {
    showAppStatus("Open KanaBridge from a local web server to enable offline lessons.");
    return;
  }
  try {
    const registration = await navigator.serviceWorker.register("./sw.js");
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker) throw new Error("The browser did not create an offline worker.");
    if (worker.state !== "activated") {
      showAppStatus("Preparing course files for offline use.");
      await new Promise((resolve, reject) => {
        worker.addEventListener("statechange", () => {
          if (worker.state === "activated") resolve();
          if (worker.state === "redundant") reject(new Error("The browser could not cache the course files."));
        });
      });
    }
    showAppStatus("Course files are ready for offline use.");
  } catch (error) {
    showAppStatus(`Offline caching could not start: ${error.message}`, true);
  }
}

function attachEvents() {
  byId("course-select").addEventListener("change", async (event) => {
    const requested = event.target.value;
    try {
      await loadCourse(requested);
      renderPath();
      renderProgress();
    } catch (error) {
      event.target.value = activeCourseId;
      showAppStatus(error.message, true);
    }
  });
  for (const button of $$("[data-screen-target]")) {
    button.addEventListener("click", () => setScreen(button.dataset.screenTarget));
  }
  byId("continue-btn").addEventListener("click", () => {
    if (progress.lessonSession?.type === "test-out") {
      setScreen("lesson");
      renderTestOut();
      return;
    }
    const lesson = nextLesson();
    if (lesson) {
      startLesson(lesson.id);
    } else if (getDueItemIds(progress).length) {
      setScreen("review");
    } else {
      showAppStatus(`${courseRegistry.courses.find((course) => course.id === activeCourseId)?.displayName ?? "Course"} lessons are complete. You can review due items or take Test out.`);
    }
  });
  byId("test-out-btn").addEventListener("click", startTestOut);
  byId("meet-next").addEventListener("click", goToNextMeet);
  byId("practice-anyway-once").addEventListener("click", () => {
    progress.settings.practiceAnyway = true;
    byId("practice-anyway-toggle").checked = true;
    saveProgress();
    renderLesson();
  });
  byId("trace-clear").addEventListener("click", () => {
    resetTraceCanvas();
    byId("trace-self-check").classList.add("hidden");
    byId("trace-status").textContent = "Trace cleared. Try the character again.";
  });
  byId("trace-finish").addEventListener("click", () => {
    if (!traceHasInk) {
      byId("trace-status").textContent = "Draw at least one stroke before checking your trace.";
      return;
    }
    byId("trace-status").textContent = "Compare your trace with the character above.";
    byId("trace-self-check").classList.remove("hidden");
    byId("trace-finish").classList.add("hidden");
  });
  byId("trace-again").addEventListener("click", () => {
    resetTraceCanvas();
    byId("trace-self-check").classList.add("hidden");
    byId("trace-finish").classList.remove("hidden");
    byId("trace-status").textContent = "Trace the character again.";
  });
  byId("trace-continue").addEventListener("click", continuePractice);
  byId("test-next").addEventListener("click", moveToNextTestPrompt);
  byId("result-path").addEventListener("click", () => setScreen("path"));
  byId("result-retry").addEventListener("click", () => {
    if (!lastResult) return;
    if (lastResult.type === "test-out") startTestOut();
    else if (lastResult.lessonId) startLesson(lastResult.lessonId, true);
  });
  byId("review-start").addEventListener("click", beginReview);
  byId("review-reveal").addEventListener("click", () => {
    if (!reviewSession) return;
    reviewSession.revealed = true;
    renderReview();
  });
  for (const button of $$("[data-review-rating]")) {
    button.addEventListener("click", () => rateReview(button.dataset.reviewRating));
  }
  byId("daily-limit").addEventListener("change", (event) => {
    progress.settings.dailyNewLimit = Number(event.target.value);
    saveProgress();
    byId("settings-status").textContent = "Daily new-item limit saved.";
  });
  byId("practice-anyway-toggle").addEventListener("change", (event) => {
    progress.settings.practiceAnyway = event.target.checked;
    saveProgress();
    byId("settings-status").textContent = "Practice anyway setting saved.";
  });
  byId("calm-mode-toggle").addEventListener("change", (event) => {
    progress.settings.calmMode = event.target.checked;
    saveProgress();
    applyCalmMode();
    byId("settings-status").textContent = "Calm mode setting saved.";
  });
  byId("progress-export").addEventListener("click", exportProgress);
  byId("progress-import").addEventListener("click", () => byId("progress-import-file").click());
  byId("progress-import-file").addEventListener("change", importProgress);
  byId("progress-reset").addEventListener("click", resetProgress);
  byId("theme-toggle").addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    updateBackgroundScene();
  });
  byId("meet-listen").addEventListener("click", () => {
    const lesson = currentLesson();
    const item = lesson ? itemFor(lesson.newItems[progress.lessonSession.meetIndex]) : null;
    const example = item ? meetExamplesByKana.get(item.id) : null;
    speakJapanese(example?.reading ?? item?.character);
  });
  byId("test-listen").addEventListener("click", () => {
    const item = itemFor(currentPromptIds()[progress.lessonSession.testIndex]);
    speakJapanese(item.character);
  });
  byId("stroke-replay").addEventListener("click", revealStrokeReplay);
  window.addEventListener("resize", () => {
    if (activeScreen === "lesson" && progress.lessonSession?.phase === "practice") resetTraceCanvas();
  });
  document.addEventListener("keydown", (event) => {
    if (activeScreen !== "lesson" || event.target.matches("input,textarea,select,button")) return;
    if (event.code === "Escape") setScreen("path");
  });
  if ("speechSynthesis" in window) {
    window.speechSynthesis.addEventListener?.("voiceschanged", updateAudioAvailability);
  }
}

function setFatalError(error) {
  showAppStatus(`KanaBridge could not start: ${error.message}`, true);
  const main = byId("main-content");
  if (main) {
    main.insertAdjacentHTML("afterbegin", `<div class="fatal-error card" role="alert"><strong>Course data could not be loaded.</strong><p>${escapeHtml(error.message)}</p><button class="secondary-btn" id="retry-load" type="button">Retry</button></div>`);
    byId("retry-load").addEventListener("click", () => location.reload());
  }
}

async function init() {
  try {
    courseRegistry = await fetchJson("./data/courses.json");
    try {
      const remembered = localStorage.getItem(`${STORAGE_KEY}_active_course`);
      if (remembered && courseRegistry.courses.some((course) => course.id === remembered && course.available)) activeCourseId = remembered;
    } catch { /* Course selection is optional when storage is unavailable. */ }
    await loadCourse(activeCourseId);
    dataById = new Map(kanaData.items.map((item) => [item.id, item]));
    wordsById = new Map(meetWordsData.words.map((word) => [word.id, word]));
    meetExamplesByKana = new Map(meetWordsData.examples.map((example) => [example.kanaId, example]));
    mnemonicsById = new Map(mnemonicsData.items.map((entry) => [entry.kanaId, entry.tip]));
    unit = lessonsData.units.find((candidate) => candidate.id === "unit:hiragana");
    if (!unit) throw new Error("Hiragana unit is missing from lessons.json.");
    lessonById = new Map(unit.lessons.map((lesson) => [lesson.id, lesson]));
    progress = loadProgress();
    let theme = "light";
    try {
      theme = localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
    } catch (error) {
      showAppStatus(`Saved theme is unavailable in this browser: ${error.message}`, true);
    }
    document.documentElement.dataset.theme = theme;
    byId("theme-toggle").setAttribute("aria-label", `Switch to ${theme === "light" ? "dark" : "light"} theme`);
    attachEvents();
    setupTraceCanvas();
    if (progress.lessonSession?.type === "lesson" && lessonById.has(progress.lessonSession.lessonId)) {
      progress.lessonSession = normalizeLessonSession(progress.lessonSession, lessonById.get(progress.lessonSession.lessonId));
    } else if (progress.lessonSession?.type === "test-out") {
      progress.lessonSession.responses ??= {};
    } else {
      progress.lessonSession = null;
    }
    renderPath();
    renderCredits();
    initBackground();
    setScreen("path");
    startServiceWorker();
    updateAudioAvailability();
  } catch (error) {
    setFatalError(error);
  }
}

async function loadCourse(courseId) {
  const selected = courseRegistry.courses.find((course) => course.id === courseId && course.available);
  if (!selected) throw new Error("The selected course is unavailable.");
  const [nextKana, nextLessons, nextWords, nextMnemonics, nextStrokes, nextSources] = await Promise.all([
    fetchJson(selected.content.kana), fetchJson(selected.content.lessons), fetchJson(selected.content.meetWords),
    fetchJson(selected.content.mnemonics), fetchJson(selected.content.strokes), fetchJson(selected.content.sources)
  ]);
  const nextUnit = nextLessons.units[0];
  if (!nextUnit || !Array.isArray(nextKana.items)) throw new Error(`Course content is incomplete: ${selected.id}`);
  activeCourseId = selected.id;
  try { localStorage.setItem(`${STORAGE_KEY}_active_course`, selected.id); } catch { /* Progress remains available in memory. */ }
  kanaData = nextKana; lessonsData = nextLessons; meetWordsData = nextWords;
  mnemonicsData = nextMnemonics; kanjiVGData = nextStrokes; sourcesData = nextSources;
  dataById = new Map(kanaData.items.map((item) => [item.id, item]));
  wordsById = new Map(meetWordsData.words.map((word) => [word.id, word]));
  meetExamplesByKana = new Map(meetWordsData.examples.map((example) => [example.kanaId, example]));
  mnemonicsById = new Map(mnemonicsData.items.map((entry) => [entry.kanaId, entry.tip]));
  unit = nextUnit;
  lessonById = new Map(unit.lessons.map((lesson) => [lesson.id, lesson]));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}
