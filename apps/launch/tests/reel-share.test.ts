import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { DEFAULT_SHARE_SETTINGS, reelShareMessage } from "../src/contract.ts";
import { reelPass } from "../src/core/reel-pass.ts";
import { ensureReelFrame, hedge, waitReelFrame } from "../src/core/reel-frames.ts";
import { usedImageKeys } from "../src/cover-library.ts";
import type { Env } from "../src/d1.ts";
import { resolveShareMeta } from "../src/og.ts";
import { normalizeShare } from "../src/ui-config.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-22：短影音分享的 LINE 預覽卡要用這一段影片的畫面；分享文字統一一種格式、後台可改。
test("短影音分享文字：預設格式、秒數與名稱會換掉、舊設定沒有這欄＝預設", () => {
  const url = "https://learn.hglobal1985.com/reel/Crown/2/23?at=8466-k7f";
  assert.equal(reelShareMessage(DEFAULT_SHARE_SETTINGS, url, { seconds: 50, name: "片名" }), `我發現這個短影音超讚，只有50秒，特別分享給你 😄\n\n按此開啟 👉\n${url}`);
  assert.equal(normalizeShare({}).reelShareLine, DEFAULT_SHARE_SETTINGS.reelShareLine);
  const s = normalizeShare({ reelShareLine: "{名稱}（{秒數}秒）" });
  assert.equal(reelShareMessage(s, "u", { seconds: 49.6, name: "片名" }).split("\n")[0], "片名（50秒）");
});

const setup = async () => {
  const store = new Map<string, Uint8Array>();
  const MEDIA = {
    put: async (k: string, v: ArrayBuffer) => void store.set(k, new Uint8Array(v)),
    get: async (k: string) => (store.has(k) ? { body: store.get(k), httpMetadata: { contentType: "image/jpeg" } } : null),
  } as unknown as Env["MEDIA"];
  const env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA } as Env;
  const db = env.DB;
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, view_scope, course_no) VALUES ('fc1', '會議', '事業', 'published', 'hglobal', 'all', 135), ('fc2', '私密', '事業', 'published', 'hglobal', 'link_guest', 136)").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref, start_seconds, end_seconds) VALUES ('fl1', 'fc1', '第一堂', 1, 'youtube', 'abcdefghijk', 100, 900), ('fl2', 'fc2', '私密堂', 1, 'youtube', 'abcdefghijl', NULL, NULL)").run();
  await db.prepare("INSERT INTO lesson_share_nos (course_id, lesson_id, no) VALUES ('fc1', 'fl1', 1)").run();
  return { env, db, store };
};
const fake = (log: number[], wait = 0) => async (_e: Env, _l: unknown, sec: number) => {
  log.push(sec);
  await new Promise((r) => setTimeout(r, wait));
  return { bytes: new Uint8Array([1, 2, 3]), type: "image/jpeg" };
};

test("短影音預覽圖：用分享當下那一秒、同一段只擷取一次、秒數不合理不擷取、預覽卡指到這張圖", async () => {
  const { env, db, store } = await setup();
  const log: number[] = [];
  const cap = fake(log, 30);
  const [a, b] = await Promise.all([ensureReelFrame(env, "fl1", 200, 212.5, 50, cap), waitReelFrame(env, "fl1", 200, 50, undefined, 3000, cap)]);
  assert.ok(a && a === b, "正在擷取時別人會等到同一張");
  assert.deepEqual(log, [212.5]);
  assert.equal(await ensureReelFrame(env, "fl1", 200, 230, 50, cap), a, "已經有了就共用");
  assert.equal(await ensureReelFrame(env, "fl1", 5, null, 50, cap), null, "在教材起點之前");
  assert.equal(await ensureReelFrame(env, "fl1", 2000, null, 50, cap), null, "超過教材終點");
  assert.equal(await ensureReelFrame(env, "fl2", 10, null, 50, cap), null, "私密連結的課不擷取");
  await ensureReelFrame(env, "fl1", 300, 9999, 50, cap);
  assert.deepEqual(log, [212.5, 325], "秒數不在這一段裡＝用正中間");
  assert.equal(store.size, 2);
  assert.ok((await usedImageKeys(db)).has(a!), "算使用中，不會被清掉");
  // 影片換掉：重新擷取
  await db.prepare("UPDATE lessons SET media_ref = 'zzzzzzzzzzz' WHERE id = 'fl1'").run();
  assert.notEqual(await ensureReelFrame(env, "fl1", 200, null, 50, cap), a);

  const meta = await resolveShareMeta(db, new URL(`https://learn.test/reel/course/135/1?at=200-${await reelPass(env, "fl1", 200)}`), env);
  assert.equal(meta?.image, `https://learn.test/api/v2/reels/frame?id=fl1&at=200-${await reelPass(env, "fl1", 200)}`);
  const old = await resolveShareMeta(db, new URL("https://learn.test/reel/course/135/1?at=200"), env);
  assert.match(old!.image, /i\.ytimg\.com/, "沒有密碼的舊網址＝教材原本的圖（杜杜龍 2026-12-23）");
  const plain = await resolveShareMeta(db, new URL("https://learn.test/reel/course/135/1"), env);
  assert.match(plain!.image, /i\.ytimg\.com/, "沒帶秒數＝教材原本的圖");
  const res = await handleApi(new Request(`https://learn.test/api/v2/reels/frame?id=fl1&at=200-${await reelPass(env, "fl1", 200)}`), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/jpeg");
});

test("短影音預覽圖：擷取失敗就轉到教材原本的封面，一小時內不重試；私密課不外流", async () => {
  const { env } = await setup();
  let n = 0;
  const bad = async () => {
    n++;
    throw Error("壞掉");
  };
  assert.equal(await waitReelFrame(env, "fl1", 200, 50, undefined, 1000, bad), null);
  assert.equal(await waitReelFrame(env, "fl1", 200, 50, undefined, 1000, bad), null);
  assert.equal(n, 1);
  const res = await handleApi(new Request(`https://learn.test/api/v2/reels/frame?id=fl1&at=200-${await reelPass(env, "fl1", 200)}`), env);
  assert.equal(res.status, 302);
  assert.match(res.headers.get("location")!, /i\.ytimg\.com/);
  const secret = await handleApi(new Request("https://learn.test/api/v2/reels/frame?id=fl2&at=10"), env);
  assert.match(secret.headers.get("location")!, /share-card/);
});

test("YouTube 卡住時再開一個瀏覽器一起抓：先成功的算數、其他中止；全部失敗才算失敗（杜杜龍 2026-12-22）", async () => {
  let n = 0;
  let stopped = 0;
  const stuckFirst = (signal: AbortSignal) => {
    const me = ++n;
    return new Promise<number>((ok, no) => {
      signal.addEventListener("abort", () => (stopped++, no(Error("中止"))));
      if (me === 2) setTimeout(() => ok(me), 5);
    });
  };
  assert.equal(await hedge(stuckFirst, 20, 3), 2);
  assert.equal(n, 2, "抓到就不再多開");
  assert.ok(stopped >= 1, "卡住的那個要中止");
  n = 0;
  assert.equal(await hedge(async () => ++n, 20, 3), 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(n, 1, "順利時只開一個");
  n = 0;
  await assert.rejects(hedge(async () => (n++, Promise.reject(Error("壞掉"))), 1000, 3), /壞掉/);
  assert.equal(n, 3, "失敗馬上換下一個，不必等");
});
