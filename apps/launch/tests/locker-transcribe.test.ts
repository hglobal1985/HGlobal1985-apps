import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TRANSCRIBE_TIERS } from "../src/contract/transcribe.ts";
import { processTranscripts, setTranscript, transcribeQuota, transcriptOf, twDay } from "../src/core/locker-transcribe.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Bucket = NonNullable<Env["MEDIA"]>;
const big = new Uint8Array(5000).fill(7);
function setup() {
  const db = createTestDb();
  const cuts: { time?: string; duration?: string }[] = [];
  const heard: { language?: string; initial_prompt?: string }[] = [];
  const env: Env = {
    DB: db,
    MEDIA: { get: async () => ({ body: new Response(big).body, size: big.length }) } as unknown as Bucket,
    AI: { run: async (_m: string, o: { language?: string; initial_prompt?: string }) => (heard.push(o), { text: `第${heard.length}段` }) } as unknown as Env["AI"],
    VIDEO: { input: () => ({ transform: () => ({ output: () => ({ response: async () => new Response(big) }) }), output: (o: { time?: string; duration?: string }) => (cuts.push(o), { response: async () => new Response(big) }) }) },
  };
  return { db, env, cuts, heard };
}
const addItem = (db: ReturnType<typeof createTestDb>, id: string, o: { kind?: string; mime?: string; bytes?: number; sec?: number }) =>
  db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, duration_sec, created_by) VALUES (?, 'u1', ?, ?, ?, ?, ?, ?, 'u1')").bind(id, o.kind ?? "video", `${id}.mp4`, `k/${id}`, o.mime ?? "video/mp4", o.bytes ?? 9_000_000, o.sec ?? 0).run();
const item = (db: ReturnType<typeof createTestDb>, id: string) => db.prepare("SELECT id, owner_sub, created_by, kind, mime, bytes, r2_key, duration_sec FROM locker_items WHERE id = ?").bind(id).first<{ id: string; owner_sub: string; created_by: string | null; kind: string; mime: string; bytes: number; r2_key: string | null; duration_sec: number }>();

test("逐字稿預設分鐘數：15% 1 分鐘、每階 +2、白金起每階 +5", () => {
  const m = new Map(DEFAULT_TRANSCRIBE_TIERS.map((t) => [t.rank, t.min]));
  assert.equal(m.get("Percent_15"), 1);
  assert.equal(m.get("Bronze"), 3);
  assert.equal(m.get("Gold_Producer"), 11);
  assert.equal(m.get("Platinum"), 16);
  assert.equal(m.get("Ruby"), 21);
});

test("逐字稿額度：沒有獎銜＝不能用；特殊加碼 0＝不限量、正數＝每天多幾分鐘", async () => {
  const { db, env } = setup();
  assert.deepEqual({ ...(await transcribeQuota(env, db, "u1")), level: 0 }, { limit: 0, used: 0, unlimited: false, base: 0, yearBonus: 0, extra: 0, level: 0 });
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 2), ('u2', '乙', 0)").run();
  assert.equal((await transcribeQuota(env, db, "u1")).limit, 2);
  assert.equal((await transcribeQuota(env, db, "u2")).unlimited, true);
});

test("逐字稿：沒有分鐘數不能打開；有的話一段一分鐘照順序轉，當天用完就暫停、隔天接著做到完成", async () => {
  const { db, env, cuts, heard } = setup();
  await addItem(db, "v1", { sec: 170 });
  const it = (await item(db, "v1"))!;
  assert.equal((await setTranscript(env, db, it, "u1", true)).ok, false, "沒有額度");
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 2)").run();
  assert.equal((await setTranscript(env, db, it, "u1", true)).ok, true);
  await processTranscripts(env, db, { itemId: "v1", budgetMs: 5000 });
  let t = (await transcriptOf(db, "v1"))!;
  assert.equal(t.partsTotal, 3);
  assert.equal(t.partsDone, 2);
  assert.equal(t.status, "paused");
  assert.match(t.note, /明天自動接著做/);
  assert.deepEqual(cuts.map((c) => c.time), ["0s", "60s"]);
  assert.equal(heard[0]!.language, "zh");
  assert.match(heard[0]!.initial_prompt ?? "", /繁體中文/);
  assert.equal((await transcribeQuota(env, db, "u1")).used, 2);
  // 隔天：把今天的用量改成昨天，暫停的也馬上可以再做
  await db.prepare("UPDATE transcribe_usage SET day = '2000-01-01'").run();
  await db.prepare("UPDATE locker_transcripts SET updated_at = '2000-01-01T00:00:00.000Z'").run();
  await processTranscripts(env, db, { budgetMs: 5000 });
  t = (await transcriptOf(db, "v1"))!;
  assert.equal(t.status, "done");
  assert.equal(t.text, "第1段\n第2段\n第3段");
  // 最後一段只有 50 秒，只扣 50 秒
  const used = await db.prepare("SELECT minutes FROM transcribe_usage WHERE day = ?").bind(twDay()).first<{ minutes: number }>();
  assert.ok(Math.abs(used!.minutes - 50 / 60) < 0.01);
  // 關掉再打開：不重轉、不再扣
  assert.equal((await setTranscript(env, db, it, "u1", false)).ok, true);
  assert.equal((await transcriptOf(db, "v1"))!.enabled, false);
  assert.equal((await setTranscript(env, db, it, "u1", true)).ok, true);
  assert.equal((await transcriptOf(db, "v1"))!.status, "done");
  assert.equal(heard.length, 3);
});

test("逐字稿：小音檔整個直接送，不切段；照片不能轉", async () => {
  const { db, env, cuts } = setup();
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  await addItem(db, "a1", { kind: "file", mime: "audio/mp4", bytes: 800_000, sec: 95 });
  await addItem(db, "p1", { kind: "image", mime: "image/jpeg" });
  assert.equal((await setTranscript(env, db, (await item(db, "p1"))!, "u1", true)).ok, false);
  assert.equal((await setTranscript(env, db, (await item(db, "a1"))!, "u1", true)).ok, true);
  await processTranscripts(env, db, { itemId: "a1", budgetMs: 5000 });
  const t = (await transcriptOf(db, "a1"))!;
  assert.equal(t.status, "done");
  assert.equal(cuts.length, 0);
});

