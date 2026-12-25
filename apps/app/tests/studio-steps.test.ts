import assert from "node:assert/strict";
import { test } from "node:test";
import { back, begin, change, forward, rebase, resume } from "@/features/studio/steps.ts";
import { blankDoc, blankLesson, diff, type StudioDoc } from "@shared/studio.ts";

const base: StudioDoc = { ...blankDoc({ title: "原本" }), lessons: { a: blankLesson("a", { title: "一" }), b: blankLesson("b", { title: "二" }) }, order: ["a", "b"] };
const title = (d: StudioDoc, t: string): StudioDoc => ({ ...d, course: { ...d.course, title: t } });

test("復原、重做；改了新的就不能再重做", () => {
  let s = begin(base);
  s = change(s, title(s.doc, "一改"), "", 0);
  s = change(s, title(s.doc, "二改"), "", 0);
  s = back(s);
  assert.equal(s.doc.course.title, "一改");
  s = forward(s);
  assert.equal(s.doc.course.title, "二改");
  s = back(back(s));
  assert.equal(s.doc, base);
  assert.equal(back(s), s, "已經到頭");
  s = change(s, title(s.doc, "三改"), "", 0);
  assert.equal(forward(s), s);
});
test("連續打字算一步；停一下再打、換一格都算新的一步", () => {
  let s = begin(base);
  for (const [i, t] of ["春", "春天", "春天到"].entries()) s = change(s, title(s.doc, t), "c.title", 1000 + i * 200);
  assert.equal(s.past.length, 1);
  s = change(s, title(s.doc, "春天到了"), "c.title", 9000);
  assert.equal(s.past.length, 2);
  s = change(s, { ...s.doc, course: { ...s.doc.course, about: "說明" } }, "c.about", 9100);
  assert.equal(s.past.length, 3);
  assert.equal(back(s).doc.course.title, "春天到了");
});
test("步數有上限，不會越改越慢", () => {
  let s = begin(base);
  for (let i = 0; i < 300; i++) s = change(s, title(s.doc, `第 ${i} 次`), "", i);
  assert.equal(s.past.length, 100);
});
test("發布完網站上換新的了：還沒發布的修改接在新的上面", () => {
  const s = change(begin(base), title(base, "我改的"), "", 0);
  const server = { ...base, course: { ...base.course, about: "別人寫的" } };
  const r = rebase(s, server);
  assert.equal(r.doc.course.title, "我改的");
  assert.equal(r.doc.course.about, "別人寫的");
  assert.deepEqual(Object.keys(diff(r.base, r.doc)), ["c.title"]);
  assert.equal(rebase(begin(base), server).doc, server);
});
test("上次改到一半的接回來：別人後來也改過的不蓋掉", () => {
  const edits = diff(base, { ...title(base, "我改的"), lessons: { ...base.lessons, a: { ...base.lessons.a!, title: "一（新）" } } });
  const r = resume(title(base, "別人改的"), edits);
  assert.equal(r.skipped, 1);
  assert.equal(r.steps.doc.course.title, "別人改的");
  assert.equal(r.steps.doc.lessons.a!.title, "一（新）");
});
