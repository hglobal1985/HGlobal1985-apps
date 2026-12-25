import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { AiStopped, todayUsed } from "../src/ai-models.ts";
import { handleApi } from "../src/api.ts";
import { AI_WAIT_TEXT, capExtraUsd, type AiQuotaView, type AiQuote } from "../src/contract/ai-quota.ts";
import { DEFAULT_MEDIA_TR } from "../src/contract/transcribe.ts";
import { AiFailed, runAi } from "../src/core/ai-gate.ts";
import { hear, SpeechBusy } from "../src/core/ai-speech.ts";
import { processTranscripts } from "../src/core/locker-transcribe.ts";
import { backfillHashes, enqueueMediaTr, runMediaTr, saveMediaTr, tickMediaTr } from "../src/core/media-tr.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// AI 每日用量上限（杜杜龍 2026-12-24：「避免語音轉文字一天突然多花一大筆錢」）。全部用假的 AI，不會呼叫真的服務。
const WHISPER = "@cf/openai/whisper-large-v3-turbo";
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
type Db = ReturnType<typeof createTestDb>;
const day = (at: string) => at.slice(0, 10);
const T0 = "2026-12-24T02:00:00.000Z"; // 台灣 12/24 上午 10 點

/** 假的 MP3：每一分鐘內容不同（tag 相同＝同一支檔案）。 */
function mp3(tag: number, minutes: number): Uint8Array {
  const FRAME = 104; // 32kbps、44.1kHz
  const per = Math.round((60 * 44100) / 1152);
  const out = new Uint8Array(FRAME * per * minutes);
  for (let i = 0; i < per * minutes; i++) {
    const p = i * FRAME;
    out.fill(1 + ((tag * 31 + Math.floor(i / per) * 7 + (i % 5)) % 250), p, p + FRAME);
    out.set([0xff, 0xfb, 0x10, 0x00], p);
  }
  return out;
}

type Fake = { calls: number; run: (model: string, input: any) => Promise<unknown> };
function setup(files: Record<string, Uint8Array> = {}) {
  const db = createTestDb();
  const ai: Fake = { calls: 0, run: async () => ({ text: "你好", segments: [{ start: 0, end: 2, text: "你好" }], transcription_info: { duration: 60 } }) };
  const store = new Map(Object.entries(files));
  const env = {
    DB: db,
    DEMO_LOGIN: "on",
    AI: { run: async (m: string, o: unknown) => (ai.calls++, await wait(), ai.run(m, o)) },
    MEDIA: {
      head: async (k: string) => (store.has(k) ? { size: store.get(k)!.length } : null),
      get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
        const b = store.get(k);
        if (!b) return null;
        const part = o?.range ? b.subarray(o.range.offset, o.range.offset + o.range.length) : b;
        return { body: new Response(part as unknown as BodyInit).body, size: b.length };
      },
      delete: async (k: string) => void store.delete(k),
    },
  } as unknown as Env;
  const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
  const all = async <T,>(sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
  const usage = async () => (await db.prepare("SELECT * FROM ai_usage WHERE day = ?").bind(new Date().toISOString().slice(0, 10)).first<{ neurons: number; paid: number; warn_at: string; full_at: string }>())!;
  const setCap = (n: number) => run("INSERT INTO ui_settings (key, value) VALUES ('ai_quota', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1", JSON.stringify({ dailyCap: n }));
  /** 幾支課程音檔（每支 minutes 分鐘），全部排進逐字稿批次。 */
  const queue = async (names: string[], minutes: number) => {
    await run("DELETE FROM lessons");
    await run("INSERT INTO courses (id, title, status) VALUES ('c1', '測試課', 'published')");
    for (const [i, n] of names.entries()) await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES (?, 'c1', ?, ?, ?, 'audio', ?, 'material')", `l${i}`, i, n, minutes, n);
    await enqueueMediaTr(env, db, { scope: "all" }, "boss");
    await run("UPDATE media_tr SET created_at = src");
  };
  const states = async () => Object.fromEntries((await all<{ src: string; status: string }>("SELECT src, status FROM media_tr")).map((r) => [r.src.slice(6), r.status]));
  return { db, env, ai, store, run, all, usage, setCap, queue, states };
}
const clock = (t: TestContext, at = T0) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(at) });
  return (to: string) => t.mock.timers.setTime(Date.parse(to));
};
const speak = (env: Env, db: Db, minutes = 1, more: object = {}) => runAi(env, db, { model: WHISPER, input: {}, work: { minutes }, ...more });