test("逐字稿 Claude 整理：開關關掉或不是 Claude 模式就不整理；關掉時改顯示原始聽寫", async () => {
  const { db, env } = setup();
  const { polishText } = await import("../src/core/locker-transcribe.ts");
  assert.equal(await polishText(env, db, "今天我們來分享一個很棒的觀念"), null, "預設是 Cloudflare 模式");
  await db.prepare("INSERT INTO locker_transcripts (item_id, owner_sub, member_sub, status, parts_total) VALUES ('x1', 'u1', 'u1', 'done', 1)").run();
  await db.prepare("INSERT INTO locker_transcript_parts (item_id, part, text, raw, minutes) VALUES ('x1', 0, '整理過的。', '原始聽寫', 1)").run();
  assert.equal((await transcriptOf(db, "x1"))!.text, "整理過的。");
  const { loadConfig, saveConfig } = await import("../src/ui-config.ts");
  const cfg = await loadConfig(db);
  await saveConfig(db, { ...cfg, app: { ...cfg.app, transcribePolish: false } });
  assert.equal((await transcriptOf(db, "x1"))!.text, "原始聽寫");
});

test("逐字稿摘要：轉完自動寫 200 字以內的摘要；太長會截到句號；內容太少不寫", async () => {
  const { db, env } = setup();
  const { summarizeTranscript, backfillSummaries } = await import("../src/core/locker-transcribe.ts");
  const long = `${"這是一段很完整的重點說明。".repeat(20)}`; // 260 字
  env.AI = { run: async (_m: string, o: { messages?: unknown; audio?: string }) => (o.messages ? { response: `摘要：${long}` } : { text: "今天分享健康管理的三個觀念，第一是飲食均衡，第二是規律運動，第三是充足睡眠。" }) } as unknown as Env["AI"];
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  await addItem(db, "s1", { sec: 50 });
  assert.equal((await setTranscript(env, db, (await item(db, "s1"))!, "u1", true)).ok, true);
  await processTranscripts(env, db, { itemId: "s1", budgetMs: 5000 });
  const t = (await transcriptOf(db, "s1"))!;
  assert.equal(t.status, "done");
  assert.ok(t.summary.length > 20 && t.summary.length <= 200, `摘要長度 ${t.summary.length}`);
  assert.ok(t.summary.endsWith("。") && !t.summary.startsWith("摘要"));
  // 內容太少不寫；排程補寫只挑還沒寫過的
  await db.prepare("INSERT INTO locker_transcripts (item_id, owner_sub, member_sub, status, parts_total) VALUES ('s2', 'u1', 'u1', 'done', 1)").run();
  await db.prepare("INSERT INTO locker_transcript_parts (item_id, part, text, raw, minutes) VALUES ('s2', 0, '嗯。', '嗯。', 1)").run();
  assert.equal(await summarizeTranscript(env, db, "s2"), false);
  await db.prepare("UPDATE locker_transcript_parts SET text = ? WHERE item_id = 's2'").bind("今天分享健康管理的三個觀念，第一是飲食均衡，第二是規律運動，第三是充足睡眠，大家一起加油。").run();
  await backfillSummaries(env, db);
  assert.equal((await transcriptOf(db, "s2"))!.summary, "", "剛試過，6 小時內不重試");
  await db.prepare("UPDATE locker_transcripts SET summary_at = '' WHERE item_id = 's2'").run();
  await backfillSummaries(env, db);
  assert.ok((await transcriptOf(db, "s2"))!.summary.length > 20);
});

