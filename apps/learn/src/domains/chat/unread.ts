/** 還沒讀的聊天有幾則：底部「聊天」的紅點、主畫面圖示上的數字。數字記在清單那一列，不用去數訊息。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st } from "../../kernel/db.ts";
import { HQ_ID, type NoticePulse } from "../../shared.ts";
import { catchUp } from "./broadcast-in.ts";
import { isSecretary } from "./hq.ts";
import { lineUnread } from "./line-log.ts";
import { peer1, signIn } from "./people.ts";

const SUM = "SELECT COALESCE(SUM(unread), 0) AS n FROM chat_members WHERE sub = ? AND unread > 0";
/** 自己的、總部信箱的（擔任秘書的人才有）、官方 LINE 存好的，全部加起來。 */
export async function chatUnread(b: Base, member: string): Promise<number> {
  const box = await isSecretary(b, member);
  const [mine, line] = await Promise.all([b.chat.batch<{ n: number }>([st(b.chat, SUM, member), ...(box ? [st(b.chat, SUM, HQ_ID)] : [])]), lineUnread(b, member)]);
  return mine.reduce((a, r) => a + (r.results[0]?.n ?? 0), line);
}

/** 名錄多久更新一次（名字、頭像、最近一次打開）。 */
const FRESH = 10 * 60_000;
/** App 開著時的小查詢：順便登記進聊天名錄、把還沒收到的群發放進來。 */
export async function chatPulse(c: Ctx): Promise<{ n: number; say: NoticePulse["say"] }> {
  const me = c.self;
  const mem = `chat:in:${me.id}:${me.ver}`;
  if (!c.mem.note(mem)) {
    const had = await row<{ seen_at: string }>(c.chat, "SELECT seen_at FROM chat_people WHERE sub = ?", me.id);
    if (!had || c.ms - Date.parse(had.seen_at) > FRESH) await signIn(c);
    c.mem.keep(mem, true, FRESH);
  }
  await catchUp(c, me.id);
  const [n, last] = await Promise.all([
    chatUnread(c, me.id),
    rows<{ conv_id: number; peer_sub: string; last_text: string; last_at: string }>(c.chat, "SELECT conv_id, peer_sub, last_text, last_at FROM chat_members WHERE sub = ? AND unread > 0 ORDER BY last_at DESC LIMIT 1", me.id),
  ]);
  const x = last[0];
  if (!x) return { n, say: null };
  const peer = await peer1(c, x.peer_sub);
  return { n, say: { id: x.conv_id, name: peer.name, avatar: peer.avatar, text: x.last_text, at: x.last_at } };
}
