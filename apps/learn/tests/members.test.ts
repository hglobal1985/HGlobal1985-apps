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
    INSERT INTO locker_files (id, owner_id, by_id, name, kind, code, created_at, updated_at) VALUES ('f1','old','old','舊帳號的檔案','file','c1','${at}','${at}'), ('f2','new','old','舊帳號放進新帳號的','file','c2','${at}','${at}');
    INSERT INTO reviewer_rules (kind, target_id, member_id, by_id, at) VALUES ('team','old','super','super','${at}'), ('center','old','super','super','${at}');
    INSERT INTO follows (member_id, kind, target_id, at) VALUES ('super','channel','old','${at}'), ('super','series','old','${at}');
    INSERT INTO course_editors (unit_id, member_id, by_id, created_at, updated_at) VALUES ('u1','old','super','${at}','${at}');
  `);
  w.env.WATCH.raw.exec(`
    INSERT INTO watch_days (member_id, day, unit_id, seconds, lessons) VALUES ('old','2026-12-01','u1',600,1), ('old','2026-12-02','u1',60,0), ('new','2026-12-02','u1',40,1);
    INSERT INTO learn_totals (member_id, seconds, lessons, days, streak, best_streak, last_day) VALUES ('old',660,1,2,2,2,'2026-12-02'), ('new',40,1,1,1,1,'2026-12-02');
    INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES
      ('old','p1','l-n1','c-night','AAAA',98,10,900,'${at}','${at}','${at}'), ('new','p1','l-n1','c-night','BB',2,300,18,NULL,'2026-12-02T00:00:00.000Z','2026-12-02T00:00:00.000Z');
  `);
  return w;
};
const shot = (w: Awaited<ReturnType<typeof fill>>) => ({
  likes: w.all("SELECT target_id, member_id FROM likes ORDER BY 1, 2"), comments: w.all("SELECT id, member_id FROM comments ORDER BY id"), enroll: w.all("SELECT member_id, course_id, state FROM enrollments ORDER BY 1, 2"),
  follows: w.all("SELECT member_id FROM follows"), notices: w.all("SELECT member_id FROM notices"), editors: w.all("SELECT member_id FROM course_editors"),
  days: w.env.WATCH.raw.prepare("SELECT member_id, day, seconds, lessons FROM watch_days ORDER BY 1, 2").all().map((r) => ({ ...r })),
  totals: w.env.WATCH.raw.prepare("SELECT member_id, seconds, lessons, days, best_streak FROM learn_totals ORDER BY 1").all().map((r) => ({ ...r })),
  watch: w.env.WATCH.raw.prepare("SELECT member_id, play_id, cells, pct, pos_sec, done_at IS NOT NULL AS done FROM watch ORDER BY 1").all().map((r) => ({ ...r })),
  files: w.all("SELECT id, owner_id, by_id FROM locker_files ORDER BY id"), rules: w.all("SELECT kind, target_id FROM reviewer_rules ORDER BY kind"), subs: w.all("SELECT kind, target_id FROM follows WHERE member_id = 'super' ORDER BY kind"),
});
test("合併：全部換成留下的那一個；兩邊都報名過的課，照可以上課的那一筆；再做一次也不會壞", async () => {
  const w = await fill();
  await mergeMember(w.env, w.app.tables, "old", "new", "m1", "2026-12-25T00:00:00.000Z");
  const a = shot(w);
  assert.deepEqual(a.likes, [{ target_id: "l-n1", member_id: "new" }, { target_id: "l-n2", member_id: "new" }]);
  assert.deepEqual(a.comments.map((c) => c.member_id), ["new", "new"]);
  assert.deepEqual(a.enroll, [{ member_id: "new", course_id: "c-class", state: "ok" }, { member_id: "new", course_id: "c-free", state: "ok" }]);
  assert.deepEqual([a.follows.map((x) => x.member_id).sort(), a.notices[0].member_id, a.editors.length], [["new", "super", "super"], "new", 0]);
  // 同一天兩個帳號都有學：時數加起來；天數只算一天；看完的那支照樣是看完
  assert.deepEqual(a.days, [{ member_id: "new", day: "2026-12-01", seconds: 600, lessons: 1 }, { member_id: "new", day: "2026-12-02", seconds: 100, lessons: 1 }]);
  assert.deepEqual(a.totals, [{ member_id: "new", seconds: 700, lessons: 2, days: 2, best_streak: 2 }]);
  assert.deepEqual(a.watch, [{ member_id: "new", play_id: "p1", cells: "AAAA", pct: 98, pos_sec: 300, done: 1 }]);
  assert.deepEqual(a.files, [{ id: "f1", owner_id: "new", by_id: "new" }, { id: "f2", owner_id: "new", by_id: "new" }]);
  assert.deepEqual(a.rules, [{ kind: "center", target_id: "old" }, { kind: "team", target_id: "new" }], "中心的規則不是會員編號，不可以動");
  assert.deepEqual(a.subs, [{ kind: "channel", target_id: "new" }, { kind: "series", target_id: "old" }]);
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
  // 看到哪裡、看過哪幾格拆不開（合併以後他可能又往下看了），留著比較多的那一份
  assert.deepEqual({ ...after, likes: 0, watch: 0 }, { ...before, likes: 0, watch: 0 });
  assert.deepEqual(after.watch.map((x) => [x.member_id, x.pct]), [["new", 98], ["old", 98]]);
  assert.ok(after.likes.some((x) => x.target_id === "l-n3" && x.member_id === "new"));
  assert.equal(w.all("SELECT * FROM merge_rows").length, 0);
});
test("拆回：合併這幾天改過的內容、看過的通知、審核的結果都照現在的樣子，只把編號換回來；不小心刪掉的別人那一筆會放回來", async () => {
  const w = await fill();
  await mergeMember(w.env, w.app.tables, "old", "new", "m1", "2026-12-25T00:00:00.000Z");
  w.env.DB.raw.exec("UPDATE comments SET body = '改過的' WHERE id = 'cm1'; UPDATE notices SET read_at = '2026-12-26T00:00:00.000Z' WHERE id = 'n1'; UPDATE locker_files SET name = '新的檔名' WHERE id = 'f2'; DELETE FROM locker_files WHERE id = 'f1'");
  await splitMember(w.env, w.app.tables, "m1", "new");
  assert.deepEqual(w.all("SELECT member_id, body FROM comments WHERE id = 'cm1'"), [{ member_id: "old", body: "改過的" }]);
  assert.deepEqual(w.all("SELECT member_id, read_at FROM notices WHERE id = 'n1'"), [{ member_id: "old", read_at: "2026-12-26T00:00:00.000Z" }]);
  assert.deepEqual(w.all("SELECT id, owner_id, by_id, name FROM locker_files ORDER BY id"), [{ id: "f1", owner_id: "old", by_id: "old", name: "舊帳號的檔案" }, { id: "f2", owner_id: "new", by_id: "old", name: "新的檔名" }]);
});
test("刪除帳號：個人的東西刪掉，做過什麼的紀錄只留編號", async () => {
  const w = await fill();
  await removeMember(w.env, w.app.tables, "old");
  const a = shot(w);
  assert.ok(![...a.likes, ...a.enroll, ...a.days, ...a.watch, ...a.totals].some((x) => x.member_id === "old"));
  assert.deepEqual([a.editors.length, a.files, a.rules, a.subs], [0, [{ id: "f2", owner_id: "new", by_id: "" }], [{ kind: "center", target_id: "old" }], [{ kind: "series", target_id: "old" }]]);
});
