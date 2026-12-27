/**
 * 標準登入第二步：網站的伺服器拿一次性代碼換憑證，之後用長期憑證換新的，或問「這個人是誰」。
 * 回答照標準格式（{ error, error_description }）。代碼和憑證只存雜湊，也不寫進任何紀錄。
 */
import { NEW_NAME } from "../../../../packages/shared/src/member.ts";
import { appOf } from "../apps.ts";
import { usedApp } from "../auth/session.ts";
import { type Ctx, later } from "../env.ts";
import { base64url, hashSecret, newUuid, randomToken, same, sha256 } from "../lib/crypto.ts";
import { batch, row, st } from "../lib/db.ts";
import { safeText } from "../lib/errors.ts";
import { allowed, ipOf } from "../lib/http.ts";
import { type Claims, epoch, NotConfigured, signingKeys, signJwt } from "../lib/jwt.ts";
import { whoIs } from "../v1/call.ts";
import { type Client, clientFrom, words } from "./client.ts";
import { giveSubs, previous, subsOf } from "./subs.ts";

const SECONDS = 900;
/** 登入永遠有效，所以長期憑證沒有到期日；換過的舊的留一天就清掉。 */
const FOREVER = "9999-12-31T00:00:00.000Z";
type Grant = { client: string; member_id: string; login: string; scope: string; auth_at: string; nonce?: string | null; family?: string };

class Refuse extends Error {
  status: number;
  error: string;
  constructor(status: number, error: string, description: string) {
    super(description);
    [this.status, this.error] = [status, error];
  }
}
const no = (error: string, description: string, status = 400): never => {
  throw new Refuse(status, error, description);
};
/** 網頁程式（沒有伺服器的網站）也要叫得到；這兩支不看 Cookie，開放給任何來源沒有關係。 */
const OPEN = { "access-control-allow-origin": "*", "cache-control": "no-store", pragma: "no-cache" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response => Response.json(body, { status, headers: { ...OPEN, ...headers } });

/** /oauth/token、/oauth/userinfo。 */
export async function tokenFetch(c: Ctx, req: Request, path: string): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...OPEN, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST", "access-control-max-age": "86400" } });
  try {
    if (!(await allowed(c.env.RL_AUTH, `oauth:${ipOf(req)}`))) no("temporarily_unavailable", "Too many requests", 429);
    if (path === "/oauth/userinfo" && (req.method === "GET" || req.method === "POST")) return await userinfo(c, req);
    if (path === "/oauth/token" && req.method === "POST") return json(await token(c, req));
    return json({ error: "invalid_request", error_description: "Method not allowed" }, 405, { allow: path === "/oauth/token" ? "POST" : "GET, POST" });
  } catch (e) {
    if (e instanceof Refuse) {
      const basic = e.error === "invalid_client" && req.headers.has("authorization");
      return json({ error: e.error, error_description: e.message }, e.status, { ...(basic ? { "www-authenticate": 'Basic realm="hglobal-id"' } : {}), ...(e.status === 429 ? { "retry-after": "60" } : {}) });
    }
    console.error(JSON.stringify({ event: "oauth", name: (e as Error)?.name, message: safeText((e as Error)?.message) }));
    return json({ error: "temporarily_unavailable", error_description: e instanceof NotConfigured ? "Service is not configured" : "Please try again" }, 503, { "retry-after": "2" });
  }
}

async function readForm(req: Request): Promise<Map<string, string>> {
  const bad = (): never => no("invalid_request", "Use application/x-www-form-urlencoded without repeated parameters");
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) return bad();
  const text = await req.text();
  const out = new Map<string, string>();
  for (const [k, v] of new URLSearchParams(text.length > 10_000 ? bad() : text)) out.has(k) ? bad() : out.set(k, v);
  return out;
}
async function token(c: Ctx, req: Request): Promise<object> {
  const form = await readForm(req);
  const client = await clientFrom(c, form, req.headers.get("authorization"));
  if (client === "mismatch") return no("invalid_request", "client_id mismatch");
  if (!client) return no("invalid_client", "Client authentication failed", 401);
  const kind = form.get("grant_type");
  return kind === "authorization_code" ? byCode(c, client, form) : kind === "refresh_token" ? byRefresh(c, client, form) : no("unsupported_grant_type", "Supported: authorization_code, refresh_token");
}

