/** 會員中心的公開網址（id.hglobal1985.com）：大門、舊接法、舊網址轉址。App 之間的內部連線在 internal.ts。 */
import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
import { UPGRADING_HINT, UPGRADING_TITLE } from "../../../packages/shared/src/errors.ts";
import { SITES } from "../../../packages/shared/src/sites.ts";
import { appOf, appOfOrigin } from "./apps.ts";
import { peekCode, putCode, takeCode } from "./auth/codes.ts";
import type { Flow, Returned } from "./auth/door.ts";
import { askPass, callback, go, loginPage } from "./auth/gate.ts";
import { confirmPage, helpPage, newcomerPage, postConfirm, postFirst, postHelp } from "./auth/newcomer.ts";
import { keysPage, keysPost } from "./auth/keys.ts";
import type { Provider } from "./auth/providers.ts";
import { startRelay } from "./auth/relay.ts";
import { closedOutside, isClosed } from "./closed.ts";
import { emergencyPage, emergencyPost } from "./emergency.ts";
import { type Ctx, type Deps, type Env, makeCtx } from "./env.ts";
import { handoffText } from "./handoff.ts";
import { avatarImage, badgeImage, linkImage, platformImage } from "./images.ts";
import { dressed } from "./lib/dress.ts";
import { Fail, failBody } from "./lib/errors.ts";
import { allowed, ipOf } from "./lib/http.ts";
import { esc, page, redirect } from "./lib/page.ts";
import { authorize } from "./oidc/authorize.ts";
import { clientOf } from "./oidc/client.ts";
import { discovery, jwks } from "./oidc/info.ts";
import { oauthLogout, postLogout } from "./oidc/logout.ts";
import { tokenFetch } from "./oidc/token.ts";
import { outsideFetch } from "./outside.ts";
import { movedTo } from "./pages.ts";
import { v1 } from "./v1/index.ts";
import { adoptPage, checkPage, logoutPage } from "./v1/sso.ts";

type Handler = (c: Ctx, req: Request, m: string[]) => Promise<Response> | Response;
/** [方法, 網址, 做什麼]；括號裡的字依序放進 m。 */
const ROUTES: [string, RegExp, Handler][] = [
  ["GET", /^\/go\/(line|google|apple|auto)$/, (c, req, m) => go(c, req, m[0]!)],
  ["POST", /^\/go\/ask$/, ask],
  ["OPTIONS", /^\/go\/ask$/, async (c, req) => new Response(null, { status: 204, headers: await askHeaders(c, req) })],
  ["GET", /^\/go\/new$/, newcomerPage],
  ["POST", /^\/go\/first$/, postFirst],
  ["GET", /^\/go\/confirm$/, confirmPage],
  ["POST", /^\/go\/confirm$/, postConfirm],
  ["GET", /^\/go\/help$/, (c, req) => helpPage(c, req)],
  ["POST", /^\/go\/help$/, postHelp],
  ["GET", /^\/login$/, loginPage],
  ["GET", /^\/login\/(line|google|apple)\/callback$/, returned],
  ["POST", /^\/login\/apple\/callback$/, applePost],
  ["GET", /^\/auth\/(line|google|apple)\/start$/, (c, req, m) => startRelay(c, req, m[0]!)],
  ["GET", /^\/auth\/sso\/check$/, checkPage],
  ["GET", /^\/auth\/sso\/adopt$/, adoptPage],
  ["GET", /^\/auth\/sso\/logout$/, logoutPage],
  ["GET", /^\/oauth\/authorize$/, (c, req) => authorize(c, req)],
  ["GET", /^\/(?:oauth\/)?logout$/, (c, req) => oauthLogout(c, req)],
  ["POST", /^\/oauth\/logout$/, (c, req) => postLogout(c, req)],
  ["GET", /^\/emergency$/, (c, req) => emergencyPage(c, req)],
  ["POST", /^\/emergency$/, (c, req) => emergencyPost(c, req)],
  ["GET", /^\/keys$/, (c, req) => keysPage(c, req)],
  ["POST", /^\/keys$/, (c, req) => keysPost(c, req)],
];

/** 圖片（一頁就有好幾十張）和程式自己會來拿的說明：不算在「太多次」裡。 */
const FREE: [RegExp, Handler][] = [
  [/^\/version$/, (c) => Response.json({ service: "hglobal-id", sha: c.env.SHA ?? null, closed: isClosed(c.env) }, { headers: { "cache-control": "no-store" } })],
  [/^\/oauth\/jwks$/, jwks],
  [/^\/\.well-known\/openid-configuration$/, discovery],
  [/^\/handoff\/([a-z0-9-]{1,32})$/, handoff],
  [/^\/avatar\/([\w-]{1,64})$/, avatarImage],
  [/^\/badges\/(?:(\w{1,40})\/)?(\w{1,40})\.png$/, badgeImage],
  [/^\/icons\/social\/platform\/([\w%-]{1,60})$/, platformImage],
  [/^\/icons\/social\/link\/([\w-]{1,64})$/, linkImage],
];

/** 緊急頁、救援金鑰頁是管理用的，不跟著佈景換。 */
const PLAIN = /^\/(?:emergency|keys)$/;

