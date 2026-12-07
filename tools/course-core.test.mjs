import test from "node:test";
import assert from "node:assert/strict";
import {
  DAY_MS,
  NEW_CARD_INTERVALS,
  applyReviewRating,
  createProgress,
  getMeetStartCount,
  getCombinedDueItems,
  migrateProgress,
  gradeLessonTest,
  gradeUnitTestOut,
  recordStudyDay,
  startMeet
} from "../course-core.mjs";

test("daily new-item cap is recorded at Meet start and counts an ID once per day", () => {
  const progress = createProgress();
  const day = new Date(2026, 11, 7, 9);

  assert.equal(startMeet(progress, "kana:a", 1, false, day).started, true);
  assert.equal(startMeet(progress, "kana:b", 1, false, day).started, false);
  assert.equal(startMeet(progress, "kana:a", 1, false, day).counted, false);
  assert.equal(getMeetStartCount(progress, day), 1);
  assert.equal(startMeet(progress, "kana:b", 1, true, day).started, true);
  assert.equal(getMeetStartCount(progress, day), 2);
});

test("combined reviews deduplicate IDs, filter by course, and ignore unavailable courses", () => {
  const progress = createProgress();
  progress.items["kana:hiragana:a"] = { state: "learning", nextReviewAt: 1, intervalDays: 3 };
  progress.items["kana:katakana:a"] = { state: "known", nextReviewAt: 1, intervalDays: 5 };
  const courses = [
    { id: "course:hira", items: [{ id: "kana:hiragana:a" }] },
    { id: "course:kata", items: [{ id: "kana:katakana:a" }, { id: "kana:hiragana:a" }] },
    { id: "course:offline", items: null }
  ];
  assert.deepEqual(getCombinedDueItems(progress, courses, 10).map((x) => x.itemId), ["kana:hiragana:a", "kana:katakana:a"]);
  assert.deepEqual(getCombinedDueItems(progress, courses, 10, "course:kata").map((x) => x.itemId), ["kana:katakana:a", "kana:hiragana:a"]);
  assert.deepEqual(getCombinedDueItems(progress, [{ id: "course:empty", items: [] }], 10), []);
});

test("legacy progress migration keeps a recovery copy and item history", () => {
  const old = createProgress();
  old.items["kana:hiragana:a"] = { state: "known", nextReviewAt: 123, intervalDays: 7 };
  const migrated = migrateProgress(old);
  assert.equal(migrated.version, 2);
  assert.deepEqual(migrated.courseProgress["course:hiragana"].items, old.items);
  assert.deepEqual(migrated.migrationBackup.items, old.items);
  assert.equal(old.version, 1);
  assert.deepEqual(migrateProgress(migrated), migrated);
});

test("study days are stored once per local day", () => {
  const progress = createProgress();
  const first = new Date(2026, 11, 7, 9).getTime();
  const sameDay = new Date(2026, 11, 7, 20).getTime();
  const nextDay = new Date(2026, 11, 8, 8).getTime();

  assert.equal(recordStudyDay(progress, first), true);
  assert.equal(recordStudyDay(progress, sameDay), false);
  assert.equal(recordStudyDay(progress, nextDay), true);
  assert.deepEqual(progress.studyDays, ["2026-12-07", "2026-12-08"]);
});

test("a passing lesson schedules only correctly answered new items at Good interval", () => {
  const progress = createProgress();
  const lesson = {
    id: "lesson:test:1",
    newItems: ["kana:a", "kana:i", "kana:u"],
    testPrompts: ["kana:a", "kana:i", "kana:u", "kana:e", "kana:o"]
  };
  const now = new Date(2026, 11, 7, 10).getTime();
  const result = gradeLessonTest(progress, lesson, {
    "kana:a": true,
    "kana:i": true,
    "kana:u": false,
    "kana:e": true,
    "kana:o": true
  }, now);

  assert.deepEqual(result, { correct: 4, total: 5, passed: true });
  assert.equal(progress.items["kana:a"].state, "learning");
  assert.equal(progress.items["kana:a"].nextReviewAt, now + NEW_CARD_INTERVALS.good);
  assert.equal(progress.items["kana:u"], undefined);
  assert.equal(progress.passedLessons[lesson.id], true);
});

test("a failed lesson leaves every new item New and unscheduled", () => {
  const progress = createProgress();
  const lesson = {
    id: "lesson:test:2",
    newItems: ["kana:a", "kana:i", "kana:u"],
    testPrompts: ["kana:a", "kana:i", "kana:u", "kana:e", "kana:o"]
  };

  const result = gradeLessonTest(progress, lesson, {
    "kana:a": true,
    "kana:i": true,
    "kana:u": false,
    "kana:e": false,
    "kana:o": false
  });

  assert.equal(result.passed, false);
  assert.deepEqual(progress.items, {});
  assert.equal(progress.passedLessons[lesson.id], undefined);
});