test("唯一入口：除了 ai-gate.ts，沒有任何程式直接呼叫 Cloudflare AI；只有行動大學的主機接了 AI", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "dist" || e.name.startsWith(".")) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|js)$/.test(e.name) && /\bAI\s*[!?]?\s*\.{1,2}\s*run\s*\(|api\.cloudflare\.com\/client\/v4\/accounts\/[^"'`]*\/ai\/run/.test(readFileSync(p, "utf8"))) hits.push(p.slice(root.length));
    }
  };
  for (const app of readdirSync(root)) for (const d of ["src", "scripts"]) if (readdirSync(join(root, app)).includes(d)) walk(join(root, app, d));
  assert.deepEqual(hits, ["launch/src/core/ai-gate.ts"], "呼叫 AI 一律用 core/ai-gate.ts 的 runAi，不可以直接用 env.AI.run");
  const bound = readdirSync(root).filter((a) => readdirSync(join(root, a)).includes("wrangler.jsonc") && /^\s*"ai"\s*:/m.test(readFileSync(join(root, a, "wrangler.jsonc"), "utf8")));
  // apps/learn 是行動大學的新版，上線時整個換掉 apps/launch（同一個主機名稱，不會同時跑）；它的唯一入口和每日上限由 apps/learn/tests/ai.test.ts 守著。
  assert.deepEqual(bound, ["launch", "learn"], "別的主機要用 AI，也要先接上同一個每日上限");
});

test("同時送出很多工作：總用量不會超過上限，扣不到的不會呼叫 AI", async () => {
  const { db, env, ai } = setup();
  let top = 0;
  ai.run = async () => {
    top = Math.max(top, await todayUsed(db));
    await wait(1);
    return { text: "好", transcription_info: { duration: 60 } };
  };
  const got = await Promise.allSettled(Array.from({ length: 400 }, () => speak(env, db)));
  const ok = got.filter((r) => r.status === "fulfilled").length;
  assert.equal(ok, 191, "9,000 點放得下 191 分鐘（每分鐘 47 點）");
  assert.equal(ai.calls, 191);
  assert.ok(top <= 9000 && (await todayUsed(db)) <= 9000, `最高到 ${top}`);
  for (const r of got) if (r.status === "rejected") assert.ok(r.reason instanceof AiStopped && r.reason.reason === "quota" && r.reason.message === AI_WAIT_TEXT);
});

