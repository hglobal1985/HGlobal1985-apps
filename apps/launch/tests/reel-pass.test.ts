import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { clipAt, parseClipAt, type ReelFeed, type ReelItem } from "../src/contract.ts";
import { checkReelAt, dayClip, PASS_MAX_FAILS, PASS_WINDOW_MS, reelPass, type ClipLesson } from "../src/core/reel-pass.ts";
import { PART_SEC } from "../src/core/locker-transcribe.ts";
import type { Env } from "../src/d1.ts";
import { resolveShareMeta } from "../src/og.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-23「先做 2」：短影音分享網址加三位數密碼，影片、字幕、預覽圖同一組；同一支當天固定同一段；猜錯 20 次停 10 分鐘。
const L: ClipLesson = { id: "pl1", start_seconds: 100, end_seconds: 4000, duration_minutes: 65 };
const setup = async () => {
  const env = { DB: createTestDb(), DEMO_LOGIN: "on" } as Env;
  await env.DB.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope, course_no) VALUES ('pc1', '會議', '事業', 'published', 'hglobal', 'all', 135)").run();
  await env.DB.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref, start_seconds, end_seconds, duration_minutes) VALUES ('pl1', 'pc1', '第一堂', 1, 'youtube', 'abcdefghijk', 100, 4000, 65), ('pl2', 'pc1', '第二堂', 2, 'youtube', 'abcdefghijl', 0, 4000, 66)").run();
  await env.DB.prepare("INSERT INTO lesson_share_nos (course_id, lesson_id, no) VALUES ('pc1', 'pl1', 1)").run();
  const call = async <T = Record<string, unknown>,>(path: string, ip = "1.1.1.1") => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { headers: { "cf-connecting-ip": ip } }), env);
    return { status: res.status, res, data: (await res.clone().json().catch(() => ({}))) as T & { error?: { code: string; message: string } } };
  };
  const today = dayClip(L, 50).start;
  const other = today === 777 ? 778 : 777; // 不是當天那一段
  return { env, call, today, other };
};

test("密碼：三個字、只用不會看錯的字、跟影片與秒數綁在一起；網址格式讀得出來", async () => {
  const { env } = await setup();
  const p = await reelPass(env, "pl1", 777);
  assert.match(p, /^[abcdefghjkmnpqrstuvwxyz23456789]{3}$/);
  assert.equal(await reelPass(env, "pl1", 777), p, "永遠同一組");
  const all = await Promise.all(Array.from({ length: 400 }, (_, i) => reelPass(env, "pl1", i)));
  assert.ok(new Set(all).size > 380, "不同秒數幾乎都不一樣");
  assert.notEqual(await reelPass(env, "pl2", 777), p);
  assert.deepEqual(parseClipAt("2083-K7F"), { start: 2083, pass: "k7f" });
  assert.deepEqual(parseClipAt("2083"), { start: 2083, pass: null });
  assert.equal(parseClipAt("abc"), null);
  assert.equal(clipAt({ clipStart: 5, pass: "abc" }), "5-abc");
});

test("同一支影片：當天固定同一段、隔天換一段；翻頁、重新整理都一樣，每段附密碼", async () => {
  const day = Date.parse("2026-12-23T04:00:00Z");
  assert.deepEqual(dayClip(L, 50, day), dayClip(L, 50, day + 11 * 3600_000), "台灣時間同一天");
  const starts = Array.from({ length: 10 }, (_, i) => dayClip(L, 50, day + i * 86400_000).start);
  assert.ok(new Set(starts).size >= 8, starts.join(","));
  assert.ok(starts.every((x) => x >= 100 && x + 50 <= 4000));
  const { env, call, today } = await setup();
  for (let i = 0; i < 3; i++) {
    const it = (await call<ReelFeed>("/reels/feed")).data.items.find((x) => x.id === "pl1")!;
    assert.equal(it.clipStart, today);
    assert.equal(it.pass, await reelPass(env, "pl1", today));
  }
  // 自己亂改游標裡的時間，也換不到別天的段落
  const forged = (await call<ReelFeed>(`/reels/feed?cursor=5.${Date.now() - 5 * 86400_000}.0`)).data.items.find((x) => x.id === "pl1")!;
  assert.equal(forged.clipStart, today);
});

