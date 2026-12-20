// 檔案儲存統一六項（杜杜龍 2026-12-20「六項全部做，一次到位」）。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { lockerMigrateLeft, migrateLockerBlobs } from "../src/core/locker-migrate.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

export function fakeR2() {
  const objects = new Map<string, Uint8Array>();
  const uploads = new Map<string, { key: string; parts: Map<number, Uint8Array> }>();
  const bucket = {
    async head(k: string) { const o = objects.get(k); return o ? { size: o.byteLength } : null; },
    async get(k: string, opt?: { range?: { offset: number; length: number } }) {
      const o = objects.get(k);
      if (!o) return null;
      const b = opt?.range ? o.subarray(opt.range.offset, opt.range.offset + opt.range.length) : o;
      return { size: o.byteLength, httpMetadata: {}, body: new Response(b as Uint8Array<ArrayBuffer>).body! };
    },
    async delete(k: string) { objects.delete(k); },
    async put(k: string, v: ArrayBuffer) { objects.set(k, new Uint8Array(v)); },
    async list(o?: { prefix?: string }) { return { objects: [...objects.entries()].filter(([k]) => !o?.prefix || k.startsWith(o.prefix)).map(([key, v]) => ({ key, size: v.byteLength, etag: createHash("md5").update(v).digest("hex") })), truncated: false }; },
    async createMultipartUpload(key: string) { const id = `u${uploads.size + 1}`; uploads.set(id, { key, parts: new Map() }); return { uploadId: id }; },
    resumeMultipartUpload(key: string, id: string) {
      const u = uploads.get(id)!;
      return {
        async uploadPart(n: number, v: ArrayBuffer) { u.parts.set(n, new Uint8Array(v)); return { partNumber: n, etag: `e${n}` }; },
        async complete(parts: { partNumber: number }[]) {
          const chunks = parts.sort((a, b) => a.partNumber - b.partNumber).map((p) => u.parts.get(p.partNumber)!);
          const data = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
          let off = 0;
          for (const c of chunks) (data.set(c, off), (off += c.byteLength));
          objects.set(key, data);
        },
        async abort() { uploads.delete(id); },
      };
    },
  };
  return { bucket: bucket as never as NonNullable<Env["MEDIA"]>, objects };
}
export const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bytes = (s: string) => new TextEncoder().encode(s);

test("雲頻道舊檔搬進底層檔案庫：搬家不是複製、內容一樣共用一份、逐字稿聲音位置跟著改、檔案不見的不再試", async () => {
  const db = createTestDb();
  const { bucket, objects } = fakeR2();
  const env = { DB: db, MEDIA: bucket } as Env;
  const a = bytes("影片內容A".repeat(500));
  objects.set("locker/u1/a.mp4", a);
  objects.set("locker/u2/b.mp4", a.slice()); // 另一位會員傳了一模一樣的
  objects.set("locker/u1/c.jpg", bytes("照片"));
  const add = (id: string, owner: string, key: string, kind = "video", thumb: string | null = null) =>
    db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, thumb_key, mime, bytes, created_by) VALUES (?, ?, ?, ?, ?, ?, 'video/mp4', 9, ?)").bind(id, owner, kind, id, key, thumb, owner).run();
  await add("i1", "u1", "locker/u1/a.mp4");
  await add("i2", "u2", "locker/u2/b.mp4");
  await add("i3", "u1", "locker/u1/c.jpg", "image", "locker/u1/c.jpg"); // 小照片：縮圖就是原圖
  await add("i4", "u1", "locker/u1/gone.mp4");
  await db.prepare("INSERT INTO locker_transcript_audio (item_id, part, r2_key, seconds, bytes, off, len) VALUES ('i1', 0, 'locker/u1/a.mp4', 60, 9, 0, 9)").run();
  assert.equal((await lockerMigrateLeft(db)).left, 4);
  const r = await migrateLockerBlobs(env, db, { limit: 10 });
  assert.deepEqual(r, { moved: 2, shared: 1, failed: 1, left: 0 });
  const h = sha(a);
  const rows = (await db.prepare("SELECT id, r2_key, thumb_key, blob_hash, blob_mig FROM locker_items ORDER BY id").all<{ id: string; r2_key: string; thumb_key: string | null; blob_hash: string | null; blob_mig: number }>()).results;
  assert.equal(rows[0]!.r2_key, `blob/${h.slice(0, 2)}/${h}`);
  assert.equal(rows[1]!.r2_key, rows[0]!.r2_key, "兩位會員共用同一份");
  assert.equal(rows[2]!.thumb_key, rows[2]!.r2_key, "縮圖跟著指到新位置");
  assert.equal(rows[3]!.blob_mig, -2, "檔案不見的不再試");
  assert.ok(!objects.has("locker/u1/a.mp4") && !objects.has("locker/u2/b.mp4") && !objects.has("locker/u1/c.jpg"), "舊位置刪掉了（搬家，不是多存一份）");
  assert.equal([...objects.keys()].filter((k) => k.startsWith("blob/")).length, 2);
  assert.equal((await db.prepare("SELECT r2_key FROM locker_transcript_audio WHERE item_id = 'i1'").first<{ r2_key: string }>())!.r2_key, rows[0]!.r2_key);
});

test("雲頻道舊檔搬家：別的項目還指著舊位置時不刪舊檔", async () => {
  const db = createTestDb();
  const { bucket, objects } = fakeR2();
  const env = { DB: db, MEDIA: bucket } as Env;
  objects.set("locker/u1/x.jpg", bytes("共用"));
  for (const id of ["j1", "j2"]) await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes) VALUES (?, 'u1', 'image', ?, 'locker/u1/x.jpg', 'image/jpeg', 6)").bind(id, id).run();
  const r = await migrateLockerBlobs(env, db, { limit: 1 });
  assert.equal(r.moved, 1);
  assert.ok(objects.has("locker/u1/x.jpg"), "j2 還在用，不刪");
  await migrateLockerBlobs(env, db, { limit: 5 });
  assert.ok(!objects.has("locker/u1/x.jpg"), "兩個都搬好才刪");
});
