import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { reelCodeFor, reelSharePath } from "../src/core/reel-codes.ts";
import { reelPass } from "../src/core/reel-pass.ts";
import { resolveShareMeta } from "../src/og.ts";

// 杜杜龍 2026-12-22：短影音分享網址＝/reel/課程網址/教材永久編號?at=秒（不另外配代碼）；早上的 /reel/代碼 只保留查詢。
test("短影音分享網址：用課程網址＋教材永久編號、查得回來、預覽卡是那一堂、舊代碼照樣打得開", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('122', 'center', '新竹中心')").run();
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope, url_name, host_center_key, course_no) VALUES ('rc1', '短影音課', '事業', 'published', 'hglobal', 'members', '5', '新竹中心', 77)").run();
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope, course_no) VALUES ('rc2', '沒網址的課', '事業', 'published', 'hglobal', 'all', 135)").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('rl1', 'rc1', '第一堂', 1, 'youtube', 'abcdefghijk'), ('rl2', 'rc1', '第二堂', 2, 'youtube', 'abcdefghijl'), ('rl3', 'rc2', '第三堂', 1, 'mux', 'x')").run();
  // 還沒配過號：先用 ?lesson=
  assert.equal((await call<{ path: string }>("GET", "/reels/share-path?id=rl1")).data.path, "/reel/122/5?lesson=rl1");
  // 配過號：用永久編號；後來新增的接在最大號後面
  await db.prepare("INSERT INTO lesson_share_nos (course_id, lesson_id, no) VALUES ('rc1', 'rl1', 3)").run();
  assert.equal(await reelSharePath(db, "rl1"), "/reel/122/5/3");
  assert.equal(await reelSharePath(db, "rl2"), "/reel/122/5/4");
  assert.deepEqual((await call("GET", "/reels/by-no?course=rc1&no=4")).data, { id: "rl2" });
  assert.equal((await call("GET", "/reels/by-no?course=rc1&no=9")).status, 404);
  await db.prepare("INSERT INTO lesson_share_nos (course_id, lesson_id, no) VALUES ('rc2', 'rl3', 1)").run();
  assert.equal(await reelSharePath(db, "rl3"), "/reel/course/135/1", "沒有中心／系列網址＝course/流水號");
  assert.equal((await call("GET", "/reels/share-path?id=nope")).status, 404);
  const meta = await resolveShareMeta(db, new URL("https://learn.test/reel/122/5/3?at=130"), env);
  assert.ok(meta?.title.includes("第一堂"), String(meta?.title));
  assert.equal(meta?.url, "https://learn.test/reel/122/5/3?at=130");
  const m2 = await resolveShareMeta(db, new URL("https://learn.test/reel/course/135/1?at=5"), env);
  assert.ok(m2?.title.includes("第三堂"), String(m2?.title));
  // 早上預覽版的舊代碼
  const code = await reelCodeFor(db, "rl1", 130);
  assert.deepEqual((await call("GET", `/reels/code/${code}`)).data, { id: "rl1", at: `130-${await reelPass(env, "rl1", 130)}` }, "已經分享出去的舊代碼：連同密碼一起給，照樣打開那一段");
  const m3 = await resolveShareMeta(db, new URL(`https://learn.test/reel/${code}`), env);
  assert.ok(m3?.title.includes("第一堂"), String(m3?.title));
});
