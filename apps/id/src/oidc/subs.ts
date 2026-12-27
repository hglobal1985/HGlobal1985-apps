/**
 * 給「用寰宇帳號登入」的網站的固定編號（sub）。第一次給的是哪個，以後就一直是那個：會員中心合併帳號，網站那邊也不會變成新的人。
 * 合併、拆回時跟著人搬（tables.ts 的 oauth_subs）。
 */
import type { Ctx } from "../env.ts";
import { newUuid } from "../lib/crypto.ts";
import { batch, rows, st } from "../lib/db.ts";

/** 這個人在這個網站有過的編號，最早的在前面。平常只有一個；兩個帳號都用過這個網站、後來合併了，才會有兩個以上。 */
export const subsOf = async (c: Ctx, client: string, member: string): Promise<string[]> =>
  (await rows<{ sub: string }>(c.vault, "SELECT sub FROM oauth_subs WHERE member_id = ? AND client = ? ORDER BY at, sub", member, client)).map((x) => x.sub);

/** 同上；第一次來的先記下來（用會員編號，已經是別人的就給一個全新的）。 */
export async function giveSubs(c: Ctx, client: string, member: string): Promise<string[]> {
  for (const sub of [null, member, newUuid(c.now.getTime())]) {
    if (sub) await batch(c.vault, [st("INSERT OR IGNORE INTO oauth_subs (id, client, sub, member_id, at) VALUES (?, ?, ?, ?, ?)", `${client}.${sub}`, client, sub, member, c.at)]);
    const all = await subsOf(c, client, member);
    if (all.length) return all;
  }
  throw new Error("固定編號記不下來");
}
/** 其他用過的編號：只有真的有才給。 */
export const previous = (all: string[], sub: string): { previous_subs?: string[] } => {
  const rest = all.filter((x) => x !== sub);
  return rest.length ? { previous_subs: rest } : {};
};
