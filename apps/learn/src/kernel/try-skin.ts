/**
 * 後台「節日佈景」的試用：只有按的那支手機穿上那一款，記在 Cookie，一天後自己結束（杜杜龍 2027-01-02）。
 * 只換看得到的畫面。寄信、LINE、給其他 App 的一律照正式的檔期（domains/core/festivals.ts 的 runsAt、skinAt），不可以用這裡的。
 */
import { isSkin, type Run, runsOf, type SkinId, tryRun } from "../shared.ts";
import type { Ctx } from "./ctx.ts";

const COOKIE = "hg_skin";
export const tryCookie = (id: SkinId | null): string => `${COOKIE}=${id ?? ""}; Path=/; Max-Age=${id ? 86_400 : 0}; Secure; SameSite=Lax`;
export function triedSkin(c: Pick<Ctx, "req">): SkinId | null {
  const id = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(c.req.headers.get("cookie") ?? "")?.[1];
  return isSkin(id) ? id : null;
}
/** 這個人看到的檔期：正在試用就只有那一款。 */
export async function runsSeen(c: Ctx): Promise<Run[]> {
  const id = triedSkin(c);
  return id ? [tryRun(id)] : runsOf((await c.settings("festivals")).list, c.ms);
}
