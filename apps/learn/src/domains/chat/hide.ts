/**
 * 從清單收起來的對話：自己隱藏的，和對方刪除帳號以後封存的（docs/new/04-會員.md「刪除帳號」）。
 * 隱藏只影響自己：訊息、照片都還在，清單、分類、未讀都不出現；對方再傳來（或自己再傳）就自動回到清單，群發不會。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type ChatRow, HQ_ID } from "../../shared.ts";
import { type Line, LINE } from "./hq-box.ts";
import { rowsOf } from "./list.ts";
import { LIST, peer1, relationsOf, shortCode } from "./people.ts";
import { tell } from "./reach.ts";
import { speaker } from "./roles.ts";
import { openConv } from "./talk.ts";

/** POST /chat/hide { id: 對方的編號, on }：按了就生效，再按一次（或按「復原」）就回來。還沒聊過的好友也可以。 */
export async function setHidden(c: Ctx): Promise<{ hidden: boolean }> {
  const me = c.self;
  const b = await c.body<{ id?: unknown; on?: unknown; as?: unknown }>();
  if ((await speaker(c, b.as ?? null)).role) return fail(400, "hide_shared", "這個信箱是大家一起看的，不能隱藏對話");
  const id = String(b.id ?? "");
  if (id === HQ_ID) return fail(400, "hide_fixed", "寰宇總部固定在最上面，不能隱藏，才不會漏掉重要的通知");
  const had = await row<{ conv_id: number }>(c.chat, "SELECT conv_id FROM chat_members WHERE sub = ? AND peer_sub = ?", me.id, id);
  if (!had && !b.on) return { hidden: false };
  const conv = had?.conv_id ?? (await openConv(c, me, id));
  await write(c.chat, [st(c.chat, `UPDATE chat_members SET ${b.on ? "hidden_at = ?3, pinned_at = NULL" : "hidden_at = NULL"} WHERE sub = ?1 AND conv_id = ?2`, me.id, conv, ...(b.on ? [c.now] : []))]);
  c.after(tell(c, me.id), "聊天清單");
  return { hidden: !!b.on };
}

const PAGE = 100;
/** GET /chat/hidden：我隱藏了哪些，剛隱藏的在前面。 */
export async function hiddenList(c: Ctx): Promise<{ items: ChatRow[]; next: string | null }> {
  const [at, id] = (c.q("after") ?? "9|0").split("|") as [string, string?];
  const [rel, list] = await Promise.all([
    relationsOf(c, c.self),
    rows<Line & { hidden_at: string }>(c.chat, `SELECT ${LINE} FROM chat_members WHERE sub = ?1 AND hidden_at IS NOT NULL AND hidden_at <> 'lost' AND (hidden_at, conv_id) < (?2, ?3) ORDER BY hidden_at DESC, conv_id DESC LIMIT ${PAGE + 1}`, c.self.id, at, Number(id) || 0),
  ]);
  const last = list[PAGE - 1];
  return { items: await rowsOf(c, c.self.id, list.slice(0, PAGE), rel, true), next: list.length > PAGE ? `${last!.hidden_at}|${last!.conv_id}` : null };
}

// ── 對方刪除帳號、回來 ──────────────────────────────────────────

/** 和他說過話的人：開著的清單馬上換樣子。 */
async function tellPeers(b: Base, id: string): Promise<void> {
  const list = await rows<{ who: string }>(b.chat, "SELECT DISTINCT peer_sub AS who FROM chat_members WHERE sub = ? LIMIT 300", id);
  for (let i = 0; i < list.length; i += 20) await Promise.all(list.slice(i, i + 20).map((x) => tell(b, x.who)));
}
/** 他刪除帳號了：記下來（名冊問不到時也擋得住），名字留一份給搜尋用。 */
export async function left(b: Base, id: string): Promise<void> {
  const p = await peer1(b, id);
  await write(b.chat, [st(b.chat, "INSERT INTO chat_people (sub, name, code, seen_at, gone_at) VALUES (?1, ?2, ?3, '2000-01-01T00:00:00.000Z', ?4) ON CONFLICT(sub) DO UPDATE SET gone_at = COALESCE(gone_at, ?4), name = CASE name WHEN '' THEN ?2 ELSE name END", id, p.lost ? "" : p.name, shortCode(), b.now)]);
  b.after(tellPeers(b, id), "聊天清單");
}
/** 他回來了：對話解除封存。 */
export async function back(b: Base, id: string): Promise<void> {
  await write(b.chat, [st(b.chat, "UPDATE chat_people SET gone_at = NULL WHERE sub = ?", id)]);
  b.after(tellPeers(b, id), "聊天清單");
}
/** 以前就刪除、名字也找不回來的人：這幾個對話以後都不列、未讀也不算。 */
export const dropLost = (b: Base, who: string, convs: number[]): Promise<number[]> =>
  write(b.chat, [st(b.chat, `UPDATE chat_members SET hidden_at = 'lost', pinned_at = NULL WHERE sub = ? AND conv_id IN ${LIST}`, who, JSON.stringify(convs))]);
