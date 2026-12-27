/**
 * 這個瀏覽器的登入：放 Cookie、存抄本、登出、舊版的登入換新。
 * 正本在會員中心（合約見 apps/id/README.md「登入、裝置、登入方式」）；登入沒有到期，問不到會員中心時一律當成還登入著。
 */
import { deviceOf } from "../../../../../packages/member-kit/src/device.ts";
import { hashToken, saveSession, viewerOf } from "../../../../../packages/member-kit/src/session.ts";
import { IdError, type NewSession } from "../../../../../packages/member-kit/src/types.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Jobs } from "../../kernel/jobs.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { busy, fail, redirect, setCookie } from "../../kernel/http.ts";
import { row, run } from "../../kernel/db.ts";
import { forgetSession, fromHere, loadSession, loginCookies, logoutCookies, sessionDeps, tokenOf } from "../../kernel/session.ts";
import { type SkinFile, skinFile, type SkinId, type Viewer } from "../../shared.ts";
import { stripOf } from "../../../../../packages/skins/strip.ts";

const agent = (c: Ctx): string | null => c.req.headers.get("user-agent");
/** 給會員中心記的裝置資料；home＝從主畫面的圖示打開的。 */
export const deviceInfo = (c: Ctx, home = false) => ({ device: deviceOf(agent(c), home), platform: c.platform });

/** 放 Cookie。同一次請求裡同名的只留最後一個（先清掉、後來又登入好了），瀏覽器才不會搞混。 */
export function putCookies(c: Ctx, list: string[]): void {
  const nameOf = (x: string) => x.slice(0, x.indexOf("="));
  const names = new Set(list.map(nameOf));
  const others = c.out.getSetCookie().filter((x) => !names.has(nameOf(x)));
  c.out.delete("set-cookie");
  for (const x of [...others, ...list]) c.out.append("set-cookie", x);
}
/** 全部寰宇 App 共用的小記號「這個瀏覽器登入過」：登出時拿掉，不然下次打開又會自動登入回來。 */
function forgetWas(c: Ctx): void {
  const domain = c.url.hostname.split(".").slice(1).join(".");
  putCookies(c, [setCookie("hg_was", "", { maxAge: 0, httpOnly: false, secure: c.env.DEV !== "1", ...(domain.includes(".") ? { domain } : {}) })]);
}

/** 登入好了：存抄本、放 Cookie。這個瀏覽器原本的登入（換了一個人、又登入一次）不再用，一起結束。 */
export async function enter(c: Ctx, n: NewSession, device: string | null): Promise<Viewer> {
  const old = tokenOf(c).token;
  await saveSession(sessionDeps(c), n.token, n.sid, n.answer, device ?? "", c.platform);
  if (old && old !== n.token) {
    const sid = await endCopy(c, old);
    if (sid) await tellLater(c, sid, false);
  }
  putCookies(c, loginCookies(c.env, n.token));
  c.token = n.token;
  c.out.set("x-hg-who", n.answer.card.id);
  return (c.viewer = c.real = viewerOf(n.sid, n.answer));
}
/** 把這一筆抄本標成結束。回登入編號；本來就沒有、已經結束的回 null。 */
async function endCopy(c: Ctx, token: string): Promise<string | null> {
  forgetSession(c, token);
  return (await row<{ id: string }>(c.db, "UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL RETURNING id", c.now, await hashToken(token)))?.id ?? null;
}
/** 請會員中心把正本也結束；它剛好沒回答就過一會兒再送，一直到送成功。 */
const tellLater = (c: Ctx, sid: string, device: boolean): Promise<void> => enqueue(c, { kind: "session.close", key: `session.close:${sid}`, payload: { sid, device } });
export const jobs: Jobs = {
  "session.close": {
    label: "告訴會員中心：這個登入結束了", lane: "fast", maxTries: 12,
    run: async (j, p: { sid: string; device: boolean }) => void (await j.id.call("session/close", { sids: [p.sid], device: p.device })),
  },
};

/** 這個瀏覽器現在是誰（open 的網址不會先認人，要用時才認）。 */
export async function whoNow(c: Ctx): Promise<Viewer | null> {
  if (!tokenOf(c).token) return null;
  await loadSession(c);
  return c.unknown ? busy() : c.viewer;
}
/** 網頁靠 Cookie；手機 App 沒有 Cookie，登入串直接給它收進手機的保險箱。 */
const reply = (c: Ctx, viewer: Viewer) => ({ viewer, ...(c.req.headers.get("x-client-platform") === "web" || c.req.headers.has("origin") ? {} : { token: c.token }) });

/** POST /session/redeem：不用整頁跳轉的登入。`{ code, state }`＝在別款 App 登入過（會員中心 /go/ask 給的）；`{ pass }`＝通行證。 */
export async function redeem(c: Ctx) {
  fromHere(c);
  const b = await c.body<{ code?: string; state?: string; pass?: string }>();
  const info = deviceInfo(c);
  const n = await c.id.call<NewSession>("session/redeem", { ...(b.pass ? { pass: b.pass } : { code: b.code, state: b.state }), ...info });
  return reply(c, await enter(c, n, info.device));
}

