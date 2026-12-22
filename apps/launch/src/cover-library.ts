/**
 * 封面庫（杜杜龍 2026-11-19）：在上傳／編輯封面的介面，超級管理員可以從「未使用的封面檔」與「正在使用中的系列卡、課程卡、清單卡封面」挑一張來用；
 * 未使用的封面檔可以直接永久刪除（真的刪掉雲端儲存 R2 上的檔案）。
 * 這個檔案只負責「哪些檔案在用、哪些沒在用」的判斷與列表；畫面共用元件是 features/admin/cover-library.web.tsx。
 */
import type { D1Database, R2Bucket } from "./d1.ts";

/** 封面類圖片放在這幾個資料夾（brand／file／bg／system 等不是封面，不列入也不會被刪）。 */
// album／schedule：相簿照片與中心課表（杜杜龍 2026-12-20 相簿改唯讀後，「沒人在用的圖」一起列；資料庫 cover_media、center_schedules 有引用的都算使用中）。
export const COVER_PREFIXES = ["edm/", "cover/", "series/", "center/", "lesson/", "album/", "schedule/"] as const;
const KEY_RE = /^(edm|cover|series|center|lesson|album|schedule)\/[\w-]+\/[\w.-]+\.(jpg|jpeg|png|webp|avif)$/i;
export const isCoverKey = (key: string) => KEY_RE.test(key);

/** 這個檔案屬於哪一種封面（畫面上標示用）。 */
export function coverKindLabel(key: string): string {
  const head = key.split("/")[0];
  const base = key.split("/").pop() ?? "";
  if (head === "edm") return "課程／清單 EDM";
  if (head === "cover") return "課程／清單封面";
  if (head === "series") return base.startsWith("cover-") ? "系列封面" : "系列 EDM";
  if (head === "center") return base.startsWith("cover-") ? "中心封面" : "中心首頁圖";
  if (head === "album") return "相簿照片";
  if (head === "schedule") return "中心課表";
  return "章節／區塊封面";
}

/**
 * 全站「存圖片位置」的欄位總表（唯一一份；杜杜龍 2026-12-20 檔案儲存統一）：
 * 「哪些圖在用」「同內容只存一份時要改哪些地方」「刪圖前的安全檢查」都讀這張表。新增任何存封面／照片位置的欄位，一定要加進來。
 */
export const IMAGE_REFS: readonly { table: string; cols: readonly string[] }[] = [
  { table: "courses", cols: ["edm_key", "cover_key"] },
  { table: "series_art", cols: ["edm_key", "cover_key"] },
  { table: "center_art", cols: ["edm_key", "cover_key"] },
  { table: "lessons", cols: ["cover_key", "poster_key", "photo_key", "frame_key"] }, // frame_key＝影片固定縮圖（lesson-frames.ts，杜杜龍 2026-12-10）
  { table: "brand_logos", cols: ["logo_key", "bg_key"] },
  { table: "file_cats", cols: ["logo_key", "bg_key"] }, // 檔案下載的分類圖片（杜杜龍 2026-12-20）
  { table: "sharer_photos", cols: ["photo_key", "cover_key"] }, // 分享者的正式人物照（2026-12-07）
  { table: "cover_media", cols: ["r2_key", "poster_key"] }, // 相簿照片、中心 EDM／封面照片、區塊相簿（2026-12-20：之前漏算，中心照片會被誤列為沒在用）
  { table: "center_schedules", cols: ["image_key"] }, // 中心課表
  { table: "reel_frames", cols: ["image_key"] }, // 短影音分享的預覽圖（core/reel-frames.ts，2026-12-22）
];

/** 資料庫裡所有還在引用的圖片檔（任何一個地方在用就算使用中）。 */
export async function usedImageKeys(db: D1Database): Promise<Set<string>> {
  const rows = await db.batch(IMAGE_REFS.map((r) => db.prepare(`SELECT ${r.cols.map((c, i) => `${c} AS c${i}`).join(", ")} FROM ${r.table}`)));
  const used = new Set<string>();
  for (const r of rows) for (const x of r.results as Record<string, string | null>[]) for (const k of Object.values(x)) if (k) used.add(k);
  return used;
}
/** 單一檔案有幾個地方在用（只查這一個，比整份清單快）。 */
export async function imageRefCount(db: D1Database, key: string): Promise<number> {
  const sql = IMAGE_REFS.map((r) => `(SELECT COUNT(*) FROM ${r.table} WHERE ${r.cols.map((c) => `${c} = ?1`).join(" OR ")})`).join(" + ");
  return (await db.prepare(`SELECT ${sql} AS n`).bind(key).first<{ n: number }>())?.n ?? 0;
}

