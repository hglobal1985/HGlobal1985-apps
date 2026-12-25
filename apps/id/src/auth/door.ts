/** 大門共用的部分：登入完要去哪裡、怎麼轉回去、出錯那幾頁。流程在 gate.ts、newcomer.ts。 */
import { backOf, mustApp, returnOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { batch, both, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { countryOf, safePath } from "../lib/http.ts";
import { esc, LOGO, page, redirect, withQuery } from "../lib/page.ts";
import { browserMark, keepBrowser, type Signed, signInBrowser } from "./browser.ts";
import { makeCode, putCode } from "./codes.ts";
import { signUp, whyBlocked } from "./identity.ts";
import type { Login } from "./logins.ts";
import { authorizeUrl, type Identity, type Provider } from "./providers.ts";

/** 登入完要去哪裡：某一款 App，或會員中心自己的一頁。 */
export type Target = { way: "app"; app: string; ret: string; state: string; back: string } | { way: "site"; to: string };
type Trip = {
  p: Provider; nonce: string; verifier?: string;
  /** 從哪個瀏覽器出發的（那個瀏覽器才有對應的 Cookie）。 */
  mark?: string;
  /** 已經登入的人要加一種登入方式：接到誰。 */
  link?: string;
  /** 他說「我來過」：要接回來的那個新登入（newcomer 代碼）。 */
  claim?: string;
};
/** 走到一半的登入：新的大門（t），或舊接法的轉送（relay）。 */
export type DoorFlow = Trip & { t: Target };
export type RelayFlow = Trip & { relay: { app: string; ret: string; state: string } };
export type Flow = DoorFlow | RelayFlow;
/** 三家轉回來時帶的東西；user＝Apple 第一次才給的名字。 */
export type Returned = { state: string | null; code: string | null; error: string | null; user?: string | null };

/** App 換登入用的通行碼裡面記了什麼。 */
export type Pass = { state: string; shared: string; how: string; authAt: string };
export const STATE = /^[\w.~-]{8,256}$/;

/** 登入成功失敗的次數（只有數字）：大門壞了看得出來。 */
export function count(c: Ctx, what: string): void {
  c.after(batch(c.vault, [st("INSERT INTO login_counts (hour, what, n) VALUES (?, ?, 1) ON CONFLICT (hour, what) DO UPDATE SET n = n + 1", c.at.slice(0, 13), what)]));
}

/** 從網址看出「登入完要去哪裡」。 */
export async function targetOf(c: Ctx, q: URLSearchParams): Promise<Target> {
  const to = q.get("to");
  if (to !== null) return { way: "site", to: safePath(to) ? to : "/" };
  const app = await mustApp(c, q.get("app"));
  const state = q.get("state") ?? "";
  if (!STATE.test(state)) return fail(400, "bad_state", "登入網址不完整，請回到 App 再按一次登入");
  return { way: "app", app: app.id, ret: returnOf(app, q.get("ret")), state, back: backOf(q.get("back")) };
}
/** 同一趟登入再走一次的網址（換一種登入方式、重新來過都用它）。 */
export const againUrl = (p: Provider | "auto", t: Target, more: Record<string, string> = {}): string =>
  withQuery(`/go/${p}`, t.way === "site" ? { to: t.to, ...more } : { app: t.app, state: t.state, back: t.back, ret: t.ret, ...more });
/** 轉回 App 時一定帶著 state 和原本那一頁。 */
export const toApp = (t: Extract<Target, { way: "app" }>, q: Record<string, string>): string => withQuery(t.ret, { ...q, state: t.state, back: t.back });

/** 把人送去那一家登入。stay＝不要跳到 LINE App（iPhone 主畫面圖示：跳出去就回不到原本的圖示了）。 */
export async function send(c: Ctx, req: Request, flow: Flow, stay = false): Promise<Response> {
  const b = "relay" in flow ? null : await browserMark(c, req);
  const app = "relay" in flow ? flow.relay.app : flow.t.way === "app" ? flow.t.app : null;
  const state = await putCode(c, { kind: "flow", seconds: 600, app, data: { ...flow, ...(b ? { mark: b.mark } : {}) } });
  const url = await authorizeUrl(c, flow.p, { state, nonce: flow.nonce, verifier: flow.verifier });
  return redirect(stay && flow.p === "line" ? `${url}&disable_ios_auto_login=true` : url, b ? [b.cookie] : []);
}

/** 發一張通行碼：60 秒、只能用一次、只有這款 App 拿著同一個 state 才換得到。和登入這個瀏覽器的寫入放同一批。 */
export async function passCode(c: Ctx, s: Signed, member: string, app: string, data: Omit<Pass, "shared">): Promise<string> {
  const x = await makeCode(c, { kind: "pass", seconds: 60, member, app, data: { ...data, shared: s.login } satisfies Pass });
  await both(c, "signin", [...s.vault, x.stmt], s.roster);
  return x.code;
}

/** 登入好了：在這個瀏覽器記下來，帶通行碼轉回去。 */
export async function finish(c: Ctx, req: Request, member: string, t: Target, how: string): Promise<Response> {
  if (await whyBlocked(c, member)) return offPage(t);
  const s = await signInBrowser(c, req, member, how);
  if (t.way === "app") return redirect(toApp(t, { code: await passCode(c, s, member, t.app, { state: t.state, how, authAt: c.at }) }), s.cookies, 303);
  await both(c, "signin", s.vault, s.roster);
  return redirect(t.to, s.cookies, 303);
}
/** 這個瀏覽器已經登入了：直接給通行碼轉回去。 */
export async function resume(c: Ctx, req: Request, cur: Login, t: Target): Promise<Response> {
  if (t.way === "site") return redirect(t.to);
  const s = await keepBrowser(c, req, cur);
  return redirect(toApp(t, { code: await passCode(c, s, cur.member_id, t.app, { state: t.state, how: cur.how ?? "shared", authAt: cur.auth_at }) }), s.cookies);
}
/** 沒有登入成功（按取消、出錯），或加好了一種登入方式：帶著結果回到 App，由 App 說明。 */
export function leave(t: Target, q: { error: string } | { linked: string }): Response {
  if (t.way === "app") return redirect(toApp(t, q));
  return "linked" in q ? redirect(t.to) : redirect(withQuery("/login", { return_to: t.to, error: q.error }));
}
/** 他說「我第一次來」：開新帳號。 */
export async function firstTime(c: Ctx, req: Request, who: Identity, t: Target): Promise<Response> {
  const r = await signUp(c, who, countryOf(req), t.way === "app" ? t.app : null);
  if (r.isNew) count(c, "new");
  return finish(c, req, r.member, t, who.provider);
}

export const providerButton = (p: Provider, href: string, label: string): string => `<a class="btn ${p}" href="${esc(href)}">${LOGO[p]}<span>${esc(label)}</span></a>`;
export const brokenPage = (text: string, href: string, label: string, status = 400): Response =>
  page({ title: "登入沒有完成", status, body: `<h1>登入沒有完成</h1><p>${esc(text)}</p><a class="btn" href="${esc(href)}">${esc(label)}</a>` });
const offPage = (t: Target): Response =>
  page({ title: "帳號停用中", status: 403, body: `<h1>這個帳號停用中</h1><p>想恢復使用，請聯絡你的上手或中心的窗口。</p><a class="btn plain" href="${esc(t.way === "app" ? toApp(t, { error: "off" }) : "/")}">知道了</a>` });