test("replaying a passed lesson does not reset an item's review history", () => {
  const progress = createProgress();
  const lesson = {
    id: "lesson:test:replay",
    newItems: ["kana:a", "kana:i", "kana:u"],
    testPrompts: ["kana:a", "kana:i", "kana:u", "kana:e", "kana:o"]
  };
  const knownItem = {
    state: "known",
    nextReviewAt: 123456,
    intervalDays: 30,
    ease: 2.7,
    reps: 6,
    successfulReviewDates: ["2026-12-01", "2026-12-03", "2026-12-05"]
  };
  progress.items["kana:a"] = knownItem;

  gradeLessonTest(progress, lesson, {
    "kana:a": true,
    "kana:i": true,
    "kana:u": true,
    "kana:e": true,
    "kana:o": false
  });

  assert.deepEqual(progress.items["kana:a"], knownItem);
});

test("Test out requires 80 percent and schedules correctly answered items only", () => {
  const progress = createProgress();
  const unit = {
    id: "unit:test",
    testOut: { itemSet: "all-new-items", passPercent: 80 },
    lessons: [
      { newItems: ["kana:a", "kana:i", "kana:u"] },
      { newItems: ["kana:e", "kana:o"] }
    ]
  };
  const result = gradeUnitTestOut(progress, unit, {
    "kana:a": true,
    "kana:i": true,
    "kana:u": true,
    "kana:e": true,
    "kana:o": false
  }, 1000);

  assert.deepEqual(result, { correct: 4, total: 5, passed: true });
  assert.equal(progress.passedUnits[unit.id], true);
  assert.deepEqual(progress.unitTestOutAttempts[unit.id], {
    count: 1,
    lastScore: 4,
    total: 5,
    lastAttemptAt: 1000,
    lastPassed: true,
    lastPassedAt: 1000
  });
  assert.equal(progress.items["kana:o"], undefined);
  assert.equal(progress.items["kana:a"].nextReviewAt, 1000 + NEW_CARD_INTERVALS.good);
});

test("a failed Test out attempt is recorded without unlocking the unit", () => {
  const progress = createProgress();
  const unit = {
    id: "unit:test-fail",
    testOut: { itemSet: "all-new-items", passPercent: 80 },
    lessons: [{ newItems: ["kana:a", "kana:i", "kana:u", "kana:e", "kana:o"] }]
  };
  const result = gradeUnitTestOut(progress, unit, {
    "kana:a": true,
    "kana:i": true,
    "kana:u": true,
    "kana:e": false,
    "kana:o": false
  }, 2000);

  assert.deepEqual(result, { correct: 3, total: 5, passed: false });
  assert.deepEqual(progress.unitTestOutAttempts[unit.id], {
    count: 1,
    lastScore: 3,
    total: 5,
    lastAttemptAt: 2000,
    lastPassed: false
  });
  assert.equal(progress.passedUnits[unit.id], undefined);
  assert.deepEqual(progress.items, {});
});

test("Known requires Good or Easy reviews on three different local study days", () => {
  const progress = createProgress();
  const itemId = "kana:a";
  progress.items[itemId] = {
    state: "learning",
    nextReviewAt: 0,
    intervalDays: 1,
    ease: 2.3,
    reps: 0,
    lapses: 0,
    successfulReviewDates: []
  };

  const firstDay = new Date(2026, 11, 7, 12).getTime();
  applyReviewRating(progress, itemId, "good", firstDay);
  assert.equal(progress.items[itemId].state, "learning");

  progress.items[itemId].nextReviewAt = firstDay + DAY_MS;
  const secondDay = firstDay + DAY_MS;
  applyReviewRating(progress, itemId, "easy", secondDay);
  assert.equal(progress.items[itemId].state, "learning");

  progress.items[itemId].nextReviewAt = secondDay + DAY_MS;
  const thirdDay = secondDay + DAY_MS;
  applyReviewRating(progress, itemId, "good", thirdDay);
  assert.equal(progress.items[itemId].state, "known");
  assert.equal(progress.items[itemId].successfulReviewDates.length, 3);
});

test("Again resets mastery progress and schedules ten minutes later", () => {
  const progress = createProgress();
  const now = new Date(2026, 11, 7, 12).getTime();
  progress.items["kana:a"] = {
    state: "known",
    nextReviewAt: now,
    intervalDays: 30,
    ease: 2.3,
    reps: 4,
    lapses: 0,
    successfulReviewDates: ["2026-12-01", "2026-12-03", "2026-12-05"]
  };

  const updated = applyReviewRating(progress, "kana:a", "again", now);
  assert.equal(updated.state, "learning");
  assert.equal(updated.nextReviewAt, now + NEW_CARD_INTERVALS.again);
  assert.deepEqual(updated.successfulReviewDates, []);
});

test("review interval growth is capped at 180 days", () => {
  const progress = createProgress();
  const now = Date.now();
  progress.items["kana:a"] = {
    state: "learning",
    nextReviewAt: now,
    intervalDays: 179,
    ease: 3,
    reps: 8,
    lapses: 0,
    successfulReviewDates: []
  };

  const updated = applyReviewRating(progress, "kana:a", "easy", now);
  assert.equal(updated.intervalDays, 180);
  assert.equal(updated.nextReviewAt, now + 180 * DAY_MS);
});
