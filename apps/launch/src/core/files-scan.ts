/**
 * 檔案總管「舊檔盤點」（杜杜龍 2026-12-19 第一階段）：把課程裡已經上傳過的附件、教材檔案、聲音教材收進檔案總管。
 * - 每個檔案算出內容指紋；**內容一樣的只留一份**（第二個起只登記「哪裡在用」，不再佔空間）。
 * - 收進來的檔案預設「只有管理員」看得到（不會因為盤點而讓原本要報名才看得到的檔案外流），品牌照課程／教材的品牌帶入。
 * - **不動課程本身**：課程還是讀原本的檔案，原本的檔案不刪（之後「課程改成引用檔案總管」那一批才會合併）。
 * - 分批做（每次最多約 20 秒），做過的記在 file_scan，重按只會接著做沒做過的。
 */
import { blobKey, blobRow, addBlob, hashOfObject } from "./file-blobs.ts";
import { createFileItem, forgetFileCounts } from "./files.ts";
import { FM_FILE_MAX_MB, FM_OWNER, type FileScan } from "../contract/files.ts";
import type { D1Database, Env } from "../d1.ts";
import { streamToR2 } from "../material-files.ts";

type Src = { kind: "attachment" | "extra" | "lesson"; ref_id: string; r2_key: string; name: string; mime: string; course_id: string; lesson_id: string; brands: string; course: string };
const SRC_SQL = `
  SELECT 'attachment' AS kind, a.id AS ref_id, a.r2_key, a.name, a.content_type AS mime, a.course_id, a.lesson_id, COALESCE(NULLIF(l.brand_ids, ''), c.brand_ids, '') AS brands, COALESCE(c.title, '') AS course
    FROM lesson_attachments a LEFT JOIN lessons l ON l.id = a.lesson_id LEFT JOIN courses c ON c.id = a.course_id WHERE a.kind = 'file' AND a.r2_key IS NOT NULL
  UNION ALL
  SELECT 'extra', e.id, e.r2_key, e.name, e.content_type, e.course_id, e.lesson_id, COALESCE(NULLIF(l.brand_ids, ''), c.brand_ids, ''), COALESCE(c.title, '')
    FROM lesson_extras e LEFT JOIN lessons l ON l.id = e.lesson_id LEFT JOIN courses c ON c.id = e.course_id WHERE e.kind = 'file' AND e.r2_key IS NOT NULL
  UNION ALL
  SELECT 'lesson', l.id, l.media_ref, l.title, 'audio/mpeg', l.course_id, l.id, COALESCE(NULLIF(l.brand_ids, ''), c.brand_ids, ''), COALESCE(c.title, '')
    FROM lessons l LEFT JOIN courses c ON c.id = l.course_id WHERE l.media_type = 'audio' AND l.media_ref IS NOT NULL AND l.media_ref != '' AND l.media_ref NOT LIKE 'http%'`;

export async function scanStatus(db: D1Database): Promise<FileScan> {
  const [total, done] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM (${SRC_SQL})`).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS done, COALESCE(SUM(status = 'added'), 0) AS added, COALESCE(SUM(status = 'dup'), 0) AS dups, COALESCE(SUM(CASE WHEN status = 'dup' THEN bytes ELSE 0 END), 0) AS saved, COALESCE(SUM(status NOT IN ('added', 'dup')), 0) AS failed FROM file_scan").first<{ done: number; added: number; dups: number; saved: number; failed: number }>(),
  ]);
  const t = total?.n ?? 0;
  return { total: t, done: Math.min(t, done?.done ?? 0), added: done?.added ?? 0, dups: done?.dups ?? 0, savedBytes: done?.saved ?? 0, left: Math.max(0, t - (done?.done ?? 0)), failed: done?.failed ?? 0 };
}
const audioMime = (name: string, key: string) => (/\.m4a$/i.test(name + key) ? "audio/mp4" : /\.wav$/i.test(name + key) ? "audio/wav" : "audio/mpeg");
/** 做一批（最多 budgetMs 毫秒）。retry＝把上次失敗的再試一次。 */
export async function runScan(env: Env, db: D1Database, by: { sub: string; name: string }, o: { budgetMs?: number; retry?: boolean } = {}): Promise<FileScan> {
  const bucket = env.MEDIA;
  if (!bucket) return scanStatus(db);
  if (o.retry) await db.prepare("DELETE FROM file_scan WHERE status NOT IN ('added', 'dup')").run();
  const until = Date.now() + (o.budgetMs ?? 20_000);
  const { results } = await db.prepare(`SELECT s.* FROM (${SRC_SQL}) s LEFT JOIN file_scan f ON f.kind = s.kind AND f.ref_id = s.ref_id WHERE f.ref_id IS NULL LIMIT 40`).all<Src>();
  const brandOk = new Set((await db.prepare("SELECT id FROM brand_logos").all<{ id: string }>()).results.map((r) => r.id));
  for (const f of results) {
    if (Date.now() > until) break;
    const mark = (status: string, hash: string | null, bytes: number, note = "") => db.prepare("INSERT OR REPLACE INTO file_scan (kind, ref_id, status, hash, bytes, note, at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(f.kind, f.ref_id, status, hash, bytes, note.slice(0, 200), new Date().toISOString()).run();
    try {
      const got = await hashOfObject(bucket, f.r2_key);
      if (!got) {
        await mark("missing", null, 0, "找不到原本的檔案");
        continue;
      }
      const mime = f.kind === "lesson" ? audioMime(f.name, f.r2_key) : f.mime || "application/octet-stream";
      const name = f.kind === "lesson" && !/\.[A-Za-z0-9]{2,5}$/.test(f.name) ? `${f.name}${/\.[A-Za-z0-9]{2,5}$/.exec(f.r2_key)?.[0] ?? ".mp3"}` : f.name;
      let itemId = (await db.prepare("SELECT id FROM locker_items WHERE owner_sub = ? AND blob_hash = ? LIMIT 1").bind(FM_OWNER, got.hash).first<{ id: string }>())?.id ?? null;
      const dup = !!itemId;
      if (!itemId) {
        if (!(await blobRow(db, got.hash))) {
          const src = await bucket.get(f.r2_key);
          if (!src) {
            await mark("missing", null, 0, "找不到原本的檔案");
            continue;
          }
          await streamToR2(bucket, blobKey(got.hash), src.body as ReadableStream<Uint8Array>, mime, FM_FILE_MAX_MB * 1024 * 1024);
          await addBlob(db, { hash: got.hash, r2Key: blobKey(got.hash), bytes: got.bytes, mime, by: by.sub });
        }
        const blob = await blobRow(db, got.hash);
        itemId = blob ? await createFileItem(db, { blob, name, mime, by, brands: f.brands.split(",").map((x) => x.trim()).filter((x) => brandOk.has(x)), level: "private", rule: null, aud: "admin", source: f.course ? `課程：${f.course.replace(/\n/g, "")}` : "課程", told: true }) : null;
        if (!itemId) {
          await mark("error", got.hash, got.bytes, "存檔沒有成功");
          continue;
        }
      }
      await db.prepare("INSERT OR IGNORE INTO file_uses (item_id, kind, ref_id, course_id, lesson_id) VALUES (?, ?, ?, ?, ?)").bind(itemId, f.kind, f.ref_id, f.course_id, f.lesson_id).run();
      await mark(dup ? "dup" : "added", got.hash, got.bytes);
    } catch (e) {
      await mark("error", null, 0, e instanceof Error ? e.message : "error");
    }
  }
  forgetFileCounts();
  return scanStatus(db);
}