test("呼叫完照實際長度修正；確定沒執行的退回、不確定的不退；Cloudflare 說用完就當天全停", async () => {
  const { db, env, ai } = setup();
  ai.run = async () => ({ text: "短", transcription_info: { duration: 30 } });
  await speak(env, db);
  assert.equal(await todayUsed(db), 24, "30 秒＝24 點");
  ai.run = async () => ({ response: "好", usage: { prompt_tokens: 100, completion_tokens: 10 } });
  await runAi(env, db, { model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", input: {}, work: { inputTokens: 5000, outputTokens: 2000 } });
  const small = (await todayUsed(db)) - 24;
  assert.ok(small > 0 && small < 10, "文字照 AI 回報的字數算");
  const before = await todayUsed(db);
  ai.run = async () => { throw new Error("InferenceUpstreamError: 3040: Capacity temporarily exceeded"); };
  await assert.rejects(() => speak(env, db), AiFailed);
  assert.equal(await todayUsed(db), before, "太忙沒執行：退回");
  ai.run = async () => { throw new Error("3007: Request timeout"); };
  await assert.rejects(() => speak(env, db), AiFailed);
  assert.equal(await todayUsed(db), before + 47, "逾時不知道有沒有執行：不退");
  ai.run = async () => { throw new Error("3036: you have used up your daily free allocation of 10,000 neurons"); };
  await assert.rejects(() => speak(env, db), (e) => e instanceof AiStopped && e.reason === "quota");
  const n = ai.calls;
  await assert.rejects(() => speak(env, db), AiStopped);
  assert.equal(ai.calls, n, "之後今天都不再送出");
});

test("額度讀不到、上限壞掉、沒登記用量的模型：一律不呼叫 AI", async () => {
  const { db, env, ai, run, setCap } = setup();
  const no = async (reason: string, d: Db = db) => assert.rejects(() => speak(env, d), (e) => e instanceof AiStopped && e.reason === reason, reason);
  await run("INSERT INTO ui_settings (key, value) VALUES ('ai_quota', 'x{')");
  await no("unreadable");
  for (const bad of ['{"dailyCap":"9000"}', "{}", '{"dailyCap":-1}', '{"dailyCap":1e9}', "null"].filter((x) => x !== "null")) {
    await run("UPDATE ui_settings SET value = ? WHERE key = 'ai_quota'", bad);
    await no("unreadable");
  }
  await setCap(9000);
  const broken = { ...db, prepare: (sql: string) => { if (/ai_usage/.test(sql)) throw new Error("D1_ERROR: overloaded"); return db.prepare(sql); }, batch: db.batch.bind(db) } as unknown as Db;
  await no("unreadable", broken);
  await assert.rejects(() => runAi(env, db, { model: "@cf/new/unknown", input: {}, work: { minutes: 1 } }), (e) => e instanceof AiStopped && e.reason === "model");
  await setCap(0);
  await no("quota");
  assert.equal(ai.calls, 0);
});

test("額度用完：剩下的排隊並寫出原因，同一天不重試；隔天早上 8 點後自動接著做，沒有重複轉、沒有失敗", async (t) => {
  const go = clock(t);
  const { db, env, ai, all, setCap, queue, states } = setup({ a: mp3(1, 3), b: mp3(2, 3), c: mp3(3, 3) });
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, freeShare: 100, parallel: 3 });
  await setCap(47 * 4 + 10); // 今天只夠 4 分鐘
  await queue(["a", "b", "c"], 3);
  await runMediaTr(env, db, 20_000);
  assert.equal(ai.calls, 4);
  assert.deepEqual(await states(), { a: "done", b: "paused", c: "paused" });
  for (const r of await all<{ note: string }>("SELECT note FROM media_tr WHERE status = 'paused'")) assert.equal(r.note, AI_WAIT_TEXT);
  // 同一天：排程每 10 分鐘來一次都不動
  for (const m of ["03:00", "12:00", "23:59"]) {
    go(`2026-12-24T${m}:00.000Z`);
    await tickMediaTr(env, db);
    await runMediaTr(env, db, 20_000);
  }
  assert.equal(ai.calls, 4);
  assert.deepEqual(await states(), { a: "done", b: "paused", c: "paused" });
  // 台灣 12/25 早上 8 點過後
  go("2026-12-25T00:05:00.000Z");
  await tickMediaTr(env, db);
  await runMediaTr(env, db, 20_000);
  go("2026-12-26T00:05:00.000Z");
  await tickMediaTr(env, db);
  await runMediaTr(env, db, 20_000);
  assert.deepEqual(await states(), { a: "done", b: "done", c: "done" });
  assert.equal(ai.calls, 9, "9 分鐘剛好各轉一次");
  assert.equal((await all("SELECT 1 FROM media_tr_parts")).length, 9);
});

