import assert from "node:assert/strict";
import { test } from "node:test";
import { unbindLines } from "../src/core/line-unbind.ts";
import { clearFounderMemo } from "../src/core/founder.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 解除 LINE 綁定（杜杜龍 2026-12-20）：會員自己或管理員代為解除；創辦人永久不可改；解除過的不再被自動綁回去。
const env = {} as never;
test("解除 LINE 綁定：記下解除紀錄與好友紀錄；創辦人一律拒絕", async () => {
  clearFounderMemo();
  const db = createTestDb();
  await db.batch([
    db.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES ('U1', 'member-0001', 'A'), ('U2', 'founder-001', 'F')"),
    db.prepare("INSERT INTO ui_settings (key, value) VALUES ('founders', '[\"founder-001\"]') ON CONFLICT(key) DO UPDATE SET value = excluded.value"),
  ]);
  const r = await unbindLines(env, db, "member-0001", "admin-00001");
  await r.job;
  assert.equal(r.count, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM line_binds WHERE member_sub = 'member-0001'").first<{ n: number }>())!.n, 0);
  const u = await db.prepare("SELECT by_sub FROM line_unbound WHERE member_sub = 'member-0001' AND line_user_id = 'U1'").first<{ by_sub: string }>();
  assert.equal(u?.by_sub, "admin-00001", "記下是誰解除的（自動綁定看到就不再綁回去）");
  assert.ok(await db.prepare("SELECT 1 AS x FROM line_friends WHERE member_sub = 'member-0001'").first());
  await assert.rejects(unbindLines(env, db, "founder-001", "admin-00001"), /創辦人/);
  assert.ok(await db.prepare("SELECT 1 AS x FROM line_binds WHERE member_sub = 'founder-001'").first(), "創辦人的綁定不動");
});
