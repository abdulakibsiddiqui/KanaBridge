export const DAY_MS = 24 * 60 * 60 * 1000;
export const NEW_CARD_INTERVALS = Object.freeze({
  again: 10 * 60 * 1000,
  hard: DAY_MS,
  good: 3 * DAY_MS,
  easy: 7 * DAY_MS
});
export const MAX_INTERVAL_DAYS = 180;

export function createProgress() {
  return {
    version: 1,
    items: {},
    passedLessons: {},
    passedUnits: {},
    unitTestOutAttempts: {},
    lessonAttempts: {},
    dailyMeetStarts: {},
    studyDays: [],
    lessonSession: null,
    settings: { dailyNewLimit: 10, practiceAnyway: false, calmMode: false }
  };
}

export function localDayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function recordStudyDay(progress, now = Date.now()) {
  const day = localDayKey(new Date(now));
  if (!Array.isArray(progress.studyDays)) progress.studyDays = [];
  if (progress.studyDays.includes(day)) return false;
  progress.studyDays.push(day);
  progress.studyDays.sort();
  return true;
}

export function getMeetStartCount(progress, date = new Date()) {
  return new Set(progress.dailyMeetStarts[localDayKey(date)] ?? []).size;
}

export function hasMeetStartedToday(progress, itemId, date = new Date()) {
  return (progress.dailyMeetStarts[localDayKey(date)] ?? []).includes(itemId);
}

export function startMeet(progress, itemId, limit, practiceAnyway, date = new Date()) {
  const day = localDayKey(date);
  const ids = new Set(progress.dailyMeetStarts[day] ?? []);
  const counted = ids.has(itemId);
  if (!counted && ids.size >= limit && !practiceAnyway) {
    return { started: false, counted: false, count: ids.size, limit };
  }
  if (!counted) ids.add(itemId);
  progress.dailyMeetStarts[day] = [...ids];
  return { started: true, counted: !counted, count: ids.size, limit };
}

export function isLessonUnlocked(unit, lessonIndex, progress) {
  if (lessonIndex < 0 || lessonIndex >= unit.lessons.length) return false;
  if (progress.passedUnits[unit.id]) return true;
  return lessonIndex === 0 || Boolean(progress.passedLessons[unit.lessons[lessonIndex - 1].id]);
}

export function gradeLessonTest(progress, lesson, answers, now = Date.now()) {
  const total = lesson.testPrompts.length;
  const correct = lesson.testPrompts.filter((itemId) => answers[itemId] === true).length;
  const passed = total > 0 && correct / total >= 0.8;
  const attempt = progress.lessonAttempts[lesson.id] ?? { count: 0 };
  attempt.count += 1;
  attempt.lastScore = correct;
  attempt.lastAttemptAt = now;
  attempt.lastPassed = passed;
  progress.lessonAttempts[lesson.id] = attempt;

  if (passed) {
    progress.passedLessons[lesson.id] = true;
    attempt.lastPassedAt = now;
    for (const itemId of lesson.newItems) {
      if (answers[itemId] !== true) continue;
      if (progress.items[itemId] && progress.items[itemId].state !== "new") continue;
      progress.items[itemId] = {
        state: "learning",
        nextReviewAt: now + NEW_CARD_INTERVALS.good,
        intervalDays: 3,
        ease: 2.3,
        reps: 0,
        lapses: 0,
        successfulReviewDates: [],
        lastRating: "good",
        lastReviewedAt: null
      };
    }
  }

  progress.lessonSession = null;
  return { correct, total, passed };
}

export function gradeUnitTestOut(progress, unit, answers, now = Date.now()) {
  const itemIds = unit.lessons.flatMap((lesson) => lesson.newItems);
  const correct = itemIds.filter((itemId) => answers[itemId] === true).length;
  const passed = itemIds.length > 0 && correct / itemIds.length >= (unit.testOut.passPercent / 100);
  const attempt = progress.unitTestOutAttempts[unit.id] ?? { count: 0 };
  attempt.count += 1;
  attempt.lastScore = correct;
  attempt.total = itemIds.length;
  attempt.lastAttemptAt = now;
  attempt.lastPassed = passed;
  if (passed) attempt.lastPassedAt = now;
  progress.unitTestOutAttempts[unit.id] = attempt;

  if (passed) {
    progress.passedUnits[unit.id] = true;
    for (const itemId of itemIds) {
      if (answers[itemId] !== true) continue;
      if (progress.items[itemId] && progress.items[itemId].state !== "new") continue;
      progress.items[itemId] = {
        state: "learning",
        nextReviewAt: now + NEW_CARD_INTERVALS.good,
        intervalDays: 3,
        ease: 2.3,
        reps: 0,
        lapses: 0,
        successfulReviewDates: [],
        lastRating: "good",
        lastReviewedAt: null
      };
    }
  }

  progress.lessonSession = null;
  return { correct, total: itemIds.length, passed };
}

