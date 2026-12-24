/**
 * 用量保全（杜杜龍 2026-12-24）：暫停時背景工作不執行、恢復後接著做、工作不遺失也不重複做、查不到保全照常運作、會員功能不受影響。
 * 這份測試沒過就不能部署（scripts/safe-deploy.mjs、scripts/preview-deploy.mjs 部署前一定先跑）。
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { handleApi } from "../src/api.ts";
import { GUARD_PAGE, GUARD_WAIT_TEXT, type GuardStatus } from "../src/contract.ts";
import { forgetGuard, GUARD_KEEP_MS, guardPaused, inJob, pausedNow, pauseState } from "../src/core/guard.ts";
import { fetchProgressOf, processTranscripts, queueFetchProgress, runFetchJob, setAudioFetch, setTranscript, tickFetchJobs, transcriptOf } from "../src/core/locker-transcribe.ts";
import { mediaTrOverview, runMediaTr, saveMediaTr, tickMediaTr } from "../src/core/media-tr.ts";
import { DEFAULT_MEDIA_TR } from "../src/contract/transcribe.ts";
import type { Env } from "../src/d1.ts";
import { HEAVY_JOBS, runHeavyJob } from "../src/queue-jobs.ts";
import { createWorker } from "../src/worker.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Bucket = NonNullable<Env["MEDIA"]>;
const root = new URL("..", import.meta.url).pathname;
const BIG = new Uint8Array(5000).fill(7);
const PAUSE = { at: Date.parse("2026-12-24T08:00:00Z"), reason: "AI 用量快要超過免費額度" };

/** 一整套假的環境：保全可以切換「暫停／恢復／壞掉」，AI、佇列都記下被叫了幾次。 */
function setup() {
  forgetGuard();
  const g = { mode: "ok" as "ok" | "paused" | "down", asked: 0 };
  const sent: { type?: string; itemId?: string; by?: string }[] = [];
  const ai = { calls: 0, before: () => undefined as void };
  const db = createTestDb();
  const env: Env = {
    DB: db,
    DEMO_LOGIN: "on",
    GUARD: {
      paused: async (app: string) => {
        g.asked++;
        assert.equal(app, "learn");
        if (g.mode === "down") throw new Error("連不上");
        return g.mode === "paused" ? PAUSE : null;
      },
    },
    JOBS: { send: async (b: unknown) => void sent.push(b as { type?: string }) } as unknown as Env["JOBS"],
    AI: { run: async () => (ai.calls++, ai.before(), { text: `第${ai.calls}段` }) } as unknown as Env["AI"],
    MEDIA: { get: async () => ({ body: new Response(BIG).body, size: BIG.length }), head: async () => null, delete: async () => undefined } as unknown as Bucket,
    VIDEO: { input: () => ({ transform: () => ({ output: () => ({ response: async () => new Response(BIG) }) }), output: () => ({ response: async () => new Response(BIG) }) }) },
  };
  /** 切換保全的狀態（順便忘掉記住 30 秒的結果，不用真的等）。 */
  const to = (mode: typeof g.mode) => ((g.mode = mode), forgetGuard());
  return { db, env, g, to, sent, ai };
}
const quiet = (t: TestContext) => {
  const logs: string[] = [];
  for (const k of ["log", "warn", "error"] as const) t.mock.method(console, k, (...a: unknown[]) => void logs.push(a.map(String).join(" ")));
  return logs;
};
/** 不連外網：背景工作裡的外部請求一律失敗，並記下打給誰。 */
const offline = (t: TestContext) => {
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (u: unknown) => {
    urls.push(String((u as Request)?.url ?? u));
    throw new Error("測試不連外網");
  });
  return urls;
};
const addVideo = async (db: Env["DB"], id: string, sec = 170) => {
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, duration_sec, created_by) VALUES (?, 'u1', 'video', ?, ?, 'video/mp4', 9000000, ?, 'u1')").bind(id, `${id}.mp4`, `k/${id}`, sec).run();
  await db.prepare("INSERT OR IGNORE INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
};
const itemOf = async (db: Env["DB"], id: string) => (await db.prepare("SELECT id, owner_sub, created_by, kind, mime, bytes, r2_key, duration_sec FROM locker_items WHERE id = ?").bind(id).first<{ id: string; owner_sub: string; created_by: string | null; kind: string; mime: string; bytes: number; r2_key: string | null; duration_sec: number }>())!;
const msg = (body: unknown) => {
  const m = { body, acked: 0, retried: 0, ack: () => void m.acked++, retry: () => void m.retried++ };
  return m;
};
const worker = createWorker({} as never);