test("雲端頻道的檔案也一樣：用完等明天早上 8 點，同一天不重試", async (t) => {
  const go = clock(t);
  const { db, env, ai, run, all, setCap } = setup({ "k/v1": mp3(9, 1) });
  await setCap(0);
  await run("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)");
  await run("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, duration_sec, created_by) VALUES ('v1', 'u1', 'file', 'v1.mp3', 'k/v1', 'audio/mpeg', ?, 60, 'u1')", mp3(9, 1).length);
  await run("INSERT INTO locker_transcripts (item_id, owner_sub, member_sub, enabled, status, parts_total, updated_at) VALUES ('v1', 'u1', 'u1', 1, 'queued', 1, '2026-12-24T01:00:00.000Z')");
  await processTranscripts(env, db, { budgetMs: 3000 });
  const row = async () => (await all<{ status: string; note: string }>("SELECT status, note FROM locker_transcripts"))[0]!;
  assert.deepEqual({ ...(await row()) }, { status: "paused", note: AI_WAIT_TEXT });
  await setCap(9000);
  go("2026-12-24T23:50:00.000Z");
  await processTranscripts(env, db, { budgetMs: 3000 });
  assert.equal(ai.calls, 0, "同一天不重試");
  go("2026-12-25T00:01:00.000Z");
  await processTranscripts(env, db, { budgetMs: 3000 });
  assert.equal((await row()).status, "done");
  assert.equal(ai.calls, 1);
});

test("同一支檔案（內容一樣、檔名不同）直接用原本的結果；同時轉也只轉一次；原本的文字刪掉後才重新轉", async (t) => {
  const go = clock(t);
  const same = mp3(5, 2);
  const { db, env, ai, run, all, queue, states } = setup({ a: same, "另一個檔名": same.slice(), c: mp3(6, 1) });
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, parallel: 1 });
  let i = 0;
  ai.run = async () => ({ text: `第${++i}段`, segments: [{ start: 0, end: 2, text: `第${i}段` }], transcription_info: { duration: 60 } });
  await queue(["a", "另一個檔名", "c"], 2);
  await Promise.all([runMediaTr(env, db, 20_000), runMediaTr(env, db, 20_000)]);
  for (const m of [2, 4, 6]) {
    go(`2026-12-24T02:0${m}:00.000Z`);
    await runMediaTr(env, db, 20_000);
  }
  assert.deepEqual(await states(), { a: "done", "另一個檔名": "done", c: "done" });
  assert.equal(ai.calls, 3, "2＋1 分鐘；一樣的那一支沒有再用 AI");
  const text = async (src: string) => (await all<{ text: string; segs: string }>("SELECT text, segs FROM media_tr_parts WHERE src = ? ORDER BY part", `audio:${src}`)).map((r) => [r.text, r.segs !== ""].join());
  assert.deepEqual(await text("a"), await text("另一個檔名"));
  // 直接測：文字還在＝用原本的；刪掉＝重新轉
  const bytes = new Uint8Array(1000).fill(3);
  const place = (ref: string) => ({ kind: "tr" as const, ref, part: 0 });
  const ask = (ref: string) => hear(env, db, { model: WHISPER, bytes, minutes: 1, place: place(ref) });
  assert.equal((await ask("x")).reused, false);
  await assert.rejects(() => ask("y"), SpeechBusy, "剛轉好、正在存：等一下，不搶著重轉");
  await run("INSERT INTO media_tr_parts (src, part, text, segs) VALUES ('x', 0, '校過的', '[[0,1,\"校過的\"]]')");
  assert.deepEqual([(await ask("y")).text, (await ask("y")).reused], ["校過的", true]);
  await run("DELETE FROM media_tr_parts WHERE src = 'x'");
  go("2026-12-24T03:00:00.000Z");
  assert.equal((await ask("y")).reused, false);
  assert.equal(ai.calls, 5);
});

test("以前轉好的會補上內容雜湊值，之後同一支檔案不再轉；補的時候不呼叫 AI", async () => {
  const { db, env, ai, run, all } = setup({ old: mp3(7, 2) });
  await run("INSERT INTO media_tr (src, kind, ref, status, parts_total, parts_done) VALUES ('audio:old', 'audio', 'old', 'done', 2, 2), ('mux:gone', 'mux', 'gone', 'done', 1, 1)");
  await run("INSERT INTO media_tr_parts (src, part, text, segs) VALUES ('audio:old', 0, '甲', '[[0,1,\"甲\"]]'), ('audio:old', 1, '乙', '[[0,1,\"乙\"]]')");
  await backfillHashes(env, db);
  await backfillHashes(env, db);
  assert.equal((await all("SELECT 1 FROM ai_speech WHERE state = 'done'")).length, 2);
  assert.equal((await all("SELECT 1 FROM media_tr WHERE hashed = 0")).length, 0);
  const plan = await all<{ detail: string }>("EXPLAIN QUERY PLAN SELECT src FROM media_tr INDEXED BY idx_media_tr_unhashed WHERE status = 'done' AND hashed = 0 LIMIT 1");
  assert.match(plan[0]!.detail, /idx_media_tr_unhashed/);
  assert.equal(ai.calls, 0);
});

