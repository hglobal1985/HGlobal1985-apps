import { notifyMerged } from "./core/base.ts";
import type { Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";

/**
 * 未繳費提醒（杜杜龍 2026-12-06 通知重新規劃第 6 題）：
 * - 頻率全站統一，由超級管理員在「APP 數值設定」調整（payRemindDays：每幾天一次，0＝不提醒；payRemindMax：每筆最多幾次，0＝不限）。
 * - 對象：還在審核中的付費報名，而且「還沒回報繳費」或「被要求補件」；學員回報繳費後就不再提醒（窗口核對中）。
 * - 課程的活動日期過了就不再提醒；不自動取消報名。
 * - 只在台灣時間 10:00～21:00 之間發；每筆報名的提醒通知只留一則（group_key＝pay:報名編號），每次提醒更新它、重新標為未讀，並重新推播與寄信（2026-12-06 第 3 階段修正：以前只有第一次會推播）。
 * 回傳這次發了幾則。
 */
export async function payReminders(env: Env, now = Date.now()): Promise<number> {
  const hour = new Date(now + 8 * 3600 * 1000).getUTCHours();
  if (hour < 10 || hour >= 21) return 0;
  const { payRemindDays: days, payRemindMax: max } = (await loadConfig(env.DB)).app;
  if (!days) return 0;
  const db = env.DB;
  const today = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
  // 排程每 10 分鐘跑一次、時間略有誤差：提早 4 小時算到期，「每天」就會固定在每天上午附近提醒。
  const due = new Date(now - (days * 24 - 4) * 3600 * 1000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT o.id, o.member_sub, o.total_twd, o.deferred, o.reject_reason, o.remind_at, o.created_at,
              (SELECT i.title_snapshot FROM order_items i WHERE i.order_id = o.id LIMIT 1) AS title
         FROM orders o
        WHERE o.status = 'pending' AND o.total_twd > 0
          AND COALESCE(o.remind_at, o.created_at) <= ?1
          AND (?2 = 0 OR o.remind_count < ?2)
          AND (o.deferred = 1 OR NOT EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id))
          AND NOT EXISTS (SELECT 1 FROM order_items i JOIN courses c ON c.id = i.course_id WHERE i.order_id = o.id AND COALESCE(c.event_end, c.event_start) IS NOT NULL AND substr(COALESCE(c.event_end, c.event_start), 1, 10) < ?3)
        ORDER BY COALESCE(o.remind_at, o.created_at)
        LIMIT 200`,
    )
    .bind(due, max, today)
    .all<{ id: string; member_sub: string; total_twd: number; deferred: number; reject_reason: string | null; remind_at: string | null; created_at: string; title: string | null }>();
  let n = 0;
  const stamp = new Date(now).toISOString();
  for (const o of results) {
    // 先佔位（同時有兩個排程在跑也只發一次）。
    const claim = await db.prepare("UPDATE orders SET remind_at = ?, remind_count = remind_count + 1 WHERE id = ? AND COALESCE(remind_at, created_at) <= ?").bind(stamp, o.id, due).run();
    if (claim.meta?.changes === 0) continue;
    const title = o.title ?? "課程";
    const notice =
      o.deferred === 1
        ? { t: "提醒：你的報名需要補件", b: `「${title}」${o.reject_reason ? `窗口說明：${o.reject_reason}。` : ""}請到報名紀錄查看，補好後窗口就會繼續處理。` }
        : { t: "提醒：還沒完成繳費", b: `「${title}」應繳 NT$${o.total_twd.toLocaleString("en-US")}。已經繳費了嗎？到報名紀錄按「回報繳費」，窗口核對後就會開通，也不會再收到這個提醒。` };
    await db.batch(notifyMerged(db, o.member_sub, "pay_remind", `pay:${o.id}`, 60 * 24 * 365, notice.t, notice.b, `/orders/${o.id}`, false, true));
    n++;
  }
  return n;
}
