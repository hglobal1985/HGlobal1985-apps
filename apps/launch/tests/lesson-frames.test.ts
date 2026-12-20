import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env, R2Bucket } from "../src/d1.ts";
import { autoFrameSecond, type CoverRulesStatus } from "../src/contract.ts";
import { refreshFrames } from "../src/lesson-frames.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { flushTrash } from "./trash-helper.ts";

function memR2() {
  const store = new Map<string, Uint8Array>();
  const bucket = {
    store,
    async head(k: string) {
      return store.has(k) ? { size: store.get(k)!.byteLength } : null;
    },
    async get(k: string) {
      const d = store.get(k);
      return d ? { size: d.byteLength, httpMetadata: { contentType: "image/jpeg" }, body: new Response(d as Uint8Array<ArrayBuffer>).body!, writeHttpMetadata() {}, httpEtag: "e" } : null;
    },
    async delete(k: string) {
      store.delete(k);
    },
    async put(k: string, v: ArrayBuffer) {
      store.set(k, new Uint8Array(v));
    },
  };
  return bucket as unknown as R2Bucket & { store: Map<string, Uint8Array> };
}

type L = { id: string; coverUrl: string | null; coverAuto?: boolean; frameUrl?: string };

test("自動抓圖的秒數＝開始時間＋20 秒；剪輯區間不到 20 秒取正中間（杜杜龍 2026-12-10 第二順位）", () => {
  assert.equal(autoFrameSecond(null, null), 20);
  assert.equal(autoFrameSecond(0, null), 20);
  assert.equal(autoFrameSecond(100, null), 120);
  assert.equal(autoFrameSecond(100, 200), 120);
  assert.equal(autoFrameSecond(100, 110), 105);
  assert.equal(autoFrameSecond(null, 10), 5);
});