// ---------- 連線 ----------
test("連線：wrangler 設定有 GUARD（hglobal-guard 的 Gate）", () => {
  const w = readFileSync(join(root, "wrangler.jsonc"), "utf8");
  assert.match(w, /\{\s*"binding":\s*"GUARD",\s*"service":\s*"hglobal-guard",\s*"entrypoint":\s*"Gate"\s*\}/);
});

test("問到的結果最多記 30 秒；同時問的各問各的，不共用還沒完成的等待", async (t) => {
  quiet(t);
  const { env, g } = setup();
  assert.ok(GUARD_KEEP_MS <= 30_000);
  const now = Date.now();
  assert.equal(await guardPaused(env, now), null);
  g.mode = "paused";
  assert.equal(await guardPaused(env, now + 29_000), null, "30 秒內用記住的");
  assert.equal(g.asked, 1);
  assert.deepEqual(await guardPaused(env, now + 30_000), PAUSE, "滿 30 秒就重問");
  assert.equal(g.asked, 2);
  forgetGuard();
  await Promise.all([guardPaused(env, now), guardPaused(env, now)]);
  assert.equal(g.asked, 4, "還沒拿到結果之前，不可以把別的請求的等待拿來共用");
});

test("查不到保全：當作沒有暫停、照常做，並寫進日誌", async (t) => {
  const logs = quiet(t);
  const { env, to, db, ai } = setup();
  to("down");
  assert.equal(await guardPaused(env), null);
  assert.ok(logs.some((l) => /查不到用量保全的狀態，照常運作/.test(l)), logs.join("\n"));
  await addVideo(db, "v1", 50);
  assert.equal((await setTranscript(env, db, await itemOf(db, "v1"), "u1", true)).ok, true);
  await db.prepare("UPDATE locker_transcripts SET updated_at = '2026-01-01T00:00:00.000Z'").run();
  assert.equal(await runHeavyJob(env, { type: "locker-tr" }), "done");
  assert.equal((await transcriptOf(db, "v1"))!.status, "done");
  assert.equal(ai.calls, 1);
  // 沒有接上（本機）：一樣照常做
  const bare = setup();
  delete bare.env.GUARD;
  assert.equal(await guardPaused(bare.env), null);
  assert.ok(logs.some((l) => /沒有接上用量保全，照常運作/.test(l)));
});

// ---------- 佇列 ----------
test("佇列：暫停時每一種會花錢的工作都不執行；一律簽收、不用 retry；群發與收視頻號不問保全", async (t) => {
  quiet(t);
  const urls = offline(t);
  const { env, to, g, ai, sent } = setup();
  to("paused");
  const ran: string[] = [];
  for (const [k, j] of Object.entries(HEAVY_JOBS)) t.mock.method(j, "run", async () => void ran.push(k));
  const batch = Object.keys(HEAVY_JOBS).map((type) => msg({ type, itemId: "x", by: "u1" }));
  await worker.queue({ messages: batch }, env);
  assert.deepEqual(ran, []);
  assert.ok(batch.every((m) => m.acked === 1 && m.retried === 0));
  assert.equal(ai.calls + sent.length + urls.length, 0);
  // 不可以停的：連問都不問
  const before = g.asked;
  await worker.queue({ messages: [msg({ type: "sph", itemId: "none" }), msg({ type: "chat-bc", id: 1 }), msg({ type: "chat-bc-push", id: 1 }), msg({ type: "chat-bc-erase", id: 1 })] }, env);
  assert.equal(g.asked, before);
  // 恢復：照常做
  to("ok");
  await worker.queue({ messages: Object.keys(HEAVY_JOBS).map((type) => msg({ type, itemId: "x", by: "u1" })) }, env);
  assert.deepEqual(ran, Object.keys(HEAVY_JOBS));
});