/** 單一檔案現在有沒有在用（刪除前的最後確認）。 */
export async function isKeyInUse(db: D1Database, key: string): Promise<boolean> {
  return (await imageRefCount(db, key)) > 0;
}

export type UnusedCover = { key: string; label: string; size: number; uploadedAt: string | null };

/** 列出雲端儲存裡「封面資料夾中、資料庫沒有任何地方在用」的圖片，新上傳的在前，最多 300 張。 */
export async function listUnusedCovers(db: D1Database, bucket: R2Bucket): Promise<{ items: UnusedCover[]; total: number }> {
  const used = await usedImageKeys(db);
  const out: UnusedCover[] = [];
  for (const prefix of COVER_PREFIXES) {
    let cursor: string | undefined;
    for (let i = 0; i < 100; i++) {
      const page = await bucket.list({ prefix, cursor, limit: 1000 });
      for (const o of page.objects) {
        if (!o.key.startsWith(prefix) || !isCoverKey(o.key) || used.has(o.key)) continue;
        out.push({ key: o.key, label: coverKindLabel(o.key), size: o.size, uploadedAt: o.uploaded ? new Date(o.uploaded).toISOString() : null });
      }
      if (!page.truncated) break;
      cursor = page.cursor;
    }
  }
  out.sort((a, b) => (b.uploadedAt ?? "").localeCompare(a.uploadedAt ?? ""));
  return { items: out.slice(0, 300), total: out.length };
}

export type InUseCard = { kind: "series" | "course" | "list" | "person"; id: string; title: string; edmKey: string | null; coverKey: string | null; version: number };

/** 正在使用封面的系列卡、課程卡、清單卡（三種分開，畫面分區顯示）。 */
export async function listInUseCards(db: D1Database): Promise<InUseCard[]> {
  const [series, courses, people, official] = await db.batch([
    db.prepare("SELECT a.series AS id, COALESCE(NULLIF(s.title, ''), a.series) AS title, a.edm_key, a.cover_key, a.art_version AS v FROM series_art a LEFT JOIN series_settings s ON s.series = a.series WHERE a.edm_key IS NOT NULL OR a.cover_key IS NOT NULL ORDER BY a.series"),
    db.prepare("SELECT id, title, is_list, edm_key, cover_key, art_version AS v FROM courses WHERE (edm_key IS NOT NULL OR cover_key IS NOT NULL) AND status <> 'archived' ORDER BY title"),
    // 人物封面：音檔教材專屬封面（杜杜龍 2026-12-04）
    // 人物封面照的 edmKey 放原始照片（保留原始尺寸）：挑選時用原圖重新裁切，畫質不會越存越差。
    db.prepare("SELECT l.id AS id, l.title AS title, l.sharer AS sharer, l.cover_key, l.photo_key, l.art_version AS v FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.media_type = 'audio' AND l.cover_key IS NOT NULL AND c.status <> 'archived' ORDER BY l.sharer, l.title LIMIT 300"),
    // 「分享者與會員綁定」設定的正式人物照（杜杜龍 2026-12-07）：和音檔封面一起列在「人物封面照」。
    db.prepare("SELECT id, sharer_name AS sharer, cover_key, photo_key, art_version AS v FROM sharer_photos WHERE cover_key IS NOT NULL ORDER BY sharer_name, updated_at"), // 一人可以多張（2026-12-07）
  ]);
  const cards: InUseCard[] = [];
  for (const r of official!.results as { id: string; sharer: string; cover_key: string; photo_key: string | null; v: number }[]) cards.push({ kind: "person", id: `sharer:${r.id}`, title: `${r.sharer}｜人物封面照`, edmKey: r.photo_key, coverKey: r.cover_key, version: r.v });
  for (const r of people!.results as { id: string; title: string; sharer: string; cover_key: string | null; photo_key: string | null; v: number | null }[]) cards.push({ kind: "person", id: r.id, title: r.sharer ? `${r.sharer}｜${r.title}` : r.title, edmKey: r.photo_key, coverKey: r.cover_key, version: r.v ?? 0 });
  for (const r of series!.results as { id: string; title: string; edm_key: string | null; cover_key: string | null; v: number | null }[]) cards.push({ kind: "series", id: r.id, title: r.title, edmKey: r.edm_key, coverKey: r.cover_key, version: r.v ?? 1 });
  for (const r of courses!.results as { id: string; title: string; is_list: number; edm_key: string | null; cover_key: string | null; v: number | null }[]) cards.push({ kind: r.is_list === 1 ? "list" : "course", id: r.id, title: r.title, edmKey: r.edm_key, coverKey: r.cover_key, version: r.v ?? 1 });
  return cards;
}
