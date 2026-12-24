/**
 * 檔案總管「舊檔盤點」（杜杜龍 2026-12-19 第一階段）：把課程裡已經上傳過的附件、教材檔案收進檔案總管。
 * - **音檔不收**（杜杜龍 2026-12-19：音檔和 Mux／YouTube 影片一樣，只在課程頁、教材清單看得到）：聲音教材、音檔附件都不列入。
 * - 每個檔案算出內容指紋；**內容一樣的只留一份**（第二個起只登記「哪裡在用」，不再佔空間）。
 * - 收進來的檔案預設「只有管理員」看得到（不會因為盤點而讓原本要報名才看得到的檔案外流），品牌照課程／教材的品牌帶入。
 * - **課程改成直接用檔案庫那一份**（杜杜龍 2026-12-21「檔案只存一份，用標記串聯」）：收好之後，課程那一列的 r2_key 改指到檔案庫（blob/…），
 *   並記下 blob_hash；刪課程、教材、附件時交給 releaseBlob 數過「沒有任何地方在用」才刪實體檔案。
 *   - 剛上傳的檔案（第一次盤點）：改指過去之後，原本那一份（file/…）馬上刪掉＝等於搬家，不會多存一份。
 *   - 以前就盤點過、已經存了兩份的舊檔：改指過去，原本那一份**先不刪**，記在 file_legacy，由杜杜龍在「沒人在用的圖與檔案」頁決定要不要刪。
 * - 分批做（每次最多約 20 秒），做過的記在 file_scan，重按只會接著做沒做過的。
 */
import { SERVER_COVER_RE } from "./doc-cover.ts";
import { blobKey, blobRow, addBlob, hashOfObject } from "./file-blobs.ts";
import { createFileItem, forgetFileCounts } from "./files.ts";
import { AUDIO_EXT, FM_FILE_MAX_MB, FM_OWNER, type FileNoCover, type FileScan } from "../contract/files.ts";
import { rawUrl } from "./locker.ts";
import type { D1Database, Env } from "../d1.ts";
import { streamToR2 } from "../material-files.ts";
import { pausedNow } from "./guard.ts";

type Src = { kind: "attachment" | "extra"; ref_id: string; r2_key: string; name: string; mime: string; course_id: string; lesson_id: string; brands: string; course: string };
/** 不是音檔（類型或副檔名）。 */
const notAudio = (t: string) => `NOT (COALESCE(${t}.content_type, '') LIKE 'audio/%' OR ${AUDIO_EXT.map((x) => `lower(${t}.name) LIKE '%.${x}'`).join(" OR ")})`;
const SRC_SQL = `
  SELECT 'attachment' AS kind, a.id AS ref_id, a.r2_key, a.name, a.content_type AS mime, a.course_id, a.lesson_id, COALESCE(NULLIF(l.brand_ids, ''), c.brand_ids, '') AS brands, COALESCE(c.title, '') AS course
    FROM lesson_attachments a LEFT JOIN lessons l ON l.id = a.lesson_id LEFT JOIN courses c ON c.id = a.course_id WHERE a.kind = 'file' AND a.r2_key IS NOT NULL AND ${notAudio('a')}
  UNION ALL
  SELECT 'extra', e.id, e.r2_key, e.name, e.content_type, e.course_id, e.lesson_id, COALESCE(NULLIF(l.brand_ids, ''), c.brand_ids, ''), COALESCE(c.title, '')
    FROM lesson_extras e LEFT JOIN lessons l ON l.id = e.lesson_id LEFT JOIN courses c ON c.id = e.course_id WHERE e.kind = 'file' AND e.r2_key IS NOT NULL AND ${notAudio('e')}`;

/**
 * 還沒有封面的檔案（杜杜龍 2026-12-19「做得到的先做」：補做封面）。封面是在瀏覽器裡做的（讀檔案裡附的預覽圖、PDF 第一頁、影片一格、文字頁），
 * 伺服器只負責列出還沒有封面的檔案與可以分段讀取的網址；做好的封面照舊用 PUT /locker/items/:id/thumb 存。連結不列。
 */
