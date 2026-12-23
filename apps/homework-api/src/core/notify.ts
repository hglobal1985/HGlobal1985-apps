/** 繳作業 API 共用核心：通知、Email、推播與期限判斷（2026-12-04 從 core.ts 拆出）。 */
import { lookupContactEmails } from "../central.ts";
import type { D1Database, Env } from "../env.ts";
import { sendPush, vapidPublicKey } from "../../../../packages/server-shared/src/web-push.ts";
import { flushNoticePushes } from "../../../../packages/server-shared/src/notice-push.ts";
import { background, type Background } from "../../../../packages/server-shared/src/request-scope.ts";
import { type Row, rid } from "./base.ts";

export async function notifyTeachers(db: D1Database, activityId: string, title: string, body: string, link: string): Promise<void> {
  const ids = (await db.prepare("SELECT member_id FROM members WHERE activity_id = ? AND role IN ('teacher', 'manager') AND status = 'active'").bind(activityId).all<Row>()).results.map((r) => String(r.member_id));
  if (ids.length) await notify(db, ids, title, body, link);
}
export async function notify(db: D1Database, memberIds: string[], title: string, body: string, link: string, opts: { email?: boolean } = {}): Promise<void> {
  const ids = [...new Set(memberIds)].filter(Boolean);
  if (!ids.length) return;
  await db.batch(ids.map((m) => db.prepare("INSERT INTO notices (id, member_id, title, body, link, email) VALUES (?, ?, ?, ?, ?, ?)").bind(rid(), m, title.slice(0, 80), body.slice(0, 300), link, opts.email ? 1 : 0)));
  pushSoon();
}

export const SITE = "https://homework.hglobal1985.com";
export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
/**
 * 寄出標記要寄 Email 的站內通知（目前只有作業檔案備份與刪除提醒；杜杜龍 2026-11-27）。
 * 信箱寄信當下才向中央查（聯絡查詢，用完即丟）；沒有寄信綁定或中央服務金鑰就不寄，站內通知與推播照常。先標記再寄：寧可漏寄也不重複寄。
 */
export async function flushEmails(env: Env): Promise<number> {
  if (!env.EMAIL || !env.EMAIL_FROM || !env.CENTRAL_SERVICE_SECRET) return 0;
  const db = env.DB;
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const rows = (await db.prepare("SELECT id, member_id, title, body, link FROM notices WHERE email = 1 AND emailed = 0 AND created_at >= ? ORDER BY created_at LIMIT 100").bind(since).all<Row>()).results;
  if (!rows.length) return 0;
  await db.batch(rows.map((n) => db.prepare("UPDATE notices SET emailed = 1 WHERE id = ?").bind(n.id)));
  const unknown = new Set<string>();
  const to = await lookupContactEmails(env.CENTRAL_SERVICE_SECRET, rows.map((n) => String(n.member_id)), "course_notice", (subs) => subs.forEach((s) => unknown.add(s)));
  // 會員中心這次沒有回答（不是「沒有信箱」）：信還沒寄，改回未寄，下一次排程再查（2026-12-23.1）。
  const later = rows.filter((n) => unknown.has(String(n.member_id)));
  if (later.length) await db.batch(later.map((n) => db.prepare("UPDATE notices SET emailed = 0 WHERE id = ?").bind(n.id)));
  let sent = 0;
  for (const n of rows) {
    const email = to.get(String(n.member_id));
    if (!email) continue;
    const link = `${SITE}${String(n.link).startsWith("/") ? n.link : `/${n.link}`}`;
    const text = `${n.body}\n\n立即下載備份：${link}\n\n——\n寰宇繳作業系統`;
    const html = `<div style="font-family:sans-serif;line-height:1.6"><h3>${esc(String(n.title))}</h3><p>${esc(String(n.body)).replace(/\n/g, "<br>")}</p><p><a href="${esc(link)}" style="display:inline-block;background:#14663F;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">立即下載備份</a></p><hr><p style="color:#888;font-size:12px">寰宇繳作業系統</p></div>`;
    try {
      await env.EMAIL.send({ from: { email: env.EMAIL_FROM, name: "寰宇繳作業系統" }, to: email, subject: String(n.title), text, html });
      sent++;
    } catch (e) {
      console.error("email send failed", e instanceof Error ? e.message : "error");
    }
  }
  return sent;
}

/** 作業檔案的刪除日期：有設定就用設定的；沒設定就是「活動結束日後 2 個月」（杜杜龍 2026-11-27）；兩個都沒有就不自動刪除。 */
export function retentionOf(a: Row): string | null {
  if (a.retention_until) return String(a.retention_until);
  const end = typeof a.ends_on === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(a.ends_on) : null;
  if (!end) return null;
  return new Date(Date.UTC(Number(end[1]), Number(end[2]) - 1 + 2, Number(end[3]))).toISOString().slice(0, 10);
}
/**
 * 站內通知新增後，在背景把它推到手機（handleApi 用 onNotices 登記；排程另外每小時補推一次）。
 * 每個請求各自一份（用請求自己的背景執行器當鍵）：原本是全站共用一個變數，兩個人同時用時會拿到別人那個已經結束的請求，推播就沒送出去（2026-12-23）。
 */
const flushers = new WeakMap<Background, () => void>();
export const onNotices = (bg: Background, flush: () => void): void => void flushers.set(bg, flush);
export function pushSoon(): void {
  const bg = background();
  if (bg) flushers.get(bg)?.();
}

export const PUSH_SUBJECT = "https://homework.hglobal1985.com";
/** 把最近 30 分鐘內還沒推播的站內通知推出去（先標記再推：寧可漏推也不重複推）。回傳推出去的則數。 */
export async function flushPushes(env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  if (!vapidPublicKey(env.VAPID_PRIVATE_JWK)) return 0;
  const db = env.DB;
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  // 推播流程是共用模組（packages/server-shared/src/notice-push.ts，與行動大學同一份）；這裡只提供繳作業系統的資料表怎麼讀寫。
  return flushNoticePushes<Row & { id: string; title: string; body: string; link: string }>({
    pending: async () => (await db.prepare("SELECT id, member_id, title, body, link FROM notices WHERE pushed = 0 AND created_at >= ? ORDER BY created_at LIMIT 50").bind(since).all<Row & { id: string; title: string; body: string; link: string }>()).results,
    claim: async (n) => ((await db.prepare("UPDATE notices SET pushed = 1 WHERE id = ? AND pushed = 0").bind(n.id).run()).meta?.changes ?? 0) > 0,
    devices: async (n) => (await db.prepare("SELECT endpoint, p256dh, auth FROM push_subs WHERE member_id = ?").bind(n.member_id).all<{ endpoint: string; p256dh: string; auth: string }>()).results,
    send: (d, msg) => sendPush(env.VAPID_PRIVATE_JWK, PUSH_SUBJECT, d, msg, fetcher),
    onGone: (d) => db.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(d.endpoint).run(),
    onError: (d) => db.prepare("UPDATE push_subs SET failures = failures + 1 WHERE endpoint = ?").bind(d.endpoint).run(),
    cleanup: () => db.prepare("DELETE FROM push_subs WHERE failures >= 20").run(),
  });
}

export const deadlinePassed = (dueAt: unknown) => typeof dueAt === "string" && dueAt !== "" && Date.parse(dueAt) < Date.now();
export const lateOk = (item: Row, activity: Row) => (item.late_allowed == null ? !!activity.late_allowed : !!item.late_allowed);