test("YouTube 影片自動取得聲音：拿下載網址 → 存檔 → 每 60 秒一段 → 聲音檔永久保存；失敗回看得懂的原因", async () => {
  const { db, env, heard } = setup();
  const { fetchYoutubeAudio, findAudioUrl, setAudioFetch } = await import("../src/core/locker-transcribe.ts");
  assert.equal(findAudioUrl({ status: "ok", title: "x", thumb: "https://i.ytimg.com/a.jpg", page: "https://www.youtube.com/watch?v=abc", downloadUrl: "https://cdn.example.com/a.mp3?t=1" }), "https://cdn.example.com/a.mp3?t=1");
  assert.equal(findAudioUrl({ data: { result: [{ link: "https://x.example.com/f" }] } }), "https://x.example.com/f");
  assert.equal(findAudioUrl({ error: "nope" }), null);
  // 假的儲存空間（含分段上傳與分段讀取）
  const store = new Map<string, Uint8Array>();
  const pending = new Map<string, Uint8Array[]>();
  env.MEDIA = {
    put: async (k: string, v: ArrayBuffer) => void store.set(k, new Uint8Array(v)),
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
      const b = store.get(k);
      if (!b) return null;
      const part = o?.range ? b.subarray(o.range.offset, o.range.offset + o.range.length) : b;
      return { body: new Response(part as unknown as BodyInit).body, size: b.length };
    },
    delete: async (k: string) => void store.delete(k),
    head: async (k: string) => (store.has(k) ? { size: (store.get(k) as { length?: number; byteLength?: number }).byteLength ?? (store.get(k) as { length: number }).length } : null),
    createMultipartUpload: async (k: string) => (pending.set(k, []), { uploadId: "u" }),
    resumeMultipartUpload: (k: string) => ({
      uploadPart: async (n: number, v: ArrayBuffer) => ((pending.get(k)![n - 1] = new Uint8Array(v)), { partNumber: n, etag: `e${n}` }),
      complete: async () => {
        const ps = pending.get(k)!;
        const all = new Uint8Array(ps.reduce((n, x) => n + x.length, 0));
        let o = 0;
        for (const x of ps) (all.set(x, o), (o += x.length));
        store.set(k, all);
      },
      abort: async () => undefined,
    }),
  } as unknown as Bucket;
  // 假的 MP3：每格 417 個位元組（128k、44.1kHz），5000 格≈130 秒 → 3 段
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const mp3 = new Uint8Array(417 * 5000);
  for (let i = 0; i < 5000; i++) mp3.set(frame, i * 417);
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, url, created_by) VALUES ('y2', 'u1', 'link', 'YouTube', 'https://youtu.be/dQw4w9WgXcQ', 'u1')").run();
  const it = { id: "y2", owner_sub: "u1", url: "https://youtu.be/dQw4w9WgXcQ" };
  assert.match(((await fetchYoutubeAudio(env, db, it, "u1")) as { message: string }).message, /還沒設定/);
  env.RAPIDAPI_KEY = "k";
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  {
    // 這一段只測第 1 款（接力另外測）
    const { loadConfig, saveConfig } = await import("../src/ui-config.ts");
    const cfg = await loadConfig(db);
    await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, only: "mp36" } } });
  }
  const calls: string[] = [];
  let mode: "ok" | "limit" | "bad" = "limit";
  let downloads = 0;
  let asked = 0;
  setAudioFetch((async (u: string, o?: { headers?: Record<string, string>; method?: string; body?: string }) => {
    calls.push(String(u));
    if (String(u).includes("rapidapi.com")) {
      assert.equal(o?.headers?.["x-rapidapi-key"], "k");
      assert.equal(o?.headers?.["x-rapidapi-host"], "youtube-mp36.p.rapidapi.com");
      if (mode === "limit") return new Response("{}", { status: 429 });
      if (mode === "bad") return new Response(JSON.stringify({ status: "fail", msg: "Video unavailable" }), { headers: { "content-type": "application/json" } });
      // 第一次回「製作中」，再問一次才給 MP3 的下載網址
      if (!asked++) return new Response(JSON.stringify({ status: "processing", msg: "in queue", progress: 40 }), { headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ link: "https://cdn.example.com/a.mp3?h=x", title: "t", duration: 2400, status: "ok", msg: "success" }), { headers: { "content-type": "application/json" } });
    }
    // 對方還在準備檔案：前兩次回 502，第三次才給聲音檔
    downloads++;
    if (downloads <= 2) return new Response("Bad Gateway", { status: 502, headers: { "content-type": "text/html" } });
    assert.match(o?.headers?.["user-agent"] ?? "", /Mozilla.* TestUsername$/, "下載時 User-Agent 後面帶 RapidAPI 使用者名稱（對方的白名單）");
    return new Response(mp3, { headers: { "content-type": "audio/mpeg" } });
  }) as unknown as typeof fetch);
  try {
    assert.match(((await fetchYoutubeAudio(env, db, it, "u1")) as { message: string }).message, /額度用完了/);
    // 額度用完就休息：再按一次不會再去問對方
    const n0 = calls.length;
    assert.match(((await fetchYoutubeAudio(env, db, it, "u1")) as { message: string }).message, /休息.*自動恢復/);
    assert.equal(calls.length, n0, "休息中不空打");
    await db.prepare("DELETE FROM ui_settings WHERE key = 'yt_audio_state'").run();
    mode = "bad";
    assert.match(((await fetchYoutubeAudio(env, db, it, "u1")) as { message: string }).message, /沒辦法自動取得聲音.*Video unavailable/);
    mode = "ok";
    {
      const { setYtAudioUser, ytAudioUser } = await import("../src/core/locker-transcribe.ts");
      await setYtAudioUser(db, " Test Username ");
      assert.equal(await ytAudioUser(db), "TestUsername");
    }
    assert.deepEqual(await fetchYoutubeAudio(env, db, it, "u1"), { ok: true });
    assert.match(calls.find((c) => c.includes("rapidapi"))!, /youtube-mp36\.p\.rapidapi\.com\/dl\?id=dQw4w9WgXcQ$/);
    let t = (await transcriptOf(db, "y2"))!;
    assert.equal(t.partsTotal, 3);
    assert.equal(store.size, 1, "整個聲音檔只存一份");
    await processTranscripts(env, db, { itemId: "y2", budgetMs: 5000 });
    t = (await transcriptOf(db, "y2"))!;
    assert.equal(t.status, "done");
    assert.equal(heard.length, 3);
    // 【永久】YouTube 的聲音檔轉完不刪，跟影片編號綁定（杜杜龍 2026-12-17）
    assert.deepEqual([...store.keys()], ["yt-audio/dQw4w9WgXcQ.mp3"], "聲音檔永久保存");
    assert.equal((await db.prepare("SELECT r2_key FROM yt_audio_files WHERE video_id = 'dQw4w9WgXcQ'").first<{ r2_key: string }>())?.r2_key, "yt-audio/dQw4w9WgXcQ.mp3");
    // 同一支影片再取一次：用保存的檔，不再向外部服務要
    const before = calls.filter((c) => c.includes("rapidapi")).length;
    assert.deepEqual(await fetchYoutubeAudio(env, db, it, "u1"), { ok: true });
    assert.equal(calls.filter((c) => c.includes("rapidapi")).length, before, "不再扣點數");
    assert.equal(store.size, 1, "重新取得也不會刪掉保存的檔");
    const sec = (await db.prepare("SELECT duration_sec AS s FROM locker_items WHERE id = 'y2'").first<{ s: number }>())!.s;
    assert.ok(Math.abs(sec - 131) <= 2, `長度 ${sec}`);
    assert.equal(downloads, 3, "下載失敗會自動再試");
    // 紀錄：2 次失敗＋1 次成功；後台測試也算一次
    const { testYoutubeAudio, ytAudioUsedToday } = await import("../src/core/locker-transcribe.ts");
    assert.equal(await ytAudioUsedToday(db), 3);
    const logs = (await db.prepare("SELECT ok, note, calls FROM yt_audio_log ORDER BY id").all<{ ok: number; note: string; calls: number }>()).results;
    assert.deepEqual(logs.map((l) => l.ok), [0, 0, 1]);
    assert.deepEqual(logs.map((l) => l.calls), [0, 0, 2], "只有成功才扣額度：40 分鐘的影片 2 點");
    const { ytAudioCallsMonth } = await import("../src/core/locker-transcribe.ts");
    assert.equal(await ytAudioCallsMonth(db), 2);
    assert.match(logs[2]!.note, /成功/);
    const tested = await testYoutubeAudio(env, db, "https://youtu.be/dQw4w9WgXcQ", "u1");
    assert.equal(tested.ok, true);
    assert.equal(tested.linkHost, "cdn.example.com");
    assert.match(tested.download, /200 audio\/mpeg/);
    // 總開關關掉、每天上限
    const { loadConfig, saveConfig } = await import("../src/ui-config.ts");
    const cfg = await loadConfig(db);
    await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, dailyCap: 4 } } });
    assert.match(((await fetchYoutubeAudio(env, db, it, "u1")) as { message: string }).message, /次數（4 次）用完了/);
    await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, enabled: false } } });
    assert.match(((await fetchYoutubeAudio(env, db, it, "u1")) as { message: string }).message, /關閉中/);
    // 背景工作：開始前的檢查馬上回原因；失敗把原因留在進度列（回到檔案頁看得到）
    const { canFetchYoutubeAudio, fetchProgressOf, queueFetchProgress, runFetchJob } = await import("../src/core/locker-transcribe.ts");
    assert.match((await canFetchYoutubeAudio(env, db, "u1")) ?? "", /關閉中/);
    await queueFetchProgress(db, it.id);
    assert.deepEqual(await fetchProgressOf(db, it.id), { pct: 1, stage: "排隊中，馬上開始" });
    await runFetchJob(env, db, it.id, "u1", 1000);
    assert.match((await fetchProgressOf(db, it.id))?.error ?? "", /關閉中/);
  } finally {
    setAudioFetch(null);
  }
});

