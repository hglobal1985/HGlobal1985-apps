/**
 * 還沒讀的聊天有幾則：底部「聊天」的紅點、主畫面圖示上的數字。數字記在清單那一列，不用去數訊息。
 * App 開著時大家都會一直問，所以互不相干的一律同時問，不排隊。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st } from "../../kernel/db.ts";
import { HQ_ID, type NoticePulse, centerRole } from "../../shared.ts";
import { catchUp } from "./broadcast-in.ts";
import { ownUnitsById } from "./center.ts";
import { secretaries, supers } from "./hq.ts";
import { lineUnread } from "./line-log.ts";
import { peer1, signIn } from "./people.ts";

const SUM = "SELECT COALESCE(SUM(unread), 0) AS n FROM chat_members WHERE sub = ? AND unread > 0 AND hidden_at IS NULL";
const sum = async (b: Base, who: string): Promise<number> => (await st(b.chat, SUM, who).all<{ n: number }>()).results[0]?.n ?? 0;
const seesHq = async (b: Base, member: string): Promise<boolean> => (await secretaries(b)).some((x) => x.read && x.id === member) || (await supers(b)).includes(member);
/** 自己負責的中心的信箱。總部的人看得到全部中心，但別的中心不算進紅點，不然永遠清不完。 */
async function centerSum(b: Base, member: string): Promise<number> {
  const units = await ownUnitsById(b, member);
  return (await Promise.all(units.map((u) => sum(b, centerRole(u))))).reduce((a, n) => a + n, 0);
}
/** mine＝自己的、box＝總部信箱的（看得到的人才有）、center＝自己負責的中心的、line＝官方 LINE 存好的。 */
export async function chatCounts(b: Base, member: string): Promise<{ mine: number; box: number; center: number; line: number }> {
  const [mine, box, center, line] = await Promise.all([sum(b, member), seesHq(b, member).then((yes) => (yes ? sum(b, HQ_ID) : 0)), centerSum(b, member), lineUnread(b, member)]);
  return { mine, box, center, line };
}
/** 全部加起來。 */
export const chatUnread = async (b: Base, member: string): Promise<number> => Object.values(await chatCounts(b, member)).reduce((a, n) => a + n, 0);

/** 名錄多久更新一次（名字、頭像、最近一次打開）。 */
const FRESH = 10 * 60_000;
/** 登記進聊天名錄。以前登記過的在背後更新就好；第一次的要等它做完，回 true。 */
async function enroll(c: Ctx): Promise<boolean> {
  const mem = `chat:in:${c.self.id}:${c.self.ver}`;
  if (c.mem.note(mem)) return false;
  const had = await row<{ seen_at: string }>(c.chat, "SELECT seen_at FROM chat_people WHERE sub = ?", c.self.id);
  if (!had) await signIn(c);
  else if (c.ms - Date.parse(had.seen_at) > FRESH) c.after(signIn(c), "聊天名錄");
  c.mem.keep(mem, true, FRESH);
  return !had;
}
/** 最新一則還沒讀的。 */
async function latest(c: Ctx, me: string): Promise<NoticePulse["say"]> {
  const [x] = await rows<{ conv_id: number; peer_sub: string; last_text: string; last_at: string }>(c.chat, "SELECT conv_id, peer_sub, last_text, last_at FROM chat_members WHERE sub = ? AND unread > 0 AND hidden_at IS NULL ORDER BY last_at DESC LIMIT 1", me);
  if (!x) return null;
  const peer = await peer1(c, x.peer_sub);
  return { id: x.conv_id, name: peer.name, avatar: peer.avatar, text: x.last_text, at: x.last_at };
}
/** App 開著時的小查詢：順便登記進聊天名錄、把還沒收到的群發放進來。 */
export async function chatPulse(c: Ctx): Promise<Awaited<ReturnType<typeof chatCounts>> & { say: NoticePulse["say"] }> {
  const me = c.self.id;
  const ask = () => Promise.all([chatCounts(c, me), latest(c, me)]);
  // 很少有新的群發：一邊數、一邊看有沒有，真的放了新的進來才再數一次。
  const [now, late, first] = await Promise.all([ask(), catchUp(c, me), enroll(c)]);
  const added = first ? await catchUp(c, me) : late;
  const [n, say] = added ? await ask() : now;
  return { ...n, say };
}
