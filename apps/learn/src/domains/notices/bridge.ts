/**
 * 內部通知入口（POST /api/v2/internal/notices）：寰宇繳作業系統的通知頁可以列出行動大學「指定類別」的通知。
 * 用兩邊共用的密鑰（APP_BRIDGE_SECRET）驗證呼叫的是繳作業的伺服器；只回那位會員自己的，不複製資料，看過了也寫回這裡。
 */
import { bridgeAuthorized } from "../../../../../packages/server-shared/src/app-bridge.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";

const TYPES: Record<string, string> = {
  order: "review", order_msg: "review", pay_remind: "review", enroll: "review", apply: "review", role: "review",
  course_new: "subscribe", course_update: "subscribe", broadcast: "subscribe", reminder: "subscribe", channel_new: "subscribe", brand_new: "subscribe", sub_ok: "subscribe", sub_new: "subscribe",
  badge: "achievement", comment: "comment", locker_comment: "comment",
};
const KINDS = ["comment", "review", "subscribe", "achievement"];
const LIST = "(SELECT value FROM json_each(?))";

export async function bridgeNotices(c: Ctx): Promise<unknown> {
  if (!bridgeAuthorized(c.env.APP_BRIDGE_SECRET, c.req.headers.get("authorization"))) return fail(401, "unauthorized", "未授權");
  const b = await c.body<{ member_id?: unknown; categories?: unknown; action?: unknown; id?: unknown }>().catch(() => ({}) as Record<string, unknown>);
  const member = typeof b.member_id === "string" ? b.member_id : "";
  if (!member) return fail(400, "bad_request", "缺少會員");
  const want = Array.isArray(b.categories) ? [...new Set(b.categories.filter((x): x is string => KINDS.includes(x as string)))] : [];
  const categories = want.length ? want : ["comment"];
  const types = JSON.stringify(Object.keys(TYPES).filter((t) => categories.includes(TYPES[t]!)));
  if (b.action === "read" || b.action === "read_all") {
    const one = b.action === "read" ? String(b.id ?? "") : null;
    await run(c.db, `UPDATE notices SET read_at = ? WHERE member_id = ? AND read_at IS NULL AND type IN ${LIST}${one === null ? "" : " AND id = ?"}`, c.now, member, types, ...(one === null ? [] : [one]));
    return { ok: true };
  }
  const list = await rows<{ id: string; title: string; body: string; link: string; read_at: string | null; created_at: string }>(c.db, `SELECT id, title, body, link, read_at, created_at FROM notices WHERE member_id = ? AND type IN ${LIST} ORDER BY created_at DESC LIMIT 100`, member, types);
  return { notices: list.map((r) => ({ id: r.id, title: r.title, body: r.body, link: r.link, read: !!r.read_at, createdAt: r.created_at })), categories };
}
