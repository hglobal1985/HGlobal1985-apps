/**
 * 整頁跳轉的登入：去會員中心、回來換成登入。帶回來的每一種結果寫在 apps/id/README.md「登入的大門」。
 *   GET /api/v3/session/start?via=line|google|apple&back=/原本那一頁
 *   GET /api/v3/session/callback
 * 這兩個網址是人直接打開的：不管發生什麼事，都要把人送回畫面，不可以停在一段錯誤文字。
 */
import { IdError, type NewSession } from "../../../../../packages/member-kit/src/types.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import { cookies, randomToken, redirect, setCookie } from "../../kernel/http.ts";
import { logError } from "../../kernel/log.ts";
import { SITES } from "../../shared.ts";
import { noteLogin } from "../ops/logins.ts";
import { deviceInfo, enter, putCookies, whoNow } from "./keep.ts";

/** 這一趟的記號，接在隨機字後面：h 從主畫面圖示出發、l 要加一種登入方式、r 已經自動重來過一次（只重來一次，才不會繞圈）。 */
type Trip = { home: boolean; link: boolean; again: boolean };
const newState = (t: Trip): string => {
  const mark = `${t.home ? "h" : ""}${t.link ? "l" : ""}${t.again ? "r" : ""}`;
  return randomToken(18) + (mark && `~${mark}`);
};
const tripOf = (state: string): Trip => {
  const mark = state.split("~")[1] ?? "";
  return { home: mark.includes("h"), link: mark.includes("l"), again: mark.includes("r") };
};

/** 送出去、還沒回來的登入（最多五筆：好幾個分頁一起登入也不會互相蓋掉）。第一次來的人會想一下，所以留兩小時。 */
const cookieName = (env: Env): string => (env.DEV === "1" ? "hg_go" : "__Host-hg_go");
const waiting = (c: Ctx): string[] => (cookies(c.req).get(cookieName(c.env)) ?? "").split(".").filter(Boolean);
const remember = (c: Ctx, list: string[]): void => putCookies(c, [setCookie(cookieName(c.env), list.slice(-5).join("."), { maxAge: list.length ? 7200 : 0, secure: c.env.DEV !== "1" })]);

/** 只能回到自己網站裡的一頁；登入頁和 API 不算。 */
export const safeBack = (p: string | null): string => (p && p.length <= 800 && /^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(p) && !/^\/(gate|auth|login|api)(?=[/?#]|$)/.test(p) ? p : "/");

const VIA = ["line", "google", "apple"];
export async function start(c: Ctx): Promise<Response> {
  const via = c.q("via") ?? "";
  const back = safeBack(c.q("back"));
  if (!VIA.includes(via)) return gate("failed", back);
  const link = c.q("link");
  return leave(c, via, back, { home: c.q("stay") === "1", link: !!link, again: false }, waiting(c), link ? { link } : {});
}
/** had＝之前送出去、還沒回來的那幾趟。 */
function leave(c: Ctx, via: string, back: string, trip: Trip, had: string[], more: Record<string, string> = {}): Response {
  const state = newState(trip);
  remember(c, [...had, state]);
  // stay：iPhone 主畫面圖示裡不可以跳去 LINE App，跳出去就回不來了
  return redirect(`${c.env.ID_URL ?? SITES.id}/go/${via}?${new URLSearchParams({ app: "learn", state, back, ...(trip.home ? { stay: "1" } : {}), ...more })}`);
}

/** 回到大門，說明為什麼沒有登入成功（字由大門那一頁寫）。 */
const gate = (why: "failed" | "expired" | "busy" | "off", back: string): Response => redirect(`/gate?${new URLSearchParams({ why, back })}`);
/** 回到原本那一頁，前台看到這個小記號就說一句話（說完就拿掉）。 */
function say(c: Ctx, what: string, back: string): Response {
  putCookies(c, [setCookie("hg_say", what, { maxAge: 120, httpOnly: false, secure: c.env.DEV !== "1" })]);
  return redirect(back);
}

export async function callback(c: Ctx): Promise<Response> {
  const back = safeBack(c.q("back"));
  try {
    const res = await arrive(c, back);
    if (/^\/gate\?why=(failed|expired|busy)&/.test(res.headers.get("location") ?? "")) noteLogin(c, false);
    return res;
  } catch (e) {
    c.after(logError(c, "登入回來", e), "記錄錯誤");
    noteLogin(c, false);
    return gate("busy", back);
  }
}
async function arrive(c: Ctx, back: string): Promise<Response> {
  const state = c.q("state") ?? "";
  const trip = tripOf(state);
  const others = waiting(c).filter((x) => x !== state);
  const mine = others.length < waiting(c).length;
  if (mine) remember(c, others);

  const code = c.q("code");
  if (code) return (mine ? await redeemCode(c, code, state, back, trip) : null) ?? again(c, back, trip, others);
  const linked = c.q("linked");
  if (linked && VIA.includes(linked)) return say(c, `linked.${linked}`, back);
  const error = c.q("error");
  // 按了取消、送出「請人幫我接回來」、本來就沒登入過：會員中心已經說清楚了，安靜地回去
  if (!error || error === "cancelled" || error === "claimed") return c.q("none") && trip.again ? gate("expired", back) : redirect(back);
  // 加登入方式的人本來就登入著，不可以把他帶到大門
  if (trip.link || error === "in_use" || error === "other_browser") return say(c, `link.${["in_use", "other_browser", "expired"].includes(error) ? error : "failed"}`, back);
  return gate(error === "expired" || error === "off" ? error : "failed", back);
}
/** 第一次來的人：登入完先填名字和身分，填好再回到原本那一頁（那一頁按返回也可以先逛逛）。綁 LINE 的那一頁要當場做完，不插隊。 */
const toSetup = (back: string): string => (/^\/(me\/join|line\/bind)(?=[/?#]|$)/.test(back) ? back : /^\/(join\/|$)/.test(back) ? "/me/join" : `/me/join?${new URLSearchParams({ back })}`);
/** 通行碼換成登入。回 null＝這張不能用（用過、過期）。會員中心剛好沒回答：等一下再試一次，還是沒有就請他再按。 */
async function redeemCode(c: Ctx, code: string, state: string, back: string, trip: Trip): Promise<Response | null> {
  const info = deviceInfo(c, trip.home);
  for (let i = 0; ; i++) {
    try {
      const me = await enter(c, await c.id.call<NewSession>("session/redeem", { code, state, ...info }), info.device);
      noteLogin(c, true);
      return redirect(me.needsSetup ? toSetup(back) : back, 303);
    } catch (e) {
      if (!(e instanceof IdError)) throw e;
      if (e.status < 500) return e.code === "account_off" ? gate("off", back) : null;
      if (i) return gate("busy", back);
      await new Promise((ok) => setTimeout(ok, 700));
    }
  }
}
/**
 * 通行碼不能用：網址又被打開一次、LINE 把人帶到另一個瀏覽器。
 * 已經登入好了就直接回去；不然自動再去會員中心一次（它記得這個瀏覽器剛登入過，會馬上再給一張），還是不行才請他再按。
 */
async function again(c: Ctx, back: string, trip: Trip, others: string[]): Promise<Response> {
  if (await whoNow(c).catch(() => null)) return redirect(back);
  return trip.again ? gate("expired", back) : leave(c, "auto", back, { ...trip, link: false, again: true }, others);
}
