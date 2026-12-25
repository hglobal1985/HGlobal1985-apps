/**
 * 這個瀏覽器登入的是誰。每款 App 都轉到會員中心登入，所以記在會員中心這裡一次，
 * 同一支手機打開另一款 App 就是登入好的；在任何一款按登出，這裡和其他 App 也一起登出。
 */
import { hashSecret, randomToken, same } from "../lib/crypto.ts";
import { type Stmt, st } from "../lib/db.ts";
import type { Ctx } from "../env.ts";
import { cookieOf, deviceName, KEEP, setCookie, wasCookie } from "../lib/http.ts";
import { endGroupsWork, findOld, groupOf, type Login, makeLogin } from "./logins.ts";

/** 認得就回那一筆登入（先看共用登入，再看會員中心舊網頁的登入）。 */
export async function browserLogin(c: Ctx, req: Request): Promise<Login | null> {
  const shared = cookieOf(req, c.issuer, "sso");
  const x = shared ? await findOld(c, shared, "shared", "cookie") : null;
  if (x) return x;
  const session = cookieOf(req, c.issuer, "session");
  return session ? findOld(c, session, "web") : null;
}

/** login＝這個瀏覽器的共用登入編號；vault、roster＝還沒寫的幾句（和通行碼放同一批）。 */
export type Signed = { login: string; cookies: string[]; vault: Stmt[]; roster: Stmt[] };
/** 重新算 400 天（每次用到就延長，等於不會過期）。 */
export const renew = (c: Ctx, token: string): string[] => [setCookie(c.issuer, "sso", token, KEEP), wasCookie(c.issuer, true)];

/**
 * 在這個瀏覽器登入 member。本來就是同一個人：沿用那一筆，只更新「剛剛確認過本人」的時間；
 * 換了一個人：先把上一個人在這個瀏覽器的每一款 App 都登出。
 */
export async function signInBrowser(c: Ctx, req: Request, member: string, how: string): Promise<Signed> {
  const token = cookieOf(req, c.issuer, "sso");
  const cur = await browserLogin(c, req);
  if (cur?.kind === "shared" && cur.member_id === member && token)
    return { login: cur.id, cookies: renew(c, token), vault: [st("UPDATE logins SET auth_at = ?, how = ?, seen_at = ? WHERE id = ?", c.at, how, c.at, cur.id)], roster: [] };
  const fresh = await makeLogin(c, { member, kind: "shared", how, device: deviceName(null, req.headers.get("user-agent")), platform: "web", cookie: true });
  const old = cur && cur.member_id !== member ? await endGroupsWork(c, cur.member_id, [groupOf(cur)], "switch") : null;
  return { login: fresh.id, cookies: renew(c, fresh.token), vault: [...(old?.vault ?? []), fresh.stmt], roster: old?.roster ?? [] };
}

/** 這個瀏覽器已經登入：直接沿用（自動登入別款 App 時用）。只有會員中心舊網頁登入的，補一筆共用登入。 */
export async function keepBrowser(c: Ctx, req: Request, cur: Login): Promise<Signed> {
  const token = cookieOf(req, c.issuer, "sso");
  if (cur.kind === "shared" && token) return { login: cur.id, cookies: renew(c, token), vault: [st("UPDATE logins SET seen_at = ? WHERE id = ?", c.at, cur.id)], roster: [] };
  const fresh = await makeLogin(c, { member: cur.member_id, kind: "shared", how: "web", device: cur.device ?? deviceName(null, req.headers.get("user-agent")), platform: "web", cookie: true, authAt: cur.auth_at });
  return { login: fresh.id, cookies: renew(c, fresh.token), vault: [fresh.stmt], roster: [] };
}

/** 這個瀏覽器的記號（沒有就發一個）：登入回來時要對得上，別人的登入結果才塞不進來。 */
export async function browserMark(c: Ctx, req: Request): Promise<{ mark: string; cookie: string }> {
  const had = cookieOf(req, c.issuer, "flow");
  const value = had && had.length >= 32 && had.length <= 64 ? had : randomToken();
  return { mark: await hashSecret(value), cookie: setCookie(c.issuer, "flow", value, 7200) };
}
export async function sameBrowser(c: Ctx, req: Request, mark: string | undefined): Promise<boolean> {
  const had = cookieOf(req, c.issuer, "flow");
  return !!had && !!mark && same(await hashSecret(had), mark);
}
