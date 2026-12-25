/** 兩個帳號合併、七天內拆回、刪除帳號：照每一區登記的表自動做，一筆都不能少。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeMember, removeMember, splitMember } from "../src/kernel/tables.ts";
import { world } from "./world.ts";

const fill = async () => {
  const w = await world();
  const d = w.env.DB.raw;
  const at = "2026-12-01T00:00:00.000Z";
  d.exec(`
    INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play','l-n1','old','${at}'), ('play','l-n2','old','${at}'), ('play','l-n1','new','${at}');
    INSERT INTO comments (id, kind, target_id, course_id, lesson_id, member_id, body, created_at) VALUES ('cm1','play','l-n1','c-night','l-n1','old','第一則','${at}'), ('cm2','play','l-n1','c-night','l-n1','new','第二則','${at}');
    INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('old','c-class','ok','${at}'), ('new','c-class','pending','${at}'), ('old','c-free','ok','${at}');
    INSERT INTO follows (member_id, kind, target_id, at) VALUES ('old','series','s-night','${at}');
    INSERT INTO notices (id, member_id, type, title, created_at) VALUES ('n1','old','x','給舊帳號','${at}');
    INSERT INTO course_editors (unit_id, member_id, by_id, created_at, updated_at) VALUES ('u1','old','super','${at}','${at}');
  `);
  w.env.WATCH.raw.exec(`INSERT INTO watch_days (member_id, day, unit_id, seconds) VALUES ('old','2026-12-01','u1',600)`);
  return w;
};
const shot = (w: Awaited<ReturnType<typeof fill>>) => ({
  likes: w.all("SELECT target_id, member_id FROM likes ORDER BY 1, 2"), comments: w.all("SELECT id, member_id FROM comments ORDER BY id"), enroll: w.all("SELECT member_id, course_id, state FROM enrollments ORDER BY 1, 2"),
  follows: w.all("SELECT member_id FROM follows"), notices: w.all("SELECT member_id FROM notices"), editors: w.all("SELECT member_id FROM course_editors"),
  days: w.env.WATCH.raw.prepare("SELECT member_id, seconds FROM watch_days").all().map((r) => ({ ...r })),
});
test("合併：全部換成留下的那一個，撞到同一筆留新的；再做一次也不會壞", async () => {
  const w = await fill();
  await mergeMember(w.env, w.app.tables, "old", "new", "m1", "2026-12-25T00:00:00.000Z");
  const a = shot(w);
  assert.deepEqual(a.likes, [{ target_id: "l-n1", member_id: "new" }, { target_id: "l-n2", member_id: "new" }]);
  assert.deepEqual(a.comments.map((c) => c.member_id), ["new", "new"]);
  assert.deepEqual(a.enroll, [{ member_id: "new", course_id: "c-class", state: "pending" }, { member_id: "new", course_id: "c-free", state: "ok" }]);
  assert.deepEqual([a.follows[0].member_id, a.notices[0].member_id, a.editors.length, a.days[0]!.member_id], ["new", "new", 0, "new"]);
  await mergeMember(w.env, w.app.tables, "old", "new", "m1", "2026-12-25T00:00:00.000Z");
  assert.deepEqual(shot(w), a);
});
test("拆回：每一筆都回到原本的樣子，合併之後新增的不動", async () => {
  const w = await fill();
  const before = shot(w);
  await mergeMember(w.env, w.app.tables, "old", "new", "m1", "2026-12-25T00:00:00.000Z");
  w.env.DB.raw.exec("INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play','l-n3','new','2026-12-26T00:00:00.000Z')");
  await splitMember(w.env, w.app.tables, "m1", "new");
  const after = shot(w);
  assert.deepEqual(after.likes.filter((x) => x.target_id !== "l-n3"), before.likes);
  assert.deepEqual({ ...after, likes: 0 }, { ...before, likes: 0 });
  assert.ok(after.likes.some((x) => x.target_id === "l-n3" && x.member_id === "new"));
  assert.equal(w.all("SELECT * FROM merge_rows").length, 0);
});
test("刪除帳號：個人的東西刪掉，做過什麼的紀錄只留編號", async () => {
  const w = await fill();
  await removeMember(w.env, w.app.tables, "old");
  const a = shot(w);
  assert.ok(!a.likes.some((x) => x.member_id === "old") && !a.enroll.some((x) => x.member_id === "old") && !a.days.length);
  assert.equal(a.editors.length, 0);
});