/** 那一次登入還在、帳號好好的才給。 */
const alive = async (c: Ctx, g: Grant): Promise<boolean> => {
  const [login, who] = await Promise.all([
    row(c.vault, "SELECT 1 AS ok FROM logins WHERE id = ? AND member_id = ? AND ended_at IS NULL", g.login, g.member_id),
    row(c.roster, "SELECT 1 AS ok FROM persons WHERE id = ? AND state = 'ok'", g.member_id),
  ]);
  return !!login && !!who;
};

async function byCode(c: Ctx, client: Client, form: Map<string, string>): Promise<object> {
  const [code, verifier, back] = [form.get("code"), form.get("code_verifier"), form.get("redirect_uri")];
  if (!code || !verifier || !back) return no("invalid_request", "code, code_verifier and redirect_uri are required");
  const hash = await hashSecret(code);
  // 一句話搶下來：兩個一起送來只有一個換得到。要是這個網站的代碼才動，別的網站拿去試不會把它用掉
  const g = await row<Grant & { return_url: string; challenge: string }>(c.vault, "UPDATE oauth_codes SET used_at = ? WHERE hash = ? AND client = ? AND used_at IS NULL AND expires_at > ? RETURNING *", c.at, hash, client.id, c.at);
  if (!g) {
    // 用過的又來一次＝代碼可能被偷看了：那一次換出來的全部作廢
    const old = await row<Grant>(c.vault, "SELECT client, member_id, login FROM oauth_codes WHERE hash = ? AND client = ? AND used_at IS NOT NULL", hash, client.id);
    if (old) await batch(c.vault, [st("UPDATE oauth_tokens SET ended_at = ? WHERE member_id = ? AND client = ? AND login = ? AND ended_at IS NULL", c.at, old.member_id, old.client, old.login)]);
    return no("invalid_grant", "Authorization code is invalid");
  }
  if (g.return_url !== back) return no("invalid_grant", "Authorization code is invalid");
  if (!/^[\w.~-]{43,128}$/.test(verifier) || !same(base64url(await sha256(verifier)), g.challenge)) return no("invalid_grant", "PKCE verification failed");
  if (!(await alive(c, g))) return no("invalid_grant", "Sign-in session has ended");
  if (client.listed) c.after(usedApp(c, g.member_id, client.id));
  return issue(c, g);
}
async function byRefresh(c: Ctx, client: Client, form: Map<string, string>): Promise<object> {
  const said = form.get("refresh_token");
  if (!said) return no("invalid_request", "refresh_token is required");
  const hash = await hashSecret(said);
  const g = await row<Grant & { family: string }>(c.vault, "SELECT client, member_id, login, scope, auth_at, family FROM oauth_tokens WHERE hash = ? AND client = ? AND rotated_at IS NULL AND ended_at IS NULL", hash, client.id);
  if (!g) return no("invalid_grant", "Refresh token is invalid");
  if (!(await alive(c, g))) {
    await batch(c.vault, [st("UPDATE oauth_tokens SET ended_at = ? WHERE family = ? AND ended_at IS NULL", c.at, g.family)]);
    return no("invalid_grant", "Sign-in session has ended");
  }
  const asked = form.has("scope") ? words(form.get("scope")) : words(g.scope);
  if (form.has("scope") && (!asked.includes("openid") || asked.some((s) => !words(g.scope).includes(s)))) return no("invalid_scope", "Scope exceeds the original grant");
  const scope = asked.filter((s) => client.scopes.includes(s)).join(" ");
  if (!words(scope).includes("openid")) return no("invalid_scope", "openid scope is no longer allowed");
  // 換掉舊的：兩個一起來只有一個成功；重送的只拒絕這一次，不會把整組登入作廢（杜杜龍 2026-12-15）
  const mine = await row(c.vault, "UPDATE oauth_tokens SET rotated_at = ?, expires_at = ? WHERE hash = ? AND rotated_at IS NULL AND ended_at IS NULL RETURNING hash", c.at, later(c, 86_400), hash);
  if (!mine) return no("invalid_grant", "Refresh token is invalid");
  return issue(c, { ...g, scope });
}

