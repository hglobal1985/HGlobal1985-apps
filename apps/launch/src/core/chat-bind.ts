/**
 * 【2026-12-15 起綁定一律按連結，不再收會員編號】這裡只剩：認出「訊息是會員編號」（回覆改點連結）、處理改版前還沒過期的舊申請。
 * 以下是舊做法的說明：傳會員編號＋在行動大學按「是我」確認（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md）。
 * 取代原本的 6 位數綁定碼。會員編號是公開的（儲存櫃網址、分享網址都看得到），所以傳編號只會「送出申請」，
 * 一定要會員本人登入行動大學、在「我 › 儲存櫃」按「是我」才真的綁定，別人知道你的編號也綁不上去。
 * LINE 和微信共用這一份（微信帳號的 chat_user_id 用 wx:openid）。
 * 會員編號一律即時問會員中心（resolvePublicCode，只放記憶體），資料庫只存會員代號（sub）。
 */
import { isFounder } from "./founder.ts";
import type { D1Database } from "../d1.ts";

/** 申請有效時間：30 分鐘。 */
export const BIND_REQUEST_MINUTES = 30;
/** 訊息是不是會員編號：TW9475831、tw 9475831、9475831、TW9475831-1（夫妻共用編號加 -1／-2）。 */
export function parseMemberNumber(text: string): { country: string; digits: string; part: number } | null {
  const m = /^\s*([A-Za-z]{2})?\s*(\d{5,20})\s*(?:[-－]\s*([12]))?\s*$/.exec(text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)));
  return m ? { country: (m[1] ?? "").toUpperCase(), digits: m[2]!, part: m[3] ? Number(m[3]) : 0 } : null;
}

/** 某位會員還沒處理的綁定申請（新的在前）。 */
export async function pendingBindRequests(db: D1Database, sub: string): Promise<{ id: string; chat: "line" | "wechat"; chatName: string; createdAt: string }[]> {
  const { results } = await db
    .prepare(`SELECT id, chat_user_id, chat_name, created_at FROM locker_bind_requests WHERE member_sub = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${BIND_REQUEST_MINUTES} minutes') ORDER BY created_at DESC`)
    .bind(sub)
    .all<{ id: string; chat_user_id: string; chat_name: string; created_at: string }>();
  return results.map((r) => ({ id: r.id, chat: r.chat_user_id.startsWith("wx:") ? "wechat" : "line", chatName: r.chat_name, createdAt: r.created_at }));
}

/**
 * 會員按「是我」（accept）或「不是我」：只能處理寄給自己的申請。是我＝綁定（這個聊天帳號之前綁別人就換成自己），回傳聊天帳號，
 * 讓呼叫端把綁定前先保留的訊息存進去；不是我＝刪掉申請。找不到（過期、別人的）回 null。
 */
export async function decideBindRequest(db: D1Database, sub: string, id: string, accept: boolean): Promise<{ chatUserId: string } | null> {
  const row = await db
    .prepare(`SELECT chat_user_id, chat_name FROM locker_bind_requests WHERE id = ? AND member_sub = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${BIND_REQUEST_MINUTES} minutes')`)
    .bind(id, sub)
    .first<{ chat_user_id: string; chat_name: string }>();
  await db.prepare("DELETE FROM locker_bind_requests WHERE id = ? AND member_sub = ?").bind(id, sub).run();
  if (!row || !accept) return null;
  // 創辦人的 LINE 綁定不能被別人改掉（杜杜龍 2026-12-15）。
  const cur = await db.prepare("SELECT member_sub FROM line_binds WHERE line_user_id = ?").bind(row.chat_user_id).first<{ member_sub: string }>();
  if (cur && cur.member_sub !== sub && (await isFounder(db, cur.member_sub))) return null;
  await db.batch([
    db.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES (?1, ?2, ?3) ON CONFLICT(line_user_id) DO UPDATE SET member_sub = ?2, line_name = ?3, target_owner = '', bound_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(row.chat_user_id, sub, row.chat_name),
    db.prepare("DELETE FROM locker_bind_requests WHERE chat_user_id = ?").bind(row.chat_user_id),
    db.prepare("DELETE FROM line_unbound WHERE line_user_id = ?").bind(row.chat_user_id),
  ]);
  return { chatUserId: row.chat_user_id };
}
