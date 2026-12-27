/**
 * 舊接法（/v1，JSON）的地基：錯誤格式、認憑證、次數限制、別的網域可不可以叫。
 * 繳作業、點餐和還開著的舊畫面在用，網址、欄位、錯誤代碼、狀態碼都不可以改（tests/v1-*.test.ts 拿舊會員中心真的跑出來的回答來對）。
 * 最重要的一條：只有「真的登出了」才可以回 401。忙線、壞掉、停機一律 5xx，App 才不會把人登出。
 */
import { type App, appOf, appsOf } from "../apps.ts";
import type { Login } from "../auth/logins.ts";
import type { Ctx } from "../env.ts";
import { row } from "../lib/db.ts";
import { Fail, fail, safeText } from "../lib/errors.ts";
import { allowed, ipOf, sameFamily } from "../lib/http.ts";
import { epoch, JwtError, NotConfigured, signingKeys, verifyJwt } from "../lib/jwt.ts";
import { subsOf } from "../oidc/subs.ts";
import { SCOPES } from "../registry.ts";

/** 帶著短期憑證來的人。app＝哪一款 App 的登入；用寰宇帳號登入的網站（oidc）沒有 app。sub＝憑證上寫的編號（那個網站認得的，合併過的人和 member 不一樣）。 */
export type Who = { member: string; sub: string; client: string; app: string | null; sid: string; scopes: string[] };
export type Call = { c: Ctx; req: Request; q: URLSearchParams; body: Record<string, unknown>; /** 要一起存進瀏覽器的記號。 */ cookies: string[] };
export type Mine = Call & { who: Who };

export const appScopes = (app: App): string[] => (app.scopes_json ? (JSON.parse(app.scopes_json) as string[]) : Object.keys(SCOPES));

// ---------- 送來的內容 ----------
const wrong = (key: string, reason: string): never => fail(422, "invalid_field", "Invalid request", { field_key: key, reason });
/** 一定要有的一欄文字。 */
export function text(x: Call, key: string, min: number, max: number): string {
  const v = x.body[key];
  if (typeof v !== "string") return wrong(key, "invalid_type");
  return v.length < min ? wrong(key, "too_small") : v.length > max ? wrong(key, "too_big") : v;
}
/** 可有可無的一欄文字。 */
export const maybe = (x: Call, key: string, max: number): string | undefined => (x.body[key] === undefined ? undefined : text(x, key, 0, max));

// ---------- 次數限制 ----------
export const tooMany = (): never => fail(429, "rate_limited", "Too many requests", { retry_after: 60 });
/**
 * 登入類（還不知道是誰）：同一個會場的 Wi-Fi 對外是同一個位址，所以位址的上限很寬；帶著憑證來的先照「那一個登入」算，
 * 一台壞掉一直重試的手機只會擋到自己。憑證是「編號.密碼」，只拿編號來數。
 */
export async function limited(x: Call, credential?: string | null): Promise<void> {
  const own = credential?.split(".", 1)[0]?.slice(0, 64);
  if (own && !(await allowed(x.c.env.RL_WRITE, `auth-own:${own}`))) tooMany();
  if (!(await allowed(x.c.env.RL_AUTH, `auth:${ipOf(x.req)}`))) tooMany();
}
/** 驗證沒過的登入另外算，免得有人整批亂試。 */
export async function badTry(x: Call): Promise<void> {
  if (!(await allowed(x.c.env.RL_WRITE, `auth-bad:${ipOf(x.req)}`))) tooMany();
}

// ---------- 是哪一款 App、是誰 ----------
/** 可以登入的 App；沒登記、暫停、停用各有各的說法。 */
export async function appFor(x: Call, id: unknown): Promise<App> {
  const app = typeof id === "string" && id.length <= 32 ? await appOf(x.c, id) : null;
  if (!app) return fail(404, "app_not_found", "Unknown app");
  return app.state === "on" ? app : fail(403, "app_unavailable", "This app is not available");
}

