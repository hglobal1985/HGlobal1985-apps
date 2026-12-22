import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { ReelEdmCard } from "../src/contract.ts";
import { months } from "../src/core/reels.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-22：課表不再永遠是自己的中心，改成隨機兩個中心同一格上下並排；活動有直式海報就優先用直式。
test("短影音四格：課表隨機兩個中心放同一格、其他格不重複中心；直式海報優先於橫式封面", async () => {
  const env: Env = { DB: createTestDb() };
  const db = env.DB;
  const { ym } = months();
  const grid = async () => ((await (await handleApi(new Request(`https://learn.test/api/v2/reels/edm-grid?center=${encodeURIComponent("甲中心 1")}`), env)).json()) as { items: ReelEdmCard[] }).items;
  const sch = (name: string) => db.prepare("INSERT INTO center_schedules (center_key, ym, center_label, image_key) VALUES (?1, ?2, ?1, 'art/' || ?1)").bind(name, ym).run();

  await sch("甲中心 1");
  const one = await grid();
  assert.equal(one.length, 1);
  assert.equal(one[0]!.also, undefined, "只有一個中心有本月課表：放一張");

  for (const n of ["乙中心 2", "丙中心 3", "丁中心 4"]) await sch(n);
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const [c] = await grid();
    assert.ok(c!.also && c!.also.center !== c!.center, "兩張來自不同中心");
    seen.add(c!.center).add(c!.also.center);
  }
  assert.equal(seen.size, 4, "每個中心都輪得到，不會永遠是自己的中心");

  await db.prepare("INSERT INTO courses (id, title, category, status, zone, cover_key) VALUES ('tall', '直式活動', '事業', 'published', 'hglobal', 'cover/tall'), ('wide', '橫式活動', '事業', 'published', 'hglobal', 'cover/wide')").run();
  const edm = db.prepare("INSERT INTO cover_media (id, owner_kind, scope, center_key, kind, r2_key, width, height, course_id) VALUES (?, 'center', 'edm', ?, 'image', ?, ?, ?, ?)");
  await edm.bind("e1", "戊中心 5", "edm/tall", 1028, 1530, "tall").run();
  await edm.bind("e2", "己中心 6", "edm/wide", 1600, 900, "wide").run();
  await edm.bind("e3", "庚中心 7", "album/x", 1600, 900, null).run();
  const items = await grid();
  assert.equal(items.length, 4);
  assert.equal(items.find((x) => x.key === "e1")!.coverUrl, undefined, "海報是直式：不改用橫式封面");
  assert.match(items.find((x) => x.key === "e2")!.coverUrl!, /cover%2Fwide/, "海報是橫式：照舊用自己設定的封面");
  // 課表那一格的兩個中心都算用過，其他格不再出現
  await edm.bind("e4", items[0]!.also!.center, "album/y", 900, 1600, null).run();
  for (let i = 0; i < 10; i++) {
    const g = await grid();
    const used = [g[0]!.center, g[0]!.also!.center];
    assert.ok(g.slice(1).every((x) => !used.includes(x.center)));
  }
});