test("自己讀 HTTP 回應：Content-Length、chunked、讀到關閉為止都讀得對", async () => {
  const { parseHttp } = await import("../src/core/raw-http.ts");
  const enc = new TextEncoder();
  // 把一段文字切成零碎的小塊送出，模擬網路
  const feed = (text: string, step: number) => {
    const all = enc.encode(text);
    let i = 0;
    return new ReadableStream<Uint8Array>({ pull: (c) => (i >= all.length ? c.close() : (c.enqueue(all.subarray(i, i + step)), void (i += step))) }).getReader();
  };
  const read = async (text: string, step: number) => {
    const r = await parseHttp(feed(text, step));
    return { status: r.status, body: "body" in r ? await new Response(r.body).text() : "", type: "headers" in r ? r.headers["content-type"] : "" };
  };
  for (const step of [1, 7, 4096]) {
    assert.deepEqual(await read("HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\nContent-Length: 5\r\n\r\nhelloEXTRA", step), { status: 200, body: "hello", type: "audio/mpeg" });
    assert.deepEqual(await read("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Type: audio/mpeg\r\n\r\n5\r\nhello\r\n6;x=1\r\n world\r\n0\r\n\r\n", step), { status: 200, body: "hello world", type: "audio/mpeg" });
    assert.deepEqual(await read("HTTP/1.0 200 OK\r\ncontent-type: audio/mpeg\r\n\r\nuntil close", step), { status: 200, body: "until close", type: "audio/mpeg" });
  }
  assert.equal((await parseHttp(feed("garbage", 3))).status, 0);
});

/** 只記在記憶體的儲存空間（接力測試用）。 */
function relayBucket(store: Map<string, Uint8Array>): Bucket {
  const pending = new Map<string, Uint8Array[]>();
  return {
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
      const b = store.get(k);
      return b ? { body: new Response((o?.range ? b.slice(o.range.offset, o.range.offset + o.range.length) : b) as unknown as BodyInit).body, size: b.length } : null;
    },
    delete: async (k: string) => void store.delete(k),
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void store.set(k, new Uint8Array(v as ArrayBuffer)),
    createMultipartUpload: async (k: string) => (pending.set(k, []), { uploadId: "u" }),
    resumeMultipartUpload: (k: string) => ({
      uploadPart: async (n: number, v: ArrayBuffer) => ((pending.get(k)![n - 1] = new Uint8Array(v)), { partNumber: n, etag: `e${n}` }),
      complete: async () => void store.set(k, new Uint8Array(await new Blob(pending.get(k)! as unknown as BlobPart[]).arrayBuffer())),
      abort: async () => undefined,
    }),
  } as unknown as Bucket;
}

test("繁星捕手：建立工作 → 等做好 → 帶金鑰下載；金鑰不外露；排隊滿了等 5 分鐘不算失敗", async () => {
  const { downloadYoutubeAudio, providersNow, setAudioFetch } = await import("../src/core/locker-transcribe.ts");
  const { loadConfig, saveConfig } = await import("../src/ui-config.ts");
  const db = createTestDb();
  const cfg = await loadConfig(db);
  await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, only: "catcher" } } });
  const env = { RAPIDAPI_KEY: "k", CATCHER_API_KEY: "secret-xyz", MEDIA: relayBucket(new Map()) } as never;
  const mp3 = new Uint8Array(4000);
  mp3.set([0xff, 0xfb, 0x90, 0]);
  let full = false;
  let polls = 0;
  setAudioFetch((async (u: string, o: RequestInit) => {
    const url = new URL(u);
    assert.equal(url.hostname, "download.starry.phd");
    assert.equal((o.headers as Record<string, string>).authorization, "Bearer secret-xyz");
    if (url.pathname === "/api/jobs") {
      assert.deepEqual(JSON.parse(String(o.body)), { url: "https://youtu.be/aaaaaaaaaaa", kind: "audio" });
      return full ? Response.json({ error: "額滿" }, { status: 429 }) : Response.json({ id: "job1", status: "queued", progress: 0 });
    }
    if (url.pathname === "/api/jobs/job1") return Response.json({ id: "job1", status: ++polls > 2 ? "finished" : "downloading", progress: polls * 30 });
    assert.equal(url.pathname, "/api/jobs/job1/file");
    return new Response(mp3, { headers: { "content-type": "audio/mpeg" } });
  }) as unknown as typeof fetch);
  const said: string[] = [];
  const get = () => downloadYoutubeAudio(env, db, "https://youtu.be/aaaaaaaaaaa", "k1", { logId: "youtube:a", by: "u", say: async (_p: number, s: string) => void said.push(s) });
  try {
    assert.equal((await get()).ok, true);
    assert.ok(said.includes("對方正在製作聲音檔"));
    full = true;
    const r = await get();
    assert.ok(!r.ok && r.until && Date.parse(r.until) - Date.now() < 310_000);
    assert.match((await providersNow(db)).find((x) => x.p.id === "catcher")!.why, /排隊/);
    const logs = JSON.stringify((await db.prepare("SELECT * FROM yt_audio_log").all()).results);
    assert.ok(!logs.includes("secret-xyz"), "紀錄裡不可以有金鑰");
  } finally {
    setAudioFetch(null);
  }
});

