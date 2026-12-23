/**
 * 短影音分享網址（杜杜龍 2026-12-22，規則見 docs/rules/reels-home.md「分享網址」）。
 * 現行：/reel/課程網址/教材永久編號?at=秒-密碼（reelSharePath；不另外配代碼，秒數放在網址上；密碼見 reel-pass.ts）。
 * 下面的 /reel/代碼 是早上預覽版短暫用過的舊格式：不再產生新的，只保留查詢讓已分享出去的照樣打得開。
 * 代碼＝「哪一堂教材＋從第幾秒開始」：同一堂、同一段永遠同一個代碼（第一次分享時才產生，永久不變）。
 * 字元只用小寫英文＋數字，去掉容易看錯的 0 o 1 l i；3 個字起跳，連續撞號就自動改用 4 個字、5 個字…（不必防猜）。
 */
import type { D1Database } from "../d1.ts";
import { centerKey } from "../central.ts";
import { lessonShareNos } from "./share-nos.ts";

export const REEL_CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
export const REEL_CODE_MIN = 3;
const TRIES_PER_LEN = 6;

export const isReelCode = (s: string): boolean => new RegExp(`^[${REEL_CODE_CHARS}]{${REEL_CODE_MIN},12}$`).test(s);

function randomCode(len: number, rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < len; i++) s += REEL_CODE_CHARS[Math.floor(rand() * REEL_CODE_CHARS.length)];
  return s;
}

/** 取得（沒有就產生）這一堂＋這個開始秒數的代碼。 */
export async function reelCodeFor(db: D1Database, lessonId: string, start: number, rand?: () => number): Promise<string> {
  const sec = Math.max(0, Math.floor(start));
  const find = () => db.prepare("SELECT code FROM reel_codes WHERE lesson_id = ? AND start = ?").bind(lessonId, sec).first<{ code: string }>();
  const old = await find();
  if (old) return old.code;
  for (let len = REEL_CODE_MIN; len <= 12; len++) {
    for (let i = 0; i < TRIES_PER_LEN; i++) {
      const code = randomCode(len, rand);
      const r = await db.prepare("INSERT OR IGNORE INTO reel_codes (code, lesson_id, start) VALUES (?, ?, ?)").bind(code, lessonId, sec).run();
      if (r.meta?.changes) return code;
      const again = await find(); // 同時有人替同一段產生了代碼
      if (again) return again.code;
    }
  }
  throw new Error("reel_code_exhausted");
}

/** 代碼 → 教材與開始秒數；找不到回 null。 */
export async function reelByCode(db: D1Database, code: string): Promise<{ id: string; at: number } | null> {
  if (!isReelCode(code)) return null;
  const r = await db.prepare("SELECT lesson_id AS id, start AS at FROM reel_codes WHERE code = ?").bind(code).first<{ id: string; at: number }>();
  return r ?? null;
}

/** 只有首頁短影音會出現的教材才能分享（已上架、不是私密連結、YouTube／Mux 影片；和試看同一個範圍）。 */
const REEL_OK = "c.status = 'published' AND c.view_scope NOT LIKE 'link_%' AND l.media_type IN ('youtube', 'mux')";

/**
 * 教材 → 短影音分享路徑（不含秒數）：/reel/課程網址/教材永久編號。
 * 課程網址和課程頁一樣（courses.ts pagePathOf）：有主辦中心＝中心縮寫/編號；否則系列有短網址＝系列縮寫/素材名稱；都沒有＝course/課程流水號。
 * 教材編號＝課程頁分享用的永久編號（lesson_share_nos）；這門課從沒配過號時改用 ?lesson=教材id（打開課程頁會配號，之後就是數字）。
 */
export async function reelSharePath(db: D1Database, lessonId: string): Promise<string | null> {
  type R = { course_id: string; url_name: string | null; host_center_key: string | null; mat_url: string | null; series: string | null; course_no: number | null };
  const r = await db
    .prepare(`SELECT l.course_id, c.url_name, c.host_center_key, c.mat_url, c.series, c.course_no FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ? AND l.kind <> 'section' AND ${REEL_OK}`)
    .bind(lessonId)
    .first<R>();
  if (!r) return null;
  const [center, series] = await Promise.all([
    r.url_name && r.host_center_key ? db.prepare("SELECT slug, value FROM short_links WHERE kind = 'center'").all<{ slug: string; value: string }>().then((x) => x.results.find((y) => centerKey(y.value) === r.host_center_key)?.slug ?? null) : null,
    r.mat_url && r.series ? db.prepare("SELECT slug FROM short_links WHERE kind = 'series' AND value = ?").bind(r.series).first<{ slug: string }>().then((x) => x?.slug ?? null) : null,
  ]);
  const course = center ? `${center}/${r.url_name}` : series ? `${series}/${r.mat_url}` : `course/${r.course_no ?? r.course_id}`;
  const any = await db.prepare("SELECT 1 AS x FROM lesson_share_nos WHERE course_id = ? LIMIT 1").bind(r.course_id).first();
  if (!any) return `/reel/${course}?lesson=${encodeURIComponent(lessonId)}`;
  // 這門課已經配過號、只是這個教材是後來新增的：照課程頁的規則接在最大號後面。
  const no = (await lessonShareNos(db, r.course_id, [lessonId], new Map())).get(lessonId);
  return no ? `/reel/${course}/${no}` : `/reel/${course}?lesson=${encodeURIComponent(lessonId)}`;
}

/** 課程＋教材永久編號 → 教材（只認短影音範圍內的）；找不到回 null。 */
export async function reelByNo(db: D1Database, courseId: string, no: number): Promise<string | null> {
  const r = await db
    .prepare(`SELECT l.id FROM lesson_share_nos n JOIN lessons l ON l.id = n.lesson_id JOIN courses c ON c.id = l.course_id WHERE n.course_id = ? AND n.no = ? AND l.course_id = ? AND ${REEL_OK}`)
    .bind(courseId, no, courseId)
    .first<{ id: string }>();
  return r?.id ?? null;
}