export async function publicFetch(req: Request, env: Env, exec: ExecutionContext, deps?: Deps): Promise<Response> {
  const c = makeCtx(env, exec, deps);
  const path = new URL(req.url).pathname;
  // 停機時只留版本網址；其他一律 503，絕對不可以是 401（App 會把 401 當成登出）
  if (isClosed(env) && path !== "/version") return secure(await dressed(c, closedOutside(req, env)));
  if (path.startsWith("/v1/")) return secure(await v1(c, req));
  if (path.startsWith("/out/") && req.method === "POST") return secure(await outsideFetch(req, env, exec, deps));
  if (path === "/oauth/token" || path === "/oauth/userinfo") return secure(await tokenFetch(c, req, path));
  try {
    const method = req.method === "HEAD" ? "GET" : req.method;
    for (const [re, run] of method === "GET" ? FREE : []) {
      const hit = re.exec(path);
      if (hit) return secure(await run(c, req, hit.slice(1)));
    }
    for (const [m, re, run] of ROUTES) {
      const hit = m === method ? re.exec(path) : null;
      if (!hit) continue;
      if (!(await allowed(env.RL_AUTH, `gate:${ipOf(req)}`))) throw new Fail(429, "rate_limited", "太多次了，請等一分鐘再試");
      const res = await run(c, req, hit.slice(1));
      return secure(PLAIN.test(path) ? res : await dressed(c, res, req.url));
    }
    const to = method === "GET" ? await movedTo(c, path) : null;
    // 302 不是 301：瀏覽器記住 301 就改不回來了
    if (to) return secure(redirect(to + (to.includes("?") || to.includes("#") ? "" : new URL(req.url).search)));
    throw new Fail(404, "not_found", "找不到這一頁");
  } catch (e) {
    return secure(await dressed(c, errorPage(e)));
  }
}
/** 串接說明：公開的純文字，裡面沒有鑰匙。做 App 的人（多半是另一個 AI）每次都來讀最新的。 */
async function handoff(c: Ctx, _req: Request, m: string[]): Promise<Response> {
  const app = await appOf(c, m[0]);
  const site = app?.kind === "login" ? await clientOf(c, app.id) : null;
  const text = app ? handoffText(app, c.issuer, site?.returns, site?.scopes.includes("email")) : "這款 App 還沒有在會員中心登記。";
  return new Response(text, { status: app ? 200 : 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" } });
}
/** 每一個回應都帶的安全標頭。 */
function secure(res: Response): Response {
  const out = new Response(res.body, res);
  const add = (k: string, v: string) => out.headers.has(k) || out.headers.set(k, v);
  add("x-content-type-options", "nosniff");
  add("referrer-policy", "no-referrer");
  add("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
  out.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return out;
}
function errorPage(e: unknown): Response {
  const x = failBody(e);
  const busy = x.status >= 500;
  return page({ title: busy ? UPGRADING_TITLE : "請再試一次", status: x.status, body: busy ? `<h1>${UPGRADING_TITLE}</h1><p>${UPGRADING_HINT}</p>` : `<h1>${esc(x.message)}</h1><a class="btn" href="${SITES.learn}">回到寰宇行動大學</a>`, headers: x.status === 503 ? { "retry-after": "5" } : {} });
}

/** 三家轉回來。 */
const read = (q: URLSearchParams): Returned => ({ state: q.get("state"), code: q.get("code"), error: q.get("error"), user: q.get("user") });
async function returned(c: Ctx, req: Request, m: string[]): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const p = m[0] as Provider;
  // Apple 換過手的（applePost）：內容放在一次性代碼裡，網址上看不到名字
  const hop = p === "apple" ? q.get("k") : null;
  if (hop) return callback(c, req, p, (await takeCode<Returned>(c, "challenge", hop))?.data ?? read(q));
  return callback(c, req, p, read(q));
}
/**
 * Apple 用別的網站送出表單的方式把結果送回來，瀏覽器這時不會帶上我們的 Cookie，認不出是哪個瀏覽器出發的。
 * 所以先收下來，再用同一個網址轉一次自己的頁，Cookie 就帶得到了。舊接法用不到 Cookie，直接做完。
 */
async function applePost(c: Ctx, req: Request): Promise<Response> {
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) throw new Fail(413, "too_big", "內容太大");
  const q = read(new URLSearchParams(await req.text()));
  const f = await peekCode<Flow>(c, "flow", q.state ?? "");
  if (f && "relay" in f.data) return callback(c, req, "apple", q);
  const k = await putCode(c, { kind: "challenge", seconds: 300, data: q });
  return page({ title: "登入中", body: `<p>登入中…</p><a id="back" class="btn" href="/login/apple/callback?k=${encodeURIComponent(k)}">繼續</a>`, script: `location.replace(document.getElementById("back").href)` });
}

/** 自己家的 App 用網頁程式來問「這個瀏覽器登入過嗎」。只回給登記過的來源。 */
async function askHeaders(c: Ctx, req: Request): Promise<Record<string, string>> {
  const origin = req.headers.get("origin");
  const app = await appOfOrigin(c, origin);
  if (!app || !origin) throw new Fail(403, "bad_origin", "只有登記過的 App 可以問");
  return { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST", "access-control-max-age": "86400", vary: "origin", "cache-control": "no-store" };
}
async function ask(c: Ctx, req: Request): Promise<Response> {
  const headers = new Headers(await askHeaders(c, req));
  const app = (await appOfOrigin(c, req.headers.get("origin")))!;
  const b = ((await req.json().catch(() => null)) ?? {}) as { state?: unknown };
  const r = await askPass(c, req, app.id, String(b.state ?? ""));
  for (const x of r.cookies) headers.append("set-cookie", x);
  return Response.json({ code: r.code }, { headers });
}