test("繁星捕手被 YouTube 擋住：休息 10 分鐘、連續被擋加倍；備用的也拿不到時等它恢復，不算影片失敗", async () => {
  const { downloadYoutubeAudio, providersNow, setAudioFetch } = await import("../src/core/locker-transcribe.ts");
  const db = createTestDb();
  const env = { RAPIDAPI_KEY: "k", CATCHER_API_KEY: "c", MEDIA: relayBucket(new Map()) } as never;
  let asked = 0;
  setAudioFetch((async (u: string) => {
    const url = new URL(u);
    if (url.hostname !== "download.starry.phd") return new Response("{}", { status: 404 }); // 備用的都說沒有這支影片
    if (url.pathname === "/api/jobs") return asked++, Response.json({ id: "j", status: "queued" }, { status: 202 });
    return Response.json({ id: "j", status: "error", code: "BLOCKED", error: "YouTube 暫時擋住了我們的連線" });
  }) as unknown as typeof fetch);
  const get = () => downloadYoutubeAudio(env, db, "https://youtu.be/aaaaaaaaaaa", "k1", { logId: "youtube:a", by: "u", say: async () => undefined });
  const mins = async () => Math.round((Date.parse((await providersNow(db)).find((x) => x.p.id === "catcher")!.until) - Date.now()) / 60_000);
  try {
    let r = await get();
    assert.ok(!r.ok && r.until, "要等，不是失敗");
    assert.match(r.message, /等繁星捕手恢復/);
    assert.equal(await mins(), 10);
    r = await get();
    assert.ok(!r.ok && r.until);
    assert.equal(asked, 1, "休息中不再去敲");
    await db.prepare("UPDATE ui_settings SET value = json_set(value, '$.catcher.until', '2026-01-01T00:00:00.000Z') WHERE key = 'yt_audio_state'").run();
    await get();
    assert.equal(asked, 2);
    assert.equal(await mins(), 20, "連續被擋休息加倍");
  } finally {
    setAudioFetch(null);
  }
});

test("第 3 款（GAPI）：要 MP3、成功扣 1 次、回錯誤不扣；下載網址過期就重新要一個", async () => {
  const { downloadYoutubeAudio, providersNow, setAudioFetch } = await import("../src/core/locker-transcribe.ts");
  const { loadConfig, saveConfig } = await import("../src/ui-config.ts");
  const db = createTestDb();
  const cfg = await loadConfig(db);
  await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, only: "gapi" } } });
  const env = { RAPIDAPI_KEY: "k", MEDIA: relayBucket(new Map()) } as never;
  const mp3 = new Uint8Array(4000);
  mp3.set([0xff, 0xfb, 0x90, 0]);
  let n = 0;
  let gone = false;
  setAudioFetch((async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "youtube-downloader-video-mp3-one-ready-file.p.rapidapi.com") {
      assert.equal(url.pathname, "/youtube");
      assert.equal(url.searchParams.get("format"), "mp3");
      return gone ? new Response("{}", { status: 404 }) : Response.json({ platform: "youtube", type: "audio", thumbnail: "https://i.ytimg.com/x.jpg", media: [{ type: "audio", url: `https://files.example.com/${++n}`, ext: "mp3" }] });
    }
    return url.pathname === "/1" ? new Response("{}", { status: 410 }) : new Response(mp3, { headers: { "content-type": "audio/mpeg" } });
  }) as unknown as typeof fetch);
  const used = async () => (await providersNow(db)).find((x) => x.p.id === "gapi")!.used;
  try {
    assert.equal((await downloadYoutubeAudio(env, db, "https://youtu.be/aaaaaaaaaaa", "k1", { logId: "youtube:a", by: "u" })).ok, true);
    assert.equal(n, 2, "第一個網址過期，重新要一個");
    assert.ok((await used()) >= 1);
    const before = await used();
    gone = true;
    const r = await downloadYoutubeAudio(env, db, "https://youtu.be/bbbbbbbbbbb", "k2", { logId: "youtube:b", by: "u" });
    assert.ok(!r.ok && /私人/.test(r.message) && !r.until);
    assert.equal(await used(), before);
  } finally {
    setAudioFetch(null);
  }
});

