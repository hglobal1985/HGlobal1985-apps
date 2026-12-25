/**
 * 舊接法的登入轉送（繳作業、點餐在用，網址和格式都不可以改）：
 *   GET /auth/<google|line|apple>/start?app_id&nonce&return&state  →  去那一家登入  →  帶 id_token 回到 App 登記過的網址
 * App 再拿 id_token 去 POST /v1/auth/<哪一家> 換自己的登入憑證（v1/auth.ts）。
 */
import { appOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { epoch, signingKeys, signJwt } from "../lib/jwt.ts";
import { esc, page } from "../lib/page.ts";
import { count, type RelayFlow, type Returned, send } from "./door.ts";
import { googleToken, isProvider, openProviders, type Provider, PROVIDER_NAME, SignInError, whoIs } from "./providers.ts";

/** LINE、Apple 登入後交給 App 的憑證：會員中心自己簽的，10 分鐘。 */
export const IDP = "idp+jwt";
const NONCE = /^[a-f0-9]{64}$/;
const APP_STATE = /^[\w.~-]{0,256}$/;

/** 這個轉回網址能不能用：deep＝手機 App 登記過的網址；web＝登記過的網站裡的任何一頁。 */
export function allowedReturn(app: { origins: string[]; returns: string[] }, ret: string): "deep" | "web" | null {
  if (app.returns.includes(ret)) return "deep";
  if (ret.length > 300 || !ret.startsWith("https://") || ret.includes("#")) return null;
  try {
    const u = new URL(ret);
    return !u.username && !u.password && app.origins.includes(u.origin) ? "web" : null;
  } catch {
    return null;
  }
}
const problem = (text: string, status = 400): Response => page({ title: "登入沒有完成", status, body: `<h1>登入沒有完成</h1><p>${esc(text)}</p><p class="dim">請回到 App 再試一次。</p>` });

export async function startRelay(c: Ctx, req: Request, p: string): Promise<Response> {
  if (!isProvider(p)) return problem("沒有這種登入方式。", 404);
  const q = new URL(req.url).searchParams;
  const [ret, state, nonce] = [q.get("return") ?? "", q.get("state") ?? "", q.get("nonce") ?? ""];
  const app = await appOf(c, q.get("app_id"));
  if (!app || !allowedReturn(app, ret)) return problem("這個 App 沒有登記這個登入回傳網址。");
  if (!NONCE.test(nonce) || !APP_STATE.test(state)) return problem("登入參數不正確。");
  if (app.state !== "on") return problem("這個 App 目前無法使用。", 403);
  if (!openProviders(c.env).includes(p)) return problem(`${PROVIDER_NAME[p]} 登入尚未設定。`, 503);
  return send(c, req, { relay: { app: app.id, ret, state }, p, nonce });
}

export async function relayBack(c: Ctx, flow: RelayFlow, q: Returned): Promise<Response> {
  const { relay, p } = flow;
  // 登記改了就馬上生效：回來時再對一次
  const app = await appOf(c, relay.app);
  const kind = app?.state === "on" ? allowedReturn(app, relay.ret) : null;
  if (!app || !kind) return problem("登入逾時，請回到 App 再試一次。");
  let token: string | null = null;
  let error = (q.error || "unknown_error").slice(0, 64);
  if (q.code && !q.error) {
    try {
      token = p === "google" ? await googleToken(c, q.code) : await idpToken(c, p, q.code, flow.nonce, relay.app, q.user ?? undefined);
    } catch (e) {
      if (!(e instanceof SignInError)) throw e;
      error = "sign_in_failed";
    }
  }
  count(c, `${p}.${token ? "ok" : /denied|cancel/i.test(error) ? "cancel" : "fail"}`);
  const result = new URLSearchParams(token ? { id_token: token, state: relay.state, provider: p } : { error: error.replace(/[^\w.-]/g, "_"), state: relay.state, provider: p });
  return backPage(token ? "登入完成" : "登入未完成", "正在回到 App…", `${relay.ret}${kind === "web" ? "#" : "?"}${result}`);
}
async function idpToken(c: Ctx, p: Provider, code: string, nonce: string, app: string, user?: string): Promise<string> {
  const who = await whoIs(c, p, code, { nonce }, user);
  const iat = epoch(c.now);
  return signJwt({ iss: c.issuer, aud: c.issuer, app, prv: p, sub: who.sub, email: who.email, ev: who.emailOk, pe: who.relay === true, name: who.name, picture: who.picture, nonce, iat, exp: iat + 600 }, (await signingKeys(c.env)).current, IDP);
}
/** 自動接著走的一頁；網頁程式不能用時，按一下也可以。 */
export const backPage = (title: string, text: string, href: string): Response =>
  page({ title, body: `<h1>${esc(title)}</h1><p>${esc(text)}</p><a id="back" class="btn" href="${esc(href)}">回到 App</a>`, script: `location.replace(document.getElementById("back").href)` });
