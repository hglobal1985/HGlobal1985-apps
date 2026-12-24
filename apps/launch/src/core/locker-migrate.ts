/**
 * 雲頻道舊檔搬進底層檔案庫（杜杜龍 2026-12-20「六項全部做，一次到位」第一項；規則見 docs/rules/file-manager.md「六之十三」）。
 *
 * 2026-12-19 以前存的會員檔案還在各自的位置（`locker/會員/…`），這裡一個一個「搬」進底層檔案庫：
 * 1. 邊讀邊算內容指紋（不把整個檔案放進記憶體）。
 * 2. 全站已經有一模一樣的內容 → 直接共用那一份（不再存）；沒有 → 複製到 `blob/指紋前兩碼/指紋`。
 * 3. 項目改指到新位置（用一句有條件的 SQL：這段時間被換掉或刪掉的不動），逐字稿直接切段的聲音位置一起改。
 * 4. 確定沒有任何地方還指著舊位置，才刪掉舊位置的檔案。**是搬家，不是多存一份**（杜杜龍：「Line雲端頻道是會員傳送的檔案唯一的儲存位置，所以不要存第二個副本」）。
 * 縮圖不搬（縮圖本來就是另一個小檔，刪除時 deleteItems 會一起處理）；小照片直接拿原圖當縮圖的，縮圖跟著指到新位置。
 * 排程每 10 分鐘做一批（限時），也可以在「我的空間」管理區按「現在就搬」；搬完就沒有工作。
 * locker_items.blob_mig：0 還沒搬、1 搬好、-1 失敗一次、-2 不再試。
 */
import type { D1Database, Env } from "../d1.ts";
import { FM_OWNER } from "../contract/files.ts";
import { streamToR2 } from "../material-files.ts";
import { addBlob, blobKey, blobRow, hashOfObject, releaseBlob } from "./file-blobs.ts";
import { pausedNow } from "./guard.ts";

type Row = { id: string; r2_key: string; mime: string; bytes: number; created_by: string | null; blob_mig: number };
export type MigrateResult = { moved: number; shared: number; failed: number; left: number };

const PENDING = `blob_hash IS NULL AND r2_key IS NOT NULL AND r2_key NOT LIKE 'blob/%' AND owner_sub != '${FM_OWNER}' AND kind != 'link' AND blob_mig IN (0, -1)`;

/** 還有幾個舊檔沒搬。 */
export async function lockerMigrateLeft(db: D1Database): Promise<{ left: number; bytes: number; done: number }> {
  const r = await db.prepare(`SELECT (SELECT COUNT(*) FROM locker_items WHERE ${PENDING}) AS left, (SELECT COALESCE(SUM(bytes), 0) FROM locker_items WHERE ${PENDING}) AS bytes, (SELECT COUNT(*) FROM locker_items WHERE blob_mig = 1) AS done`).first<{ left: number; bytes: number; done: number }>();
  return { left: r?.left ?? 0, bytes: r?.bytes ?? 0, done: r?.done ?? 0 };
}

/** 舊位置還有沒有別的地方指著（別的項目、回收桶裡的項目、逐字稿聲音段）。 */
async function stillUsed(db: D1Database, key: string): Promise<boolean> {
  const hit = await db
    .prepare("SELECT (SELECT COUNT(*) FROM locker_items WHERE r2_key = ?1 OR thumb_key = ?1) + (SELECT COUNT(*) FROM locker_transcript_audio WHERE r2_key = ?1) + (SELECT COUNT(*) FROM file_trash WHERE instr(row, ?2) > 0) AS n")
    .bind(key, JSON.stringify(key))
    .first<{ n: number }>();
  return (hit?.n ?? 0) > 0;
}