test("程式裡送進佇列的每一種工作，都登記在 HEAVY_JOBS（有寫誰會補叫）或屬於不可以停的", () => {
  const free = ["sph", "chat-bc", "chat-bc-push", "chat-bc-erase"];
  const types = new Set<string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".ts")) for (const m of readFileSync(p, "utf8").matchAll(p.endsWith("src/worker.ts") ? /\bb\.type === "([a-z-]+)"/g : /JOBS\)?\??\.send\(\s*\{\s*type:\s*"([a-z-]+)"|\btype: "(chat-bc[a-z-]*)"/g)) types.add((m[1] ?? m[2])!);
    }
  };
  walk(join(root, "src"));
  assert.ok(types.size >= 9, [...types].join("、"));
  for (const t of types) assert.ok(HEAVY_JOBS[t] || free.includes(t), `佇列工作「${t}」沒有登記：加進 queue-jobs.ts 的 HEAVY_JOBS，並寫清楚恢復後由誰補叫`);
  for (const [k, j] of Object.entries(HEAVY_JOBS)) assert.ok(j.back.length > 8, `${k} 要寫清楚恢復後由排程的哪一件補叫`);
});

// ---------- 逐字稿批次 ----------
test("教材逐字稿批次：做到一半暫停就停在下一段之前、不是失敗；恢復後從下一段接著做，每一段只付一次", async (t) => {
  quiet(t);
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  let m4a: Uint8Array;
  try {
    const f = join(mkdtempSync(join(tmpdir(), "grd-")), "a.m4a");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=290", "-c:a", "aac", "-b:a", "48k", f], { stdio: "ignore" });
    m4a = new Uint8Array(readFileSync(f));
  } catch {
    return t.skip("這台機器沒有 ffmpeg");
  }
  const { db, env, to, ai, sent } = setup();
  env.MEDIA = {
    head: async () => ({ size: m4a.length }),
    get: async (_k: string, o?: { range?: { offset: number; length: number } }) => ({ body: new Response((o?.range ? m4a.subarray(o.range.offset, o.range.offset + o.range.length) : m4a) as unknown as BodyInit).body, size: m4a.length }),
    delete: async () => undefined,
  } as unknown as Bucket;
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, freeShare: 100, parallel: 3 });
  await db.prepare("INSERT INTO media_tr (src, kind, ref, label, status, created_at, updated_at) VALUES ('audio:a.m4a', 'audio', 'a.m4a', '測試', 'queued', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')").run();
  const row = () => db.prepare("SELECT status, note, tries, parts_done, claimed_at FROM media_tr WHERE src = 'audio:a.m4a'").first<{ status: string; note: string; tries: number; parts_done: number; claimed_at: string }>();
  // 還沒開始就暫停：原封不動
  to("paused");
  assert.equal(await runHeavyJob(env, { type: "media-tr" }), "held");
  assert.equal((await row())!.status, "queued");
  assert.equal(ai.calls, 0);
  // 做到第 2 段時保全喊停：正在路上的做完存好，剩下的不送
  to("ok");
  ai.before = () => void (ai.calls === 2 && to("paused"));
  assert.equal(await runHeavyJob(env, { type: "media-tr" }), "done");
  const mid = (await row())!;
  const firstRound = ai.calls;
  assert.ok(firstRound >= 2 && firstRound < 5, `只多做正在路上的：${firstRound}`);
  assert.deepEqual([mid.status, mid.note, mid.tries, mid.parts_done], ["working", "", 0, firstRound], "不標成失敗、不扣重試次數，轉好的都存著");
  assert.equal(sent.length, 0, "暫停中不自己排下一輪");
  assert.equal((await mediaTrOverview(env, db, true)).held, true, "後台畫面顯示已暫停");
  // 恢復：排程照資料庫重新叫起來，從下一段接著做
  to("ok");
  await guardPaused(env);
  assert.equal((await mediaTrOverview(env, db, true)).held, undefined);
  await inJob(env, () => tickMediaTr(env, db));
  assert.deepEqual(sent.map((m) => m.type), ["media-tr"], "馬上叫得起來，不用等「有人在做」的記號過期");
  await runHeavyJob(env, sent[0]!);
  assert.equal((await row())!.status, "done");
  assert.equal(ai.calls, 5, "5 段各送一次，沒有遺失也沒有重複付費");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM media_tr_parts WHERE src = 'audio:a.m4a'").first<{ n: number }>())!.n, 5);
});