async function issue(c: Ctx, g: Grant): Promise<object> {
  const { current } = await signingKeys(c.env);
  const iat = epoch(c.now);
  const [refresh, auth_time] = [randomToken(), epoch(new Date(g.auth_at))];
  const all = await giveSubs(c, g.client, g.member_id);
  const sub = all[0]!;
  const base = { iss: c.issuer, sub, iat, exp: iat + SECONDS, auth_time, sid: g.login };
  const id: Claims = { ...base, aud: g.client, azp: g.client, ...(g.nonce ? { nonce: g.nonce } : {}), ...previous(all, sub), ...(await about(c, g.client, g.member_id, words(g.scope))) };
  const [access_token, id_token] = await Promise.all([signJwt({ ...base, aud: c.issuer, client_id: g.client, scope: g.scope, jti: randomToken(16) }, current, "at+jwt"), signJwt(id, current)]);
  await batch(c.vault, [
    st("INSERT INTO oauth_tokens (hash, family, client, member_id, login, scope, auth_at, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", await hashSecret(refresh), g.family ?? newUuid(c.now.getTime()), g.client, g.member_id, g.login, g.scope, g.auth_at, c.at, FOREVER),
  ]);
  return { access_token, token_type: "Bearer", expires_in: SECONDS, refresh_token: refresh, id_token, scope: g.scope };
}
/** 照權限範圍給的資料。 */
const about = async (c: Ctx, client: string, member: string, scopes: string[]): Promise<object> => ({
  ...(scopes.includes("profile") ? await profile(c, member) : {}), ...(scopes.includes("email") ? await email(c, client, member) : {}),
});
/** 登入信箱：只給對方（Google、Apple、LINE）驗證過的，Apple 的代轉信箱排最後；自己填的聯絡信箱不給。給了要留紀錄。 */
async function email(c: Ctx, client: string, member: string): Promise<{ email?: string; email_verified?: true }> {
  const x = await row<{ email: string }>(c.vault, "SELECT email FROM identities WHERE member_id = ? AND email IS NOT NULL AND email_ok = 1 ORDER BY email_relay, last_at DESC, linked_at DESC LIMIT 1", member);
  if (!x) return {};
  c.after(batch(c.vault, [st("INSERT INTO access_log (member_id, app, what, why, at) VALUES (?, ?, 'email', '用寰宇帳號登入', ?)", member, client, c.at)]));
  return { email: x.email, email_verified: true };
}
/** 名字、大頭照。還沒填本名的先給登入帳號的名稱（杜杜龍 2026-12-27）；兩種都沒有的不給名字。 */
async function profile(c: Ctx, member: string): Promise<{ name?: string; picture?: string; updated_at?: number }> {
  const p = await row<{ display: string; avatar: string | null; updated_at: string }>(c.roster, "SELECT display, avatar, updated_at FROM persons WHERE id = ?", member);
  return p ? { ...(p.display && p.display !== NEW_NAME ? { name: p.display } : {}), ...(p.avatar ? { picture: p.avatar } : {}), updated_at: epoch(new Date(p.updated_at)) } : {};
}

async function userinfo(c: Ctx, req: Request): Promise<Response> {
  const who = await whoIs(c, req);
  if (typeof who === "string") return json({ error: who === "missing" ? "invalid_request" : "invalid_token", error_description: "A valid access token is required" }, 401, { "www-authenticate": `Bearer realm="hglobal-id"${who === "missing" ? "" : ', error="invalid_token"'}` });
  // 整款停用、暫停以後，手上的短期憑證也不能再問
  if (!who.app && ((await appOf(c, who.client))?.state ?? "on") !== "on") return json({ error: "invalid_token", error_description: "A valid access token is required" }, 401, { "www-authenticate": 'Bearer realm="hglobal-id", error="invalid_token"' });
  if (!who.scopes.includes("openid")) return json({ error: "insufficient_scope", error_description: "openid scope is required" }, 403, { "www-authenticate": 'Bearer realm="hglobal-id", error="insufficient_scope", scope="openid"' });
  const all = who.app ? [] : await subsOf(c, who.client, who.member);
  return json({ sub: who.sub, ...previous(all, who.sub), ...(await about(c, who.client, who.member, who.scopes)) });
}