/** 搬一個。回傳 "moved"（新存一份）、"shared"（共用已有的那一份）、"skip"（這段時間被換掉／刪掉）、"gone"（檔案不見了）。 */
export async function migrateOne(env: Env, db: D1Database, it: Row): Promise<"moved" | "shared" | "skip" | "gone"> {
  const bucket = env.MEDIA!;
  const got = await hashOfObject(bucket, it.r2_key);
  if (!got) return "gone";
  const had = await blobRow(db, got.hash);
  let target = had && (await bucket.head(had.r2_key).catch(() => null)) ? had.r2_key : "";
  let made = false;
  if (!target) {
    const obj = await bucket.get(it.r2_key);
    if (!obj) return "gone";
    target = blobKey(got.hash);
    await streamToR2(bucket, target, obj.body as ReadableStream<Uint8Array>, it.mime || obj.httpMetadata?.contentType || "application/octet-stream", Math.max(got.bytes, 1) + 1024);
    if (had) await db.prepare("UPDATE file_blobs SET r2_key = ?, bytes = ? WHERE hash = ?").bind(target, got.bytes, got.hash).run();
    else await addBlob(db, { hash: got.hash, r2Key: target, bytes: got.bytes, mime: it.mime || "application/octet-stream", by: it.created_by });
    made = true;
  }
  // 項目改指到新位置；同一句裡確認這份內容的登記還在（萬一同一瞬間被刪掉就寫不進去）。
  const res = await db
    .prepare("UPDATE locker_items SET blob_hash = ?1, r2_key = (SELECT r2_key FROM file_blobs WHERE hash = ?1), thumb_key = CASE WHEN thumb_key = ?3 THEN (SELECT r2_key FROM file_blobs WHERE hash = ?1) ELSE thumb_key END, blob_mig = 1 WHERE id = ?2 AND r2_key = ?3 AND blob_hash IS NULL AND EXISTS (SELECT 1 FROM file_blobs WHERE hash = ?1)")
    .bind(got.hash, it.id, it.r2_key)
    .run();
  if (!res.meta?.changes) {
    if (made) await releaseBlob(env, db, got.hash); // 剛複製的這份沒人用就收掉
    return "skip";
  }
  const now = (await blobRow(db, got.hash))?.r2_key ?? target;
  await db.batch([db.prepare("UPDATE locker_transcript_audio SET r2_key = ? WHERE r2_key = ?").bind(now, it.r2_key), db.prepare("UPDATE locker_transcripts SET src_key = ? WHERE src_key = ?").bind(now, it.r2_key)]);
  if (!it.r2_key.startsWith("blob/") && !(await stillUsed(db, it.r2_key))) await bucket.delete(it.r2_key).catch(() => undefined);
  return made ? "moved" : "shared";
}

/** 搬一批（限時）。 */
export async function migrateLockerBlobs(env: Env, db: D1Database, o: { limit?: number; budgetMs?: number } = {}): Promise<MigrateResult> {
  const out: MigrateResult = { moved: 0, shared: 0, failed: 0, left: 0 };
  if (!env.MEDIA) return out;
  const until = Date.now() + (o.budgetMs ?? 60_000);
  const { results } = await db.prepare(`SELECT id, r2_key, mime, bytes, created_by, blob_mig FROM locker_items WHERE ${PENDING} ORDER BY blob_mig DESC, bytes LIMIT ?`).bind(o.limit ?? 20).all<Row>();
  for (const it of results) {
    if (Date.now() > until || (await pausedNow())) break;
    try {
      const r = await migrateOne(env, db, it);
      if (r === "moved") out.moved++;
      else if (r === "shared") out.shared++;
      else if (r === "gone") {
        await db.prepare("UPDATE locker_items SET blob_mig = -2 WHERE id = ?").bind(it.id).run();
        out.failed++;
      }
    } catch (e) {
      console.error("locker migrate", it.id, e instanceof Error ? e.message.slice(0, 160) : "error");
      await db.prepare("UPDATE locker_items SET blob_mig = CASE WHEN blob_mig = -1 THEN -2 ELSE -1 END WHERE id = ?").bind(it.id).run();
      out.failed++;
    }
  }
  out.left = (await lockerMigrateLeft(db)).left;
  return out;
}
