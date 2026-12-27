/**
 * 大門：每款 App 的登入都從這裡走。
 *   GET /go/<line|google|apple>?app=learn&state=…&back=…   去那一家登入，回來帶一次性通行碼轉回 App
 *   GET /go/auto?app&state&back                             這個瀏覽器登入過就直接給通行碼，沒有就 none=1
 * 三家轉回來的網址（/login/…/callback）是在他們後台登記的，不可以改；新的大門、會員中心自己的頁、舊接法三種共用。
 * 走到一半的事全部記在保險箱的 codes（10 分鐘、只能用一次），網址上只有一串猜不到的字。
 */
import { inAppOf } from "../../../../packages/server-shared/src/in-app-ua.ts";
import { appOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { randomToken } from "../lib/crypto.ts";
import { fail } from "../lib/errors.ts";
import { countryOf, safePath, wasCookie } from "../lib/http.ts";
import { esc, page, redirect, withQuery } from "../lib/page.ts";
import { browserLogin, keepBrowser, sameBrowser } from "./browser.ts";
import { peekCode, takeCode } from "./codes.ts";
import { againUrl, brokenPage, count, type DoorFlow, finish, firstTime, type Flow, leave, passCode, providerButton, resume, type Returned, send, STATE, type Target, targetOf, toApp } from "./door.ts";
import { link, ownerOf, signUp, touch, whyBlocked } from "./identity.ts";
import { backOf } from "./marks.ts";
import { askConfirm, askNewcomer, linkTo } from "./newcomer.ts";
import { type Identity, isProvider, openProviders, type Provider, PROVIDER_NAME, SignInError, whoIs } from "./providers.ts";
import { relayBack } from "./relay.ts";

/** GET /go/<哪一家> */
export async function go(c: Ctx, req: Request, p: string): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const t = await targetOf(c, q);
  if (p === "auto") return auto(c, req, t);
  if (!isProvider(p) || !openProviders(c.env).includes(p)) return fail(404, "no_provider", "這個登入方式還沒有開放");
  // Google 不准在 LINE、Facebook 這些 App 自己的視窗裡登入，送過去只會看到一頁英文錯誤
  const inside = p === "google" ? inAppOf(req.headers.get("user-agent") ?? "") : null;
  if (inside) return insidePage(c, req, inside.app, t);
  const flow: DoorFlow = { t, p, nonce: randomToken(), ...(p === "google" ? { verifier: randomToken(48) } : {}), ...(q.get("claim") ? { claim: q.get("claim")! } : {}) };
  if (q.get("link")) {
    const code = t.way === "app" ? await takeCode(c, "link", q.get("link"), t.app) : null;
    if (!code?.member) return leave(t, { error: "expired" });
    flow.link = code.member;
  }
  return send(c, req, flow, q.get("stay") === "1");
}
async function auto(c: Ctx, req: Request, t: Target): Promise<Response> {
  const cur = await browserLogin(c, req);
  if (cur && !(await whyBlocked(c, cur.member_id))) return resume(c, req, cur, t);
  return t.way === "site" ? redirect(withQuery("/login", { return_to: t.to })) : redirect(toApp(t, { none: "1" }), [wasCookie(c.issuer, false)]);
}
/** POST /go/ask：同一家的 App 不用整頁跳轉，直接用網頁程式問「這個瀏覽器登入過嗎」。登入過就回通行碼。 */
export async function askPass(c: Ctx, req: Request, app: string, state: string): Promise<{ code: string | null; cookies: string[] }> {
  if (!STATE.test(state)) return fail(400, "bad_state", "少了 state");
  const cur = await browserLogin(c, req);
  if (!cur || (await whyBlocked(c, cur.member_id))) return { code: null, cookies: [wasCookie(c.issuer, false)] };
  const s = await keepBrowser(c, req, cur);
  return { code: await passCode(c, s, cur.member_id, app, { state, how: cur.how ?? "shared", authAt: cur.auth_at }), cookies: s.cookies };
}

/** 三家轉回來的地方。 */
export async function callback(c: Ctx, req: Request, p: Provider, q: Returned): Promise<Response> {
  const f = await takeCode<Flow>(c, "flow", q.state ?? "");
  if (!f || f.data.p !== p) return usedPage(c, req, p, q.state ?? "");
  const flow = f.data;
  if ("relay" in flow) return relayBack(c, flow, q);
  const { t } = flow;
  if (q.error || !q.code) {
    const cancelled = /denied|cancel/i.test(q.error ?? "");
    count(c, `${p}.${cancelled ? "cancel" : "fail"}`);
    // 「我來過」那條路按了取消：回去重新選，不要整個重來
    return flow.claim ? redirect(withQuery("/go/new", { k: flow.claim, how: "back" })) : leave(t, { error: cancelled ? "cancelled" : "failed" });
  }
  let who: Identity;
  try {
    who = await whoIs(c, p, q.code, flow, q.user ?? undefined);
  } catch (e) {
    if (!(e instanceof SignInError)) throw e;
    count(c, `${p}.fail`);
    console.error(JSON.stringify({ event: "signin.failed", provider: p, reason: e.message }));
    return leave(t, { error: "failed" });
  }
  count(c, `${p}.ok`);
  const mine = await sameBrowser(c, req, flow.mark);
  if (flow.link) return linked(c, req, flow, who, mine);
  const member = await ownerOf(c, who);
  if (flow.claim && mine) return claimed(c, req, flow, who, member);
  // 刪除過帳號又回來的：認得這個登入方式，不用再問「你以前來過嗎」
  if (!member) return mine && (await backOf(c, who)) ? firstTime(c, req, who, t) : askNewcomer(c, req, who, t);
  if (!mine) return askConfirm(c, req, who, member, t);
  touch(c, member, who);
  return finish(c, req, member, t, p);
}

