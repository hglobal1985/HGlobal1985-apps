import assert from "node:assert/strict";
import { test } from "node:test";
import { fillLessonRanks } from "../src/core/sharers.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-11：教材沒填獎銜時，寫入分享者當下的獎銜；已經有填的不動。
test("沒填獎銜的教材寫入分享者目前的獎銜，有填的不動、其他分享者也補", async () => {
  const db = await createTestDb();
  const r = await db.prepare("SELECT code, name FROM ranks WHERE code <> 'none' ORDER BY sort_order LIMIT 2").all<{ code: string; name: string }>();
  const [a, b] = r.results;
  assert.ok(a && b);
  await db.prepare("INSERT INTO sharer_defaults (name_key, data) VALUES ('王小明', ?)").bind(JSON.stringify({ rank: a.code })).run();
  const cid = (await db.prepare("SELECT id FROM courses LIMIT 1").first<{ id: string }>())!.id;
  const ins = (id: string, pos: number, rank: string, extra = "[]") =>
    db.prepare("INSERT INTO lessons (id, course_id, position, title, sharer, sharer_rank, extra_sharers, kind) VALUES (?, ?, ?, 't', '王小明', ?, ?, 'material')").bind(id, cid, 900 + pos, rank, extra).run();
  await ins("x1", 1, "");
  await ins("x2", 2, b.code, JSON.stringify([{ name: "王 小明", rank: "", title: "" }]));
  const env = { DB: db } as unknown as Env;
  assert.equal(await fillLessonRanks(db, env), 2);
  const rows = await db.prepare("SELECT id, sharer_rank, extra_sharers FROM lessons WHERE id IN ('x1','x2') ORDER BY id").all<{ id: string; sharer_rank: string; extra_sharers: string }>();
  assert.equal(rows.results[0]!.sharer_rank, a.code);
  assert.equal(rows.results[1]!.sharer_rank, b.code); // 已有的不改
  assert.equal(JSON.parse(rows.results[1]!.extra_sharers)[0].rank, a.code);
  assert.equal(await fillLessonRanks(db, env), 0); // 再跑一次沒有東西可補
});
