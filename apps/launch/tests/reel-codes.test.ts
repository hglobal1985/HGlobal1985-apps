import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { reelCodeFor } from "../src/core/reel-codes.ts";
import { resolveShareMeta } from "../src/og.ts";

// 杜杜龍 2026-12-22：短影音分享改成 /reel/3個字（同一堂＋同一個開始秒數永遠同一個；撞號自動加長）。
test("短影音短網址：同一段同一個代碼、不同秒數不同代碼、代碼查得回來、撞號自動加長、預覽卡是那一堂", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope) VALUES ('rc1', '短影音課', '事業', 'published', 'hglobal', 'members')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('rl1', 'rc1', '第一堂', 1, 'youtube', 'abcdefghijk')").run();
  const a = (await call<{ code: string }>("POST", "/reels/code", { id: "rl1", at: 130 })).data.code;
  assert.match(a, /^[a-z2-9]{3}$/);
  assert.doesNotMatch(a, /[01oli]/);
  assert.equal((await call<{ code: string }>("POST", "/reels/code", { id: "rl1", at: 130 })).data.code, a, "同一段永遠同一個");
  const b = (await call<{ code: string }>("POST", "/reels/code", { id: "rl1", at: 20 })).data.code;
  assert.notEqual(b, a, "不同開始秒數＝不同代碼");
  assert.deepEqual((await call("GET", `/reels/code/${a}`)).data, { id: "rl1", at: 130 });
  assert.equal((await call("GET", "/reels/code/zzzz")).status, 404);
  assert.equal((await call("POST", "/reels/code", { id: "nope", at: 0 })).status, 404);
  // 撞號：亂數固定回同一個值，3 個字用完就換 4 個字
  const fixed = () => 0;
  const c1 = await reelCodeFor(db, "rl1", 1, fixed);
  const c2 = await reelCodeFor(db, "rl1", 2, fixed);
  assert.equal(c1.length, 3);
  assert.equal(c2.length, 4);
  const meta = await resolveShareMeta(db, new URL(`https://learn.test/reel/${a}`), env);
  assert.ok(meta?.title.includes("第一堂"), meta?.title);
  assert.equal(meta?.url, `https://learn.test/reel/${a}`);
});
