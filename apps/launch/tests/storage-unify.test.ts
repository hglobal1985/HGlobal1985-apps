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

test("刪圖安全檢查：還有地方在用的不刪、沒人用的進圖片回收桶、其他位置照舊直接刪", async () => {
  const { dropImage, purgeImageTrash } = await import("../src/core/image-store.ts");
  const db = createTestDb();
  const { bucket, objects } = fakeR2();
  const env = { DB: db, MEDIA: bucket } as Env;
  for (const k of ["cover/c1/a.jpg", "cover/c1/b.jpg", "listcover/x.jpg"]) objects.set(k, bytes(k));
  await db.prepare("INSERT INTO courses (id, title, cover_key) VALUES ('c1', '課', 'cover/c1/a.jpg'), ('c2', '課2', 'cover/c1/a.jpg')").run();
  await dropImage(env, "cover/c1/a.jpg");
  await dropImage(env, "cover/c1/b.jpg");
  await dropImage(env, "listcover/x.jpg");
  assert.ok(objects.has("cover/c1/a.jpg") && objects.has("cover/c1/b.jpg"));
  assert.ok(!objects.has("listcover/x.jpg"));
  const t = (await db.prepare("SELECT r2_key FROM image_trash").all<{ r2_key: string }>()).results.map((r) => r.r2_key);
  assert.deepEqual(t, ["cover/c1/b.jpg"]);
  await db.prepare("UPDATE image_trash SET purge_at = '2000-01-01'").run();
  assert.equal(await purgeImageTrash(env, db), 1);
  assert.ok(!objects.has("cover/c1/b.jpg"), "滿 30 天才真的刪");
});

test("圖片同內容只存一份：所有引用改指向同一份，多的進回收桶；只是大小一樣的不合併", async () => {
  const { dedupeImages, imageStoreStatus } = await import("../src/core/image-store.ts");
  const db = createTestDb();
  const { bucket, objects } = fakeR2();
  const env = { DB: db, MEDIA: bucket } as Env;
  objects.set("cover/c1/a.jpg", bytes("同一張圖"));
  objects.set("lesson/l1/b.jpg", bytes("同一張圖"));
  objects.set("edm/c2/z.jpg", bytes("同一張圖"));
  await db.prepare("INSERT INTO courses (id, title, cover_key, edm_key) VALUES ('c1', '課', 'cover/c1/a.jpg', 'edm/c2/z.jpg')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, cover_key) VALUES ('l1', 'c1', 1, '章', 'lesson/l1/b.jpg')").run();
  const r = await dedupeImages(env, db);
  assert.equal(r.merged, 2);
  const c = await db.prepare("SELECT cover_key, edm_key FROM courses WHERE id = 'c1'").first<{ cover_key: string; edm_key: string }>();
  const l = await db.prepare("SELECT cover_key FROM lessons WHERE id = 'l1'").first<{ cover_key: string }>();
  assert.equal(c!.edm_key, c!.cover_key);
  assert.equal(l!.cover_key, c!.cover_key);
  assert.equal((await imageStoreStatus(db)).trash, 2);
  assert.equal((await dedupeImages(env, db)).merged, 0, "再跑一次沒有東西要合併");
});

test("共用回收桶：雲頻道刪除先進回收桶、救回、資料夾不見放最上層、永久刪除連舊位置檔案一起刪", async () => {
  const { trashFiles, restoreFiles, purgeTrash, listTrash } = await import("../src/core/files.ts");
  const db = createTestDb();
  const { bucket, objects } = fakeR2();
  const env = { DB: db, MEDIA: bucket } as Env;
  objects.set("locker/u1/p.jpg", bytes("照片"));
  await db.prepare("INSERT INTO locker_folders (id, owner_sub, name) VALUES ('f1', 'u1', '旅遊')").run();
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes) VALUES ('p1', 'u1', 'f1', 'image', '照片', 'locker/u1/p.jpg', 'locker/u1/p.jpg', 'image/jpeg', 6)").run();
  assert.equal(await trashFiles(db, ["p1"], { sub: "u1", name: "會員" }, "u2"), 0, "別人的不能丟");
  assert.equal(await trashFiles(db, ["p1"], { sub: "u1", name: "會員" }, "u1"), 1);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM locker_items").first<{ n: number }>().then((r) => r!.n), 0);
  const ctx = { db, env } as never;
  assert.equal((await listTrash(ctx, "u1")).length, 1);
  assert.equal((await listTrash(ctx)).length, 0, "後台課程檔案回收桶看不到會員的");
  await db.prepare("DELETE FROM locker_folders WHERE id = 'f1'").run();
  assert.equal(await restoreFiles(db, ["p1"], undefined, "u1"), 1);
  assert.equal((await db.prepare("SELECT folder_id FROM locker_items WHERE id = 'p1'").first<{ folder_id: string }>())!.folder_id, "");
  await trashFiles(db, ["p1"], { sub: "u1", name: "會員" }, "u1");
  assert.equal(await purgeTrash(env, db, ["p1"], undefined, "u2"), 0, "別人的不能永久刪");
  assert.equal(await purgeTrash(env, db, ["p1"], undefined, "u1"), 1);
  assert.ok(!objects.has("locker/u1/p.jpg"));
});

test("我的空間：總覽（用量、重複、很久沒打開、回收桶）、救回只救自己的、別人的空間看不到", async () => {
  const { handleApi } = await import("../src/api.ts");
  const { bucket } = fakeR2();
  const env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket } as Env;
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [desk, silver] = await Promise.all([login("demo-desk"), login("demo-silver")]);
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name) VALUES ('demo-desk', '櫃檯'), ('demo-silver', '銀章')").run();
  const add = (id: string, hash: string | null, bytes: number, at: string, views = 0) =>
    db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, blob_hash, mime, bytes, created_at, views) VALUES (?, 'demo-desk', 'image', ?, ?, ?, 'image/jpeg', ?, ?, ?)").bind(id, id, `blob/x/${id}`, hash, bytes, at, views).run();
  await add("d1", "h1", 100, "2026-12-01T00:00:00Z", 3);
  await add("d2", "h1", 100, "2026-12-02T00:00:00Z", 1);
  await add("old", "h2", 500, "2020-01-01T00:00:00Z", 0);
  const o = await call<{ used: number; dupBytes: number; dups: unknown[]; stale: { id: string }[]; trash: { count: number } }>("GET", "/storage/overview", { token: desk });
  assert.equal(o.status, 200, JSON.stringify(o.data));
  assert.equal(o.data.used, 700);
  assert.equal(o.data.dups.length, 1);
  assert.equal(o.data.dupBytes, 100);
  assert.deepEqual(o.data.stale.map((x) => x.id), ["old"]);
  assert.equal((await call("GET", "/storage/overview?owner=demo-desk", { token: silver })).status, 403, "別人的空間看不到");
  assert.equal((await call("DELETE", "/locker/items/d2", { token: desk })).status, 200);
  assert.equal((await call<{ trash: { count: number } }>("GET", "/storage/overview", { token: desk })).data.trash.count, 1);
  assert.equal((await call<{ count: number }>("POST", "/storage/trash/restore", { token: silver, body: { ids: ["d2"] } })).data.count, 0, "別人救不回");
  assert.equal((await call<{ count: number }>("POST", "/storage/trash/restore", { token: desk, body: { ids: ["d2"] } })).data.count, 1);
  assert.equal((await call("GET", "/storage/admin/image-trash", { token: desk })).status, 403, "圖片回收桶只有超級管理員");
});