/** 加一種登入方式：一定要是同一個瀏覽器出發又回來的；這個瀏覽器登入的不是那個帳號（網址是別人傳來的），先給他看清楚再按。 */
async function linked(c: Ctx, req: Request, flow: DoorFlow, who: Identity, mine: boolean): Promise<Response> {
  if (!mine) return leave(flow.t, { error: "other_browser" });
  const cur = await browserLogin(c, req);
  if (cur?.member_id !== flow.link && !(await ownerOf(c, who))) return askConfirm(c, req, who, flow.link!, flow.t, true);
  return linkTo(c, flow.link!, who, flow.t);
}
/** 他說「我來過」，並用以前的方式確認了一次：把新的登入方式接到原本的帳號。 */
async function claimed(c: Ctx, req: Request, flow: DoorFlow, who: Identity, owner: string | null): Promise<Response> {
  // 原本的帳號刪除過了：用以前的登入方式確認，一樣回到原本的編號
  const member = owner ?? ((await backOf(c, who)) ? (await signUp(c, who, countryOf(req), flow.t.way === "app" ? flow.t.app : null)).member : null);
  if (!member) return redirect(withQuery("/go/new", { k: flow.claim, how: "back", no: who.provider }));
  // 要接的那個新登入，也一定要是這個瀏覽器剛才留下的：別人把自己的代碼塞進網址，不能接到你的帳號
  const look = await peekCode<{ mark: string }>(c, "newcomer", flow.claim!);
  const n = look && (await sameBrowser(c, req, look.data.mark)) ? await takeCode<{ who: Identity }>(c, "newcomer", flow.claim!) : null;
  if (n && (await link(c, member, n.data.who, "back", member)) === "linked") count(c, "back.ok");
  touch(c, member, who);
  return finish(c, req, member, flow.t, who.provider);
}

/** 同一個登入結果又來一次（按上一頁、重新整理、手機自動重送）：剛才已經登入好了就接著走，不用重來。 */
async function usedPage(c: Ctx, req: Request, p: Provider, state: string): Promise<Response> {
  const f = await peekCode<Flow>(c, "flow", state, true);
  if (f && !("relay" in f.data) && !f.data.link) {
    const cur = (await sameBrowser(c, req, f.data.mark)) ? await browserLogin(c, req) : null;
    if (cur && cur.auth_at >= f.at) return resume(c, req, cur, f.data.t);
    return brokenPage("這一次登入已經過期了，再按一次就好。", againUrl(p, f.data.t), `用 ${PROVIDER_NAME[p]} 再登入一次`);
  }
  // 繳作業、點餐的登入：回到那一款，不要帶去別的地方
  const app = await appOf(c, f && "relay" in f.data ? f.data.relay.app : "learn");
  return brokenPage("這一次登入已經過期了，請回到 App 再按一次登入。", app?.url ?? "/", `回到${app?.name ?? "首頁"}`);
}
/** 在別的 App 自己的視窗裡，Google 不給登入：LINE 可以直接換到手機的瀏覽器，其他的教他怎麼按。 */
function insidePage(c: Ctx, req: Request, name: string, t: Target): Response {
  const others = openProviders(c.env).filter((p) => p !== "google").map((p) => providerButton(p, againUrl(p, t), `改用 ${PROVIDER_NAME[p]} 登入`)).join("");
  const url = new URL(req.url);
  url.searchParams.set("openExternalBrowser", "1");
  const out = name === "LINE" ? `<a class="btn" href="${esc(url.pathname + url.search)}">用手機的瀏覽器打開</a>` : "";
  return page({ title: "請用瀏覽器打開", body: `<h1>Google 不能在 ${esc(name)} 裡面登入</h1><p>${out ? "按下面這顆，換到手機的瀏覽器就可以了。" : "請按畫面角落的「…」，選「用瀏覽器開啟」。"}</p>${out}${others}` });
}

/** 會員中心自己的登入頁（用寰宇帳號登入別的網站、緊急頁）：三顆按鈕。 */
export function loginPage(c: Ctx, req: Request): Response {
  const q = new URL(req.url).searchParams;
  const to = q.get("return_to");
  const t: Target = { way: "site", to: safePath(to) ? to : "/" };
  const apple = /iPhone|iPad|Macintosh/.test(req.headers.get("user-agent") ?? "");
  const open = openProviders(c.env);
  const list = (apple ? ["apple", "line", "google"] : ["line", "apple", "google"]).filter((p): p is Provider => open.includes(p as Provider));
  const why = { cancelled: "剛才沒有登入，再按一次就好。", failed: "剛才沒有登入成功，請再試一次。" }[q.get("error") ?? ""];
  return page({ title: "登入", body: `<h1>登入寰宇會員</h1>${why ? `<p class="err">${why}</p>` : ""}${list.map((p) => providerButton(p, againUrl(p, t), `用 ${PROVIDER_NAME[p]} 登入`)).join("") || "<p>登入暫時不能用，請3分鐘後再試。</p>"}` });
}
