/** 寰宇總部（聊天的「秘書」）：是一個角色，可以好幾個人一起擔任。會員的對話對象永遠是 @secretary，換人也不會斷。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { holders } from "../../kernel/org.ts";
import { HQ_ID } from "../../shared.ts";

const MEM = "chat:hq";
export const HQ_MAX = 20;

/** 指定的秘書（後台「溝通 › 聊天」），照加入的先後。 */
export const picked = async (b: Base): Promise<string[]> => (await rows<{ sub: string }>(b.chat, "SELECT sub FROM chat_secretaries ORDER BY at, sub")).map((r) => r.sub);
/** 現在擔任秘書的有誰。還沒指定過，就是有「總部秘書」職務的人。 */
export async function secretaries(b: Base, fresh = false): Promise<string[]> {
  const had = fresh ? undefined : b.mem.note<string[]>(MEM);
  if (had) return had;
  const [set, held] = await Promise.all([picked(b), holders(b, ["secretary"]).catch(() => [])]);
  const list = (set.length ? set : held).slice(0, HQ_MAX);
  b.mem.keep(MEM, list, 30_000);
  return list;
}
export async function setSecretaries(b: Base, list: string[]): Promise<void> {
  if (!list.length) return fail(400, "need_one", "至少要有一位秘書");
  if (list.length > HQ_MAX) return fail(400, "too_many", `秘書最多 ${HQ_MAX} 位`);
  await store(b, list);
}
/** 復原：放回原本那幾位；原本沒有指定過（空的），就回到「有總部秘書職務的人」。 */
export const undoSecretaries = (c: Ctx, d: { list: string[] }): Promise<void> => store(c, d.list);
async function store(b: Base, list: string[]): Promise<void> {
  const now = JSON.stringify(list);
  await write(b.chat, [
    st(b.chat, "DELETE FROM chat_secretaries WHERE sub NOT IN (SELECT value FROM json_each(?))", now),
    st(b.chat, "INSERT OR IGNORE INTO chat_secretaries (sub, at) SELECT value, ?2 FROM json_each(?1)", now, b.now),
  ]);
  b.mem.notes.delete(MEM);
}
export const isSecretary = async (b: Base, member: string): Promise<boolean> => (await secretaries(b)).includes(member);

/** 這次用誰的身分聊：?as=sec＝總部（每次都重新確認他現在是不是秘書），其他＝自己。 */
export async function speaker(c: Ctx, as: unknown = c.q("as")): Promise<{ id: string; hq: boolean }> {
  const me = c.self.id;
  if (as !== "sec") return { id: me, hq: false };
  if (!(await secretaries(c, c.writes)).includes(me)) return fail(403, "not_secretary", "只有擔任總部秘書的人可以用這個身分");
  return { id: HQ_ID, hq: true };
}
