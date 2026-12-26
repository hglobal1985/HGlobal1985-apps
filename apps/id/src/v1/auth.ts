/**
 * 舊接法的登入：拿隨機字 → 去 LINE／Google／Apple（/auth/*／start，見 auth/relay.ts）→ 用拿到的 id_token 換 App 自己的登入。
 * 換到兩把：短期憑證（15 分鐘，每次查資料帶著）和長期憑證（登入沒有到期；同一把一直用，用兩次也不會被登出）。
 */
import type { App } from "../apps.ts";
import { appOf } from "../apps.ts";
import { count } from "../auth/door.ts";
import { putCode, takeCode } from "../auth/codes.ts";
import { link, ownerOf, sameEmail, signUp, touch } from "../auth/identity.ts";
import { endAll, findOld, type Login, makeLogin, seen } from "../auth/logins.ts";
import { APPLE_ISSUER, openProviders, type Provider, PROVIDER_NAME, SignInError, verifyApple, verifyGoogle, type WithNonce } from "../auth/providers.ts";
import { IDP } from "../auth/relay.ts";
import { usedApp } from "../auth/session.ts";
import type { Ctx } from "../env.ts";
import { randomToken, same, sha256Hex } from "../lib/crypto.ts";
import { batch, both, row, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { countryOf, deviceName } from "../lib/http.ts";
import { epoch, JwtError, peekJwt, signingKeys, signJwt, verifyJwt } from "../lib/jwt.ts";
import { forgetBrowser, rememberBrowser } from "./browser.ts";
import { appFor, appLogin, appScopes, badTry, type Call, limited, type Mine, maybe, text } from "./call.ts";

const NONCE_SECONDS = 600;
const ACCESS_SECONDS = 900;
/** 「長期憑證還有多久」：其實不會到期，舊的回答寫一百年，照舊。 */
const REFRESH_SECONDS = 100 * 365 * 86_400;

/** 兩把憑證。長期的那一把不換，App 存不存得到新的都不會被登出。 */
async function tokens(c: Ctx, x: Pick<Login, "id" | "member_id" | "auth_at">, app: App, refresh: string) {
  const [iat, scope] = [epoch(c.now), appScopes(app).join(" ")];
  const claims = { iss: c.issuer, sub: x.member_id, aud: c.issuer, client_id: app.id, app_id: app.id, scope, sid: x.id, auth_time: epoch(new Date(x.auth_at)), iat, exp: iat + ACCESS_SECONDS, jti: randomToken(16) };
  return { token_type: "Bearer", access_token: await signJwt(claims, (await signingKeys(c.env)).current, "at+jwt"), expires_in: ACCESS_SECONDS, refresh_token: refresh, refresh_expires_in: REFRESH_SECONDS, scope };
}
/** 替這位會員在這款 App 開一筆登入，回和舊系統一樣的內容。停用的人開不了。 */
export async function openLogin(x: Call, app: App, member: string, v: { how: string; shared?: string | null; authAt?: string; isNew?: boolean }) {
  const { c } = x;
  if (!c.env.OIDC_SIGNING_JWK) return fail(503, "server_error", "Sign-in is not configured");
  const p = await row<{ state: string }>(c.roster, "SELECT state FROM persons WHERE id = ?", member);
  // 剛註冊、名冊還沒寫好（一分鐘內會補上）：請他再按一次，不可以說成停用
  if (!p) return fail(503, "server_error", "Temporarily unavailable, please try again", { retry_after: 2 });
  if (p.state !== "ok") return fail(403, "account_disabled", "This account cannot sign in");
  const device = deviceName(maybe(x, "device_label", 200), x.req.headers.get("user-agent"));
  const login = await makeLogin(c, { member, kind: "app", app: app.id, shared: v.shared, scope: appScopes(app).join(" "), device, platform: x.req.headers.get("origin") ? "web" : null, how: v.how, authAt: v.authAt });
  await batch(c.vault, [login.stmt]);
  await rememberBrowser(x, app, { id: login.id, member, shared: v.shared ?? null });
  c.after(usedApp(c, member, app.id));
  return { ...(await tokens(c, { id: login.id, member_id: member, auth_at: v.authAt ?? c.at }, app, login.token)), user: { member_id: member, status: "active", is_new: v.isNew === true } };
}

export async function nonce(x: Call) {
  await limited(x);
  const app = await appFor(x, text(x, "app_id", 0, 32));
  return { nonce: await putCode(x.c, { kind: "nonce", seconds: NONCE_SECONDS, app: app.id }), expires_in: NONCE_SECONDS };
}
export async function providers(x: Call) {
  const id = x.q.get("app_id");
  if (id !== null && !(await appOf(x.c, id))) return fail(404, "app_not_found", "Unknown app");
  return { providers: openProviders(x.c.env).map((p) => ({ id: p, label: PROVIDER_NAME[p] })) };
}

/** 送來的 id_token 是誰的：Google 給的、iPhone 直接跟 Apple 拿的，或會員中心自己簽的（LINE、Apple 轉送回來）。 */
async function proven(c: Ctx, p: Provider, app: App, token: string): Promise<WithNonce> {
  if (p === "google") return verifyGoogle(c, token, JSON.parse(app.google_json) as string[]);
  if (p === "apple" && peekJwt(token)?.iss === APPLE_ISSUER) return app.ios ? verifyApple(c, token, [app.ios]) : Promise.reject(new SignInError("這款 App 沒有登記 iPhone 版"));
  const v = await verifyJwt(token, (await signingKeys(c.env)).all, { issuer: c.issuer, audience: c.issuer, now: epoch(c.now), typ: IDP, skew: 0 });
  if (v.prv !== p || v.app !== app.id || typeof v.sub !== "string" || !v.sub) throw new SignInError("憑證是給別人的");
  const t = (k: string): string | undefined => (typeof v[k] === "string" && v[k] ? (v[k] as string) : undefined);
  return { provider: p, sub: v.sub, email: t("email"), emailOk: v.ev === true, relay: v.pe === true, name: t("name"), picture: t("picture"), nonce: t("nonce") ?? null };
}
/** 認人：看過的帳號 → 同一個驗證過的信箱剛好一位（自動接上）→ 開新帳號。 */
async function memberOf(x: Call, app: App, who: WithNonce): Promise<{ member: string; isNew: boolean; linked: boolean }> {
  const { c } = x;
  const known = async () => {
    const member = await ownerOf(c, who);
    if (member) touch(c, member, who);
    return member ? { member, isNew: false, linked: false } : null;
  };
  const had = await known();
  if (had) return had;
  const twin = await sameEmail(c, who);
  if (twin) return (await link(c, twin.member, who, "email")) === "in_use" ? ((await known()) ?? fail(409, "unfinished", "Please try again")) : { member: twin.member, isNew: false, linked: true };
  const r = await signUp(c, who, countryOf(x.req), app.id);
  if (r.isNew) count(c, "new");
  return { ...r, linked: false };
}
/** POST /v1/auth/google｜line｜apple。 */
export async function social(x: Call, p: Provider) {
  const { c } = x;
  await limited(x);
  const app = await appFor(x, text(x, "app_id", 0, 32));
  const [token, raw] = [text(x, "id_token", 1, 8192), text(x, "nonce", 16, 128)];
  if (!openProviders(c.env).includes(p)) return fail(503, "server_error", "Sign-in is not configured");
  // 每一種不對都說同一句：不讓亂試的人知道是哪一項沒過
  const denied = async (): Promise<never> => (await badTry(x), fail(401, "invalid_token", "Sign-in could not be verified"));
  const who = await proven(c, p, app, token).catch((e: unknown) => (e instanceof SignInError || e instanceof JwtError ? denied() : Promise.reject(e)));
  // 憑證裡的隨機字：轉送的是雜湊，iPhone 直接登入的是原字
  if (!who.nonce || (!same(who.nonce, raw) && !same(who.nonce, await sha256Hex(raw)))) return denied();
  if (!(await takeCode(c, "nonce", raw, app.id))) return fail(401, "invalid_nonce", "Sign-in expired, please try again");
  const { member, isNew, linked } = await memberOf(x, app, who);
  return { ...(await openLogin(x, app, member, { how: p, isNew })), provider: p, linked };
}

/**
 * 用長期憑證換一把新的短期憑證。真的結束的登入才回 401（App 只有這時候會把人登出）。
 * 帳號合併過的，換到的是留下來那位的（member_id 和 App 記的不一樣，它就會重讀資料）。
 */
export async function refresh(x: Call) {
  const { c } = x;
  const token = text(x, "refresh_token", 0, 200);
  await limited(x, token);
  const login = await findOld(c, token, "app");
  if (!login) return fail(401, "invalid_refresh", "Please sign in again");
  const [p, app] = await Promise.all([row<{ state: string }>(c.roster, "SELECT state FROM persons WHERE id = ?", login.member_id), appOf(c, login.app)]);
  if (p && p.state !== "ok") return fail(403, "account_disabled", "This account cannot sign in");
  if (app?.state !== "on") return fail(403, "app_unavailable", "This app is not available");
  seen(c, login);
  await rememberBrowser(x, app, { id: login.id, member: login.member_id, shared: login.shared });
  return { ...(await tokens(c, login, app, token)), member_id: login.member_id };
}

/** 登出這款 App；是網頁版的話，這個瀏覽器上其他寰宇 App 也一起登出。 */
export async function logout(m: Mine): Promise<null> {
  const x = appLogin(m);
  await batch(x.c.vault, [st("UPDATE logins SET ended_at = ?, ended_why = 'logout' WHERE id = ? AND ended_at IS NULL", x.c.at, x.who.sid)]);
  await forgetBrowser(x, x.who.app, x.who.member);
  return null;
}
/** 每一台裝置、每一款 App 都登出。 */
export async function logoutAll(m: Mine): Promise<null> {
  const x = appLogin(m);
  const w = endAll(x.c, x.who.member, "all");
  await both(x.c, "signout.all", w.vault, w.roster);
  await forgetBrowser(x, x.who.app, x.who.member);
  return null;
}
