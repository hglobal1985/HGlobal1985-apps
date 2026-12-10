import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env, R2Bucket } from "../src/d1.ts";
import { refreshFrames } from "../src/lesson-frames.ts";
import { createTestDb } from "./sqlite-d1.ts";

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

test("影片固定縮圖：有開始時間／縮圖秒數的 YouTube、Mux 擷取那一秒存起來，換時間重抓、拿掉時間清掉（杜杜龍 2026-12-10）", async () => {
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
  const add = (id: string, pos: number, type: string, ref: string | null, start: number | null, kind = "chapter") =>
    db.prepare("INSERT INTO lessons (id, course_id, position, title, media_type, media_ref, start_seconds, kind) VALUES (?, 'c1', ?, ?, ?, ?, ?, ?)").bind(id, pos, id, type, ref, start, kind).run();
  await add("yt1", 1, "youtube", "vidA", 5971); // YouTube 有開始時間 → 擷取
  await add("mx1", 2, "mux", "muxB", null); // Mux 沒開始時間，但有縮圖秒數 → 擷取
  await db.prepare("UPDATE lessons SET thumb_second = 12.5 WHERE id = 'mx1'").run();
  await add("yt2", 3, "youtube", "vidC", null); // 沒指定時間 → 維持 YouTube 預設縮圖
  await add("yt3", 4, "youtube", "vidD", 0); // 開始時間 0 → 不擷取
  await add("au1", 5, "audio", "audio/x.mp3", 30); // 音檔不擷取
  await add("sec", 6, "demo", null, null, "section");

  assert.equal(await refreshFrames(env, { capture }), 2);
  assert.deepEqual(calls.sort(), ["mux:muxB@12.5", "youtube:vidA@5971"]);
  const frameOf = async (id: string) => (await db.prepare("SELECT frame_key, frame_src FROM lessons WHERE id = ?").bind(id).first<{ frame_key: string | null; frame_src: string | null }>())!;
  const yt1 = await frameOf("yt1");
  assert.match(yt1.frame_key ?? "", /^lesson\/frame\/yt1-[0-9a-z]+\.jpg$/);
  assert.equal(yt1.frame_src, "youtube:vidA@5971");
  assert.ok(r2.store.has(yt1.frame_key!));
  assert.equal((await frameOf("yt2")).frame_key, null);
  assert.equal((await frameOf("au1")).frame_key, null);
  // 已經存好的不再重抓
  calls.length = 0;
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.equal(calls.length, 0);

  // 課程頁：沒上傳封面＝固定縮圖（coverAuto）；沒指定時間的照舊用 YouTube 縮圖；圖片網址任何人都讀得到（使用中）
  const login = async (sub: string) => ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) }), env)).json()) as { token: string }).token;
  const admin = await login("demo-admin");
  const lessons = async () => ((await (await handleApi(new Request("https://learn.test/api/v2/courses/c1", { headers: { authorization: `Bearer ${admin}` } }), env)).json()) as { lessons: L[] }).lessons;
  let ls = await lessons();
  const by = (id: string) => ls.find((l) => l.id === id)!;
  assert.ok(by("yt1").coverUrl?.includes(encodeURIComponent(yt1.frame_key!)));
  assert.equal(by("yt1").coverAuto, true);
  assert.equal(by("yt1").frameUrl, by("yt1").coverUrl);
  assert.ok(by("mx1").coverUrl?.includes("lesson%2Fframe%2Fmx1-"));
  assert.match(by("yt2").coverUrl ?? "", /i\.ytimg\.com\/vi\/vidC\//);
  assert.equal(by("yt2").frameUrl, undefined);
  const pub = await handleApi(new Request(`https://learn.test/api/v2/media/pub?k=${encodeURIComponent(yt1.frame_key!)}&v=0`), env);
  assert.equal(pub.status, 200);

  // 上傳的封面優先；固定縮圖仍給播放器用
  await db.prepare("UPDATE lessons SET cover_key = 'lesson/yt1/own.jpg' WHERE id = 'yt1'").run();
  ls = await lessons();
  assert.ok(by("yt1").coverUrl?.includes("own.jpg"));
  assert.equal(by("yt1").coverAuto, undefined);
  assert.ok(by("yt1").frameUrl?.includes("lesson%2Fframe%2Fyt1-"));
  await db.prepare("UPDATE lessons SET cover_key = NULL WHERE id = 'yt1'").run();

  // 改開始時間 → 重抓、舊圖刪掉
  await db.prepare("UPDATE lessons SET start_seconds = 7662 WHERE id = 'yt1'").run();
  await new Promise((r) => setTimeout(r, 5)); // 讓新檔名（時間）不同
  assert.equal(await refreshFrames(env, { capture, ids: ["yt1"] }), 1);
  const yt1b = await frameOf("yt1");
  assert.equal(yt1b.frame_src, "youtube:vidA@7662");
  assert.notEqual(yt1b.frame_key, yt1.frame_key);
  assert.ok(!r2.store.has(yt1.frame_key!));
  assert.ok(r2.store.has(yt1b.frame_key!));

  // 拿掉開始時間 → 清掉固定縮圖、檔案刪除、回到 YouTube 預設縮圖
  await db.prepare("UPDATE lessons SET start_seconds = NULL WHERE id = 'yt1'").run();
  await refreshFrames(env, { capture });
  assert.deepEqual({ ...(await frameOf("yt1")) }, { frame_key: null, frame_src: null });
  assert.ok(!r2.store.has(yt1b.frame_key!));
  ls = await lessons();
  assert.match(by("yt1").coverUrl ?? "", /i\.ytimg\.com\/vi\/vidA\//);

  // 擷取失敗：記下來，6 小時內同一個來源不重試；改了時間就馬上重試
  failNext = true;
  await db.prepare("UPDATE lessons SET start_seconds = 3200 WHERE id = 'yt1'").run();
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.match((await frameOf("yt1")).frame_src ?? "", /^!youtube:vidA@3200#\d+$/);
  calls.length = 0;
  failNext = false;
  assert.equal(await refreshFrames(env, { capture }), 0);
  assert.equal(calls.length, 0);
  await db.prepare("UPDATE lessons SET start_seconds = 4269 WHERE id = 'yt1'").run();
  assert.equal(await refreshFrames(env, { capture }), 1);
  assert.equal((await frameOf("yt1")).frame_src, "youtube:vidA@4269");

  // 順序：還沒抓過的先抓，失敗待重試的排最後；時間用完就停（剩下的下一輪再抓）
  await add("yt4", 7, "youtube", "vidE", 100);
  await add("yt5", 8, "youtube", "vidF", 200);
  await db.prepare("UPDATE lessons SET frame_src = '!youtube:vidE@100#1' WHERE id = 'yt4'").run(); // 很久以前失敗過，可以重試
  calls.length = 0;
  assert.equal(await refreshFrames(env, { capture, limit: 1 }), 1);
  assert.deepEqual(calls, ["youtube:vidF@200"]);
  assert.equal(await refreshFrames(env, { capture, budgetMs: -1 }), 0);
  assert.equal(await refreshFrames(env, { capture }), 1);
  assert.deepEqual(calls, ["youtube:vidF@200", "youtube:vidE@100"]);

  // 刪除章節：固定縮圖一起從儲存空間刪掉
  const key = (await frameOf("yt1")).frame_key!;
  assert.equal((await handleApi(new Request("https://learn.test/api/v2/admin/lessons/yt1", { method: "DELETE", headers: { authorization: `Bearer ${admin}` } }), env)).status, 200);
  assert.ok(!r2.store.has(key));
});
