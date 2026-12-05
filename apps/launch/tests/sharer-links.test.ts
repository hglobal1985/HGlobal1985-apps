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

test("分享者姓名關聯詞：其他分享者、已綁定的名字都要出現，已綁定排最前（杜杜龍 2026-12-05）", async () => {
  const { sharerNameHints } = await import("../src/core/sharers.ts");
  const db = createTestDb();
  const l = (await db.prepare("SELECT id FROM lessons WHERE kind IN ('chapter', 'material') LIMIT 2").all<{ id: string }>()).results;
  assert.ok(l.length >= 2);
  await db.prepare("UPDATE lessons SET sharer = '關聯甲' WHERE id = ?").bind(l[0]!.id).run();
  await db.prepare("UPDATE lessons SET extra_sharers = ? WHERE id = ?").bind(JSON.stringify([{ name: "關聯乙", rank: "", title: "" }]), l[1]!.id).run();
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('關聯丙', '關聯丙', 'sub-z', 'Z')").run();
  const hints = await sharerNameHints(db, "關聯");
  assert.equal(hints[0], "關聯丙"); // 只有綁定紀錄（教材還沒存）也要出現，且已綁定排最前
  assert.ok(hints.includes("關聯甲"));
  assert.ok(hints.includes("關聯乙")); // 其他分享者
});

test("挑會員排序：本名完全相同 → 本名包含 → 暱稱完全相同 → 暱稱包含（杜杜龍 2026-12-05）", async () => {
  const { rankMemberHits } = await import("../src/routes/recipes.ts");
  const list = [
    { name: "馬文修的朋友", legalName: "" },
    { name: "阿修", legalName: "馬文修" },
    { name: "馬文修", legalName: "王小明" },
    { name: "小馬", legalName: "馬文修二" },
  ];
  assert.deepEqual(rankMemberHits(list, "馬文修").map((x) => x.name), ["阿修", "小馬", "馬文修", "馬文修的朋友"]);
});
