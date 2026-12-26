/** 常用的後台頁。用了幾次是跟著「打開哪一頁」一起記的（domains/stats/track.ts）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { canPage, type OftenPages, oftenOrder } from "../../shared.ts";

const SHOW = 8;
/** GET /admin/often */
export async function oftenPages(c: Ctx): Promise<OftenPages> {
  const list = await rows<{ code: string; n: number; last_at: string }>(c.db, "SELECT code, n, last_at FROM page_uses WHERE member_id = ?", c.me.id);
  return { codes: oftenOrder(list.filter((x) => x.code !== "today" && canPage(c.me, x.code)), c.ms).slice(0, SHOW) };
}