function nextInterval(entry, rating) {
  if (rating === "again") return NEW_CARD_INTERVALS.again;
  if ((entry.reps ?? 0) === 0) return NEW_CARD_INTERVALS[rating];

  const interval = Math.max(1, Number(entry.intervalDays) || 0);
  const ease = Number(entry.ease) || 2.3;
  const multiplier = rating === "hard" ? 1.2 : rating === "easy" ? ease * 1.3 : ease;
  const days = Math.min(
    MAX_INTERVAL_DAYS,
    Math.max(interval + 1, Math.round(interval * multiplier))
  );
  return days * DAY_MS;
}

export function applyReviewRating(progress, itemId, rating, now = Date.now()) {
  if (!["again", "hard", "good", "easy"].includes(rating)) {
    throw new Error(`Unknown review rating: ${rating}`);
  }

  const entry = progress.items[itemId];
  if (!entry || !["learning", "known"].includes(entry.state)) {
    throw new Error(`Item is not in a reviewable state: ${itemId}`);
  }
  if (entry.nextReviewAt > now) throw new Error(`Item is not due yet: ${itemId}`);

  const dueIn = nextInterval(entry, rating);
  const day = localDayKey(new Date(now));
  const successfulReviewDates = [...(entry.successfulReviewDates ?? [])];
  let state = entry.state;
  let reps = Number(entry.reps) || 0;
  let ease = Number(entry.ease) || 2.3;
  let lapses = Number(entry.lapses) || 0;

  if (rating === "again") {
    state = "learning";
    reps = 0;
    ease = Math.max(1.3, ease - 0.2);
    lapses += 1;
    successfulReviewDates.length = 0;
  } else {
    reps += 1;
    if (rating === "hard") ease = Math.max(1.3, ease - 0.15);
    if (rating === "easy") ease = Math.min(3, ease + 0.1);
    if ((rating === "good" || rating === "easy") && !successfulReviewDates.includes(day)) {
      successfulReviewDates.push(day);
    }
    if (successfulReviewDates.length >= 3) state = "known";
  }

  const intervalDays = Math.min(MAX_INTERVAL_DAYS, dueIn / DAY_MS);
  const updated = {
    ...entry,
    state,
    nextReviewAt: now + dueIn,
    intervalDays,
    ease,
    reps,
    lapses,
    successfulReviewDates,
    lastRating: rating,
    lastReviewedAt: now
  };
  progress.items[itemId] = updated;
  return updated;
}

export function getDueItemIds(progress, now = Date.now()) {
  return Object.entries(progress.items)
    .filter(([, entry]) =>
      ["learning", "known"].includes(entry.state) &&
      Number.isFinite(entry.nextReviewAt) &&
      entry.nextReviewAt <= now
    )
    .map(([itemId]) => itemId);
}

// Resolve due reviews across registered course item collections. IDs are globally
// unique, so the Map also guarantees one review per item when courses overlap.
export function getCombinedDueItems(progress, courses, now = Date.now(), courseId = null) {
  const records = new Map();
  for (const course of courses ?? []) {
    if (!course || (courseId && course.id !== courseId) || !Array.isArray(course.items)) continue;
    for (const item of course.items) {
      const entry = progress.items?.[item.id];
      if (entry && ["learning", "known"].includes(entry.state) && Number.isFinite(entry.nextReviewAt) && entry.nextReviewAt <= now) {
        records.set(item.id, { courseId: course.id, itemId: item.id, item, progress: entry });
      }
    }
  }
  return [...records.values()];
}

export function migrateProgress(saved) {
  if (saved?.version === 2 && saved.courseProgress?.["course:hiragana"]?.items) return structuredClone(saved);
  if (!saved || typeof saved !== "object" || saved.version !== 1 || !saved.items || typeof saved.items !== "object") {
    throw new Error("Unsupported progress format; original data must be retained.");
  }
  // Keep the legacy fields and a full copy as recovery data. Item IDs already
  // include a script namespace and remain globally unique.
  const migrated = { ...saved, version: 2, migrationBackup: structuredClone(saved), courseProgress: { "course:hiragana": { items: structuredClone(saved.items) } } };
  if (!migrated.migrationBackup.items || !migrated.courseProgress["course:hiragana"].items) throw new Error("Progress migration validation failed.");
  return migrated;
}

export function formatReviewTime(timestamp, now = Date.now()) {
  const remaining = timestamp - now;
  if (remaining <= 0) return "Due now";
  if (remaining < 60 * 60 * 1000) {
    return `in ${Math.max(1, Math.ceil(remaining / (60 * 1000)))} min`;
  }
  if (remaining < DAY_MS) {
    return `in ${Math.max(1, Math.ceil(remaining / (60 * 60 * 1000)))} hr`;
  }
  return `in ${Math.max(1, Math.ceil(remaining / DAY_MS))} days`;
}
