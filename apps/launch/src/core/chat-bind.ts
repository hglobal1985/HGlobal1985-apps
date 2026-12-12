/**
 * 儲存櫃綁定：傳會員編號＋在行動大學按「是我」確認（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md）。
 * 取代原本的 6 位數綁定碼。會員編號是公開的（儲存櫃網址、分享網址都看得到），所以傳編號只會「送出申請」，
 * 一定要會員本人登入行動大學、在「我 › 儲存櫃」按「是我」才真的綁定，別人知道你的編號也綁不上去。
 * LINE 和微信共用這一份（微信帳號的 chat_user_id 用 wx:openid）。
 * 會員編號一律即時問會員中心（resolvePublicCode，只放記憶體），資料庫只存會員代號（sub）。
 */
import { resolvePublicCode } from "../central-lookups.ts";
import type { D1Database, Env } from "../d1.ts";

/** 申請有效時間：30 分鐘。 */
export const BIND_REQUEST_MINUTES = 30;
/** 只打數字（沒有國碼）時，依序到這些國家找。找到兩個以上國家都有＝請他加國碼。 */
const COUNTRIES = ["TW", "CN", "HK", "MO", "MY", "SG"];

/** 測試時可以換掉「會員編號 → 會員」的查詢。 */
let resolver = (env: Env, code: string) => resolvePublicCode(env.CENTRAL_SERVICE_SECRET, code);
export const setBindResolver = (f: ((env: Env, code: string) => Promise<string[]>) | null) => void (resolver = f ?? ((env, code) => resolvePublicCode(env.CENTRAL_SERVICE_SECRET, code)));

/** 訊息是不是會員編號：TW9475831、tw 9475831、9475831、TW9475831-1（夫妻共用編號加 -1／-2）。 */
export function parseMemberNumber(text: string): { country: string; digits: string; part: number } | null {
  const m = /^\s*([A-Za-z]{2})?\s*(\d{5,15})\s*(?:[-－]\s*([12]))?\s*$/.exec(text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)));
  return m ? { country: (m[1] ?? "").toUpperCase(), digits: m[2]!, part: m[3] ? Number(m[3]) : 0 } : null;
}

/** 會員編號 → 會員（夫妻共用會有兩位，依代號排序、和網址的 -1／-2 一致）。沒寫國碼時到常見國家找；好幾國都有＝ambiguous。 */
async function ownersOf(env: Env, p: { country: string; digits: string }): Promise<{ subs: string[]; ambiguous: boolean }> {
  if (p.country) return { subs: [...(await resolver(env, `${p.country}${p.digits}`).catch(() => []))].sort(), ambiguous: false };
  const hits = (await Promise.all(COUNTRIES.map((c) => resolver(env, `${c}${p.digits}`).catch(() => [] as string[])))).filter((s) => s.length);
  return { subs: hits.length === 1 ? [...hits[0]!].sort() : [], ambiguous: hits.length > 1 };
}

/**
 * 聊天軟體收到一則文字：是會員編號就記一筆綁定申請，回傳要回覆的文字；不是會員編號回 null（照一般訊息處理）。
 * 同一個聊天帳號只留最新一筆申請；同一位會員最多同時 5 筆（多的刪最舊的）。
 */
export async function bindRequestReply(env: Env, db: D1Database, o: { chatUserId: string; chatName: () => Promise<string>; text: string; app: string; lockerName: string; openUrl: string; /** 這位會員能不能用這個聊天軟體（不能＝回傳要回覆的原因）；微信第一階段只開放名單上的人。 */ refuse?: (sub: string) => Promise<string | null> }): Promise<string | null> {
  const p = parseMemberNumber(o.text);
  if (!p) return null;
  const { subs, ambiguous } = await ownersOf(env, p);
  if (ambiguous) return `這個會員編號在好幾個國家都有，請在前面加上國碼再傳一次，例如：TW${p.digits}`;
  if (!subs.length) return `找不到這個會員編號（${p.country}${p.digits}）。\n請確認後再傳一次，例如：TW9475831。\n會員編號要先在行動大學的會員資料填好；在「我 › ${o.lockerName}」可以看到你的完整編號。`;
  if (subs.length > 1 && !p.part) return `這個會員編號是夫妻共用，請在後面加上 -1 或 -2 再傳一次，例如：${p.country || "TW"}${p.digits}-1。\n在行動大學「我 › ${o.lockerName}」可以看到你自己的完整編號。`;
  const sub = p.part ? subs[p.part - 1] : subs[0];
  if (!sub) return `找不到這個會員編號（${p.country}${p.digits}-${p.part}），請確認後再傳一次。`;
  const no = o.refuse ? await o.refuse(sub) : null;
  if (no) return no;
  const cur = await db.prepare("SELECT member_sub FROM line_binds WHERE line_user_id = ?").bind(o.chatUserId).first<{ member_sub: string }>();
  if (cur?.member_sub === sub) return `這個${o.app}帳號已經綁定好了，直接傳照片、影片或網址就會存進「${o.lockerName}」。`;
  const id = crypto.randomUUID();
  await db.batch([
    db.prepare("DELETE FROM locker_bind_requests WHERE chat_user_id = ?").bind(o.chatUserId),
    db.prepare("INSERT INTO locker_bind_requests (id, chat_user_id, chat_name, member_sub) VALUES (?, ?, ?, ?)").bind(id, o.chatUserId, (await o.chatName().catch(() => "")).slice(0, 50), sub),
    db.prepare("DELETE FROM locker_bind_requests WHERE member_sub = ?1 AND id NOT IN (SELECT id FROM locker_bind_requests WHERE member_sub = ?1 ORDER BY created_at DESC LIMIT 5)").bind(sub),
  ]);
  return `已收到綁定申請。\n請打開行動大學「我 › ${o.lockerName}」，按「是我」就完成綁定（${BIND_REQUEST_MINUTES} 分鐘內有效）：\n${o.openUrl}`;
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
  await db.batch([
    db.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES (?1, ?2, ?3) ON CONFLICT(line_user_id) DO UPDATE SET member_sub = ?2, line_name = ?3, target_owner = '', bound_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(row.chat_user_id, sub, row.chat_name),
    db.prepare("DELETE FROM locker_bind_requests WHERE chat_user_id = ?").bind(row.chat_user_id),
  ]);
  return { chatUserId: row.chat_user_id };
}
