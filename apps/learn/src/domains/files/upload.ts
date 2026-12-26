/**
 * 上傳檔案（全站一套：教材檔案、附件、聲音、檔案庫、Line 儲存櫃）。
 * 90 MB 以內一次傳完；更大的一段一段傳（40 MB 一段），斷線、關掉再開都可以接著傳，最大 4 GB。
 * 傳完留一筆紀錄七天：要把檔案放進課程時，伺服器用它確認「這真的是你傳的」，別人不能亂填檔案位置來拿檔案。
 */
import { extOfName, iso, kindOfFile } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { inChunks, many, marks, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";
import { dropFiles } from "../media/store.ts";
import { adopt, putBlob, tempKey } from "./blobs.ts";

const MB = 1024 * 1024;
export const ONE_SHOT = 90 * MB;
export const PART = 40 * MB;
const MAX = 4096 * MB;
/** 一個人七天內最多傳多少。能編課程的人、寰宇創辦人不限。 */
const WEEK_GB = 100;
/** 傳好的檔案。放進課程、儲存櫃時把 key 和 hash 一起帶回來。 */
export type Uploaded = { key: string; hash: string; name: string; kind: string; mime: string; size: number };
export type UploadState = { id: string; part: number; done: number[]; file?: Uploaded };
type Row = { id: string; member_id: string; name: string; type: string; bytes: number; key: string; upload_id: string; part_bytes: number; hash: string | null; done_at: string | null };

const cleanName = (v: unknown): string => String(v ?? "").replace(/[\u0000-\u001f\\/]+/g, " ").trim().slice(-160) || "檔案";
const answer = (name: string, mime: string, x: { key: string; hash: string; bytes: number }): Uploaded => ({ key: x.key, hash: x.hash, name, size: x.bytes, ...kindOfFile(name, mime) });

/** 傳了沒有放進任何地方的，七天後才會收走，這段時間一樣佔空間、要花錢；所以一般會員有總量上限（uploads 剛好只留七天）。 */
async function mustRoom(c: Ctx, bytes: number): Promise<void> {
  if (c.me.founder || (await c.reach()).any) return;
  const had = (await row<{ n: number }>(c.db, "SELECT COALESCE(SUM(bytes), 0) AS n FROM uploads WHERE member_id = ?", c.me.id))?.n ?? 0;
  if (had + bytes > WEEK_GB * 1024 * MB) return fail(413, "week_full", `最近七天傳的檔案超過 ${WEEK_GB} GB 了，請過幾天再傳`);
}

/** 一次傳完（POST /files/upload?name=…，本文就是檔案）。 */
export async function uploadOne(c: Ctx): Promise<Uploaded> {
  const name = cleanName(c.q("name"));
  const size = Number(c.req.headers.get("content-length") ?? 0) || 0;
  if (size > ONE_SHOT) return fail(413, "too_big", "檔案太大，請分段上傳");
  await mustRoom(c, size);
  const data = await c.req.arrayBuffer();
  if (!data.byteLength) return fail(400, "empty", "沒有收到檔案，請再選一次");
  if (data.byteLength > ONE_SHOT) return fail(413, "too_big", "檔案太大，請分段上傳");
  const { mime } = kindOfFile(name, c.req.headers.get("content-type") ?? "");
  const blob = await putBlob(c, data, mime, c.me.id, extOfName(name));
  await st(c.db, "INSERT INTO uploads (id, member_id, name, type, bytes, key, hash, created_at, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", newId("up"), c.me.id, name, mime, blob.bytes, blob.key, blob.hash, c.now, c.now).run();
  return answer(name, mime, blob);
}
/** 開始分段上傳；同一個人、同一個檔案之前傳到一半的，接著傳。 */
export async function uploadStart(c: Ctx): Promise<UploadState> {
  const b = await c.body<{ name?: unknown; type?: unknown; size?: unknown }>();
  const size = Number(b.size);
  if (!Number.isInteger(size) || size <= 0) return fail(400, "bad_input", "檔案大小不正確，請再選一次");
  if (size > MAX) return fail(413, "too_big", "一個檔案最大 4 GB");
  const name = cleanName(b.name);
  const { mime } = kindOfFile(name, typeof b.type === "string" ? b.type : "");
  const old = await row<Row>(c.db, "SELECT * FROM uploads WHERE member_id = ? AND name = ? AND bytes = ? AND done_at IS NULL ORDER BY created_at DESC LIMIT 1", c.me.id, name, size);
  if (old) return { id: old.id, part: old.part_bytes, done: (await rows<{ part: number }>(c.db, "SELECT part FROM upload_parts WHERE upload_id = ? ORDER BY part", old.id)).map((r) => r.part) };
  await mustRoom(c, size);
  const key = tempKey(extOfName(name));
  const up = await c.env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
  const id = newId("up");
  await st(c.db, "INSERT INTO uploads (id, member_id, name, type, bytes, key, upload_id, part_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", id, c.me.id, name, mime, size, key, up.uploadId, PART, c.now).run();
  return { id, part: PART, done: [] };
}
const mine = async (c: Ctx): Promise<Row> => (await row<Row>(c.db, "SELECT * FROM uploads WHERE id = ? AND member_id = ?", c.params.id!, c.me.id)) ?? fail(404, "not_found", "這次上傳已經過期，請重新選一次檔案");
export async function uploadPart(c: Ctx): Promise<{ ok: true }> {
  const u = await mine(c);
  const [n, total] = [Number(c.params.part), Math.ceil(u.bytes / u.part_bytes)];
  if (u.done_at || !Number.isInteger(n) || n < 1 || n > total) return fail(400, "bad_input", "上傳的順序不正確，請重新選一次檔案");
  const data = await c.bytes(u.part_bytes / MB, "這一段沒有傳完整，請再試一次");
  // 少了、多了當場就請他重傳，不要等全部傳完才發現檔案是壞的。
  if (data.byteLength !== (n < total ? u.part_bytes : u.bytes - (total - 1) * u.part_bytes)) return fail(400, "bad_input", "這一段沒有傳完整，請再試一次");
  const { etag } = await c.env.MEDIA.resumeMultipartUpload(u.key, u.upload_id).uploadPart(n, data);
  await st(c.db, "INSERT OR REPLACE INTO upload_parts (upload_id, part, etag) VALUES (?, ?, ?)", u.id, n, etag).run();
  return { ok: true };
}
/** 全部傳完：合起來、伺服器自己算指紋、收進來。按兩次也只做一次。 */
export async function uploadDone(c: Ctx): Promise<Uploaded> {
  const u = await mine(c);
  if (u.done_at && u.hash) {
    const had = await row<{ key: string; hash: string; bytes: number }>(c.db, "SELECT key, hash, bytes FROM blobs WHERE hash = ?", u.hash);
    if (had) return answer(u.name, u.type, had);
  }
  const parts = await rows<{ part: number; etag: string }>(c.db, "SELECT part, etag FROM upload_parts WHERE upload_id = ? ORDER BY part", u.id);
  const total = Math.ceil(u.bytes / u.part_bytes);
  if (parts.length !== total) return fail(409, "not_done", `還有 ${total - parts.length} 段沒有傳完，請再按一次上傳接著傳`);
  if (!(await c.env.MEDIA.head(u.key))) await c.env.MEDIA.resumeMultipartUpload(u.key, u.upload_id).complete(parts.map((p) => ({ partNumber: p.part, etag: p.etag })));
  const blob = await adopt(c, u.key, u.type, c.me.id);
  if (!blob || blob.bytes !== u.bytes) return fail(500, "error", "檔案沒有傳完整，請重新上傳");
  await write(c.db, [st(c.db, "UPDATE uploads SET done_at = ?, hash = ?, key = ? WHERE id = ?", c.now, blob.hash, blob.key, u.id), st(c.db, "DELETE FROM upload_parts WHERE upload_id = ?", u.id)]);
  return answer(u.name, u.type, blob);
}
export async function uploadStop(c: Ctx): Promise<{ ok: true }> {
  const u = await mine(c);
  if (!u.done_at) {
    await c.env.MEDIA.resumeMultipartUpload(u.key, u.upload_id).abort().catch(() => undefined);
    await write(c.db, [st(c.db, "DELETE FROM upload_parts WHERE upload_id = ?", u.id), st(c.db, "DELETE FROM uploads WHERE id = ?", u.id)]);
  }
  return { ok: true };
}
/** 這些檔案裡，哪些是這個人這七天內自己傳的（指紋 → 檔案）。 */
export async function uploadedBy(b: Base, member: string, hashes: readonly string[]): Promise<Map<string, { key: string; bytes: number; type: string }>> {
  const list = await inChunks([...new Set(hashes)], 90, (part) => rows<{ hash: string; key: string; bytes: number; type: string }>(b.db, `SELECT DISTINCT b.hash, b.key, b.bytes, b.type FROM uploads u JOIN blobs b ON b.hash = u.hash WHERE u.member_id = ? AND u.hash IN (${marks(part.length)})`, member, ...part));
  return new Map(list.map((r) => [r.hash, r]));
}

/** 每天：傳到一半超過三天的取消；傳完七天的紀錄拿掉，沒有放進任何地方的檔案進回收桶。 */
export async function sweepUploads(j: Job): Promise<{ note: string }> {
  let [stopped, unused] = [0, 0];
  while (j.left() > 60_000) {
    const [half, old] = await many<[Row, Row]>(
      j.db,
      st(j.db, "SELECT * FROM uploads WHERE created_at < ? AND done_at IS NULL LIMIT 20", iso(j.ms - 3 * 86_400_000)),
      st(j.db, "SELECT * FROM uploads WHERE created_at < ? AND done_at IS NOT NULL LIMIT 50", iso(j.ms - 7 * 86_400_000)),
    );
    if (!half.length && !old.length) break;
    for (const u of half) await j.env.MEDIA.resumeMultipartUpload(u.key, u.upload_id).abort().catch(() => undefined);
    unused += await dropFiles(j, old.map((u) => u.key), "unused");
    const ids = [...half, ...old].map((u) => u.id);
    await write(j.db, [st(j.db, `DELETE FROM upload_parts WHERE upload_id IN (${marks(ids.length)})`, ...ids)]);
    await run(j.db, `DELETE FROM uploads WHERE id IN (${marks(ids.length)})`, ...ids);
    stopped += half.length;
  }
  return { note: `取消 ${stopped} 個、沒用到 ${unused} 個` };
}