test("多款 API 接力：第 1 款額度用完換第 2 款；第 2 款剩 0 就停；全部休息時不空打；可以只用指定的一款", async () => {
  const { downloadYoutubeAudio, providersNow, setAudioFetch, testYoutubeAudio } = await import("../src/core/locker-transcribe.ts");
  const { loadConfig, saveConfig } = await import("../src/ui-config.ts");
  const db = createTestDb();
  const store = new Map<string, Uint8Array>();
  const env = { RAPIDAPI_KEY: "k", MEDIA: relayBucket(store) } as never;
  const mp3 = new Uint8Array(4000);
  mp3.set([0xff, 0xfb, 0x90, 0]);
  const asked: string[] = [];
  let left = 5;
  let page = false;
  let down = 200;
  setAudioFetch((async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "youtube-mp36.p.rapidapi.com") return asked.push("mp36"), new Response("{}", { status: 429, headers: { "x-ratelimit-requests-remaining": "0", "x-ratelimit-requests-reset": "864000" } });
    // 第 3 款當成額度用完、繁星捕手沒設金鑰（各自另有一個測試）
    if (url.hostname.startsWith("youtube-downloader-video")) return new Response("{}", { status: 429, headers: { "x-ratelimit-requests-remaining": "0", "x-ratelimit-requests-reset": "864000" } });
    if (url.hostname === "youtube-mp310.p.rapidapi.com") {
      asked.push("mp310");
      assert.equal(url.pathname, "/download/mp3");
      assert.match(url.searchParams.get("url")!, /^https:\/\/youtu\.be\/[\w-]{11}$/);
      return new Response(JSON.stringify({ downloadUrl: "https://files.example.com/x" }), { headers: { "x-ratelimit-requests-remaining": String(--left), "x-ratelimit-requests-reset": "7200" } });
    }
    return down === 200 ? new Response(page ? new TextEncoder().encode("<html>壞掉了</html>") : mp3, { headers: { "content-type": "application/octet-stream" } }) : new Response("bad", { status: down });
  }) as unknown as typeof fetch);
  const get = (id: string) => downloadYoutubeAudio(env, db, `https://youtu.be/${id}`, `yt-audio/${id}.mp3`, { logId: `youtube:${id}`, by: "u1" });
  try {
    assert.equal((await get("aaaaaaaaaaa")).ok, true);
    assert.deepEqual(asked, ["mp36", "mp310"], "第 1 款用完就換第 2 款");
    assert.equal((await get("bbbbbbbbbbb")).ok, true);
    assert.deepEqual(asked, ["mp36", "mp310", "mp310"], "休息中的直接跳過");
    // 拿到的不是聲音：不可以存下來
    page = true;
    const bad = await get("ccccccccccc");
    assert.equal(bad.ok, false);
    assert.ok(!bad.ok && !bad.until, "還有一款沒在休息：不可以拿第 1 款的恢復時間來等（會擱到月底），算失敗一次");
    assert.equal(store.has("yt-audio/ccccccccccc.mp3"), false);
    page = false;
    left = 1;
    assert.equal((await get("ddddddddddd")).ok, true); // 用掉最後一次，剩 0
    const n = asked.length;
    const rest = await get("eeeeeeeeeee");
    assert.ok(!rest.ok && /每一款.*休息/.test(rest.message) && Date.parse(rest.until!) - Date.now() < 7300_000, "等最早恢復的那一款");
    assert.equal(asked.length, n, "全部休息時不空打");
    // 測試成功＝馬上恢復；只用指定的第 1 款時不會換別款
    left = 9;
    assert.equal((await testYoutubeAudio(env, db, "https://youtu.be/fffffffffff", "u1", "mp310")).ok, true);
    assert.equal((await providersNow(db)).find((x) => x.p.id === "mp310")!.until, "");
    const cfg = await loadConfig(db);
    await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, only: "mp36" } } });
    const m = asked.length;
    assert.equal((await get("ggggggggggg")).ok, false);
    assert.equal(asked.length, m, "指定的那款在休息，不換別款");
    // 下載一直失敗 3 次：第 2 款休息 1 小時
    await saveConfig(db, { ...cfg, app: { ...cfg.app, ytAudio: { ...cfg.app.ytAudio, only: "mp310" } } });
    down = 502;
    const k = asked.length;
    for (const id of ["hhhhhhhhhhh", "iiiiiiiiiii", "jjjjjjjjjjj"]) assert.equal((await get(id)).ok, false);
    assert.equal(asked.length - k, 6, "下載網址只能用一次：每支失敗後重新要一個新網址，最多兩次");
    assert.match((await providersNow(db)).find((x) => x.p.id === "mp310")!.why, /連續 3 次/);
    // 自己算到免費額度也會停
    await db.prepare("DELETE FROM ui_settings WHERE key = 'yt_audio_state'").run();
    await db.prepare("INSERT INTO yt_audio_log (at, day, provider, calls) VALUES (?, '2026-01-01', 'mp310', 220)").bind(new Date().toISOString()).run();
    assert.ok((await providersNow(db)).find((x) => x.p.id === "mp310")!.until);
  } finally {
    setAudioFetch(null);
  }
});

test("YouTube 取得聲音的設定：只用 youtube-mp36，存過的舊服務設定自動換掉；額度依長度計點", async () => {
  const { normalizeYtAudio, DEFAULT_YT_AUDIO, ytAudioCost } = await import("../src/contract/transcribe.ts");
  assert.equal(DEFAULT_YT_AUDIO.host, "youtube-mp36.p.rapidapi.com");
  for (const host of ["youtube-mp310.p.rapidapi.com", "youtubemp3.p.rapidapi.com", "youtube-mp4-mp3-downloader.p.rapidapi.com", "youtube-audio1.p.rapidapi.com", "evil.example.com"]) {
    const old = normalizeYtAudio({ enabled: false, dailyCap: 50, retries: 3, host, path: "/x?u={url}" });
    assert.equal(old.host, DEFAULT_YT_AUDIO.host);
    assert.equal(old.path, "/dl");
    assert.equal(old.enabled, false, "開關照舊");
    assert.equal(old.dailyCap, DEFAULT_YT_AUDIO.dailyCap, "舊服務的次數設定不沿用");
    assert.equal(old.retries, DEFAULT_YT_AUDIO.retries);
  }
  const mine = normalizeYtAudio({ ...DEFAULT_YT_AUDIO, dailyCap: 50, retryWaitSec: 0, cut: true, sStart: "00:05:00", sEnd: "00:35:00" });
  assert.deepEqual([mine.dailyCap, mine.retryWaitSec, mine.cut, mine.sStart, mine.sEnd], [50, 1, true, "00:05:00", "00:35:00"]);
  assert.equal(normalizeYtAudio({ ...DEFAULT_YT_AUDIO, cut: true, sStart: "5 分", sEnd: "00:35:00" }).cut, false, "時間格式不對就不切");
  assert.deepEqual([1, 30, 31, 60, 61, 120, 180, 240].map(ytAudioCost), [1, 1, 2, 2, 4, 5, 7, 10]);
});