/** 短期憑證是誰的：驗簽名和期限，再看那一筆登入還在不在（登出、停用以後，十五分鐘內的短期憑證也不能再用）。 */
export async function whoIs(c: Ctx, req: Request): Promise<Who | "missing" | "invalid"> {
  const token = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return "missing";
  let x: Record<string, unknown>;
  try {
    x = await verifyJwt(token, (await signingKeys(c.env)).all, { issuer: c.issuer, audience: c.issuer, now: epoch(c.now), typ: "at+jwt", skew: 30 });
  } catch (e) {
    if (e instanceof JwtError) return "invalid";
    throw e;
  }
  const { sub, client_id: client, app_id: app, sid, scope } = x;
  if (typeof sub !== "string" || typeof client !== "string" || typeof sid !== "string" || typeof scope !== "string") return "invalid";
  const login = await row<Pick<Login, "member_id" | "kind" | "app">>(c.vault, "SELECT member_id, kind, app FROM logins WHERE id = ? AND ended_at IS NULL", sid);
  if (!login || (login.member_id !== sub && (app !== undefined || !(await subsOf(c, client, login.member_id)).includes(sub)))) return "invalid";
  const who = { member: login.member_id, sub, client, sid, scopes: scope.split(" ").filter(Boolean) };
  if (app !== undefined) return app === client && login.kind === "app" && login.app === app && (await appOf(c, client))?.state === "on" ? { ...who, app: client } : "invalid";
  if (login.kind !== "shared" && login.kind !== "web") return "invalid";
  return (await row(c.vault, "SELECT 1 AS ok FROM oauth_clients WHERE id = ? AND state = 'on'", client)) ? { ...who, app: null } : "invalid";
}
/** 需要登入的網址：沒帶或失效的憑證 401，權限範圍不夠 403。順便算次數（查詢每分鐘 120 次、修改 30 次）。 */
export async function mustBe(x: Call, scopes: readonly string[], write: boolean): Promise<Mine> {
  const who = await whoIs(x.c, x.req);
  if (typeof who === "string") throw new Fail(401, "unauthenticated", "A valid access token is required", { why: who });
  if (!(await allowed(write ? x.c.env.RL_WRITE : x.c.env.RL_READ, `${write ? "w" : "r"}:${who.member}`))) tooMany();
  if (!scopes.every((s) => who.scopes.includes(s))) return fail(403, "forbidden", "Insufficient scope", { required_scopes: [...scopes] });
  return { ...x, who };
}
/** 只有 App 的登入可以做的事（登出、共用登入、通行證）。 */
export const appLogin = (x: Mine): Mine & { who: Who & { app: string } } => (x.who.app ? (x as Mine & { who: Who & { app: string } }) : fail(403, "forbidden", "Only for App sign-in tokens"));

// ---------- 回答 ----------
export function errorAnswer(e: unknown, id: string): Response {
  const known = e instanceof Fail ? e : null;
  if (!known) console.error(JSON.stringify({ event: "v1", request_id: id, name: (e as Error)?.name, message: safeText((e as Error)?.message) }));
  const [status, code, message] = known ? [known.status, known.code, known.message] : [503, "server_error", e instanceof NotConfigured ? "Service is not configured" : "Temporarily unavailable, please try again"];
  const { why, ...details } = known?.details ?? (known ? {} : { retry_after: 2 });
  const headers: Record<string, string> = { "cache-control": "no-store" };
  if (status === 429) headers["retry-after"] = "60";
  if (status === 503) headers["retry-after"] = "2";
  if (code === "unauthenticated") headers["www-authenticate"] = `Bearer realm="hglobal-id"${why === "missing" ? "" : `, error="invalid_token"`}`;
  return Response.json({ error: { code, message, request_id: id, ...(Object.keys(details).length ? { details } : {}) } }, { status, headers });
}

/** 登記過的 App 網頁可以從瀏覽器叫 /v1；同一家網域的，登入類網址還可以帶上會員中心的 Cookie。沒登記的來源回 null。 */
export async function corsOf(c: Ctx, req: Request, path: string): Promise<Record<string, string> | null> {
  const origin = req.headers.get("origin");
  if (!origin || origin === c.issuer) return null;
  // 登記表剛好讀不到：當作沒登記。瀏覽器讀不到回答＝連線失敗，App 會保留登入再試
  const apps = await appsOf(c).catch(() => null);
  if (!apps || ![...apps.values()].some((a) => a.state !== "off" && a.origins.includes(origin))) return null;
  return { "access-control-allow-origin": origin, vary: "origin", ...(path.startsWith("/v1/auth/") && sameFamily(origin, c.issuer) ? { "access-control-allow-credentials": "true" } : {}) };
}
export const ASK_FIRST = { "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "7200" };
