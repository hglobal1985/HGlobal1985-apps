/** 會員自己的通知：清單、小查詢（未讀數）、標成看過、發送紀錄。都要用 c.self：別人的通知誰都看不到。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, run, st } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import { NOTICE_TYPES, type NoticeHelper, type NoticeItem, type NoticePage, type NoticePulse, type NoticeSent, iso, isSuper, noticeDef } from "../../shared.ts";
import { chatPulse } from "../chat/unread.ts";
import { isHelper, noticeHome, typesOf } from "./helper.ts";
import { noticeUnread } from "./push.ts";

const PAGE = 30;
const LIST = "(SELECT value FROM json_each(?))";
type Row = { id: string; type: string; title: string; body: string; link: string; read_at: string | null; created_at: string; n: number };

/** 併過的通知，標題說出一共幾次。 */
export const mergedTitle = (r: Pick<Row, "type" | "title" | "n">): string =>
  r.n < 2 ? r.title : r.type === "badge" ? `獲得 ${r.n} 枚學習徽章` : r.type === "course_update" ? `${r.title}（共 ${r.n} 次更新）` : r.type === "sub_new" ? `${r.title}（${r.n} 位）` : r.title;

const itemOf = (r: Row): NoticeItem => {
  const d = noticeDef(r.type) ?? NOTICE_TYPES.system;
  return { id: r.id, type: r.type, group: d.group, icon: d.icon, title: mergedTitle(r), body: r.body, link: r.link, read: !!r.read_at, n: r.n, at: r.created_at };
};
/** 一位 AI助理的通知，一次 30 則，新的在前面；沒說哪一位＝全部。 */
export async function noticePage(c: Ctx, helper: string | null, after: string | null): Promise<NoticePage> {
  const me = c.self.id;
  if (helper && !isHelper(helper)) return fail(400, "bad_helper", "沒有這一位 AI助理");
  const [at = "9", id = ""] = (after ?? "").split("|");
  const only = typesOf(helper as NoticeHelper | null);
  const [list, unread] = await Promise.all([
    rows<Row>(c.db, `SELECT id, type, title, body, link, read_at, created_at, n FROM notices WHERE member_id = ? AND (created_at, id) < (?, ?) AND ${only.sql} ORDER BY created_at DESC, id DESC LIMIT ?`, me, at || "9", id, only.list, PAGE + 1),
    rows<{ n: number }>(c.db, `SELECT COUNT(*) AS n FROM notices WHERE member_id = ? AND read_at IS NULL AND ${only.sql}`, me, only.list),
  ]);
  const last = list.length > PAGE ? list[PAGE - 1]! : null;
  return { items: list.slice(0, PAGE).map(itemOf), next: last && `${last.created_at}|${last.id}`, unread: unread[0]?.n ?? 0 };
}
/**
 * App 開著時每分鐘問一次：未讀幾則、最新的一則是什麼（分頁和主畫面圖示的紅點、上方滑下來的提醒）。
 * last 連「有新的待辦」也算，審核的人開著 App 時才跳得出來；n 不含待辦，才會和清單一樣。
 */
export async function pulse(c: Ctx): Promise<NoticePulse> {
  if (c.viewing) return { n: 0, chat: 0, mine: 0, box: 0, last: null };
  const me = c.self.id;
  const [n, chat, last] = await Promise.all([
    noticeUnread(c, me),
    // 聊天資料庫一時忙不過來，不可以連通知的數字都看不到。
    chatPulse(c).catch(() => ({ mine: 0, box: 0, center: 0, line: 0, say: null })),
    rows<Row>(c.db, "SELECT id, type, title, body, link, read_at, created_at, n FROM notices WHERE member_id = ? AND read_at IS NULL ORDER BY created_at DESC LIMIT 1", me),
  ]);
  const x = last[0];
  return { n, chat: chat.mine + chat.box + chat.center + chat.line, mine: chat.mine, box: chat.box, say: chat.say, last: x ? { id: x.id, type: x.type, title: mergedTitle(x), body: x.body, link: x.link || noticeHome([x.type]), at: x.created_at } : null };
}
/**
 * 看過了。helper＋until＝打開了這一位 AI助理，到這個時間為止的都算（和聊天室一樣，比那更新的不算，才不會漏看）。
 * ids＝這幾則：2026-12-27 以前的 App 還開著的話會這樣送。回傳全部還沒看的有幾則。
 */
export async function readNotices(c: Ctx, { ids, helper, until }: { ids?: unknown; helper?: unknown; until?: unknown }): Promise<{ unread: number }> {
  const me = c.self.id;
  if (helper !== undefined) {
    if (!isHelper(helper) || typeof until !== "string" || !until) return fail(400, "bad_helper", "沒有這一位 AI助理");
    const only = typesOf(helper);
    await run(c.db, `UPDATE notices SET read_at = ? WHERE member_id = ? AND read_at IS NULL AND created_at <= ? AND ${only.sql}`, c.now, me, until, only.list);
    return { unread: await noticeUnread(c, me) };
  }
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 300) : null;
  if (list?.length) await run(c.db, `UPDATE notices SET read_at = ? WHERE member_id = ? AND read_at IS NULL AND id IN ${LIST}`, c.now, me, JSON.stringify(list));
  else if (!list) await run(c.db, "UPDATE notices SET read_at = ? WHERE member_id = ? AND read_at IS NULL", c.now, me);
  return { unread: await noticeUnread(c, me) };
}

/** 記下「誰通知了多少人」（發課程更新、廣播的那幾區呼叫）；同一個人發同一件事 6 小時內併成一筆。 */
export function logSent(c: Ctx, title: string, link: string, sent: number): Stmt[] {
  const by = c.me.id;
  const since = iso(Date.parse(c.now) - 6 * 3600_000);
  const same = "SELECT id FROM notice_sends WHERE by_id = ?1 AND title = ?2 AND link = ?3 AND at > ?4 ORDER BY at DESC LIMIT 1";
  return [
    st(c.db, `INSERT INTO notice_sends (id, by_id, title, link, sent, more, at) SELECT ?5, ?1, ?2, ?3, 0, -1, ?6 WHERE NOT EXISTS (${same})`, by, title, link, since, newId("ns"), c.now),
    st(c.db, `UPDATE notice_sends SET sent = MAX(sent, ?5), more = more + 1, at = ?6 WHERE id = (${same})`, by, title, link, since, sent, c.now),
  ];
}
/** 發送紀錄：自己發的；超級管理員看全部。 */
export async function sentLog(c: Ctx): Promise<{ items: NoticeSent[]; next: null }> {
  const all = isSuper(c.me);
  const list = await rows<{ id: string; by_id: string; title: string; link: string; sent: number; more: number; at: string }>(
    c.db, `SELECT id, by_id, title, link, sent, more, at FROM notice_sends ${all ? "" : "WHERE by_id = ?"} ORDER BY at DESC LIMIT 100`, ...(all ? [] : [c.me.id]),
  );
  const who = await c.roster.cards([...new Set(list.map((r) => r.by_id))]).catch(() => null);
  return { items: list.map((r) => ({ id: r.id, title: r.title, link: r.link, sent: r.sent, more: r.more, at: r.at, by: who?.get(r.by_id)?.name ?? "" })), next: null };
}
