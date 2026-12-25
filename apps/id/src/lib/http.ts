/** Cookie、網址、裝置名稱這些和瀏覽器打交道的小工具。 */
import type { RateLimit } from "../../../../packages/shared/src/cloud.ts";

export const DAY = 86_400;
/** 瀏覽器最多讓 Cookie 活 400 天；每次用到就重新算起，等於不會過期。 */
export const KEEP = 400 * DAY;

/**
 * 會員中心自己的 Cookie。__Host- 開頭是瀏覽器規定的寫法：只有這個網域拿得到、別的網站蓋不掉；網頁程式也讀不到。
 * 本機是 http，瀏覽器不收這種名字，所以只有本機用普通的名字。名字不可以改，改了大家都會被登出。
 */
export const COOKIE = { sso: "hgid_sso", session: "hgid_session", flow: "hgid_flow" } as const;
type CookieKey = keyof typeof COOKIE;
const isLocal = (issuer: string): boolean => issuer.startsWith("http://");
const nameOf = (issuer: string, key: CookieKey): string => `${isLocal(issuer) ? "" : "__Host-"}${COOKIE[key]}`;

export function cookieOf(req: Request, issuer: string, key: CookieKey): string | null {
  const name = nameOf(issuer, key);
  const hit = (req.headers.get("cookie") ?? "").split(/;\s*/).find((x) => x.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) || null : null;
}
export const setCookie = (issuer: string, key: CookieKey, value: string, seconds: number): string => `${nameOf(issuer, key)}=${value}; Path=/;${isLocal(issuer) ? "" : " Secure;"} HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
export const dropCookie = (issuer: string, key: CookieKey): string => setCookie(issuer, key, "", 0);

/**
 * 全部寰宇 App 都讀得到的小記號「這個瀏覽器登入過」。它不是憑證，只用來決定要不要來問一聲「我是誰」：
 * 沒有記號的訪客，打開 App 就不用多等這一下。
 */
export const WAS = "hg_was";
export function wasCookie(issuer: string, on: boolean): string {
  const parent = parentDomain(issuer);
  return `${WAS}=${on ? "1" : ""}; Path=/;${parent ? ` Domain=${parent};` : ""}${isLocal(issuer) ? "" : " Secure;"} SameSite=Lax; Max-Age=${on ? KEEP : 0}`;
}

/** id.hglobal1985.com → hglobal1985.com；本機沒有上一層，回 null。 */
export function parentDomain(issuer: string): string | null {
  const parent = new URL(issuer).hostname.split(".").slice(1).join(".");
  return parent.includes(".") ? parent : null;
}
/** 兩個網址是不是同一家（id.hglobal1985.com 和 learn.hglobal1985.com）：是的話，瀏覽器才會把會員中心的 Cookie 一起帶來。 */
export function sameFamily(origin: string, issuer: string): boolean {
  try {
    const [a, b, parent] = [new URL(origin), new URL(issuer), parentDomain(issuer)];
    if (a.origin === b.origin) return true;
    return parent ? a.protocol === "https:" && a.hostname.endsWith(`.${parent}`) : a.hostname === b.hostname;
  } catch {
    return false;
  }
}

/** 只能轉回自己網站裡的路徑：開頭一個「/」，不可以是「//別的網站」。 */
export const safePath = (p: unknown): p is string => typeof p === "string" && p.length <= 800 && /^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(p);

/** 要寫入的請求一定要從自己的網頁送出來。 */
export const fromSelf = (req: Request, issuer: string): boolean => {
  const origin = req.headers.get("origin");
  return origin && origin !== "null" ? origin === new URL(issuer).origin : req.headers.get("sec-fetch-site") === "same-origin";
};

/** 次數限制。計數的服務自己壞掉時放行：它是防亂打的，不是門鎖。 */
export async function allowed(limit: RateLimit | undefined, key: string): Promise<boolean> {
  if (!limit) return true;
  try {
    return (await limit.limit({ key })).success;
  } catch {
    return true;
  }
}
export const ipOf = (req: Request): string => req.headers.get("cf-connecting-ip") ?? "unknown";
export const countryOf = (req: Request): string => {
  const cc = (req as Request & { cf?: { country?: string } }).cf?.country ?? "TW";
  return /^[A-Z]{2}$/.test(cc) && cc !== "XX" && cc !== "T1" ? cc : "TW";
};

/** 裝置的名字（給本人在「登入與裝置」看的）。App 有給就用 App 給的，沒有就從瀏覽器資訊猜一個大概。 */
export function deviceName(given: unknown, ua: string | null): string | null {
  const name = typeof given === "string" ? given.replace(/\p{Cc}/gu, "").trim().slice(0, 80) : "";
  if (name) return name;
  if (!ua) return null;
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh|Windows|Linux|CrOS/.test(ua) ? "電腦" : "其他裝置";
  const where = /\bLine\//i.test(ua) ? "LINE 內建瀏覽器" : /FBAN|FBAV|FB_IAB/.test(ua) ? "Facebook 內建瀏覽器" : /Instagram/.test(ua) ? "Instagram 內建瀏覽器" : /MicroMessenger/.test(ua) ? "微信內建瀏覽器" : "瀏覽器";
  return `${device} ${where}（自動判斷）`;
}