export async function noCoverFiles(env: Env, db: D1Database, limit = 300): Promise<FileNoCover[]> {
  const { results } = await db
    .prepare("SELECT i.id, i.name, i.mime, i.bytes, COALESCE(b.r2_key, i.r2_key) AS key FROM locker_items i LEFT JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.owner_sub = ? AND i.kind != 'link' AND i.thumb_key IS NULL AND b.thumb_key IS NULL ORDER BY i.created_at DESC LIMIT ?")
    .bind(FM_OWNER, limit)
    .all<{ id: string; name: string; mime: string; bytes: number; key: string | null }>();
  const out: FileNoCover[] = [];
  for (const r of results) {
    // 舊版 Office（.doc .xls .ppt .pps）在瀏覽器裡做不出封面，不列（免得每次都算在「還沒補」裡）。
    if (/\.(doc|xls|ppt|pps)$/i.test(r.name)) continue;
    // PowerPoint（.pptx .ppsx）、Word（.docx）、PDF 由雲端瀏覽器在背景自動做（core/doc-cover.ts），不用在瀏覽器補。
    if (SERVER_COVER_RE.test(r.name)) continue;
    const url = await rawUrl(env, r.key, { name: r.name });
    if (url) out.push({ id: r.id, name: r.name, mime: r.mime, bytes: r.bytes, url });
  }
  return out;
}
export async function scanStatus(db: D1Database): Promise<FileScan> {
  const [total, done] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM (${SRC_SQL})`).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS done, COALESCE(SUM(status = 'added'), 0) AS added, COALESCE(SUM(status = 'dup'), 0) AS dups, COALESCE(SUM(CASE WHEN status = 'dup' THEN bytes ELSE 0 END), 0) AS saved, COALESCE(SUM(status NOT IN ('added', 'dup')), 0) AS failed FROM file_scan").first<{ done: number; added: number; dups: number; saved: number; failed: number }>(),
  ]);
  const t = total?.n ?? 0;
  return { total: t, done: Math.min(t, done?.done ?? 0), added: done?.added ?? 0, dups: done?.dups ?? 0, savedBytes: done?.saved ?? 0, left: Math.max(0, t - (done?.done ?? 0)), failed: done?.failed ?? 0 };
}
/** 做一批（最多 budgetMs 毫秒）。retry＝把上次失敗的再試一次。 */
export async function runScan(env: Env, db: D1Database, by: { sub: string; name: string }, o: { budgetMs?: number; retry?: boolean } = {}): Promise<FileScan> {
  const bucket = env.MEDIA;
  if (!bucket) return scanStatus(db);
  if (o.retry) await db.prepare("DELETE FROM file_scan WHERE status NOT IN ('added', 'dup')").run();
  const until = Date.now() + (o.budgetMs ?? 20_000);
  const { results } = await db.prepare(`SELECT s.* FROM (${SRC_SQL}) s LEFT JOIN file_scan f ON f.kind = s.kind AND f.ref_id = s.ref_id WHERE f.ref_id IS NULL LIMIT 40`).all<Src>();
  const brandOk = new Set((await db.prepare("SELECT id FROM brand_logos").all<{ id: string }>()).results.map((r) => r.id));
  for (const f of results) {
    if (Date.now() > until || (await pausedNow())) break;
    const mark = (status: string, hash: string | null, bytes: number, note = "") => db.prepare("INSERT OR REPLACE INTO file_scan (kind, ref_id, status, hash, bytes, note, at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(f.kind, f.ref_id, status, hash, bytes, note.slice(0, 200), new Date().toISOString()).run();
    try {
      const got = await hashOfObject(bucket, f.r2_key);
      if (!got) {
        await mark("missing", null, 0, "找不到原本的檔案");
        continue;
      }
      const mime = f.mime || "application/octet-stream";
      const name = f.name;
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
      await relinkRow(env, db, f.kind, f.ref_id, f.r2_key, got.hash, f.name, got.bytes, false);
    } catch (e) {
      await mark("error", null, 0, e instanceof Error ? e.message : "error");
    }
  }
  if (Date.now() < until) await relinkLegacy(env, db, until);
  forgetFileCounts();
  return scanStatus(db);
}

const TABLE = { attachment: "lesson_attachments", extra: "lesson_extras" } as const;
/**
 * 課程那一列改指到檔案庫那一份。只有在那一列還是指著原本的位置時才改（中間被換過檔案就不動）。
 * keepOld＝原本那一份先留著、記在 file_legacy（以前就存了兩份的舊檔）；否則沒有別的課程資料指著它就馬上刪（剛上傳的＝搬家）。
 */
async function relinkRow(env: Env, db: D1Database, kind: "attachment" | "extra", id: string, oldKey: string, hash: string, name: string, bytes: number, keepOld: boolean): Promise<boolean> {
  if (oldKey.startsWith("blob/")) return false;
  const blob = await blobRow(db, hash);
  if (!blob || blob.r2_key === oldKey) return false;
  const res = await db.prepare(`UPDATE ${TABLE[kind]} SET r2_key = ?, blob_hash = ? WHERE id = ? AND r2_key = ?`).bind(blob.r2_key, hash, id, oldKey).run();
  if (!res.meta?.changes) return false;
  const still = await db.prepare("SELECT 1 AS x FROM lesson_attachments WHERE r2_key = ?1 UNION ALL SELECT 1 FROM lesson_extras WHERE r2_key = ?1 LIMIT 1").bind(oldKey).first();
  if (still) return true;
  if (keepOld) await db.prepare("INSERT OR IGNORE INTO file_legacy (r2_key, hash, bytes, name) VALUES (?, ?, ?, ?)").bind(oldKey, hash, bytes, name.slice(0, 200)).run();
  else if (oldKey.startsWith("file/")) await env.MEDIA?.delete(oldKey).catch(() => undefined);
  return true;
}
/** 以前就盤點過（存了兩份）的課程檔案：改指到檔案庫那一份，原本那一份記在 file_legacy 等杜杜龍決定。每次最多 200 個。 */
export async function relinkLegacy(env: Env, db: D1Database, until = Date.now() + 20_000): Promise<number> {
  const { results } = await db
    .prepare(
      `SELECT s.kind, s.ref_id, s.hash, s.bytes, COALESCE(a.r2_key, e.r2_key) AS r2_key, COALESCE(a.name, e.name, '') AS name FROM file_scan s
         LEFT JOIN lesson_attachments a ON s.kind = 'attachment' AND a.id = s.ref_id LEFT JOIN lesson_extras e ON s.kind = 'extra' AND e.id = s.ref_id
         JOIN file_blobs b ON b.hash = s.hash
       WHERE s.status IN ('added', 'dup') AND COALESCE(a.r2_key, e.r2_key) LIKE 'file/%' LIMIT 200`,
    )
    .all<{ kind: "attachment" | "extra"; ref_id: string; hash: string; bytes: number; r2_key: string; name: string }>();
  let n = 0;
  for (const r of results) {
    if (Date.now() > until || (await pausedNow())) break;
    if (await relinkRow(env, db, r.kind, r.ref_id, r.r2_key, r.hash, r.name, r.bytes, true)) n++;
  }
  return n;
}
