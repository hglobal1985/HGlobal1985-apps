/**
 * 舊接法的 App 網頁和「這個瀏覽器登入的是誰」。
 * App 網頁和會員中心是同一家網域時，叫 /v1/auth/* 會帶上會員中心的 Cookie：登入、每次換憑證都順手把 Cookie 補上、延長，
 * App 自己存的登入被瀏覽器清掉時，才能默默接回來（sso/restore），不用再登入一次。
 */
import { type App, appOf } from "../apps.ts";
import { renew } from "../auth/browser.ts";
import { cookieFor, endGroups, findOld, liveById, makeLogin } from "../auth/logins.ts";
import { batch, st } from "../lib/db.ts";
import { cookieOf, deviceName, dropCookie, sameFamily, wasCookie } from "../lib/http.ts";
import { safeText } from "../lib/safe.ts";
import type { Call } from "./call.ts";

/** 這次是不是從這款 App 登記過的網頁來的（同一家網域，才讀寫得到 Cookie）。 */
export function fromAppPage(x: Call, app: App): boolean {
  const origin = x.req.headers.get("origin");
  return !!origin && app.origins.includes(origin) && sameFamily(origin, x.c.issuer);
}
/** 這個瀏覽器現在的共用登入。 */
export async function browserShared(x: Call) {
  const token = cookieOf(x.req, x.c.issuer, "sso");
  const login = token ? await findOld(x.c, token, "shared", "cookie") : null;
  return token && login ? { token, login } : null;
}
export const dropShared = (x: Call): string[] => [dropCookie(x.c.issuer, "sso"), wasCookie(x.c.issuer, false)];

/** 記住（或延長）這個瀏覽器登入的是誰。這裡出任何錯都不影響登入本身。 */
export async function rememberBrowser(x: Call, app: App, me: { id: string; member: string; shared: string | null }): Promise<void> {
  const { c } = x;
  if (!fromAppPage(x, app)) return;
  try {
    const cur = await browserShared(x);
    if (cur?.login.member_id === me.member) {
      x.cookies.push(...renew(c, cur.token));
      if (!me.shared) await batch(c.vault, [st("UPDATE logins SET shared = ? WHERE id = ? AND shared IS NULL", cur.login.id, me.id)]);
      return;
    }
    const own = me.shared ? await liveById(c, me.shared, "shared") : null;
    if (own?.member_id === me.member && !own.hash2) {
      const k = await cookieFor(c, own.id);
      await batch(c.vault, [k.stmt]);
      return void x.cookies.push(...renew(c, k.token));
    }
    // 還沒有共用登入，或那一筆已經是另一個瀏覽器的（同一支手機的 Safari 和主畫面圖示）：另外開一筆，互不干擾
    const fresh = await makeLogin(c, { member: me.member, kind: "shared", how: "app", device: deviceName(null, x.req.headers.get("user-agent")), platform: "web", cookie: true });
    await batch(c.vault, [fresh.stmt, st("UPDATE logins SET shared = ? WHERE id = ?", fresh.id, me.id)]);
    x.cookies.push(...renew(c, fresh.token));
  } catch (e) {
    console.error("沒有記住這個瀏覽器（登入照常）：", safeText((e as Error).message));
  }
}
/** 他自己按登出：這個瀏覽器的記號也拿掉，之後不會又被默默登入回來；同一個瀏覽器的其他 App 一起登出。 */
export async function forgetBrowser(x: Call, appId: string, member: string): Promise<void> {
  const app = await appOf(x.c, appId);
  if (!app || !fromAppPage(x, app)) return;
  const cur = await browserShared(x);
  x.cookies.push(...dropShared(x));
  if (cur?.login.member_id === member) await endGroups(x.c, member, [cur.login.id], "logout");
}