test("雲頻道逐字稿：暫停時畫面是「已暫停，等待恢復」不是失敗；恢復後接著轉，每一段只轉一次", async (t) => {
  quiet(t);
  const { db, env, to, ai, sent } = setup();
  await addVideo(db, "v1", 170);
  assert.equal((await setTranscript(env, db, await itemOf(db, "v1"), "u1", true)).ok, true);
  ai.before = () => void (ai.calls === 1 && to("paused"));
  await inJob(env, () => processTranscripts(env, db, { itemId: "v1", budgetMs: 5000 }));
  assert.equal(ai.calls, 1);
  await guardPaused(env); // 排程問到了，記進資料庫
  let tr = (await transcriptOf(db, "v1"))!;
  assert.deepEqual([tr.partsDone, tr.partsTotal, tr.held], [1, 3, true]);
  assert.notEqual(tr.status, "failed");
  // 佇列叫到也不做，而且放掉「正在跑」的記號，恢復後馬上叫得起來
  const { kickTranscriptJob } = await import("../src/core/locker-transcribe.ts");
  assert.equal(await kickTranscriptJob(env, db), true);
  assert.equal(await runHeavyJob(env, { type: "locker-tr" }), "held");
  to("ok");
  await guardPaused(env);
  assert.equal((await transcriptOf(db, "v1"))!.held, undefined);
  await db.prepare("UPDATE locker_transcripts SET updated_at = '2026-01-01T00:00:00.000Z'").run(); // 隔了一陣子才恢復
  assert.equal(await kickTranscriptJob(env, db), true, "不用等 12 分鐘");
  assert.equal(await runHeavyJob(env, { type: "locker-tr" }), "done");
  tr = (await transcriptOf(db, "v1"))!;
  assert.deepEqual([tr.status, tr.partsDone], ["done", 3]);
  assert.equal(ai.calls, 3, "3 段各轉一次");
  assert.deepEqual(sent.map((m) => m.type), ["locker-tr", "locker-tr"]);
});

// ---------- 只送一次的工作 ----------
test("YouTube 取得聲音（只送一次的工作）：暫停時留在資料庫，恢復後由排程補叫；叫兩次也只付一次", async (t) => {
  quiet(t);
  const { db, env, to, sent } = setup();
  env.RAPIDAPI_KEY = "k";
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, url, created_by) VALUES ('y1', 'u1', 'link', 'YouTube', 'https://youtu.be/dQw4w9WgXcQ', 'u1')").run();
  let paid = 0;
  setAudioFetch((async () => (paid++, new Response(JSON.stringify({ status: "fail", msg: "Video unavailable" }), { headers: { "content-type": "application/json" } }))) as unknown as typeof fetch);
  t.after(() => setAudioFetch(null));
  // 先量「做一次」會向外部服務問幾次，後面用來比對有沒有重複做
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, url, created_by) VALUES ('y0', 'u1', 'link', 'YouTube', 'https://youtu.be/aaaaaaaaaaa', 'u1')").run();
  await queueFetchProgress(db, "y0", "u1");
  await runFetchJob(env, db, "y0", "u1", 1000);
  const once = paid;
  assert.ok(once >= 1);
  await db.prepare("DELETE FROM ui_settings WHERE key = 'yt_audio_state'").run();
  paid = 0;
  await queueFetchProgress(db, "y1", "u1");
  to("paused");
  await worker.queue({ messages: [msg({ type: "yt-audio", itemId: "y1", by: "u1" })] }, env);
  assert.equal(paid, 0);
  assert.deepEqual(await fetchProgressOf(db, "y1"), { pct: 1, stage: GUARD_WAIT_TEXT }, "不是失敗、也不會不見");
  // 暫停好幾個小時也不會過期
  await db.prepare("UPDATE yt_audio_progress SET at = '2026-12-01T00:00:00.000Z'").run();
  assert.equal((await fetchProgressOf(db, "y1"))?.stage, GUARD_WAIT_TEXT);
  assert.equal(await inJob(env, () => tickFetchJobs(env, db)), 0, "暫停中排程也不補叫");
  // 恢復：排程補叫一次；5 分鐘內不再重複叫
  to("ok");
  assert.equal(await inJob(env, () => tickFetchJobs(env, db)), 1);
  assert.equal(await inJob(env, () => tickFetchJobs(env, db)), 0);
  assert.deepEqual(sent, [{ type: "yt-audio", itemId: "y1", by: "u1" }]);
  assert.equal((await fetchProgressOf(db, "y1"))?.stage, "排隊中，馬上開始");
  // 同一件工作同時被叫到兩次：只有一個會做
  await Promise.all([runFetchJob(env, db, "y1", "u1", 1000), runFetchJob(env, db, "y1", "u1", 1000)]);
  await runHeavyJob(env, sent[0]!);
  assert.equal(paid, once, "只做一次，不會向外部服務要兩次");
  assert.match((await fetchProgressOf(db, "y1"))?.error ?? "", /Video unavailable/);
  assert.equal(await inJob(env, () => tickFetchJobs(env, db)), 0, "做過的不再補叫");
});

