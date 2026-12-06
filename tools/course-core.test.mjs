import test from "node:test";
import assert from "node:assert/strict";
import {
  DAY_MS,
  NEW_CARD_INTERVALS,
  applyReviewRating,
  createProgress,
  getMeetStartCount,
  gradeLessonTest,
  gradeUnitTestOut,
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
  assert.equal(progress.items["kana:o"], undefined);
  assert.equal(progress.items["kana:a"].nextReviewAt, 1000 + NEW_CARD_INTERVALS.good);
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
