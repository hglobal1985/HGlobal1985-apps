/**
 * 舊接法的共用登入：同一支手機（或同一個瀏覽器）登入一次，每一款寰宇 App 都是登入好的。
 *   手機 App：start 拿到 sso_token 放進大家共用的保管箱 → 別款 App 用 exchange 換自己的登入。
 *   網頁：整頁轉到 /auth/sso/check 問「這個瀏覽器登入的是誰」，帶一次性代碼回來，再用 web-exchange 換。
 */
import { type App, appOf } from "../apps.ts";
import { renew } from "../auth/browser.ts";
import { putCode, takeCode } from "../auth/codes.ts";
import { claimShared, cookieFor, endGroups, endGroupsWork, findOld, liveById, type Login, makeLogin, NEVER } from "../auth/logins.ts";
import { allowedReturn } from "../auth/relay.ts";
import { makePass } from "../auth/session.ts";
import type { Ctx } from "../env.ts";
import { same, sha256Hex } from "../lib/crypto.ts";
import { batch, both, row, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { cookieOf, deviceName, safePath } from "../lib/http.ts";
import { esc, page, redirect } from "../lib/page.ts";
import { openLogin } from "./auth.ts";
import { browserShared, dropShared, fromAppPage } from "./browser.ts";
import { appFor, appLogin, type Call, limited, type Mine, maybe, text } from "./call.ts";

const CODE_SECONDS = 120;
type SsoCode = { shared: string; nonce?: string };
const signInAgain = (): never => fail(401, "invalid_sso", "Please sign in again");
/** 用這個瀏覽器（手機）的共用登入，替這款 App 開一筆登入。 */
const join = (x: Call, app: App, s: Pick<Login, "id" | "member_id" | "auth_at">) => openLogin(x, app, s.member_id, { how: "sso", shared: s.id, authAt: s.auth_at });

/**
 * App 登入以後來拿共用登入。原本那一筆：同一個人就把其他 App 的登入接過來；換了一個人，就把上一個人在這支手機的 App 都登出。
 */
export async function start(m: Mine) {
  const x = appLogin(m);
  const { c, who } = x;
  const had = await findOld(c, maybe(x, "previous_sso_token", 200), "shared");
  // 剛登入時已經替這個瀏覽器開好一筆，App 的那一把還沒有人拿：直接給，裝置清單才不會多一台沒有人用的
  const mine = had ? null : (await row<{ shared: string | null }>(c.vault, "SELECT shared FROM logins WHERE id = ?", who.sid))?.shared;
  const claimed = mine ? await claimShared(c, mine) : null;
  if (claimed) return { sso_token: claimed };
  const fresh = await makeLogin(c, { member: who.member, kind: "shared", how: "app", device: deviceName(null, x.req.headers.get("user-agent")), platform: x.req.headers.get("origin") ? "web" : null });
  const other = had && had.member_id !== who.member ? await endGroupsWork(c, had.member_id, [had.id], "switch") : null;
  const moved = had && !other ? [st("UPDATE logins SET ended_at = ?, ended_why = 'switch' WHERE id = ? AND ended_at IS NULL", c.at, had.id), st("UPDATE logins SET shared = ? WHERE member_id = ? AND shared = ?", fresh.id, who.member, had.id)] : [];
  await both(c, "sso", [...(other?.vault ?? []), fresh.stmt, ...moved, st("UPDATE logins SET shared = ? WHERE id = ? AND member_id = ?", fresh.id, who.sid, who.member)], other?.roster ?? []);
  return { sso_token: fresh.token };
}
export async function exchange(x: Call) {
  const token = text(x, "sso_token", 0, 200);
  await limited(x, token);
  const app = await appFor(x, text(x, "app_id", 0, 32));
  const s = await findOld(x.c, token, "shared");
  return s ? join(x, app, s) : signInAgain();
}
export async function status(x: Call) {
  const token = text(x, "sso_token", 0, 200);
  await limited(x, token);
  const s = await findOld(x.c, token, "shared");
  return { active: !!s, member_id: s?.member_id ?? null };
}
export async function logout(x: Call): Promise<null> {
  const token = text(x, "sso_token", 0, 200);
  await limited(x, token);
  const s = await findOld(x.c, token, "shared");
  if (s) await endGroups(x.c, s.member_id, [s.id], "logout");
  return null;
}
/** 網頁版登入以後：拿一張兩分鐘的代碼，整頁轉到 /auth/sso/adopt，讓會員中心記住這個瀏覽器。 */
export async function webCode(x: Call) {
  const token = text(x, "sso_token", 0, 200);
  await limited(x, token);
  const s = await findOld(x.c, token, "shared");
  return s ? { code: await putCode(x.c, { kind: "sso-adopt", seconds: CODE_SECONDS, member: s.member_id, data: { shared: s.id } satisfies SsoCode }) } : signInAgain();
}
/** /auth/sso/check 帶回來的代碼換登入。代碼只有這款 App、拿著同一個隨機字才換得到。 */
export async function webExchange(x: Call) {
  const { c } = x;
  await limited(x);
  const app = await appFor(x, text(x, "app_id", 0, 32));
  const [code, nonce] = [text(x, "code", 0, 200), text(x, "nonce", 16, 128)];
  const k = await takeCode<SsoCode>(c, "sso-check", code);
  if (!k || k.app !== app.id || !k.data.nonce || !same(k.data.nonce, await sha256Hex(nonce))) return signInAgain();
  if (!(await takeCode(c, "nonce", nonce, app.id))) return fail(401, "invalid_nonce", "Sign-in expired, please try again");
  const s = await liveById(c, k.data.shared, "shared");
  return s ? join(x, app, s) : signInAgain();
}
/** App 自己存的登入不見了（瀏覽器清掉了）：這個瀏覽器還認得就直接接回來。沒有登入不是錯誤，回 restored: false。 */
export async function restore(x: Call) {
  await limited(x, cookieOf(x.req, x.c.issuer, "sso"));
  const app = await appFor(x, text(x, "app_id", 0, 32));
  if (!fromAppPage(x, app)) return fail(403, "forbidden", "Only for the App's web version on the central site's domain");
  const cur = await browserShared(x);
  return cur ? { restored: true, ...(await join(x, app, cur.login)) } : { restored: false };
}

// ---------- 主畫面圖示、換瀏覽器用的通行證 ----------
export async function transfer(m: Mine) {
  const x = appLogin(m);
  const p = await makePass(x.c, { member_id: x.who.member } as Login, x.who.app, x.body.purpose);
  return { transfer_code: p.pass, expires_in: p.seconds };
}
export async function redeemTransfer(x: Call) {
  await limited(x);
  const app = await appFor(x, text(x, "app_id", 0, 64));
  const code = text(x, "transfer_code", 0, 200);
  const k = (await takeCode(x.c, "install", code, app.id)) ?? (await takeCode(x.c, "switch", code, app.id));
  return k?.member ? openLogin(x, app, k.member, { how: "transfer", authAt: NEVER }) : fail(401, "invalid_transfer", "Please sign in");
}

// ---------- 整頁轉來轉去的三個網址（Cookie 不會離開會員中心） ----------
const NONCE = /^[a-f0-9]{64}$/;
const APP_STATE = /^[\w.~-]{0,256}$/;
/** 會員中心自己的舊網頁（我的資料）：App 會直接請會員中心帶他過去。 */
const CENTRAL = /^\/my\/(edit|[A-Za-z0-9]{1,32})$/;
const problem = (text: string): Response => page({ title: "共用登入", status: 400, body: `<h1>共用登入</h1><p>${esc(text)}</p><p class="dim">請回到 App 再試一次。</p>` });
const back = (ret: string, q: Record<string, string>, cookies: string[] = []): Response => redirect(`${ret}#${new URLSearchParams(q)}`, cookies);
/** 開著的 App 和它登記過的網站裡的一頁。 */
async function target(c: Ctx, q: URLSearchParams): Promise<{ app: App; ret: string } | null> {
  const [app, ret] = [await appOf(c, q.get("app_id")), q.get("return") ?? ""];
  return app?.state === "on" && allowedReturn(app, ret) === "web" ? { app, ret } : null;
}
const call = (c: Ctx, req: Request): Call => ({ c, req, q: new URL(req.url).searchParams, body: {}, cookies: [] });

/** 這個瀏覽器登入的是誰：帶一次性代碼回 App。 */
export async function checkPage(c: Ctx, req: Request): Promise<Response> {
  const x = call(c, req);
  const [t, nonce, state] = [await target(c, x.q), x.q.get("nonce") ?? "", x.q.get("state") ?? ""];
  if (!t || !NONCE.test(nonce) || !APP_STATE.test(state)) return problem("共用登入參數不正確。");
  const cur = await browserShared(x);
  if (!cur) return back(t.ret, { sso_none: "1", state });
  const code = await putCode(c, { kind: "sso-check", seconds: CODE_SECONDS, member: cur.login.member_id, app: t.app.id, data: { shared: cur.login.id, nonce } satisfies SsoCode });
  return back(t.ret, { sso_code: code, sso_member: cur.login.member_id, state }, renew(c, cur.token));
}
/** 讓會員中心記住這個瀏覽器（剛在 App 登入好）；return 是會員中心自己的網頁時，記好就直接帶他過去。 */
export async function adoptPage(c: Ctx, req: Request): Promise<Response> {
  const x = call(c, req);
  const ret = x.q.get("return") ?? "";
  const path = ret.startsWith(`${c.issuer}/`) ? ret.slice(c.issuer.length) : "";
  const central = safePath(path) && CENTRAL.test(path) ? path : null;
  if (central && (await appOf(c, x.q.get("app_id")))?.state !== "on") return problem("這個 App 無法使用共用登入。");
  const t = central ? null : await target(c, x.q);
  if (!central && !t) return problem("這個 App 沒有登記這個回傳網址。");
  const k = await takeCode<SsoCode>(c, "sso-adopt", x.q.get("c"));
  const s = k ? await liveById(c, k.data.shared, "shared") : null;
  if (!s) return central ? redirect(`/login?return_to=${encodeURIComponent(central)}`) : back(t!.ret, { sso_none: "1", state: "" });
  const cookie = await cookieFor(c, s.id);
  await batch(c.vault, [cookie.stmt]);
  const keep = renew(c, cookie.token);
  return central ? redirect(central, keep) : back(t!.ret, { sso_adopted: "1", state: "" }, keep);
}
/** 這個瀏覽器的每一款 App 都登出。 */
export async function logoutPage(c: Ctx, req: Request): Promise<Response> {
  const x = call(c, req);
  const t = await target(c, x.q);
  if (!t) return problem("這個 App 沒有登記這個回傳網址。");
  const cur = await browserShared(x);
  if (cur) await endGroups(c, cur.login.member_id, [cur.login.id], "logout");
  return back(t.ret, { sso_none: "1", state: "" }, dropShared(x));
}