test("YouTube 取得聲音：補叫有次數上限，叫不起來就請上傳者重按，不會一直叫", async (t) => {
  quiet(t);
  const { db, env, sent } = setup();
  await queueFetchProgress(db, "y1", "u1");
  for (let i = 0; i < 20; i++) {
    await db.prepare("UPDATE yt_audio_progress SET at = '2026-12-01T00:00:00.000Z' WHERE pct = 1").run();
    await tickFetchJobs(env, db);
  }
  assert.equal(sent.length, 12);
  assert.match((await fetchProgressOf(db, "y1"))?.error ?? "", /請再按一次/);
});

// ---------- 每 10 分鐘的排程 ----------
test("每 10 分鐘的排程：暫停時批次整理全部跳過、通知與帳號合併照做；恢復後接著叫", async (t) => {
  const logs = quiet(t);
  offline(t);
  const { db, env, to, g, sent, ai } = setup();
  await addVideo(db, "v1", 170);
  await setTranscript(env, db, await itemOf(db, "v1"), "u1", true);
  await db.prepare("UPDATE locker_transcripts SET updated_at = '2026-01-01T00:00:00.000Z'").run();
  await db.prepare("INSERT INTO media_tr (src, kind, ref, label, status, created_at, updated_at) VALUES ('youtube:x', 'youtube', 'x', '測試', 'queued', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')").run();
  await queueFetchProgress(db, "y1", "u1");
  await db.prepare("UPDATE yt_audio_progress SET at = '2026-12-01T00:00:00.000Z'").run();
  to("paused");
  await worker.scheduled({ cron: "*/10 * * * *" }, env);
  assert.equal(ai.calls, 0);
  assert.equal(sent.length, 0, "暫停時什麼都不送進佇列");
  assert.ok(logs.some((l) => /已暫停，這一輪跳過 \d+ 件批次工作/.test(l)), logs.slice(-5).join("\n"));
  assert.equal((await transcriptOf(db, "v1"))!.held, true);
  to("ok");
  await worker.scheduled({ cron: "*/10 * * * *" }, env);
  const types = sent.map((m) => m.type);
  for (const k of ["locker-tr", "yt-audio", "media-tr"]) assert.ok(types.includes(k), `恢復後排程要叫起 ${k}：${types.join("、")}`);
  // 每分鐘的通知排程：不問保全
  to("paused");
  g.asked = 0;
  const { NOTIFY_CRON } = await import("../src/notify-tick.ts");
  await worker.scheduled({ cron: NOTIFY_CRON }, env);
  assert.equal(g.asked, 0, "通知排程不可以問保全、不可以停");
});

