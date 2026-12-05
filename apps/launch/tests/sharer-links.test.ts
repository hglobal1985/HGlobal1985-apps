import assert from "node:assert/strict";
import { test } from "node:test";
import { nameKey, sharerCourseIds, sharerIndex } from "../src/core/sharers.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("分享者綁定：名字去空白比對、主分享者與其他分享者都算、本人分享過的課程（杜杜龍 2026-12-06）", async () => {
  assert.equal(nameKey(" 余 鴻 "), "余鴻");
  const db = createTestDb();
  const c = (await db.prepare("SELECT id FROM courses LIMIT 1").first<{ id: string }>())?.id;
  assert.ok(c, "測試資料庫要有課程");
  const l = (await db.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 2").bind(c).all<{ id: string }>()).results;
  assert.ok(l.length >= 2);
  await db.prepare("UPDATE lessons SET sharer = '余 鴻' WHERE id = ?").bind(l[0]!.id).run();
  await db.prepare("UPDATE lessons SET sharer = '', extra_sharers = ? WHERE id = ?").bind(JSON.stringify([{ name: "洪穎淳", rank: "", title: "" }]), l[1]!.id).run();
  const idx = await sharerIndex(db);
  assert.equal(idx.get("余鴻")?.lessons, 1);
  assert.ok(idx.get("洪穎淳")?.courses.has(c));
  assert.equal((await sharerCourseIds(db, "sub-x")).size, 0); // 沒綁定＝空
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('余鴻', '余鴻', 'sub-x', 'Hong yu')").run();
  assert.ok((await sharerCourseIds(db, "sub-x")).has(c));
  assert.equal((await sharerCourseIds(db, "sub-y")).size, 0); // 別人不受影響
});