test("YouTube 取得聲音（M4A）：下載到 M4A → 每 60 秒切成一段存起來 → 整個檔永久保存 → 轉完刪掉每一小段", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  let m4a: Uint8Array;
  try {
    const f = join(mkdtempSync(join(tmpdir(), "yt-m4a-")), "a.m4a");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=130", "-c:a", "aac", "-b:a", "48k", f], { stdio: "ignore" });
    m4a = new Uint8Array(readFileSync(f));
  } catch {
    return t.skip("這台機器沒有 ffmpeg");
  }
  const { db, env, heard } = setup();
  const { fetchYoutubeAudio, setAudioFetch } = await import("../src/core/locker-transcribe.ts");
  const store = new Map<string, Uint8Array>();
  const pending = new Map<string, Uint8Array[]>();
  env.MEDIA = {
    put: async (k: string, v: ArrayBuffer) => void store.set(k, new Uint8Array(v)),
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
      const b = store.get(k);
      if (!b) return null;
      const part = o?.range ? b.subarray(o.range.offset, o.range.offset + o.range.length) : b;
      return { body: new Response(part as unknown as BodyInit).body, size: b.length };
    },
    delete: async (k: string) => void store.delete(k),
    head: async (k: string) => (store.has(k) ? { size: (store.get(k) as { length?: number; byteLength?: number }).byteLength ?? (store.get(k) as { length: number }).length } : null),
    createMultipartUpload: async (k: string) => (pending.set(k, []), { uploadId: "u" }),
    resumeMultipartUpload: (k: string) => ({
      uploadPart: async (n: number, v: ArrayBuffer) => ((pending.get(k)![n - 1] = new Uint8Array(v)), { partNumber: n, etag: `e${n}` }),
      complete: async () => {
        const ps = pending.get(k)!;
        const all = new Uint8Array(ps.reduce((n, x) => n + x.length, 0));
        let o = 0;
        for (const x of ps) (all.set(x, o), (o += x.length));
        store.set(k, all);
      },
      abort: async () => undefined,
    }),
  } as unknown as Bucket;
  env.RAPIDAPI_KEY = "k";
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, url, created_by) VALUES ('y3', 'u1', 'link', 'YouTube', 'https://youtu.be/dQw4w9WgXcQ', 'u1')").run();
  setAudioFetch((async (u: string) => {
    if (String(u).includes("rapidapi.com")) return new Response(JSON.stringify({ status: "ok", link: "https://cdn.example.com/a.m4a", duration: 130 }));
    return new Response(m4a as unknown as BodyInit, { headers: { "content-type": "audio/mp4" } });
  }) as unknown as typeof fetch);
  try {
    assert.deepEqual(await fetchYoutubeAudio(env, db, { id: "y3", owner_sub: "u1", url: "https://youtu.be/dQw4w9WgXcQ" }, "u1"), { ok: true });
    assert.deepEqual([...store.keys()].map((k) => k.split("/").pop()).sort(), ["0.aac", "1.aac", "2.aac", "dQw4w9WgXcQ.mp3"], "三小段＋永久保存的整個聲音檔");
    let tr = (await transcriptOf(db, "y3"))!;
    assert.equal(tr.partsTotal, 3);
    await processTranscripts(env, db, { itemId: "y3", budgetMs: 5000 });
    tr = (await transcriptOf(db, "y3"))!;
    assert.equal(tr.status, "done");
    assert.equal(heard.length, 3);
    assert.deepEqual([...store.keys()], ["yt-audio/dQw4w9WgXcQ.mp3"], "小段轉完刪掉，整個聲音檔永久保存");
    const log = await db.prepare("SELECT ok, note FROM yt_audio_log ORDER BY id DESC").first<{ ok: number; note: string }>();
    assert.match(log!.note, /成功（M4A）/);
  } finally {
    setAudioFetch(null);
  }
});

test("下載網址自帶的 RapidAPI 使用者名稱（uN）讀得出來，中文也可以", async () => {
  const { linkRapidUser } = await import("../src/core/locker-transcribe.ts");
  assert.equal(linkRapidUser("https://x.example.com/a.mp3?uT=R&uN=" + Buffer.from("測試名稱").toString("base64")), "測試名稱");
  assert.equal(linkRapidUser("https://x.example.com/a.mp3"), "");
});

test("手動修改逐字稿：字幕時間軸跟著換成改過的文字，時間照原本的比例", async () => {
  const { retimeCues } = await import("../src/core/locker-transcribe.ts");
  const old: [number, number, string][] = [[0, 2, "我要感謝我的媽媽"], [2, 5, "幫我生得還可以"]];
  const out = retimeCues(old, "我要感謝我的媽媽，幫我生的還可以。", 18);
  assert.equal(out.map((c) => c[2]).join(""), "我要感謝我的媽媽，幫我生的還可以");
  assert.equal(out[0]![0], 0);
  assert.equal(out[out.length - 1]![1], 5);
  for (let i = 1; i < out.length; i++) assert.ok(out[i]![0] >= out[i - 1]![0]);
  assert.deepEqual(retimeCues(old, "", 18), []);
  const long = retimeCues(old, "一二三四五六七八九十一二三四五六七八九十一二三四五", 10);
  assert.ok(long.every((c) => c[2].length <= 10));
  // 永久規則：不可以湊滿固定字數就切——沒有標點的長句要平均分，不是「滿 10 個字切一刀、剩下零頭」
  assert.ok(Math.max(...long.map((c) => c[2].length)) - Math.min(...long.map((c) => c[2].length)) <= 1);
});

test("斷句永久規則：照標點切成完整句子，不照固定字數", async () => {
  const { splitSentences, hasPunctuation } = await import("../src/contract/transcribe.ts");
  const out = splitSentences("大銷售與服務。對，我們邀請到陳鴻文創辦人白金，他跟我們分享。因為其實鴻文哥在踏入這個環境之後，他一開始只是因為對料理有興趣才進來。", 18);
  assert.equal(out[0], "大銷售與服務。");
  assert.ok(out.every((l) => /[。！？，、]$/.test(l)), JSON.stringify(out)); // 每一句都停在標點，不會切在句子中間
  assert.ok(hasPunctuation("好，謝謝。"));
  assert.ok(!hasPunctuation("運勤進機那代表他的服務做得很好那甚至呢他把我們的把他的能力複製給他的夥伴"));
});

test("逐字稿搜尋：命中文字的前後文", async () => {
  const { snippetOf, searchTerms } = await import("../src/core/transcript-search.ts");
  assert.deepEqual(searchTerms("  淨水器  健管 "), ["淨水器", "健管"]);
  const s = snippetOf("一二三四五六七八九十一二三四五六七八九十他原本只有用淨水器但是因為他的關係", ["淨水器"]);
  assert.ok(s.startsWith("…") && s.includes("淨水器"));
});

test("刪掉幾句逐字稿後，剩下的句子時間不變（杜杜龍 2026-12-17 緊急修正：不可以照比例攤到整段）", async () => {
  const { retimeCues } = await import("../src/core/locker-transcribe.ts");
  const old: [number, number, string][] = [
    [0, 5, "大家好我是包翠英"],
    [5, 10, "今天要分享健管四十五"],
    [10, 20, "中間這一大段我等一下會刪掉不要了"],
    [20, 25, "那個改善了我整個的消化系統"],
    [25, 30, "謝謝大家"],
  ];
  const full = retimeCues(old, "大家好，我是包翠英。今天要分享健管四十五。中間這一大段我等一下會刪掉不要了。那個改善了我整個的消化系統。謝謝大家。", 18);
  const cut = retimeCues(old, "大家好，我是包翠英。今天要分享健管四十五。那個改善了我整個的消化系統。謝謝大家。", 18);
  const at = (cues: [number, number, string][], key: string) => cues.find((c) => c[2].includes(key))!;
  for (const key of ["大家好", "健管四十五", "消化系統", "謝謝大家"]) assert.equal(at(cut, key)[0], at(full, key)[0], key);
  assert.equal(at(cut, "消化系統")[0], 20);
  assert.equal(at(cut, "謝謝大家")[0], 25);
  assert.ok(!cut.some((c) => c[2].includes("刪掉")));
  // AI 改過錯字的句子仍然對得上
  assert.equal(at(retimeCues(old, "那個改善了我整個的消化系桶。謝謝大家。", 18), "謝謝大家")[0], 25);
  // 自己新加的一句排在前後兩句之間
  const add = retimeCues(old, "大家好，我是包翠英。現場掌聲鼓勵鼓勵。謝謝大家。", 18);
  assert.ok(at(add, "掌聲")[0] >= 5 && at(add, "掌聲")[1] <= 25);
});

