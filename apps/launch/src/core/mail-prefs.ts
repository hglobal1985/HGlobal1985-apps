/**
 * 信件偏好（杜杜龍 2026-12-23）：要不要收每月學習報告、信裡的「按這裡取消」與「從信裡點回 App」。規則見 docs/rules/notices.md「每月學習報告」。
 * 每人一組亂數放在信裡的連結，不含會員編號；拿到連結的人只能開關這一封信，做不了別的事。
 */
import type { D1Database } from "../d1.ts";

const TOKEN = /^[a-f0-9]{32}$/;
/** 每人一組亂數（信裡的退訂與回到 App 連結用）；沒有就產生。 */
export async function mailTokens(db: D1Database, subs: string[]): Promise<Map<string, string>> {
  const at = new Date().toISOString();
  await db.batch(subs.map((s) => db.prepare("INSERT OR IGNORE INTO mail_prefs (member_sub, monthly, token, updated_at) VALUES (?, 1, ?, ?)").bind(s, crypto.randomUUID().replace(/-/g, ""), at)));
  const { results } = await db.prepare(`SELECT member_sub AS s, token AS t FROM mail_prefs WHERE member_sub IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(subs)).all<{ s: string; t: string }>();
  return new Map(results.map((r) => [r.s, r.t]));
}
export async function monthlyOn(db: D1Database, sub: string): Promise<boolean> {
  return ((await db.prepare("SELECT monthly FROM mail_prefs WHERE member_sub = ?").bind(sub).first<{ monthly: number }>())?.monthly ?? 1) === 1;
}
export async function setMonthly(db: D1Database, sub: string, on: boolean): Promise<void> {
  await db
    .prepare("INSERT INTO mail_prefs (member_sub, monthly, token, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(member_sub) DO UPDATE SET monthly = excluded.monthly, updated_at = excluded.updated_at")
    .bind(sub, on ? 1 : 0, crypto.randomUUID().replace(/-/g, ""), new Date().toISOString())
    .run();
}
/** 信裡的退訂連結（不用登入）：回傳有沒有找到這個人。 */
export async function setMonthlyByToken(db: D1Database, token: string, on: boolean): Promise<boolean> {
  if (!TOKEN.test(token)) return false;
  const r = await db.prepare("UPDATE mail_prefs SET monthly = ?, updated_at = ? WHERE token = ?").bind(on ? 1 : 0, new Date().toISOString(), token).run();
  return (r.meta?.changes ?? 0) > 0;
}
export const tokenKnown = async (db: D1Database, token: string): Promise<{ monthly: boolean } | null> => {
  const r = TOKEN.test(token) ? await db.prepare("SELECT monthly FROM mail_prefs WHERE token = ?").bind(token).first<{ monthly: number }>() : null;
  return r ? { monthly: r.monthly === 1 } : null;
};
/** 從信裡點回來：記下第一次的時間；只能轉到本站自己的網址。 */
export async function mailGo(db: D1Database, token: string, month: string, to: string): Promise<string> {
  if (TOKEN.test(token) && /^\d{4}-\d{2}$/.test(month))
    await db.prepare("UPDATE monthly_reports SET back_at = COALESCE(back_at, ?) WHERE month = ? AND member_sub = (SELECT member_sub FROM mail_prefs WHERE token = ?)").bind(new Date().toISOString(), month, token).run().catch(() => undefined);
  return /^\/(?![/\\])[^\s\\]*$/.test(to) ? to : "/";
}