/**
 * POST /session/upgrade：瀏覽器裡還留著舊版網站的登入，換成新的。
 * 舊的不清掉、也不作廢：換到一半斷線，下次打開再換一次。401＝會員中心說真的登出了，其他錯誤一律下次再試。
 */
export async function upgrade(c: Ctx) {
  fromHere(c);
  const b = await c.body<Record<string, unknown>>();
  // 另一個分頁剛換好了：直接用那一個，不要再多一筆登入
  const now = await whoNow(c);
  if (now) return reply(c, now);
  const info = deviceInfo(c);
  const n = await c.id.call<NewSession>("session/upgrade", { refreshToken: b.refreshToken ?? b.refresh, accessToken: b.accessToken ?? b.access, ssoToken: b.ssoToken ?? b.sso, ...info });
  return reply(c, await enter(c, n, info.device));
}

/**
 * POST /session/end `{ which }`：this（沒寫就是它）登出這台、all 每一台都登出、或 /session/list 裡某一台的編號。
 * 登出這台一定會成功：這裡先登出，會員中心沒回答就之後補送。登出別台要會員中心答應才算。
 */
export async function end(c: Ctx): Promise<{ ended: number }> {
  fromHere(c);
  const which = String((await c.body<{ which?: string }>()).which ?? "this");
  const { token } = tokenOf(c);
  if (which === "this") {
    putCookies(c, logoutCookies(c.env));
    forgetWas(c);
    c.out.set("x-hg-who", "-");
    if (!token) return { ended: 0 };
    const sid = await endCopy(c, token);
    return within(2500, c.id.call<{ ended: number }>("session/end", { which }, token)).catch(async (e) => {
      if (sid && !(e instanceof IdError && e.status === 401)) await tellLater(c, sid, true);
      return { ended: 1 };
    });
  }
  if (!token) return fail(401, "login_required", "請先登入");
  const done = await c.id.call<{ ended: number }>("session/end", { which }, token);
  if (which === "all") {
    await run(c.db, "UPDATE sessions SET revoked_at = ?1 WHERE revoked_at IS NULL AND member_id = (SELECT member_id FROM sessions WHERE token_hash = ?2)", c.now, await hashToken(token));
    forgetSession(c, token);
    putCookies(c, logoutCookies(c.env));
    forgetWas(c);
    c.out.set("x-hg-who", "-");
  }
  return done;
}
/** 最多等這麼久；太久就當成沒回答（後面會補送），登出不可以讓人等。 */
async function within<T>(ms: number, p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  p.catch(() => undefined);
  try {
    return await Promise.race([p, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("會員中心太慢")), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

/** 通行證長這樣（43 個字）；影片的 ?t=120 不會認錯。 */
const PASS = /^[\w-]{43}$/;
/**
 * 主畫面的圖示第一次打開（/?t=通行證）：畫第一個畫面之前先換成登入，再轉到乾淨的網址，不會先閃一下沒登入的樣子。
 * 圖示的網址以後每次都還帶著這張用過的通行證，所以已經登入就不用理它。回 null＝不用轉，照常畫。
 */
export async function openWithPass(c: Ctx): Promise<Response | null> {
  const pass = c.url.searchParams.get("t") ?? "";
  if (!PASS.test(pass) || tokenOf(c).token) return null;
  try {
    const info = deviceInfo(c, true);
    await enter(c, await c.id.call<NewSession>("session/redeem", { pass, ...info }), info.device);
  } catch (e) {
    if (!(e instanceof IdError)) throw e;
    if (e.status >= 500) return null; // 會員中心忙：先照訪客畫，通行證還沒用掉，下次打開再換
  }
  const clean = new URL(c.url);
  clean.searchParams.delete("t");
  return redirect(clean.pathname + clean.search);
}
/** 加到主畫面用的設定檔：把通行證放進圖示要打開的網址；過節時圖示、最上面那一條的顏色換成那一款的。iPhone 只在網頁載入的當下讀這個檔。 */
export function manifestWith(manifest: Record<string, unknown>, pass: string | null, skin: SkinId = "classic"): Record<string, unknown> {
  const icons = manifest.icons as { src: string }[] | undefined;
  const mine = (src: string): string => skinFile(skin, src.split("?")[0]!.slice(1) as SkinFile);
  return { ...manifest, ...(manifest.theme_color ? { theme_color: stripOf(skin).light } : {}), ...(pass && PASS.test(pass) ? { start_url: `/?t=${pass}` } : {}), ...(icons && skin !== "classic" ? { icons: icons.map((x) => ({ ...x, src: mine(x.src) })) } : {}) };
}
