import assert from "node:assert/strict";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { parseStampDate, stampLockerItem, STAMP_VIDEO_MAX_BYTES } from "../src/locker-stamp.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): Bucket {
  const m = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
  return {
    put: async (k: string, v: Uint8Array, o?: { httpMetadata?: { contentType?: string } }) => void m.set(k, { body: v, httpMetadata: o?.httpMetadata }),
    get: async (k: string) => {
      const x = m.get(k);
      return x ? { ...x, size: x.body.byteLength, body: new Response(x.body as unknown as BodyInit).body } : null;
    },
  } as unknown as Bucket;
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 60 }, (_, i) => i)]);

test("浮水印日期：從 AI 回答取出日期，晚於上傳日的當作讀錯", () => {
  const up = new Date("2026-12-11T20:18:04.188Z");
  assert.equal(parseStampDate('{"date":"2026-11-14"}', up), "2026-11-14");
  assert.equal(parseStampDate('{"date":null}', up), null);
  assert.equal(parseStampDate("畫面上寫著 臺中市｜2026年11月14日 15:02", up), "2026-11-14", "JSON 沒寫，從文字找");
  assert.equal(parseStampDate('{"date":"2026/11/4"}', up), "2026-11-04", "斜線寫法也認得");
  assert.equal(parseStampDate("2026.11.04 08:00", up), "2026-11-04");
  assert.equal(parseStampDate('{"date":"2027-01-05"}', up), null, "拍攝不可能晚於上傳");
  assert.equal(parseStampDate('{"date":"2026-02-30"}', up), null, "不存在的日期");
  assert.equal(parseStampDate("沒有日期", up), null);
});

test("浮水印日期：影片只擷取一張畫面、只送畫面下方、讀到就寫進拍攝日期；照片已有拍攝日期或影片太大就跳過不花 AI", async () => {
  const db = createTestDb();
  const bucket = memR2();
  const prompts: string[] = [];
  const frames: { time?: string }[] = [];
  const trims: unknown[] = [];
  let answer = '{"date":"2026-11-14"}';
  const env: Env = {
    DB: db,
    MEDIA: bucket,
    AI: { run: async (_m: string, o: { messages: { content: { type: string; text?: string }[] }[] }) => (prompts.push(o.messages[0]!.content[0]!.text ?? ""), { response: answer }) } as unknown as Env["AI"],
    VIDEO: { input: () => ({ transform: () => ({ output: (o: { time?: string }) => (frames.push(o), { response: async () => new Response(jpeg) }) }), output: () => ({ response: async () => new Response(jpeg) }) }) },
    IMAGES: {
      info: async () => ({ width: 1080, height: 1920 }),
      input: () => ({ transform: (o: { trim?: unknown }) => (trims.push(o.trim), { output: async () => ({ response: () => new Response(jpeg) }) }) }),
    },
  };
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('u1', '杜杜龍', 'private')").run();
  const add = async (id: string, kind: string, bytes: number, takenAt: string | null) => {
    await bucket.put(`locker/u1/${id}`, jpeg as never, { httpMetadata: { contentType: kind === "video" ? "video/mp4" : "image/jpeg" } });
    await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, source, created_at, taken_at) VALUES (?, 'u1', ?, ?, ?, ?, ?, 'line', '2026-12-11T20:18:04.188Z', ?)").bind(id, kind, id, `locker/u1/${id}`, kind === "video" ? "video/mp4" : "image/jpeg", bytes, takenAt).run();
  };
  await add("v1", "video", 5_000_000, null);
  await add("v2", "video", STAMP_VIDEO_MAX_BYTES + 1, null);
  await add("p1", "image", 50_000, "2026-10-01");
  await add("p2", "image", 50_000, null);
  const row = async (id: string) => ({ ...(await db.prepare("SELECT stamp_status AS s, taken_at AS t FROM locker_items WHERE id = ?").bind(id).first<{ s: string; t: string | null }>())! });

  await stampLockerItem(env, db, "v1");
  assert.deepEqual(await row("v1"), { s: "done", t: "2026-11-14" }, "影片讀到浮水印日期");
  assert.deepEqual(frames, [{ mode: "frame", time: "1s", format: "jpg" }], "只擷取一張畫面");
  assert.deepEqual(trims, [{ top: Math.floor(1920 * 0.7) }], "只送畫面下方 30%");
  assert.match(prompts[0]!, /日期/);

  await stampLockerItem(env, db, "v2");
  await stampLockerItem(env, db, "p1");
  assert.equal((await row("v2")).s, "skip", "超過 100MB 的影片跳過");
  assert.deepEqual(await row("p1"), { s: "skip", t: "2026-10-01" }, "照片已有拍攝日期就不辨識");
  assert.equal(prompts.length, 1, "跳過的都沒有花 AI");

  answer = '{"date":null}';
  await stampLockerItem(env, db, "p2");
  assert.deepEqual(await row("p2"), { s: "none", t: null }, "沒有浮水印：維持原本的日期順位");
  await stampLockerItem(env, db, "p2");
  assert.equal(prompts.length, 2, "檢查過的不會再花 AI");
});
