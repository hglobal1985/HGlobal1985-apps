/** 用角色的身分聊天（寰宇總部、中心）：這次是誰在說話、對方看到什麼名字、誰要收到通知。兩種角色走同一套程式。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { type ChatPeer, HQ_ID, HQ_PEER, centerRole, unitOfAs, unitOfRole } from "../../shared.ts";
import { centerPeer, mayCenter, watchersOfCenter } from "./center.ts";
import { hqCan, watchersOfHq } from "./hq.ts";

/** 這個角色在會員眼中的樣子；不是角色回 null。 */
export async function rolePeer(b: Base, id: string): Promise<ChatPeer | null> {
  const unit = unitOfRole(id);
  return id === HQ_ID ? HQ_PEER : unit ? centerPeer(b, id, unit) : null;
}
/** 誰在看這個角色的信箱；calm＝只更新畫面，不提醒、不響手機。 */
export async function watchersOf(b: Base, role: string): Promise<{ id: string; calm: boolean }[]> {
  const unit = unitOfRole(role);
  return role === HQ_ID ? watchersOfHq(b) : unit ? watchersOfCenter(b, unit) : [];
}

/** role＝用的是角色的身分（總部、中心），不是自己。 */
export type Speaker = { id: string; role: boolean };
/** 這次用誰的身分聊：?as=sec＝總部、?as=c-編號＝那個中心，其他＝自己。每次都重新確認他現在可不可以。 */
export async function speaker(c: Ctx, as: unknown = c.q("as")): Promise<Speaker> {
  const me = c.self;
  if (as === "sec") return (await hqCan(c, me)).read ? { id: HQ_ID, role: true } : fail(403, "not_secretary", "只有負責寰宇總部訊息的人可以用這個身分");
  const unit = unitOfAs(as);
  if (unit) return (await mayCenter(c, me, unit)) ? { id: centerRole(unit), role: true } : fail(403, "not_center", "只有這個中心有職務的人和小編可以用這個身分");
  return { id: me.id, role: false };
}