test("影片封面三個順位：指定的那一格＞開始＋20 秒自動抓＞連結預設縮圖；換時間重抓、失敗拉長間隔、排程失敗就停（杜杜龍 2026-12-10）", async () => {
  const db = createTestDb();
  const r2 = memR2();
  const env = { DB: db, DEMO_LOGIN: "on", MEDIA: r2 } as Env;
  const calls: string[] = [];
  let failNext = false;
  const capture = async (r: { media_type: string; media_ref: string; sec: number }) => {
    calls.push(`${r.media_type}:${r.media_ref}@${r.sec}`);
    if (failNext) throw Error("擷取失敗");
    return { bytes: new Uint8Array([1, 2, 3]), type: "image/jpeg" };
  };
  await db.prepare("INSERT INTO courses (id, title, status, view_scope) VALUES ('c1', '課程一', 'published', 'all')").run();
  const add = (id: string, pos: number, type: string, ref: string | null, start: number | null, kind = "chapter", end: number | null = null) =>
    db.prepare("INSERT INTO lessons (id, course_id, position, title, media_type, media_ref, start_seconds, end_seconds, kind) VALUES (?, 'c1', ?, ?, ?, ?, ?, ?, ?)").bind(id, pos, id, type, ref, start, end, kind).run();
  await add("yt1", 1, "youtube", "vidA", 5971); // 有開始時間 → 開始＋20 秒
  await add("mx1", 2, "mux", "muxB", null); // 有指定的那一格（縮圖秒數）→ 就抓那一格，而且最先抓
  await db.prepare("UPDATE lessons SET thumb_second = 12.5 WHERE id = 'mx1'").run();
  await add("yt2", 3, "youtube", "vidC", null); // 沒開始時間 → 第 20 秒
  await add("yt3", 4, "youtube", "vidD", 0); // 開始時間 0 → 第 20 秒
  await add("yt6", 5, "youtube", "vidG", 100, "material", 110); // 剪輯區間只有 10 秒 → 區間正中間
  await add("au1", 6, "audio", "audio/x.mp3", 30); // 音檔不抓
  await add("sec", 7, "demo", null, null, "section"); // 區塊不抓

  // 課程頁：還沒抓好＝第三順位（影片連結的預設縮圖）
  const login = async (sub: string) => ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) }), env)).json()) as { token: string }).token;
  const admin = await login("demo-admin");
  const lessons = async () => ((await (await handleApi(new Request("https://learn.test/api/v2/courses/c1", { headers: { authorization: `Bearer ${admin}` } }), env)).json()) as { lessons: L[] }).lessons;
  let ls = await lessons();
  const by = (id: string) => ls.find((l) => l.id === id)!;
  assert.match(by("yt2").coverUrl ?? "", /i\.ytimg\.com\/vi\/vidC\//);
  assert.equal(by("yt2").frameUrl, undefined);

  // 設定頁「影片封面規則」（只能看）：還沒抓＝5 支都在排隊、都顯示連結預設縮圖
  const rules = async (token = admin) => (await handleApi(new Request("https://learn.test/api/v2/admin/cover-rules", { headers: { authorization: `Bearer ${token}` } }), env));
  const st0 = (await (await rules()).json()) as CoverRulesStatus;
  assert.deepEqual({ ...st0, failedList: st0.failedList.length }, { total: 5, youtube: 4, mux: 1, uploaded: 0, picked: 1, auto: 4, ready: 0, waiting: 5, failed: 0, fallback: 5, failedList: 0 });
  assert.equal((await rules(await login("demo-student"))).status, 403, "一般會員看不到");
  assert.equal(await refreshFrames(env, { capture, limit: 10 }), 5);
  const st1 = (await (await rules()).json()) as CoverRulesStatus;
  assert.deepEqual([st1.ready, st1.waiting, st1.fallback], [5, 0, 0]);
  assert.equal(calls[0], "mux:muxB@12.5", "你指定的那一格最先抓");
  assert.deepEqual(calls.slice().sort(), ["mux:muxB@12.5", "youtube:vidA@5991", "youtube:vidC@20", "youtube:vidD@20", "youtube:vidG@105"]);
  const frameOf = async (id: string) => (await db.prepare("SELECT frame_key, frame_src FROM lessons WHERE id = ?").bind(id).first<{ frame_key: string | null; frame_src: string | null }>())!;
  const yt1 = await frameOf("yt1");
  assert.match(yt1.frame_key ?? "", /^lesson\/frame\/yt1-[0-9a-z]+\.jpg$/);
  assert.equal(yt1.frame_src, "youtube:vidA@5991");
  await flushTrash(env);
  assert.ok(r2.store.has(yt1.frame_key!));
  assert.equal((await frameOf("au1")).frame_key, null);
  assert.equal((await frameOf("sec")).frame_key, null);
  // 已經存好的不再重抓
  calls.length = 0;
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.equal(calls.length, 0);

  // 抓好之後：沒上傳封面＝固定封面（coverAuto）；圖片網址任何人都讀得到
  ls = await lessons();
  assert.ok(by("yt1").coverUrl?.includes(encodeURIComponent(yt1.frame_key!)));
  assert.equal(by("yt1").coverAuto, true);
  assert.equal(by("yt1").frameUrl, by("yt1").coverUrl);
  assert.ok(by("mx1").coverUrl?.includes("lesson%2Fframe%2Fmx1-"));
  assert.ok(by("yt2").coverUrl?.includes("lesson%2Fframe%2Fyt2-"), "沒開始時間也有自動封面");
  const pub = await handleApi(new Request(`https://learn.test/api/v2/media/pub?k=${encodeURIComponent(yt1.frame_key!)}&v=0`), env);
  assert.equal(pub.status, 200);

  // 上傳的封面最優先；固定封面仍給播放器用
  await db.prepare("UPDATE lessons SET cover_key = 'lesson/yt1/own.jpg' WHERE id = 'yt1'").run();
  ls = await lessons();
  assert.ok(by("yt1").coverUrl?.includes("own.jpg"));
  assert.equal(by("yt1").coverAuto, undefined);
  assert.ok(by("yt1").frameUrl?.includes("lesson%2Fframe%2Fyt1-"));
  await db.prepare("UPDATE lessons SET cover_key = NULL WHERE id = 'yt1'").run();

  // 改開始時間 → 重抓（新的開始＋20 秒）、舊圖刪掉
  await db.prepare("UPDATE lessons SET start_seconds = 7662 WHERE id = 'yt1'").run();
  await new Promise((r) => setTimeout(r, 5)); // 讓新檔名（時間）不同
  assert.equal(await refreshFrames(env, { capture, ids: ["yt1"] }), 1);
  const yt1b = await frameOf("yt1");
  assert.equal(yt1b.frame_src, "youtube:vidA@7682");
  assert.notEqual(yt1b.frame_key, yt1.frame_key);
  await flushTrash(env);
  assert.ok(!r2.store.has(yt1.frame_key!));
  await flushTrash(env);
  assert.ok(r2.store.has(yt1b.frame_key!));

  // 指定那一格 → 改抓那一格；恢復自動 → 回到開始＋20 秒
  await db.prepare("UPDATE lessons SET thumb_second = 7700.25 WHERE id = 'yt1'").run();
  assert.equal(await refreshFrames(env, { capture, ids: ["yt1"] }), 1);
  assert.equal((await frameOf("yt1")).frame_src, "youtube:vidA@7700.25");
  await db.prepare("UPDATE lessons SET thumb_second = NULL WHERE id = 'yt1'").run();
  assert.equal(await refreshFrames(env, { capture, ids: ["yt1"] }), 1);
  assert.equal((await frameOf("yt1")).frame_src, "youtube:vidA@7682");

  // 不再是影片（改成音檔）→ 清掉固定封面、檔案刪除
  const k2 = (await frameOf("yt3")).frame_key!;
  await db.prepare("UPDATE lessons SET media_type = 'audio', media_ref = 'audio/y.mp3' WHERE id = 'yt3'").run();
  await refreshFrames(env, { capture });
  assert.deepEqual({ ...(await frameOf("yt3")) }, { frame_key: null, frame_src: null });
  await flushTrash(env);
  assert.ok(!r2.store.has(k2));

  // 擷取失敗：記下來（第 1 次），1 小時內同一個來源不重試；改了時間就馬上重試
  failNext = true;
  await db.prepare("UPDATE lessons SET start_seconds = 3200 WHERE id = 'yt1'").run();
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.match((await frameOf("yt1")).frame_src ?? "", /^!youtube:vidA@3220#\d+#1$/);
  const st2 = (await (await rules()).json()) as CoverRulesStatus;
  assert.equal(st2.failed, 1);
  assert.deepEqual({ ...st2.failedList[0], at: 0 }, { id: "yt1", title: "yt1", courseId: "c1", courseTitle: "課程一", mediaType: "youtube", second: 3220, tries: 1, at: 0 });
  calls.length = 0;
  failNext = false;
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.equal(calls.length, 0);
  // 第 2 次失敗要等 6 小時：1 小時前失敗過 2 次的不重試、7 小時前的重試
  await db.prepare(`UPDATE lessons SET frame_src = '!youtube:vidA@3220#${Date.now() - 2 * 3600_000}#2' WHERE id = 'yt1'`).run();
  assert.equal(await refreshFrames(env, { capture }), 0);
  await db.prepare(`UPDATE lessons SET frame_src = '!youtube:vidA@3220#${Date.now() - 7 * 3600_000}#2' WHERE id = 'yt1'`).run();
  failNext = true;
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.match((await frameOf("yt1")).frame_src ?? "", /#3$/, "失敗次數累加");
  failNext = false;
  await db.prepare("UPDATE lessons SET start_seconds = 4269 WHERE id = 'yt1'").run();
  assert.equal(await refreshFrames(env, { capture }), 1);
  assert.equal((await frameOf("yt1")).frame_src, "youtube:vidA@4289");

  // 順序：還沒抓過的先抓，失敗待重試的排最後；時間用完就停（剩下的下一輪再抓）
  await add("yt4", 10, "youtube", "vidE", 100);
  await add("yt5", 11, "youtube", "vidF", 200);
  await db.prepare("UPDATE lessons SET frame_src = '!youtube:vidE@120#1#1' WHERE id = 'yt4'").run(); // 很久以前失敗過，可以重試
  calls.length = 0;
  assert.equal(await refreshFrames(env, { capture, limit: 1 }), 1);
  assert.deepEqual(calls, ["youtube:vidF@220"]);
  assert.equal(await refreshFrames(env, { capture, budgetMs: -1 }), 0);
  assert.equal(await refreshFrames(env, { capture }), 1);
  assert.deepEqual(calls, ["youtube:vidF@220", "youtube:vidE@120"]);

  // 排程（stopOnFail）：YouTube 失敗一次就不再抓這一輪剩下的 YouTube；Mux 照常
  await add("yt7", 12, "youtube", "vidH", null);
  await add("yt8", 13, "youtube", "vidI", null);
  await add("mx2", 14, "mux", "muxJ", null);
  calls.length = 0;
  failNext = true;
  await refreshFrames(env, { capture, stopOnFail: true });
  assert.deepEqual(calls, ["mux:muxJ@20", "youtube:vidH@20"], "第一支 YouTube 失敗後，vidI 留到下一輪");
  failNext = false;

  // 刪除章節：固定封面一起從儲存空間刪掉
  const key = (await frameOf("yt1")).frame_key!;
  assert.equal((await handleApi(new Request("https://learn.test/api/v2/admin/lessons/yt1", { method: "DELETE", headers: { authorization: `Bearer ${admin}` } }), env)).status, 200);
  await flushTrash(env);
  assert.ok(!r2.store.has(key));
});
