/** 群發：誰可以用哪些身分發、用自己的名義一天幾次、哪幾次是我可以管的。全部在這裡判斷，畫面只照著顯示。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type BcAccess, type BcSender, type Card, HQ_ID, asOfUnit, centerRole, isSuper, iso, twDay, unitOfAs, unitOfRole } from "../../shared.ts";
import { BC, type BcData } from "./broadcast-in.ts";
import { type Desk, desksOf, held, mayCenter } from "./center.ts";
import { hqCan } from "./hq.ts";

/** 用自己的名義：要到後台設定的獎銜（預設 15%），超級管理員不受限。可以就回空的，不行就說為什麼。 */
async function whyNot(b: Base, me: Card, desks: Desk[]): Promise<string> {
  if (isSuper(me)) return "";
  const [{ bcRank }, steps] = await Promise.all([b.settings("chat"), ranksOf(b)]);
  const need = steps.find((s) => s.code === bcRank);
  if (need && me.rankLevel >= need.level) return "";
  const now = me.rankLevel > 0 && me.rankName ? `你現在的獎銜是「${me.rankName}」` : "你現在還沒有獎銜";
  const own = desks.find((x) => x.mine);
  return `${need?.name ?? bcRank} 以上才能使用。${now}。${own ? `要發給${own.name}的會員，請改用「中心廣播系統」。` : ""}`;
}
/** 今天（台灣的日期）用自己的名義發過幾次：預約的算在按下去的那一天，取消的預約不算，收回的還是算。 */
const usedToday = async (c: Ctx): Promise<number> =>
  (await row<{ n: number }>(c.chat, "SELECT COUNT(*) AS n FROM chat_broadcasts WHERE by_sub = ?1 AND sender = ?1 AND created_at >= ?2 AND state <> 'off'", c.self.id, iso(Date.parse(`${twDay(c.ms)}T00:00:00+08:00`))))?.n ?? 0;
export async function mustLeft(c: Ctx): Promise<void> {
  const { bcPerDay } = await c.settings("chat");
  if ((await usedToday(c)) >= bcPerDay) return fail(403, "bc_full", `用自己的名義一天最多群發 ${bcPerDay} 次，今天已經用完了，明天就可以再發`);
}

export async function access(c: Ctx): Promise<BcAccess> {
  const me = c.self;
  const [desks, hq, { bcPerDay }, used, had] = await Promise.all([
    desksOf(c, me), hqCan(c, me), c.settings("chat"), usedToday(c),
    row(c.chat, "SELECT 1 FROM chat_broadcasts WHERE by_sub = ?1 AND sender = ?1 AND hidden = 0 LIMIT 1", me.id),
  ]);
  return { me: { why: await whyNot(c, me, desks), left: Math.max(0, bcPerDay - used), perDay: bcPerDay, had: !!had }, hq: hq.send, centers: desks.map(({ id, name }) => ({ id, name })), hold: held(c) };
}
/** 這次用的身分（me＝自己的編號、hq＝@secretary、c-編號＝那個中心）；現在不可以用就擋下。 */
export async function senderOf(c: Ctx, as: unknown): Promise<string> {
  const me = c.self;
  if (as === "hq") return (await hqCan(c, me)).send ? HQ_ID : fail(403, "no_sender", "只有可以替寰宇總部群發的人能用這個身分");
  const unit = unitOfAs(as);
  if (unit) return (await mayCenter(c, me, unit)) ? centerRole(unit) : fail(403, "no_sender", "只有這個中心有職務的人和小編可以用中心的身分群發");
  const why = await whyNot(c, me, await desksOf(c, me));
  return why ? fail(403, "no_sender", why) : me.id;
}
export function kindOf(sender: string): BcSender {
  const unit = unitOfRole(sender);
  return sender === HQ_ID ? "hq" : unit ? asOfUnit(unit) as BcSender : "me";
}
/** 這一次是不是我（或我可以用的那個身分）發的；不是就當作找不到。 */
export async function mine(c: Ctx): Promise<BcData> {
  const x = await row<BcData>(c.chat, `SELECT ${BC} FROM chat_broadcasts WHERE id = ? AND hidden = 0`, Number(c.params.id));
  const unit = x && unitOfRole(x.sender);
  const ok = x && (x.sender === HQ_ID ? (await hqCan(c, c.self)).send : unit ? await mayCenter(c, c.self, unit) : x.sender === c.self.id);
  return ok ? x : fail(404, "not_found", "找不到這次群發");
}
