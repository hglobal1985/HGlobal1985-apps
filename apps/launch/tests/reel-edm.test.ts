import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { ReelEdmCard, ReelPick } from "../src/contract.ts";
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

test("為你推薦：有直式海報就用直式（課程用自己的、系列用系列或最近一門課的），沒有才用橫式封面；量過的圖不重量", async () => {
  const size: Record<string, [number, number]> = { "edm/a": [941, 1672], "edm/b": [1600, 900], "edm/s1old": [941, 1672], "edm/s1new": [941, 1672], "series/s1": [1670, 941], "series/s2": [1086, 1448] };
  let measured = 0;
  const env = {
    DB: createTestDb(),
    MEDIA: { get: async (k: string) => (size[k] ? { body: k } : null) },
    IMAGES: { info: async (k: unknown) => (measured++, { width: size[k as string]![0], height: size[k as string]![1] }) },
  } as unknown as Env;
  const db = env.DB;
  const add = (id: string, series: string, edm: string | null, start: string | null) =>
    db.prepare("INSERT INTO courses (id, title, category, status, zone, series, edm_key, cover_key, event_start, art_version) VALUES (?1, ?1, '事業', 'published', 'hglobal', ?2, ?3, CASE WHEN ?3 IS NULL THEN NULL ELSE 'cover/' || ?1 END, ?4, 1)").bind(id, series, edm, start).run();
  await add("a", "", "edm/a", null);
  await add("b", "", "edm/b", null);
  await add("s1old", "系列一", "edm/s1old", "2026-01-01T10:00");
  await add("s1new", "系列一", "edm/s1new", "2026-09-01T10:00");
  await add("s2c", "系列二", null, null);
  await db.prepare("INSERT INTO series_art (series, edm_key, cover_key) VALUES ('系列一', 'series/s1', 'cover/s1'), ('系列二', 'series/s2', 'cover/s2')").run();
  const got = new Map<string, string>();
  for (let i = 0; i < 40; i++) {
    const { items } = (await (await handleApi(new Request("https://learn.test/api/v2/reels/picks"), env)).json()) as { items: ReelPick[] };
    for (const p of items) got.set(`${p.kind}:${p.key}`, new URL(p.imageUrl!, "https://x").searchParams.get("k")!);
  }
  const want: Record<string, string> = { "course:a": "edm/a", "course:b": "cover/b", "series:系列一": "edm/s1new", "series:系列二": "series/s2", "course:s2c": "series/s2", "course:s1old": "edm/s1old", "course:s1new": "edm/s1new" };
  for (const k of ["course:a", "course:b", "series:系列一", "series:系列二"]) assert.ok(got.has(k), `沒抽到 ${k}`);
  for (const [k, v] of got) assert.equal(v, want[k], k);
  assert.ok(measured <= Object.keys(size).length, "每張只量一次");
});