test("雲頻道影片逐字稿：先用自己的取聲音程式（不叫 Cloudflare 影片處理），段數照影片真正的長度（杜杜龍 2026-12-20）", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    return t.skip("沒有 ffmpeg");
  }
  const mp4 = join(mkdtempSync(join(tmpdir(), "own-")), "v.mp4");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=130", "-f", "lavfi", "-i", "color=size=64x48:rate=2:duration=130", "-c:a", "aac", "-b:a", "32k", "-c:v", "mpeg4", mp4]);
  const file = new Uint8Array(readFileSync(mp4));
  const { db, env, cuts, heard } = setup();
  const sent: Uint8Array[] = [];
  env.MEDIA = { get: async (_k: string, o?: { range?: { offset: number; length: number } }) => ({ body: new Response(o?.range ? file.subarray(o.range.offset, o.range.offset + o.range.length) : file).body, size: file.length }), head: async () => ({ size: file.length }) } as unknown as Bucket;
  env.AI = { run: async (_m: string, o: { audio: string }) => (sent.push(Uint8Array.from(atob(o.audio), (ch) => ch.charCodeAt(0))), heard.push({}), { text: `第${sent.length}段` }) } as unknown as Env["AI"];
  await addItem(db, "v9", { bytes: file.length, sec: 0 });
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  assert.equal((await setTranscript(env, db, (await item(db, "v9"))!, "u1", true)).ok, true);
  await processTranscripts(env, db, { itemId: "v9", budgetMs: 10000 });
  const tr = (await transcriptOf(db, "v9"))!;
  assert.equal(tr.status, "done");
  assert.equal(tr.partsTotal, 3, "130 秒＝3 段");
  assert.equal(cuts.length, 0, "沒有用到 Cloudflare 影片處理");
  assert.equal(sent.length, 3);
  assert.ok(sent.every((a) => a[0] === 0xff && (a[1]! & 0xf6) === 0xf0), "送給 AI 的是 AAC 聲音");
});

test("雲頻道逐字稿：自己的程式讀不懂的格式（WMV）交給轉檔伺服器只抽聲音，只在排程裡做，轉完刪掉暫存 MP3（杜杜龍 2026-12-20）", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    return t.skip("沒有 ffmpeg");
  }
  const dir = mkdtempSync(join(tmpdir(), "cv-"));
  const wmv = join(dir, "v.wmv");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=130", "-f", "lavfi", "-i", "color=size=64x48:rate=2:duration=130", "-c:a", "wmav2", "-c:v", "wmv2", wmv]);
  const store = new Map<string, Uint8Array>([["k/w1", new Uint8Array(readFileSync(wmv))]]);
  const got = (k: string, o?: { range?: { offset: number; length: number } }) => {
    const f = store.get(k);
    if (!f) return null;
    return { body: new Response((o?.range ? f.subarray(o.range.offset, o.range.offset + o.range.length) : f) as Uint8Array<ArrayBuffer>).body, size: f.length };
  };
  const { db, env, cuts } = setup();
  env.MEDIA = {
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => got(k, o),
    head: async (k: string) => (store.has(k) ? { size: store.get(k)!.length } : null),
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void store.set(k, new Uint8Array(v instanceof Uint8Array ? v : new Uint8Array(v))),
    delete: async (k: string) => void store.delete(k),
  } as unknown as Bucket;
  const sent: Uint8Array[] = [];
  env.AI = { run: async (_m: string, o: { audio: string }) => (sent.push(Uint8Array.from(atob(o.audio), (ch) => ch.charCodeAt(0))), { text: `第${sent.length}段` }) } as unknown as Env["AI"];
  const calls: string[] = [];
  env.CONVERT = {
    fetch: async (url: string, init?: RequestInit) => {
      calls.push(url);
      const src = join(dir, "in.wmv");
      writeFileSync(src, new Uint8Array(await new Response(init!.body).arrayBuffer()));
      const out = join(dir, "out.mp3");
      execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "32000", "-c:a", "libmp3lame", "-b:a", "48k", "-f", "mp3", out]);
      return new Response(readFileSync(out));
    },
  };
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, duration_sec, created_by) VALUES ('w1', 'u1', 'video', '舊影片.wmv', 'k/w1', 'video/x-ms-wmv', ?, 0, 'u1')").bind(store.get("k/w1")!.length).run();
  await db.prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min) VALUES ('u1', '甲', 0)").run();
  assert.equal((await setTranscript(env, db, (await item(db, "w1"))!, "u1", true)).ok, true);
  // 打開當下（只有 30 秒）：不抽聲音，留給排程
  await processTranscripts(env, db, { itemId: "w1", budgetMs: 10000 });
  assert.equal(calls.length, 0);
  assert.match((await transcriptOf(db, "w1"))!.note, /排隊抽出聲音/);
  // 排程：抽聲音 → 一分鐘一段 → 轉完
  await processTranscripts(env, db, { itemId: "w1", budgetMs: 20000, slow: true });
  const tr = (await transcriptOf(db, "w1"))!;
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /\/audio\?ext=wmv/);
  assert.equal(tr.status, "done");
  assert.equal(tr.partsTotal, 3, "130 秒＝3 段");
  assert.equal(sent.length, 3);
  assert.equal(cuts.length, 0, "沒有用到 Cloudflare 影片處理");
  assert.ok(sent.every((a) => (a[0] === 0xff && (a[1]! & 0xe0) === 0xe0) || (a[0] === 0x49 && a[1] === 0x44)), "送給 AI 的是 MP3");
  assert.deepEqual([...store.keys()], ["k/w1"], "暫存 MP3 已刪掉，原始檔還在");
  assert.equal((await db.prepare("SELECT duration_sec FROM locker_items WHERE id = 'w1'").first<{ duration_sec: number }>())!.duration_sec, 130);
});