test("失敗最多重試 3 次，每次都要扣額度；試滿標成失敗，不再呼叫", async (t) => {
  const go = clock(t);
  const { db, env, ai, all, usage, queue, states } = setup({ a: mp3(1, 1) });
  ai.run = async () => { throw new Error("3007: timeout"); };
  await queue(["a"], 1);
  for (let h = 0; h < 12; h++) {
    go(`2026-12-24T02:${String(h * 5).padStart(2, "0")}:00.000Z`);
    await runMediaTr(env, db, 20_000);
  }
  assert.equal(ai.calls, 4, "第一次＋重試 3 次");
  assert.equal((await usage()).neurons, 4 * 47);
  assert.deepEqual(await states(), { a: "failed" });
  assert.match((await all<{ note: string }>("SELECT note FROM media_tr"))[0]!.note, /試了 4 次/);
  await tickMediaTr(env, db);
  await runMediaTr(env, db, 20_000);
  assert.equal(ai.calls, 4);
  // 杜杜龍自己按「重試」才會再來
  ai.run = async () => ({ text: "好了" });
  await enqueueMediaTr(env, db, { scope: "src", id: "audio:a" }, "boss");
  await runMediaTr(env, db, 20_000);
  assert.deepEqual(await states(), { a: "done" });
  assert.equal((await all("SELECT 1 FROM ai_tries")).length, 0);
});

async function login(env: Env) {
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const r = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: r.status, data: (await r.json()) as T };
  };
  const token = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  return { call, admin: await token("demo-admin"), student: await token("demo-student") };
}

