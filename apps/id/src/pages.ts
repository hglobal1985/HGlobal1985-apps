/**
 * 舊會員中心的網頁：網頁拿掉了，網址還是要打得開（印出去的、別的 App 連過來的）。
 * 看網址就知道要去哪裡，一律轉去行動大學對應的頁；給程式讀的（/v1、/oauth、/badges、/.well-known…）不在這裡。
 */
import { SITES } from "../../../packages/shared/src/sites.ts";
import type { Ctx } from "./env.ts";
import { row } from "./lib/db.ts";

const ACCOUNT = "/me/settings/account";
const PROFILE = "/me/settings/profile";
const PLACES: Record<string, string> = {
  "": "/me", my: "/me", "my/edit": PROFILE, notifications: "/chat?tab=notices", apps: "/me/apps", "privacy/amway": "/privacy#member-center",
  // 給 App 商店填的「怎麼刪除帳號」
  "delete-account": ACCOUNT, "my/delete": ACCOUNT,
};
/** 會員編號的頁：1000007、TW1000007-1。 */
const NUMBER = "[A-Za-z]{0,3}\\d[A-Za-z0-9-]{0,24}";
/** 轉去哪裡；不認得就回 null。 */
export async function movedTo(c: Ctx, path: string): Promise<string | null> {
  const p = path.replace(/^\/+|\/+$/g, "");
  const to = Object.hasOwn(PLACES, p) ? PLACES[p]! : /^(privacy|support)$/.test(p) ? `/${p}` : /^admin(\/|$)/.test(p) ? "/admin" : new RegExp(`^my/${NUMBER}/edit$`).test(p) ? PROFILE : null;
  const who = new RegExp(`^(?:my/)?(${NUMBER})$`).exec(p)?.[1];
  if (to || !who) return to && SITES.learn + to;
  // 舊網址可以只寫數字，新的一律有國碼：查一下是哪一國的，查不到就當台灣
  const country = /^\d/.test(who) ? ((await row<{ country: string }>(c.roster, "SELECT country FROM dist_numbers WHERE number = ? LIMIT 1", who.split("-")[0]!))?.country ?? "TW") : "";
  return `${SITES.learn}/${country}${who}`;
}
