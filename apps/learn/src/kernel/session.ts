/** 每個請求開頭認人：讀登入 Cookie（或手機 App 的 Authorization），順便把版本號一起拿回來。 */
import { type SessionDeps, readSession } from "../../../../packages/member-kit/src/session.ts";
import { type MemberKind, KINDS, KIND_LABEL, type Viewer, isSuper } from "../shared.ts";
import type { Ctx } from "./ctx.ts";
import type { Env } from "./env.ts";
import { cookies, fail, setCookie } from "./http.ts";
import { ranksOf } from "./org.ts";
import { plainCenter } from "./unit-names.ts";

/** 瀏覽器最多肯留 400 天；每天用到就重新算。 */
const YEAR = 400 * 86_400;
export const cookieName = (env: Env): string => (env.DEV === "1" ? "hg_dev" : "__Host-hg");
/** hg_in＝只用來決定先畫會員版還是訪客版的外框，不是憑證。 */
export function loginCookies(env: Env, token: string): string[] {
  const secure = env.DEV !== "1";
  return [setCookie(cookieName(env), token, { maxAge: YEAR, secure }), setCookie("hg_in", "1", { maxAge: YEAR, secure, httpOnly: false })];
}
export function logoutCookies(env: Env): string[] {
  const secure = env.DEV !== "1";
  return [setCookie(cookieName(env), "", { maxAge: 0, secure }), setCookie("hg_in", "", { maxAge: 0, secure, httpOnly: false })];
}

export function tokenOf(c: Ctx): { token: string | null; cookie: boolean } {
  const bearer = /^Bearer ([\w.-]{20,300})$/.exec(c.req.headers.get("authorization") ?? "")?.[1];
  if (bearer) return { token: bearer, cookie: false };
  const token = cookies(c.req).get(cookieName(c.env)) ?? null;
  return { token: token || null, cookie: !!token };
}
export const sessionDeps = (c: Ctx): SessionDeps => ({ db: c.db, roster: c.roster, id: c.id, now: c.now, after: (p) => c.after(p, "登入抄本") });

/** 改資料、登入登出的請求一定要是自己的網站（或手機 App）送來的：別的網站不能冒用他的登入，也不能把他換成別人的帳號。 */
export function fromHere(c: Ctx): void {
  const from = c.req.headers.get("origin");
  if (from ? from !== c.url.origin : !c.req.headers.get("x-client-platform")) fail(403, "bad_origin", "請從寰宇行動大學的畫面操作");
}

type Kept = { viewer: Viewer | null };
export async function loadSession(c: Ctx): Promise<void> {
  const { token, cookie } = tokenOf(c);
  c.token = token;
  if (cookie && c.writes) fromHere(c);
  if (!token) return;
  // 一般會員一口氣開好幾支網址時，10 秒內不用每一支都重新認一次；管理的人和改資料的一定重新認。
  const key = `me:${token}`;
  const hit = c.writes ? undefined : c.mem.note<Kept>(key);
  if (hit) {
    c.viewer = c.real = hit.viewer;
  } else {
    const r = await readSession(sessionDeps(c), token, c.firstAsk());
    c.viewer = c.real = r.viewer && plainCenter(r.viewer);
    c.fresh = !!r.viewer?.roles.length;
    c.tookFirst(r.extra);
    c.unknown = r.state === "unknown" || (r.state === "member" && !r.viewer);
    if (cookie && r.cookie === "extend") for (const x of loginCookies(c.env, token)) c.out.append("set-cookie", x);
    if (cookie && r.cookie === "clear") for (const x of logoutCookies(c.env)) c.out.append("set-cookie", x);
    if (r.viewer && !r.viewer.unsure && !r.viewer.roles.length) c.mem.keep(key, { viewer: c.viewer } satisfies Kept, 10_000);
  }
  if (c.viewer?.unsure || c.unknown) c.out.set("x-identity-unsure", "1");
  // 換人登入時，前台靠它發現手上的畫面是別人的。
  c.out.set("x-hg-who", c.viewer?.id ?? (c.unknown ? "?" : "-"));
  const as = c.req.headers.get("x-view-as");
  if (as) await viewAs(c, as);
}

/** 超級管理員用別人的身分看畫面：只能看，不能改。 */
async function viewAs(c: Ctx, as: string): Promise<void> {
  const real = c.real;
  if (!real || !isSuper(real)) return;
  if (c.writes) return fail(403, "view_only", "正在用別人的身分看，只能看不能改；要修改請先回到自己的身分");
  const [how, id = ""] = as.split(":");
  c.viewing = true;
  if (how === "member") {
    const a = await c.roster.viewer(id);
    if (!a) return fail(404, "not_found", "找不到這位會員");
    c.viewer = { ...a.card, sid: real.sid, unsure: false, needsSetup: false, waiting: a.waiting, badgeSet: a.badgeSet, viewAs: { by: real.id } };
  } else if (how === "kind") {
    c.viewer = id === "guest" ? null : sample(real, KINDS.includes(id as MemberKind) ? (id as MemberKind) : "outsider");
  } else if (how === "rank") {
    const r = (await ranksOf(c)).find((x) => x.code === id);
    if (!r) return fail(404, "not_found", "找不到這個獎銜");
    c.viewer = { ...sample(real, "partner"), id: `view-${r.code}`, name: `${r.name}夥伴`, rank: r.code, rankName: r.name, rankLevel: r.level, badge: r.badge };
  }
}
const sample = (real: Viewer, kind: MemberKind): Viewer => ({
  id: `view-${kind}`, code: null, name: KIND_LABEL[kind], avatar: null, kind, rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null, registered: true, state: "ok", ver: 0,
  sid: real.sid, unsure: false, needsSetup: false, waiting: [], badgeSet: null, viewAs: { by: real.id },
});
/** 登出、換帳號時，把記憶體裡的也清掉。 */
export const forgetSession = (c: Ctx, token: string): void => void c.mem.notes.delete(`me:${token}`);
