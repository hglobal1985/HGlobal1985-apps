/** 課程沒選日期、影片有日期：畫面帶出影片的日期，不會自己存成課程的日期。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lessonDay, lessonDayText } from "../src/features/studio/lesson-day.ts";

const doc = (course: object, ...days: (string | null)[]) => ({ course: { starts: null, kind: "course", ...course }, lessons: Object.fromEntries(days.map((on, i) => [i, { on }])) }) as never;
test("一天寫那一天，好幾天寫最早的那天起；課程自己有日期、清單、影片都沒日期的不寫", () => {
  assert.equal(lessonDayText(lessonDay(doc({}, "2026-10-13", null))), "2026/10/13");
  assert.equal(lessonDayText(lessonDay(doc({}, "2026-10-20", "2026-10-13"))), "2026/10/13 起");
  for (const d of [doc({ starts: "2026-01-01" }, "2026-10-13"), doc({ kind: "list" }, "2026-10-13"), doc({}, null)]) assert.equal(lessonDay(d), "");
});