test("打開分享網址：密碼對＝那一段；改秒數、改密碼、換影片＝不給；沒有密碼的舊網址＝當天那一段", async () => {
  const { env, call, today, other } = await setup();
  const p = await reelPass(env, "pl1", other);
  const ok = await call<ReelItem>(`/reels/item?id=pl1&t=${other}-${p}`);
  assert.equal(ok.data.clipStart, other);
  assert.equal(ok.data.clipEnd, other + 50);
  assert.equal(ok.data.pass, p);
  for (const bad of [`id=pl1&t=${other + 50}-${p}`, `id=pl1&t=${other}-zzz`, `id=pl2&t=${other}-${p}`]) {
    const r = await call(`/reels/item?${bad}`);
    assert.equal(r.status, 403, bad);
    assert.equal(r.data.error?.code, "reel_pass_bad");
    assert.equal(r.data.error?.message, "這個短影音連結不正確");
  }
  for (const old of [`&t=${other}`, "", "&t=abc"]) assert.equal((await call<ReelItem>(`/reels/item?id=pl1${old}`)).data.clipStart, today, old);
  // 分享之後教材起訖改過，這一段已經不在裡面：改播當天那一段
  await env.DB.prepare("UPDATE lessons SET start_seconds = 2000 WHERE id = 'pl1'").run();
  const moved = await call<ReelItem>(`/reels/item?id=pl1&t=${other}-${p}`);
  assert.ok(moved.data.clipStart >= 2000);
});

test("猜錯 20 次：這個網路停 10 分鐘（對的密碼也擋）、當天那一段照常、別的網路不受影響、時間到恢復", async () => {
  const { env, today, other } = await setup();
  const p = await reelPass(env, "pl1", other);
  const now = Date.now();
  const at = (v: string, ip = "2.2.2.2", t = now) => checkReelAt(env, ip, L, v, 50, t);
  for (let i = 1; i < PASS_MAX_FAILS; i++) assert.deepEqual(await at(`${other}-zzz`), { ok: false, why: "bad" }, `第 ${i} 次`);
  assert.deepEqual(await at(`${other}-zzz`), { ok: false, why: "wait" }, "第 20 次");
  assert.deepEqual(await at(`${other}-${p}`), { ok: false, why: "wait" });
  assert.equal((await at(String(today))).ok, true, "當天那一段照常");
  assert.equal((await at(`${other}-${p}`, "3.3.3.3")).ok, true);
  assert.equal((await at(`${other}-${p}`, "2.2.2.2", now + PASS_WINDOW_MS + 1)).ok, true);
  // 慢慢錯（每 11 分鐘一次）不會被停
  for (let i = 0; i < 25; i++) assert.deepEqual(await at(`${other}-zzz`, "4.4.4.4", now + i * 660_000), { ok: false, why: "bad" });
  const rows = (await env.DB.prepare("SELECT net FROM reel_pass_tries").all<{ net: string }>()).results;
  assert.ok(rows.every((r) => !/\d\.\d/.test(r.net)), "不存 IP");
});

test("字幕和預覽圖用同一組密碼：不對就沒有字幕、預覽圖改用教材原本的封面", async () => {
  const { env, call, today, other } = await setup();
  const p = await reelPass(env, "pl1", other);
  // 整支影片每 10 秒一句字幕
  const parts = Array.from({ length: Math.ceil(4000 / PART_SEC) }, (_, k) => ({ k, segs: JSON.stringify(Array.from({ length: PART_SEC / 10 }, (_, i) => [i * 10, i * 10 + 9, `第${k * PART_SEC + i * 10}秒`])) }));
  for (const x of parts) await env.DB.prepare("INSERT INTO media_tr_parts (src, part, segs) VALUES ('youtube:abcdefghijk', ?, ?)").bind(x.k, x.segs).run();
  const cues = async (q: string) => (await call<{ cues: { s: number; e: number }[] }>(`/reels/captions?id=pl1&${q}`)).data.cues;
  const good = await cues(`at=${other}-${p}`);
  assert.ok(good.length >= 4 && good.every((c) => c.e > other - 1 && c.s < other + 51), "只給那一段的字幕");
  for (const q of [`at=${other}-zzz`, `at=${other}`, `s=${other}&e=${other + 600}`]) assert.deepEqual(await cues(q), [], q);
  assert.ok((await cues(`s=${today}&e=${today + 50}`)).length >= 4, "還開著的舊畫面：當天那一段照樣有字幕");
  const key = "reel/frame/x.jpg";
  env.MEDIA = { get: async (k: string) => (k === key ? { body: new Uint8Array([1]), httpMetadata: { contentType: "image/jpeg" } } : null) } as unknown as Env["MEDIA"];
  await env.DB.prepare("INSERT INTO reel_frames (lesson_id, start, sec, src, state, image_key, at) VALUES ('pl1', ?, ?, 'youtube:abcdefghijk', 'ok', ?, ?)").bind(other, other + 5, key, Date.now()).run();
  assert.equal((await call(`/reels/frame?id=pl1&at=${other}-${p}`)).status, 200);
  for (const q of [`${other}`, `${other}-zzz`]) assert.equal((await call(`/reels/frame?id=pl1&at=${q}`)).status, 302, q);
  const meta = await resolveShareMeta(env.DB, new URL(`https://learn.test/reel/course/135/1?at=${other}-${p}`), env);
  assert.equal(meta?.image, `https://learn.test/api/v2/reels/frame?id=pl1&at=${other}-${p}`);
  assert.equal(meta?.url, `https://learn.test/reel/course/135/1?at=${other}-${p}`);
});
