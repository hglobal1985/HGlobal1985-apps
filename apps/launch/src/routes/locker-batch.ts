/**
 * 行動大學 API 路由：Line儲存櫃的整批操作（杜杜龍 2026-12-18，規則見 docs/rules/line-locker.md「長按縮圖＝多選編輯」）。
 * 畫面上長按縮圖進入多選後，一次處理好幾個檔案：整批改「誰看得到」、整批刪除。
 * （整批搬移沿用 routes/locker.ts 的 POST /locker/items/move；剪下貼上也是用它。）
 *
 * 共同規則：
 * - 只有可以管理這個儲存櫃的人（主人、共同協作者、超級管理員；requireLockerEdit）。
 * - 只動「這個儲存櫃自己的檔案」（SQL 一律帶 owner_sub），送來別人的檔案編號不會被動到。
 * - 一次最多 BATCH_MAX 個（要和畫面 apps/mobile/src/features/locker/locker-select.ts 的 BATCH_MAX 一樣；多的由畫面分批送）。
 */
import type { Handler } from "../api-core.ts";
import { fail, readJson, type Ctx } from "../core/base.ts";
import { cleanLockerRule, LOCKER_LEVELS, type LockerLevel } from "../contract/locker.ts";
import { assertCentralCenters } from "../core/course-fields.ts";
import { isFounder } from "../core/founder.ts";
import { deleteItems, requireLockerEdit } from "../core/locker.ts";

export const BATCH_MAX = 200;

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** 整理送來的檔案編號：只收文字、去重複、最多 BATCH_MAX 個；一個都沒有就當成送錯。 */
function idsOf(raw: unknown): string[] {
  const ids = [...new Set((Array.isArray(raw) ? raw : []).filter((x): x is string => typeof x === "string" && !!x && x.length <= 80))];
  if (!ids.length) fail(400, "invalid_request", "請先選取檔案");
  if (ids.length > BATCH_MAX) fail(400, "too_many", `一次最多處理 ${BATCH_MAX} 個檔案`);
  return ids;
}
/** 「自訂」權限要存的條件（和單一檔案同一套）：不是自訂＝不存；中心名稱必須在中央清單裡。 */
async function ruleFor(ctx: Ctx, level: LockerLevel, raw: unknown): Promise<string | null> {
  if (level !== "custom") return null;
  const rule = cleanLockerRule(raw);
  if (rule.centers?.length) await assertCentralCenters(ctx, rule.centers);
  return JSON.stringify(rule);
}

export const lockerBatchRoutes: [string, RegExp, Handler][] = [
  [
    "POST",
    /^\/locker\/items\/level$/,
    async (ctx) => {
      // 整批改「誰看得到」。
      const b = await readJson<{ owner?: unknown; ids?: unknown; level?: unknown; rule?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      // 寰宇創辦人的儲存櫃固定「寰宇白金以上」（杜杜龍 2026-12-16 永久，不可誤改）：整批也不能改。
      if (await isFounder(ctx.db, row.owner_sub)) fail(403, "level_fixed", "這個儲存櫃的檔案固定「寰宇白金以上」，不能改");
      // 權限送錯就擋下來（不套用預設值：整批改錯影響很多檔案）。
      if (!LOCKER_LEVELS.includes(b.level as LockerLevel)) fail(400, "invalid_request", "請選擇誰看得到");
      const level = b.level as LockerLevel;
      const ids = idsOf(b.ids);
      const rule = await ruleFor(ctx, level, b.rule);
      let changed = 0;
      for (const id of ids) {
        const r = await ctx.db.prepare("UPDATE locker_items SET level = ?, level_rule = ?, level_pending = 0 WHERE id = ? AND owner_sub = ?").bind(level, rule, id, row.owner_sub).run();
        changed += r.meta?.changes ?? 0;
      }
      return { ok: true, changed };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/delete$/,
    async (ctx) => {
      // 整批刪除（畫面要先打字確認）：連檔案本體、縮圖、逐字稿一起刪（deleteItems，和單一檔案刪除同一套）。
      const b = await readJson<{ owner?: unknown; ids?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      const ids = idsOf(b.ids);
      const rows: { id: string; r2_key: string | null; thumb_key: string | null }[] = [];
      for (const id of ids) {
        const it = await ctx.db.prepare("SELECT id, r2_key, thumb_key FROM locker_items WHERE id = ? AND owner_sub = ?").bind(id, row.owner_sub).first<{ id: string; r2_key: string | null; thumb_key: string | null }>();
        if (it) rows.push(it);
      }
      await deleteItems(ctx.env, ctx.db, rows);
      return { ok: true, deleted: rows.length };
    },
  ],
];
