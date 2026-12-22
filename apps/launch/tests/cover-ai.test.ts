import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CoverAiPick, CoverAiStatus } from "../src/contract.ts";
import { runCoverAi, ytPausedUntil } from "../src/core/cover-pick.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("AI 挑封面總開關：關閉後排程、立即跑一批、全部重挑、重挑這支都停，已挑好的仍可看；打開後恢復", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on", AI: { run: async () => ({}) } as never, MEDIA: { delete: async () => undefined } as never };
  const call = async <T,>(method: string, path: string, body?: unknown, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call<{ token: string }>("POST", "/auth/demo", { sub: "demo-admin" })).data.token;
  const lesson = (await db.prepare("SELECT id FROM lessons LIMIT 1").first<{ id: string }>())!.id;
  await db.prepare("UPDATE lessons SET media_type = 'youtube', media_ref = 'dQw4w9WgXcQ' WHERE id = ?").bind(lesson).run();
  const target = `lesson:${lesson}`;
  await db.prepare("INSERT INTO cover_picks (target, basis, status, at) VALUES (?, 'x', 'done', '2026-12-21T00:00:00Z')").bind(target).run();
  const st = (await call<CoverAiStatus>("GET", "/admin/cover-ai", undefined, admin)).data;
  assert.equal(st.settings.enabled, true);
  assert.equal(st.claudeModel, "", "Cloudflare 模式＝用設定裡選的模型");
  assert.equal((await call("PUT", "/admin/cover-ai", { ...st.settings, enabled: false }, admin)).status, 200);

  assert.match((await runCoverAi(env)).stopped, /已關閉/);
  assert.match((await call<{ stopped: string }>("POST", "/admin/cover-ai/run", undefined, admin)).data.stopped, /已關閉/);
  assert.equal((await call("POST", "/admin/cover-ai/reset", { scope: "lessons" }, admin)).status, 409);
  assert.equal((await call("POST", "/cover-ai/repick", { target }, admin)).status, 409);
  assert.equal((await db.prepare("SELECT basis FROM cover_picks WHERE target = ?").bind(target).first<{ basis: string }>())!.basis, "x", "關閉時不可重新排隊");
  const p = await call<CoverAiPick>("GET", `/cover-ai/pick?target=${encodeURIComponent(target)}`, undefined, admin);
  assert.equal(p.status, 200);
  assert.equal(p.data.off, true);

  await call("PUT", "/admin/cover-ai", { ...st.settings, enabled: true }, admin);
  assert.equal((await call<{ queued: number }>("POST", "/admin/cover-ai/reset", { scope: "lessons" }, admin)).data.queued, 1);
});

test("AI 挑封面：YouTube 連續失敗 2 支就休息 6 小時（跨輪計算），中間有成功就不算", async () => {
  const db = createTestDb();
  const put = (id: string, status: string, at: string) => db.prepare("INSERT INTO cover_picks (target, basis, status, at) VALUES (?, 'x', ?, ?)").bind(id, status, at).run();
  const now = Date.parse("2026-12-22T12:00:00Z");
  await put("lesson:a", "fail", "2026-12-22T11:00:00.000Z");
  assert.equal(await ytPausedUntil(db, now), "", "只失敗 1 支不停");
  await put("lesson:b", "fail", "2026-12-22T11:10:00.000Z");
  await put("blob:c", "done", "2026-12-22T11:20:00.000Z");
  assert.equal(await ytPausedUntil(db, now), "2026-12-22T17:10:00.000Z", "儲存櫃的影片檔不影響");
  assert.equal(await ytPausedUntil(db, Date.parse("2026-12-22T17:11:00Z")), "", "時間到自動恢復");
  await put("lesson:d", "done", "2026-12-22T11:30:00.000Z");
  assert.equal(await ytPausedUntil(db, now), "", "最近一支成功就不停");
});