test("排程裡沒有包 heavy 的只能是「不可以停的」：新增批次工作時一定要包 heavy", () => {
  const src = readFileSync(join(root, "src/worker.ts"), "utf8");
  const body = src.slice(src.indexOf("const job = (async () => {"), src.indexOf("if (held.length)"));
  const keep = ["legacy drive cleanup", "profile names", "hglobal daily", "member merges", "owner watch", "chat broadcast tick", "chat uplines sweep", "line inbox", "channel notify", "files tick", "line actions", "line menu", "image store", "sph tick", "schedule reminders", "weekly backup"];
  const bare = body.split("\n").filter((l) => /^\s*(if \(.*\) )?await /.test(l) && !/await heavy\(/.test(l));
  assert.ok(bare.length >= 10);
  for (const l of bare) assert.ok(keep.some((k) => l.includes(`"${k}"`)), `這一件沒有包 heavy，也不在「不可以停」的名單：${l.trim().slice(0, 120)}`);
  for (const k of ["member merges", "line inbox", "chat broadcast tick", "schedule reminders"]) assert.ok(bare.some((l) => l.includes(`"${k}"`)), `「${k}」不可以停`);
  assert.ok((body.match(/await heavy\(/g) ?? []).length >= 30);
});

// ---------- 會員 ----------
test("會員功能：暫停、保全壞掉都不影響登入、看課程、讀內容、報名；這些地方一次都不問保全", async (t) => {
  quiet(t);
  for (const mode of ["paused", "down"] as const) {
    const { env, to, g, db } = setup();
    to(mode);
    await guardPaused(env); // 背景先問過一次，資料庫已經記著「暫停中」
    g.asked = 0;
    const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
      forgetGuard();
      const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
      return { status: res.status, data: (await res.json()) as T };
    };
    const token = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-student" })).data.token;
    assert.ok(token);
    assert.equal((await call("GET", "/me", token)).status, 200);
    assert.equal((await call<unknown[]>("GET", "/courses", token)).data.length, 6);
    assert.equal((await call<{ status: string }[]>("POST", "/orders", token, { courseIds: ["start"] })).data[0]!.status, "opened");
    const detail = await call<{ enrollment: string; lessons?: unknown[] }>("GET", "/courses/start", token);
    assert.equal(detail.data.enrollment, "opened");
    for (const p of ["/notifications", "/config", "/my/tasks", "/library", "/centers"]) assert.notEqual((await call("GET", p, token)).status, 500, p);
    assert.equal(g.asked, 0, `${mode}：會員功能不可以呼叫保全`);
    // 會員自己按的、正在等的（不在背景工作裡）：不問、也不會停
    assert.equal(await pausedNow(), null);
    await addVideo(db, "v1", 50);
    await setTranscript(env, db, await itemOf(db, "v1"), "u1", true);
    await processTranscripts(env, db, { itemId: "v1", budgetMs: 5000 });
    assert.equal((await transcriptOf(db, "v1"))!.status, "done");
    assert.equal(g.asked, 0);
  }
});

test("誰會問保全：只有背景工作入口、批次迴圈與後台橫幅那一個網址；AI 唯一入口裡沒有", async (t) => {
  quiet(t);
  const uses: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".ts") && /\bguardPaused\(|GUARD[!?]?\.paused/.test(readFileSync(p, "utf8"))) uses.push(p.slice(root.length));
    }
  };
  walk(join(root, "src"));
  assert.deepEqual(uses.sort(), ["src/core/guard.ts", "src/queue-jobs.ts", "src/routes/ai-quota.ts", "src/worker.ts"]);
  assert.doesNotMatch(readFileSync(join(root, "src/core/ai-gate.ts"), "utf8"), /guard\.ts/, "不可以放進 runAi：會員正在用的 AI 也會被停掉");
  // 後台橫幅：只有超級管理員問得到
  const { env, to } = setup();
  to("paused");
  const get = async (sub?: string) => {
    const login = sub ? ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) }), env)).json()) as { token: string }).token : "";
    const res = await handleApi(new Request("https://learn.test/api/v2/admin/guard", { headers: login ? { authorization: `Bearer ${login}` } : {} }), env);
    return { status: res.status, data: (await res.json()) as GuardStatus };
  };
  assert.equal((await get()).status, 401);
  assert.equal((await get("demo-student")).status, 403);
  assert.deepEqual(await get("demo-admin"), { status: 200, data: { paused: PAUSE } });
  assert.equal(GUARD_PAGE, "https://id.hglobal1985.com/admin#usage");
});

test("畫面用的暫停狀態記在資料庫：太久沒有再確認就不算數；恢復後馬上清掉", async (t) => {
  quiet(t);
  const { env, db, to } = setup();
  const now = Date.now();
  to("paused");
  await guardPaused(env, now);
  assert.deepEqual(await pauseState(db, now), PAUSE);
  assert.equal(await pauseState(db, now + 36 * 60_000), null, "排程停了半小時以上：不要讓畫面永遠卡在已暫停");
  to("ok");
  await guardPaused(env, now);
  assert.equal(await pauseState(db, now), null);
});
