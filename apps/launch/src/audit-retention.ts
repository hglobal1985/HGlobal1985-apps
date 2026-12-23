/**
 * 稽核紀錄保存期限（杜杜龍 2026-11-27）：一般操作紀錄保存 3 個月，到期自動刪除。
 * 永久保留：付費相關（報名紀錄、繳費、取消、匯出、看本名等 order.*）與站內留言（comment.*）。
 * 排程每 10 分鐘跑一次，每次最多刪 2000 筆，量大時會分幾次刪完。
 */
import type { D1Database } from "./d1.ts";

export const AUDIT_RETENTION_DAYS = 90;

export async function pruneAuditLog(db: D1Database, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - AUDIT_RETENTION_DAYS * 86400_000).toISOString();
  const r = await db
    .prepare(
      `DELETE FROM audit_log WHERE id IN (
         SELECT id FROM audit_log
         WHERE created_at < ? AND target_type NOT IN ('order', 'comment') AND action NOT LIKE 'order.%' AND action NOT LIKE 'comment.%'
         LIMIT 2000)`,
    )
    .bind(cutoff)
    .run();
  return r.meta?.changes ?? 0;
}

/**
 * 站內通知保存期限（杜杜龍 2026-12-06 通知重新規劃）：通知只是「看看就好的消息」，一律 90 天後自動刪除；
 * 報名的完整經過另外保存在報名紀錄（order_events），不靠通知。「有新待辦」推播用的通知（type = task）7 天後刪除。
 */
export const NOTICE_DAYS = 90;
export const NOTICE_TASK_DAYS = 7;
export async function pruneNotifications(db: D1Database, now = new Date()): Promise<number> {
  const cut = new Date(now.getTime() - NOTICE_DAYS * 86400_000).toISOString();
  const taskCut = new Date(now.getTime() - NOTICE_TASK_DAYS * 86400_000).toISOString();
  const r = await db
    .prepare("DELETE FROM notifications WHERE id IN (SELECT id FROM notifications WHERE created_at < ? OR (type = 'task' AND created_at < ?) LIMIT 2000)")
    .bind(cut, taskCut)
    .run();
  // 每日排程佔位（每日待辦摘要，杜杜龍 2026-12-06 第 3 階段）只留 30 天。
  await db.prepare("DELETE FROM daily_jobs WHERE day < ?").bind(new Date(now.getTime() - 30 * 86400_000).toISOString().slice(0, 10)).run();
  // 手機通知送達紀錄 14 天、寄信紀錄 60 天（2026-12-23）。
  const days = (n: number) => new Date(now.getTime() - n * 86400_000).toISOString();
  await db.prepare("DELETE FROM push_log WHERE id IN (SELECT id FROM push_log WHERE at < ? LIMIT 5000)").bind(days(14)).run();
  await db.prepare("DELETE FROM mail_log WHERE id IN (SELECT id FROM mail_log WHERE at < ? LIMIT 5000)").bind(days(60)).run();
  return r.meta?.changes ?? 0;
}
