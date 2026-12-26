/**
 * App 的登入（內部連線 session/*）。正本在這裡，App 只有抄本；App 不認得一個登入串時也來問這裡。
 * 登入沒有到期：查不到、忙不過來都不可以說成「已經登出」，只有真的結束了才說。
 */
import type { Device } from "../../../../packages/shared/src/id-api.ts";
import type { CheckAnswer } from "../../../../packages/member-kit/src/session.ts";
import type { NewSession, ViewerAnswer } from "../../../../packages/member-kit/src/types.ts";
import { appsOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { newUuid, same } from "../lib/crypto.ts";
import { batch, both, marks, row, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { deviceName } from "../lib/http.ts";
import { epoch, JwtError, signingKeys, verifyJwt } from "../lib/jwt.ts";
import { viewerAnswer, warmUp } from "../roster/handler.ts";
import { makeCode, putCode, takeCode } from "./codes.ts";
import type { Pass } from "./door.ts";
import { endAll, endGroups, findNew, findOld, groupOf, type Login, liveById, makeLogin, NEVER, type NewLogin, seen } from "./logins.ts";

export type DeviceInfo = { device?: unknown; platform?: unknown };
const PLATFORMS = ["web", "ios", "android"];
const infoOf = (b: DeviceInfo) => ({ device: deviceName(b.device, null), platform: PLATFORMS.includes(b.platform as string) ? (b.platform as string) : "web" });

/** 我是誰（名冊那一份，剛寫完馬上看得到）。 */
export const answerOf = async (c: Ctx, member: string): Promise<ViewerAnswer | null> => viewerAnswer(c.roster, c.issuer, (await warmUp(c.roster)).ladder, member, c.at);
/** 登入有效、名冊卻還沒有這個人：剛註冊、還沒寫好，一分鐘內會好，不是登出。 */
const notYet = (): never => fail(503, "unfinished", "帳號正在準備，請過一分鐘再試一次");

/** 開一筆新的登入給 App。停用、刪除的人開不了。 */
async function open(c: Ctx, app: string, v: Omit<NewLogin, "kind" | "app">): Promise<NewSession> {
  const answer = (await answerOf(c, v.member)) ?? notYet();
  if (answer.card.state !== "ok") return fail(403, "account_off", "這個帳號停用中，請聯絡你的上手或中心的窗口");
  const x = await makeLogin(c, { ...v, member: answer.card.id, kind: "new", app });
  await batch(c.vault, [x.stmt]);
  c.after(usedApp(c, answer.card.id, app));
  return { sid: x.id, token: x.token, answer };
}
/** 記下「他用過這款 App」：「我的 App」和要通知哪幾款都看這個。 */
export const usedApp = (c: Ctx, member: string, app: string): Promise<unknown> =>
  batch(c.roster, [st("INSERT INTO app_members (member_id, app, first_at, last_at) VALUES (?, ?, ?, ?) ON CONFLICT (member_id, app) DO UPDATE SET last_at = excluded.last_at", member, app, c.at, c.at)]);

/** session/redeem：通行碼（剛登入回來）或通行證（主畫面圖示、換瀏覽器）換成登入。 */
export async function redeem(c: Ctx, app: string, b: DeviceInfo & { code?: unknown; state?: unknown; pass?: unknown }): Promise<NewSession> {
  if (b.pass !== undefined) {
    const x = (await takeCode(c, "install", b.pass, app)) ?? (await takeCode(c, "switch", b.pass, app));
    // 圖示和瀏覽器的 Cookie 是分開的，所以算另一台裝置：在瀏覽器按登出，不會把圖示也登出
    return x?.member ? open(c, app, { member: x.member, how: "transfer", authAt: NEVER, ...infoOf(b) }) : fail(400, "bad_code", "這個連結用過了或過期了，請再登入一次");
  }
  const x = await takeCode<Pass>(c, "pass", b.code, app);
  if (!x?.member || !same(x.data.state, String(b.state ?? ""))) return fail(400, "bad_code", "登入沒有完成，請再按一次登入");
  return open(c, app, { member: x.member, shared: x.data.shared, how: x.data.how, authAt: x.data.authAt, ...infoOf(b) });
}

/**
 * session/upgrade：手上是舊版的登入憑證，換成新的。舊憑證不作廢，換到一半斷線還可以再換一次。
 * 新舊兩筆算同一台裝置（groupOf）：他在新版按登出，舊憑證要一起失效，不然下次打開又被舊憑證登入回來。
 */
export async function upgrade(c: Ctx, app: string, b: DeviceInfo & { refreshToken?: unknown; accessToken?: unknown; ssoToken?: unknown }): Promise<NewSession> {
  // 什麼都沒帶＝這次的要求壞了，不是「這個登入已經失效」：說 401 的話，瀏覽器會把舊的登入丟掉不再換
  if (![b.refreshToken, b.accessToken, b.ssoToken].some((x) => typeof x === "string" && x)) return fail(400, "no_login", "沒有收到舊的登入，請再試一次");
  const old = (await findOld(c, b.refreshToken, "app")) ?? (await findOld(c, b.ssoToken, "shared")) ?? (await byAccessToken(c, app, b.accessToken));
  if (!old || (old.kind === "app" && old.app !== app)) return fail(401, "signed_out", "這個登入已經失效，請再登入一次");
  const { device, platform } = infoOf(b);
  return open(c, app, { member: old.member_id, shared: groupOf(old), how: "upgrade", authAt: old.auth_at, device: device ?? old.device, platform });
}
async function byAccessToken(c: Ctx, app: string, token: unknown): Promise<Login | null> {
  if (typeof token !== "string" || token.length > 8192) return null;
  try {
    const x = await verifyJwt(token, (await signingKeys(c.env)).all, { issuer: c.issuer, audience: c.issuer, now: epoch(c.now), typ: "at+jwt" });
    return x.app_id === app && typeof x.sid === "string" ? liveById(c, x.sid, "app") : null;
  } catch (e) {
    if (e instanceof JwtError) return null;
    throw e;
  }
}

/** 這個登入串是誰的，連他的名冊資料一起回（一次來回）。null＝沒看過或已經登出。 */
export async function whoHas(c: Ctx, app: string, token: string): Promise<{ login: Login; answer: ViewerAnswer } | null> {
  const guess = token.slice(0, token.indexOf("."));
  const [login, early] = await Promise.all([findNew(c, token, app), answerOf(c, guess)]);
  if (!login || login.ended_at) return null;
  const answer = (login.member_id === guess ? early : await answerOf(c, login.member_id)) ?? notYet();
  return { login, answer };
}
/** session/check：App 不認得這個登入串，來問還在不在。 */
export async function check(c: Ctx, app: string, token: string): Promise<CheckAnswer> {
  const x = await whoHas(c, app, token);
  if (!x || x.answer.card.state !== "ok") return { ok: false };
  seen(c, x.login);
  return { ok: true, sid: x.login.id, answer: x.answer, createdAt: x.login.created_at };
}

/** session/list：登入與裝置。同一支手機的好幾款 App 合成一筆。 */
export async function devices(c: Ctx, me: Login): Promise<Device[]> {
  const [live, apps] = await Promise.all([rows<Login>(c.vault, "SELECT * FROM logins WHERE member_id = ? AND ended_at IS NULL ORDER BY seen_at DESC LIMIT 500", me.member_id), appsOf(c)]);
  const groups = new Map<string, Login[]>();
  for (const x of live) groups.set(groupOf(x), [...(groups.get(groupOf(x)) ?? []), x]);
  return [...groups].map(([id, list]) => {
    const ids = [...new Set(list.map((x) => x.app).filter((x): x is string => !!x))];
    return {
      id, name: list.find((x) => x.device)?.device ?? "沒有名字的裝置", platform: list.find((x) => x.platform)?.platform ?? "web",
      apps: ids.map((a) => ({ id: a, name: apps.get(a)?.name ?? a })), how: list.find((x) => x.how)?.how ?? null,
      firstAt: list.map((x) => x.created_at).sort()[0]!, lastAt: list.map((x) => x.seen_at).sort().at(-1)!, current: id === groupOf(me),
    };
  }).sort((a, b) => Number(b.current) - Number(a.current) || b.lastAt.localeCompare(a.lastAt));
}
/** session/end：this 這台、all 全部，或 session/list 裡某一台的編號。 */
export async function end(c: Ctx, me: Login, which: unknown): Promise<{ ended: number }> {
  if (which === "all") {
    const w = endAll(c, me.member_id, "all");
    const n = (await row<{ n: number }>(c.vault, "SELECT COUNT(*) AS n FROM logins WHERE member_id = ? AND ended_at IS NULL", me.member_id))?.n ?? 0;
    await both(c, "signout.all", w.vault, w.roster);
    return { ended: n };
  }
  const id = which === "this" || which === undefined ? groupOf(me) : String(which);
  return { ended: await endGroups(c, me.member_id, [id], "logout") };
}

/**
 * session/close：App 說「這幾筆登入結束了」。兩種時候用：
 * 本人登出時會員中心剛好沒回答，App 之後補送（device：連同一台裝置上的其他 App）；換了一個人登入，原本那一筆不用了。
 * 只能結束自己這款 App 的登入。
 */
export async function close(c: Ctx, app: string, b: { sids?: unknown; device?: unknown }): Promise<{ ended: number }> {
  const ids = (Array.isArray(b.sids) ? b.sids : []).filter((x): x is string => typeof x === "string").slice(0, 50);
  if (!ids.length) return { ended: 0 };
  const list = await rows<Login>(c.vault, `SELECT * FROM logins WHERE id IN (${marks(ids.length)}) AND kind = 'new' AND app = ? AND ended_at IS NULL`, ...ids, app);
  const by = new Map<string, string[]>();
  for (const x of list) by.set(x.member_id, [...(by.get(x.member_id) ?? []), b.device === true ? groupOf(x) : x.id]);
  let ended = 0;
  for (const [member, groups] of by) ended += await endGroups(c, member, groups, b.device === true ? "logout" : "switch");
  return { ended };
}

const PASSES = { install: 86_400, switch: 600 } as const;
/** session/pass：放在主畫面圖示（一天）或另一個瀏覽器（十分鐘）打開時用的通行證，只能用一次。每人最多留 20 張。 */
export async function makePass(c: Ctx, me: Pick<Login, "member_id">, app: string, what: unknown): Promise<{ pass: string; seconds: number }> {
  const kind = what === "switch" ? "switch" : "install";
  const x = await makeCode(c, { kind, seconds: PASSES[kind], member: me.member_id, app });
  await batch(c.vault, [x.stmt, st("DELETE FROM codes WHERE member_id = ? AND kind IN ('install', 'switch') AND hash NOT IN (SELECT hash FROM codes WHERE member_id = ? AND kind IN ('install', 'switch') ORDER BY created_at DESC, hash LIMIT 20)", me.member_id, me.member_id)]);
  return { pass: x.code, seconds: PASSES[kind] };
}
/** 要加一種登入方式：給一張 10 分鐘的代碼，App 把人轉到 /go/<哪一家>?link=代碼。 */
export const linkCode = (c: Ctx, me: Login, app: string): Promise<string> => putCode(c, { kind: "link", seconds: 600, member: me.member_id, app });
export const newId = (c: Ctx): string => newUuid(c.now.getTime());
