/** 中心、總部、獎銜階梯：名冊給的，很少改。記憶體留一分鐘；名冊問不到就用 KV 裡最後一次成功的。 */
import type { RoleRow, Team } from "../../../../packages/member-kit/src/types.ts";
import { holds, type RankStep, type RoleCode, type Unit } from "../shared.ts";
import type { Base } from "./base.ts";
import { busy, fail } from "./http.ts";

async function kept<T extends unknown[]>(b: Base, name: string, ask: () => Promise<T>): Promise<T> {
  const slot = b.mem.slots.get(name);
  const age = slot ? Date.now() - Number(slot.stamp) : Infinity;
  const get = async (): Promise<T> => {
    const v = await ask();
    if (!v.length) throw new Error(`名冊回了空的清單：${name}`);
    // 內容沒變就沿用同一份：別的地方拿它當快取的鑰匙。
    const same = slot && JSON.stringify(slot.value) === JSON.stringify(v);
    b.mem.slots.set(name, { stamp: String(Date.now()), value: same ? slot.value : v });
    if (!same) b.after(b.env.SHARED.put(`org:${name}`, JSON.stringify(v)), `存 ${name}`);
    return (same ? slot.value : v) as T;
  };
  if (slot) {
    if (age > 60_000 && !b.mem.building.has(name)) {
      b.mem.building.add(name);
      b.after(get().catch(() => undefined).finally(() => b.mem.building.delete(name)), name);
    }
    return slot.value as T;
  }
  try {
    return await get();
  } catch {
    const old = await b.env.SHARED.get<T>(`org:${name}`, "json").catch(() => null);
    if (!old) return busy();
    // 用舊的，但馬上標成該更新了。
    b.mem.slots.set(name, { stamp: "0", value: old });
    return old;
  }
}
export const ranksOf = (b: Base): Promise<RankStep[]> => kept(b, "ranks", () => b.roster.ranks());
/** 全部單位（總部、系統、中心）；停用的也在，用之前看 active。 */
export const unitsList = (b: Base): Promise<Unit[]> => kept(b, "units", () => b.roster.units());
/** 已經併進別的中心的舊編號，會給併進去的那一個（以前分享的中心網址照樣打得開）。 */
export async function unitById(b: Base, id: string | null | undefined): Promise<Unit | null> {
  const list = id ? await unitsList(b) : [];
  return list.find((u) => u.id === id) ?? list.find((u) => u.was?.includes(id!)) ?? null;
}
/** 要存中心編號之前一定先確認：中心只能是會員中心有的。 */
export async function mustUnit(b: Base, id: string): Promise<Unit> {
  const u = await unitById(b, id);
  return u?.active ? u : fail(400, "bad_unit", "找不到這個中心，請從清單裡選");
}
/** 誰是總部、會長、音控…。名冊問不到就用上一次的名單：發通知的對象不可以因此漏掉（權限判斷不要用這一份，用 viewer.roles）。 */
export const rolesList = (b: Base): Promise<RoleRow[]> => kept(b, "roles", () => b.roster.roles());
/** 有這些職務的會員；給 unit＝那個中心的。 */
export async function holders(b: Base, roles: readonly RoleCode[], unit?: string): Promise<string[]> {
  return [...new Set((await rolesList(b)).filter((r) => holds(r, roles) && (unit === undefined || r.unit === unit)).map((r) => r.member))];
}
/** 總部＝超級管理員＋總部秘書。 */
export const hqMembers = (b: Base): Promise<string[]> => holders(b, ["super_admin", "secretary"]);

/**
 * 我的上線、下線、會後會小組：記五分鐘；名冊這一刻問不到就先用一小時內的上一次。
 * 從來沒問到過才丟出 RosterDown：呼叫的人要當成「暫時不知道」，不可以當成「不是他的團隊」。
 */
export async function teamOf(b: Base, id: string): Promise<Team> {
  const key = `team:${id}`;
  const had = b.mem.note<{ v: Team; at: number }>(key);
  if (had && Date.now() - had.at < 300_000) return had.v;
  try {
    const v = await b.roster.team(id);
    b.mem.keep(key, { v, at: Date.now() }, 3600_000);
    return v;
  } catch (e) {
    if (had) return had.v;
    throw e;
  }
}
