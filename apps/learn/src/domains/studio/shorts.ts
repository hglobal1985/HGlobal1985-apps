/**
 * 哪些教材算「短片」。自動的規則：YouTube 或 Mux 影片、沒有切開始結束、長度在設定的分鐘以內、不是整堂的完整版、
 * 而且同一支影片在別的地方也沒有被切成幾段。人指定過的不自動改。
 */
import type { D1Database, ShortRow, ShortsPage } from "../../shared.ts";
import { belongOf } from "../catalog/where.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, st } from "../../kernel/db.ts";
import { loadSetting } from "../../kernel/setting.ts";

const AUTO = `(l.media_id GLOB 'yt:*' OR l.media_id GLOB 'mux:*') AND COALESCE(l.start_sec, 0) = 0 AND l.end_sec IS NULL AND l.is_full = 0 AND l.minutes BETWEEN 1 AND ?1
  AND NOT EXISTS (SELECT 1 FROM lessons x WHERE x.media_id = l.media_id AND (COALESCE(x.start_sec, 0) > 0 OR x.end_sec IS NOT NULL))`;
/** 重算用到這些影片的教材（不給＝全部）；只改真的不一樣的。 */
export const shortsStmt = (db: D1Database, max: number, media: readonly string[] | null): Stmt =>
  st(db, `UPDATE lessons SET is_short = 1 - is_short WHERE id IN (SELECT l.id FROM lessons l WHERE l.short_manual = 0 ${media ? "AND l.media_id IN (SELECT value FROM json_each(?2))" : ""} AND l.is_short <> (${AUTO}))`, max, ...(media ? [JSON.stringify(media)] : []));

export type ShortPreview = { on: string[]; off: string[]; /** 人指定的和規則不一樣（除非勾「連人指定的也改」，不會動）。 */ manual: string[] };
/** 改規則之前先看會影響哪些教材。 */
export async function previewShorts(db: D1Database, max: number): Promise<ShortPreview> {
  const list = await rows<{ id: string; is_short: number; short_manual: number }>(db, `SELECT l.id, l.is_short, l.short_manual FROM lessons l WHERE l.is_short <> (${AUTO})`, max);
  const auto = list.filter((r) => !r.short_manual);
  return { on: auto.filter((r) => !r.is_short).map((r) => r.id), off: auto.filter((r) => r.is_short).map((r) => r.id), manual: list.filter((r) => r.short_manual).map((r) => r.id) };
}

/** 後台「短片規則」：現在的數字、改了會怎樣、整張卡都算短片或主題的。「短片類」的卡不看長度，不用列在會改的裡面。 */
export async function shortsPage(c: Ctx): Promise<ShortsPage> {
  const { value, ver } = await loadSetting(c, "shorts");
  const [cat, p] = await Promise.all([c.catalog(), previewShorts(c.db, Number(c.q("max")) || value.maxMinutes)]);
  const name = (list: string[]): ShortRow[] =>
    list.flatMap((id) => {
      const l = cat.lessons.get(id);
      return l && l.course.listType !== "shorts" ? [{ id, title: l.title, course: l.course.title, path: `/studio/${l.course.id}?lesson=${encodeURIComponent(id)}` }] : [];
    });
  const [n] = await rows<{ n: number; hand: number }>(c.db, "SELECT COUNT(*) n, COALESCE(SUM(short_manual), 0) hand FROM lessons WHERE is_short = 1");
  return {
    max: value.maxMinutes, ver, now: n!.n, byHand: n!.hand, on: name(p.on), off: name(p.off), manual: name(p.manual),
    kinds: cat.list.flatMap((x) => (x.listType === "shorts" || x.listType === "theme" ? [{ id: x.id, title: x.title, series: belongOf(x), type: x.listType }] : [])),
  };
}
