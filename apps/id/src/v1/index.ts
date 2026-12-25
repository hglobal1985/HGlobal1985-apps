/** 舊接法的全部網址。新的 App 不要接這裡，走內部連線（internal.ts）或對外窗口（outside.ts）。 */
import type { Ctx } from "../env.ts";
import { fail } from "../lib/errors.ts";
import { taipeiIso } from "../lib/when.ts";
import { logout, logoutAll, nonce, providers, refresh, social } from "./auth.ts";
import { config, contactLookup, errorReports, handoff, memberLookup, serviceToken } from "./apps.ts";
import { ASK_FIRST, type Call, corsOf, errorAnswer, type Mine, mustBe } from "./call.ts";
import { amway, amwayFields, context, deleteAccount, profile, suggestions } from "./me.ts";
import { exchange, logout as ssoLogout, redeemTransfer, restore, start, status, transfer, webCode, webExchange } from "./sso.ts";

/** 回物件＝JSON，回 null＝204 沒有內容，也可以自己回整個 Response。 */
type Out = Promise<object | Response | null>;
type Route = { method: string; path: string; re: RegExp } & ({ scopes: null; run: (x: Call, m: string[]) => Out } | { scopes: readonly string[]; run: (x: Mine, m: string[]) => Out });
const shape = (method: string, path: string) => ({ method, path, re: new RegExp(`^/v1${path.replace(/:\w+/g, "([^/]{1,64})")}$`) });
/** 不用帶憑證。 */
const open = (method: string, path: string, run: (x: Call, m: string[]) => Out): Route => ({ ...shape(method, path), scopes: null, run });
/** 要帶短期憑證，而且那款 App 登記過這些權限範圍。 */
const mine = (method: string, path: string, scopes: readonly string[], run: (x: Mine, m: string[]) => Out): Route => ({ ...shape(method, path), scopes, run });

export const V1: readonly Route[] = [
  open("GET", "/health", async (x) => ({ status: "ok", service: "hglobal-id", environment: x.c.env.ENVIRONMENT ?? "unknown", time: taipeiIso(x.c.now) })),
  open("POST", "/auth/nonce", nonce),
  open("GET", "/auth/providers", providers),
  open("POST", "/auth/google", (x) => social(x, "google")),
  open("POST", "/auth/line", (x) => social(x, "line")),
  open("POST", "/auth/apple", (x) => social(x, "apple")),
  open("POST", "/auth/refresh", refresh),
  mine("POST", "/auth/logout", [], logout),
  mine("POST", "/auth/logout-all", [], logoutAll),
  mine("POST", "/auth/transfer", [], transfer),
  open("POST", "/auth/transfer/redeem", redeemTransfer),
  mine("POST", "/auth/sso/start", [], start),
  open("POST", "/auth/sso/exchange", exchange),
  open("POST", "/auth/sso/status", status),
  open("POST", "/auth/sso/logout", ssoLogout),
  open("POST", "/auth/sso/web-code", webCode),
  open("POST", "/auth/sso/web-exchange", webExchange),
  open("POST", "/auth/sso/restore", restore),
  // 本人看自己的
  mine("GET", "/me/profile", ["profile.read"], profile),
  mine("GET", "/me/amway", ["amway.read"], amway),
  mine("GET", "/amway/field-definitions", ["amway.read"], amwayFields),
  mine("GET", "/vocab/suggestions", ["profile.read"], suggestions),
  mine("GET", "/eligibility/context", ["amway.read"], context),
  mine("POST", "/me/delete-account", [], deleteAccount),
  // App 自己的，和 App 的伺服器來查會員
  open("GET", "/apps/:id/config", config),
  open("POST", "/apps/:id/error-reports", errorReports),
  mine("GET", "/apps/:id/handoff", [], handoff),
  open("POST", "/service/token", serviceToken),
  open("POST", "/apps/:id/contacts/lookup", contactLookup),
  open("POST", "/apps/:id/members/lookup", memberLookup),
];

async function bodyOf(req: Request): Promise<Record<string, unknown>> {
  if (req.method === "GET" || req.method === "HEAD" || !(req.headers.get("content-type") ?? "").includes("json")) return {};
  const raw = await req.text();
  if (raw.length > 300_000) return fail(413, "invalid_request", "Malformed request");
  try {
    const v = JSON.parse(raw || "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(422, "invalid_field", "Invalid request", { field_key: "body", reason: "invalid_type" });
  } catch (e) {
    return e instanceof SyntaxError ? fail(400, "invalid_request", "Malformed request") : Promise.reject(e);
  }
}
async function run(x: Call, path: string): Promise<Response> {
  const method = x.req.method === "HEAD" ? "GET" : x.req.method;
  for (const r of V1) {
    const m = r.method === method ? r.re.exec(path) : null;
    if (!m) continue;
    const args = m.slice(1).map(decodeURIComponent);
    let out: object | Response | null;
    if (r.scopes) {
      // 先認人再看內容：憑證過期的，不管送什麼都要先拿到 401 才會去換新的
      const who = await mustBe(x, r.scopes, method !== "GET" && !path.startsWith("/v1/eligibility/"));
      out = await r.run({ ...who, body: await bodyOf(x.req) }, args);
    } else {
      x.body = await bodyOf(x.req);
      out = await r.run(x, args);
    }
    return out instanceof Response ? out : out ? Response.json(out, { headers: { "cache-control": "no-store" } }) : new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  }
  return fail(404, "not_found", "Not found");
}

export async function v1(c: Ctx, req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;
  const given = req.headers.get("x-request-id") ?? "";
  const id = /^[\w.-]{1,64}$/.test(given) ? given : crypto.randomUUID();
  const cors = await corsOf(c, req, path);
  if (cors && req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, ...ASK_FIRST, "x-request-id": id } });
  const x: Call = { c, req, q: new URL(req.url).searchParams, body: {}, cookies: [] };
  const res = await run(x, path).catch((e: unknown) => errorAnswer(e, id));
  const out = new Response(res.body, res);
  out.headers.set("x-request-id", id);
  for (const k of x.cookies) out.headers.append("set-cookie", k);
  if (cors) for (const [k, v] of Object.entries({ ...cors, "access-control-expose-headers": "x-request-id, retry-after" })) out.headers.set(k, v);
  return out;
}