test("需付費：沒有按同意（或金額不對、別人的、過期、預覽版）伺服器一律拒絕；同意後只做那幾支，花到同意的金額就停", async (t) => {
  const go = clock(t);
  const { db, env, ai, run, all, usage, setCap, queue, states } = setup({ a: mp3(1, 2), b: mp3(2, 2), c: mp3(3, 2) });
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, parallel: 2 });
  await setCap(0);
  await queue(["a", "b", "c"], 2);
  await runMediaTr(env, db, 20_000);
  assert.deepEqual(await states(), { a: "paused", b: "paused", c: "paused" });
  const { call, admin, student } = await login(env);
  const quote = (body: object = { first: 2 }) => call<AiQuote>("POST", "/admin/ai-quota/quote", admin, body);
  assert.equal((await call("POST", "/admin/ai-quota/quote", student, { first: 2 })).status, 403);
  const q = (await quote()).data;
  // 長度不確定的多留 1 分鐘：2 支 × 3 分鐘 × 47 點
  assert.deepEqual([q.files, q.minutes, q.maxUsd, q.maxTwd, q.ok], [2, 6, 0.01, 1, true]);
  const approve = (body: object, who = admin) => call<AiQuotaView & { error?: unknown }>("POST", "/admin/ai-quota/approve", who, body);
  const idle = async (why: string) => {
    await run("UPDATE media_tr SET status = 'queued', wake_at = '', claimed_at = ''");
    await runMediaTr(env, db, 20_000);
    assert.equal(ai.calls, 0, why);
    assert.equal((await usage()).paid, 0, why);
  };
  await idle("只報價、沒按同意");
  assert.equal((await approve({ id: q.id, usd: q.maxUsd }, student)).status, 403);
  assert.equal((await approve({ id: q.id })).status, 400);
  assert.equal((await approve({ id: q.id, usd: 0 })).status, 400);
  assert.equal((await approve({ id: "亂寫", usd: q.maxUsd })).status, 409);
  await run("UPDATE ai_grants SET by_sub = '別人'");
  assert.equal((await approve({ id: q.id, usd: q.maxUsd })).status, 409, "別人的報價");
  await run("UPDATE ai_grants SET by_sub = 'demo-admin'");
  env.PREVIEW = "1";
  assert.equal((await approve({ id: q.id, usd: q.maxUsd })).status, 409, "預覽版");
  env.PREVIEW = undefined;
  go("2026-12-24T02:16:00.000Z");
  assert.equal((await approve({ id: q.id, usd: q.maxUsd })).status, 409, "超過 15 分鐘");
  await idle("被拒絕的都沒有生效");
  // 每月付費上限不夠：報價就說明，硬按同意也不行
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, monthlyUsd: 0 });
  const poor = (await quote()).data;
  assert.equal(poor.ok, false);
  assert.match(poor.why, /付費上限/);
  assert.equal((await approve({ id: poor.id, usd: poor.maxUsd })).status, 409);
  await idle("沒有預算");
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, parallel: 2 });
  // 按同意：只做 a、b；把同意的金額改小成 3 分鐘，做到 3 分鐘就停
  const q2 = (await quote({ srcs: ["audio:a", "audio:b"] })).data;
  await run("UPDATE ai_grants SET max_neurons = ? WHERE id = ?", 47 * 3, q2.id);
  const yes = await approve({ id: q2.id, usd: 0.01 });
  assert.equal(yes.status, 200, JSON.stringify(yes.data));
  assert.equal(yes.data.grant!.status, "active");
  assert.equal((await approve({ id: q2.id, usd: 0.01 })).status, 409, "同一份不能同意兩次");
  await Promise.all([runMediaTr(env, db, 20_000), runMediaTr(env, db, 20_000)]);
  go("2026-12-24T02:20:00.000Z");
  await runMediaTr(env, db, 20_000);
  assert.equal(ai.calls, 3, "同意的金額只夠 3 分鐘");
  const [g] = await all<{ used: number; max_neurons: number; status: string }>("SELECT used, max_neurons, status FROM ai_grants WHERE id = ?", q2.id);
  assert.ok(g!.used <= g!.max_neurons);
  assert.equal(g!.status, "spent");
  assert.equal((await usage()).paid, 47 * 3);
  const s = await states();
  assert.equal(s.c, "paused", "不在同意書裡的沒有用到錢");
  assert.deepEqual([s.a, s.b].sort(), ["done", "paused"], "剩下的回去排隊，不是失敗");
});

test("後台小區塊：用量、排隊、改上限要兩步；超過 9,000 要先同意最多會多花多少；調高後馬上接著做", async (t) => {
  clock(t);
  const { db, env, ai, run, setCap, queue, states } = setup({ a: mp3(1, 2) });
  await setCap(50);
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, freeShare: 100, parallel: 1 });
  await queue(["a"], 2);
  await runMediaTr(env, db, 20_000);
  const { call, admin, student } = await login(env);
  assert.equal((await call("GET", "/admin/ai-quota", student)).status, 403);
  const view = async () => (await call<AiQuotaView>("GET", "/admin/ai-quota", admin)).data;
  const v = await view();
  assert.deepEqual([v.readable, v.cap, v.used, v.full, v.queue, v.month.usd, v.resumesAt], [true, 50, 47, true, { wait: 1, queue: 0, doing: 0 }, 0, "2026-12-25T00:00:00.000Z"]);
  const cap = (body: object, who = admin) => call<AiQuotaView>("PUT", "/admin/ai-quota/cap", who, body);
  assert.equal((await cap({ from: 50, to: 9000 }, student)).status, 403);
  assert.equal((await cap({ from: 9000, to: 5000 })).status, 409, "原本的數字不對");
  for (const bad of [-1, 1.5, "9000", 200_000, null]) assert.equal((await cap({ from: 50, to: bad })).status, 400);
  assert.equal(capExtraUsd(60_000), 0.55);
  assert.equal((await cap({ from: 50, to: 60_000 })).status, 400, "沒帶金額＝沒同意");
  assert.equal((await cap({ from: 50, to: 60_000, agreeUsd: 0.1 })).status, 400);
  assert.equal((await view()).cap, 50);
  assert.equal((await cap({ from: 50, to: 60_000, agreeUsd: 0.55 })).data.cap, 60_000);
  assert.equal((await cap({ from: 60_000, to: 9000 })).data.cap, 9000);
  await runMediaTr(env, db, 20_000);
  assert.deepEqual(await states(), { a: "done" });
  assert.equal(ai.calls, 2);
  // 每月多花多少：只算超過每天 10,000 的部分
  await run("INSERT INTO ai_usage (day, neurons, paid) VALUES ('2026-12-22', 8095, 424081), ('2026-11-30', 0, 999999)");
  assert.equal((await view()).month.usd, 4.65);
  // 存的上限壞掉：畫面說讀不到，重新設定一次就好
  await run("UPDATE ui_settings SET value = 'x' WHERE key = 'ai_quota'");
  assert.equal((await view()).readable, false);
  assert.equal((await cap({ from: 0, to: 9000 })).data.cap, 9000);
});

