import assert from "node:assert/strict";
import { test } from "node:test";
import { mp4Duration } from "../src/core/mp4-duration.ts";

const box = (type: string, body: Uint8Array) => {
  const b = new Uint8Array(8 + body.length);
  new DataView(b.buffer).setUint32(0, b.length);
  b.set([...type].map((c) => c.charCodeAt(0)), 4);
  b.set(body, 8);
  return b;
};
const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of a) (out.set(x, p), (p += x.length));
  return out;
};
const mvhd = (scale: number, dur: number) => {
  const b = new Uint8Array(100);
  const v = new DataView(b.buffer);
  v.setUint32(12, scale);
  v.setUint32(16, dur);
  return box("mvhd", b);
};
const reader = (file: Uint8Array) => async (o: number, l: number) => file.subarray(o, o + l);

test("影片長度：moov 在檔頭或檔尾都讀得到；不是影片回 0", async () => {
  const moov = box("moov", cat(box("udta", new Uint8Array(20)), mvhd(1000, 19_400)));
  const front = cat(box("ftyp", new Uint8Array(16)), moov, box("mdat", new Uint8Array(5000)));
  const back = cat(box("ftyp", new Uint8Array(16)), box("mdat", new Uint8Array(5000)), moov);
  assert.equal(await mp4Duration(reader(front), front.length), 19);
  assert.equal(await mp4Duration(reader(back), back.length), 19);
  const junk = new Uint8Array(300).fill(1);
  assert.equal(await mp4Duration(reader(junk), junk.length), 0);
});

test("影片資訊：長度、畫面大小（手機直拍會對調寬高）、拍攝日期（台灣時間）（杜杜龍 2026-12-20）", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { mp4Info } = await import("../src/core/mp4-duration.ts");
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    return t.skip("沒有 ffmpeg");
  }
  const dir = mkdtempSync(join(tmpdir(), "info-"));
  const a = join(dir, "a.mp4");
  const r = join(dir, "r.mp4");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=size=160x120:rate=5:duration=3", "-f", "lavfi", "-i", "sine=duration=3", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", "-metadata", "creation_time=2026-11-14T20:00:00Z", a]);
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-display_rotation", "90", "-i", a, "-c", "copy", "-map_metadata", "0", r]);
  const fa = new Uint8Array(readFileSync(a));
  const fr = new Uint8Array(readFileSync(r));
  assert.deepEqual(await mp4Info(reader(fa), fa.length), { sec: 3, width: 160, height: 120, takenAt: "2026-11-15" }, "UTC 20:00＝台灣隔天 04:00");
  const rot = await mp4Info(reader(fr), fr.length);
  assert.deepEqual([rot.width, rot.height], [120, 160], "直拍：寬高對調");
});

test("影片資訊補齊排程：新上傳的也補得到、只補空的欄位、讀過就不再讀", async () => {
  const { createTestDb } = await import("./sqlite-d1.ts");
  const { backfillLockerDurations } = await import("../src/core/mp4-duration.ts");
  const db = createTestDb();
  const moov = box("moov", mvhd(1000, 19_400));
  const file = cat(box("ftyp", new Uint8Array(16)), moov);
  let reads = 0;
  const env = { DB: db, MEDIA: { get: async (_k: string, o: { range: { offset: number; length: number } }) => (reads++, { body: new Response(file.subarray(o.range.offset, o.range.offset + o.range.length)).body }) } } as never;
  const add = (id: string, at: string, sec: number) => db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, duration_sec, created_by, created_at) VALUES (?, 'u1', 'video', 'v.mp4', 'k', 'video/mp4', ?, ?, 'u1', ?)").bind(id, file.length, sec, at).run();
  await add("old", "2026-01-01", 0);
  await add("new", "2026-12-20", 0);
  await add("has", "2026-12-19", 77);
  await backfillLockerDurations(env);
  const row = async (id: string) => ({ ...(await db.prepare("SELECT duration_sec AS d, meta_chk AS c FROM locker_items WHERE id = ?").bind(id).first<{ d: number; c: number }>()) });
  assert.deepEqual(await row("new"), { d: 19, c: 1 });
  assert.deepEqual(await row("old"), { d: 19, c: 1 });
  assert.deepEqual(await row("has"), { d: 77, c: 1 }, "已經有長度的不蓋掉");
  const n = reads;
  await backfillLockerDurations(env);
  assert.equal(reads, n, "讀過的不再讀");
});
