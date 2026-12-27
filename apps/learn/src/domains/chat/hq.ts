/** 寰宇總部（聊天的「秘書」）：是一個角色，可以好幾個人一起擔任。會員的對話對象永遠是 @secretary，換人也不會斷。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { holders } from "../../kernel/org.ts";
import { type Card, isSuper } from "../../shared.ts";

const MEM = "chat:hq";
export const HQ_MAX = 20;
/** read＝可以看和回覆、send＝可以群發。 */
export type Can = { read: boolean; send: boolean };
export type Seat = Can & { id: string };
const ALL: Can = { read: true, send: true };
const NONE: Can = { read: false, send: false };

/** 指定的人（後台「溝通 › 聊天」），照加入的先後。 */
export const picked = async (b: Base): Promise<Seat[]> =>
  (await rows<{ sub: string; can_read: number; can_send: number }>(b.chat, "SELECT sub, can_read, can_send FROM chat_secretaries ORDER BY at, sub")).map((r) => ({ id: r.sub, read: !!r.can_read, send: !!r.can_send }));
/** 後台名單上的人。還沒指定過，就是有「總部秘書」職務的人，兩個都可以。 */
export async function secretaries(b: Base, fresh = false): Promise<Seat[]> {
  const had = fresh ? undefined : b.mem.note<Seat[]>(MEM);
  if (had) return had;
  const [set, jobs] = await Promise.all([picked(b), holders(b, ["secretary"]).catch(() => [])]);
  const list = (set.length ? set : jobs.map((id) => ({ id, ...ALL }))).slice(0, HQ_MAX);
  b.mem.keep(MEM, list, 30_000);
  return list;
}
export const supers = (b: Base): Promise<string[]> => holders(b, ["super_admin"]).catch(() => []);
/** 誰看得到總部信箱。名單上的人要提醒；超級管理員固定看得到，但沒有在名單上就只更新畫面（calm），不跳提醒、不響手機。 */
export async function watchersOfHq(b: Base): Promise<{ id: string; calm: boolean }[]> {
  const [list, top] = await Promise.all([secretaries(b), supers(b)]);
  const on = list.filter((x) => x.read).map((x) => x.id);
  return [...on.map((id) => ({ id, calm: false })), ...top.filter((id) => !on.includes(id)).map((id) => ({ id, calm: true }))];
}
/** 這個人現在可以替總部做什麼。一律重新確認，被拿掉的當下就不行；超級管理員固定都可以。 */
export async function hqCan(b: Base, me: Card): Promise<Can> {
  if (isSuper(me)) return ALL;
  const set = await picked(b);
  if (set.length) return set.find((x) => x.id === me.id) ?? NONE;
  return me.roles.some((r) => r.role === "secretary") ? ALL : NONE;
}

/** 換成這一份名單。空的＝沒有指定過，回到「有總部秘書職務的人」。 */
async function store(b: Base, list: Seat[]): Promise<void> {
  const now = JSON.stringify(list.map((x) => [x.id, x.read ? 1 : 0, x.send ? 1 : 0]));
  await write(b.chat, [
    st(b.chat, "DELETE FROM chat_secretaries WHERE sub NOT IN (SELECT json_extract(value, '$[0]') FROM json_each(?))", now),
    st(b.chat, "INSERT INTO chat_secretaries (sub, at, can_read, can_send) SELECT json_extract(value, '$[0]'), ?2, json_extract(value, '$[1]'), json_extract(value, '$[2]') FROM json_each(?1) WHERE true ON CONFLICT(sub) DO UPDATE SET can_read = excluded.can_read, can_send = excluded.can_send", now, b.now),
  ]);
  b.mem.notes.delete(MEM);
}
export async function setSecretaries(b: Base, list: Seat[]): Promise<void> {
  if (!list.length) return fail(400, "need_one", "至少要有一位秘書");
  if (list.length > HQ_MAX) return fail(400, "too_many", `秘書最多 ${HQ_MAX} 位`);
  await store(b, list);
}
/** 復原：放回原本那幾位（以前存的只有編號，兩個開關都算打開）。 */
export const undoSecretaries = (c: Ctx, d: { list: (string | Seat)[] }): Promise<void> => store(c, d.list.map((x) => (typeof x === "string" ? { id: x, ...ALL } : x)));