test("用到 80%、用完各通知一次；同一天不重複，隔天重新算", async (t) => {
  const go = clock(t);
  const { db, env, run, all } = setup();
  await run("INSERT INTO member_contacts (member_sub, email, is_admin, is_super) VALUES ('boss', '', 1, 1), ('sec', '', 1, 0)");
  const notes = async () => (await all<{ s: string; title: string; body: string }>("SELECT recipient_sub AS s, title, body FROM notifications ORDER BY created_at, rowid")).map((n) => `${n.s}：${n.title}`);
  const use = (minutes: number) => Promise.allSettled(Array.from({ length: minutes }, () => speak(env, db)));
  await use(150);
  assert.deepEqual(await notes(), []);
  await use(10);
  assert.deepEqual(await notes(), ["boss：今天的 AI 用量到 80% 了"]);
  await use(100);
  await use(10);
  const { runWatch } = await import("../src/core/owner-watch.ts");
  await runWatch({ env, db });
  assert.deepEqual(await notes(), ["boss：今天的 AI 用量到 80% 了", "boss：今天的 AI 免費額度用完了"]);
  go("2026-12-25T00:10:00.000Z");
  await use(20);
  assert.equal((await notes()).length, 2);
  await use(200);
  assert.deepEqual((await notes()).slice(2), ["boss：今天的 AI 用量到 80% 了", "boss：今天的 AI 免費額度用完了"]);
  assert.equal(day(new Date().toISOString()), "2026-12-25");
});

test("新增的查詢都有用到索引，不會整張表讀過", async () => {
  const { all } = setup();
  const plan = async (sql: string) => (await all<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)).map((r) => r.detail).join("｜");
  for (const sql of [
    "SELECT status, COUNT(*) AS n FROM media_tr WHERE status IN ('paused', 'queued', 'preparing', 'working') GROUP BY status",
    "SELECT status, COUNT(*) AS n FROM locker_transcripts WHERE status IN ('paused', 'queued', 'working') AND enabled = 1 GROUP BY status",
    "SELECT COALESCE(SUM(MAX(0, m.neurons + m.paid - 10000)), 0) FROM ai_usage m WHERE m.day >= '2026-12-01' AND m.day <= '2026-12-24'",
    "SELECT * FROM ai_grants WHERE status IN ('active', 'spent', 'done') AND until_at > '2026' ORDER BY approved_at DESC LIMIT 1",
    "SELECT g.id FROM ai_grant_items i JOIN ai_grants g ON g.id = i.grant_id WHERE i.item = 'tr:x' AND g.status = 'active'",
    "SELECT * FROM media_tr WHERE status = 'paused' ORDER BY prio DESC, created_at, src LIMIT 30",
    "SELECT * FROM media_tr WHERE status = 'done' ORDER BY done_at DESC LIMIT 8",
  ]) {
    const p = await plan(sql);
    assert.ok(!/SCAN (media_tr|locker_transcripts|ai_usage|m|ai_grants|g|i)\b(?! USING (COVERING )?INDEX idx_media_tr_done)/.test(p), `${sql}\n→ ${p}`);
  }
  assert.ok(!/TEMP B-TREE/.test(await plan("SELECT * FROM media_tr WHERE status = 'paused' ORDER BY prio DESC, created_at, src LIMIT 30")));
});
