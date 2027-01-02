/**
 * 放在杜杜龍 NAS 上的影片：檔案不搬過來，從 NAS 直接播（杜杜龍 2027-01-02 決定）。
 * 檔案位置寫 nas/<編號>.mp4；這裡只發有期限、有簽名的網址，NAS 那邊的小程式（apps/nas）用同一把鑰匙核對。
 * 看不看得到、能不能下載照舊由原本的那一套決定，走到這裡都已經確認過了。
 */
import { hmac, redirect } from "../../kernel/http.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import { net } from "../../kernel/net.ts";
import { RESTING } from "../../shared.ts";

export const NAS_KEY = /^nas\/[\w-]{1,64}\.mp4$/;
export const isNas = (key: string | null | undefined): boolean => !!key && NAS_KEY.test(key);
/** 一次給三小時：看到一半手機休眠再回來還能接著播。 */
const LIVE_SEC = 3 * 3600;

export const nasHome = (env: Env): string => (env.NAS_SECRET && env.NAS_URL?.replace(/\/+$/, "")) || "";
/** 問一次家裡的 NAS 在不在，最多等 ms 毫秒。 */
export const askNas = (env: Env, ms: number): Promise<boolean> => net.fetch(`${nasHome(env)}/ok`, { signal: AbortSignal.timeout(ms) }).then((r) => r.ok, () => false);
const KEPT = "nas-up";
/**
 * 家裡的 NAS 現在有沒有回應：停電、斷網的時候整批先不放，前台不可以讓人卡在播不出來的影片、也不可以跳錯誤（杜杜龍 2027-01-02）。
 * 每台機器一分鐘問一次；問兩次都沒有回應才算，網路抖一下不算，而且 20 秒後就再問。
 * wait＝還不知道時等它回答，剛打開的第一批不等（當作沒有，背後先問好）。
 */
export async function nasUp(c: Ctx, wait: boolean): Promise<boolean> {
  if (!nasHome(c.env)) return false;
  const had = c.mem.note<boolean>(KEPT);
  if (had !== undefined) return had;
  const ask = askNas(c.env, 800).then((ok) => ok || askNas(c.env, 1500)).then((ok) => (c.mem.keep(KEPT, ok, ok ? 60_000 : 20_000), ok));
  if (wait) return ask;
  c.after(ask, "NAS 有沒有回應");
  return false;
}
/** 剛剛才問過、確定沒有回應。還不知道的不算（正在看的不可以因為問一下就停住）。 */
export async function nasOut(c: Ctx): Promise<boolean> {
  return !(await nasUp(c, false)) && c.mem.note<boolean>(KEPT) === false;
}

/** 有期限、有簽名的網址；簽名連檔名一起算，別人改不了。沒有設定 NAS 是 null。 */
async function signed(env: Env, path: string, until: number, o: { name?: string; download?: boolean } = {}): Promise<string | null> {
  const home = nasHome(env);
  if (!home || !env.NAS_SECRET) return null;
  const q = new URLSearchParams({ e: String(until), d: o.download ? "1" : "0", n: o.name ?? "" });
  q.set("s", await hmac(env.NAS_SECRET, `${path}\n${q.get("e")}\n${q.get("d")}\n${q.get("n")}`));
  return `${home}${path}?${q}`;
}
/** 叫 NAS 不要等，馬上同步一輪。old＝NAS 上的小程式是舊版，還不會這件事；away＝連不到。 */
export async function wakeNas(env: Env, ms: number): Promise<"ok" | "old" | "away"> {
  const url = await signed(env, "/sync", Math.floor(ms / 1000) + 300);
  const res = url && (await net.fetch(url, { method: "POST", signal: AbortSignal.timeout(8000) }).catch(() => null));
  return !res ? "away" : res.ok ? "ok" : res.status === 404 ? "old" : "away";
}
/** download＝下載，不寫＝在畫面裡看；sec＝有效幾秒。 */
export async function nasUrl(env: Env, key: string, ms: number, o: { name?: string; download?: boolean; /** 有效幾秒（短影音會先存起來下次打開用，要久一點）。 */ sec?: number } = {}): Promise<string | null> {
  return isNas(key) ? signed(env, `/v/${key.slice(4)}`, Math.floor(ms / 1000) + (o.sec ?? LIVE_SEC), o) : null;
}
/** 轉去 NAS。播放器每要一段都會先來這裡，所以不可以記住（簽名會過期）。 */
export async function toNas(c: Ctx, key: string, o: { name?: string; download?: boolean }): Promise<Response> {
  // 連不到就馬上說沒有，不要讓播放器空等一分鐘。
  const url = (await nasOut(c)) ? null : await nasUrl(c.env, key, c.ms, o);
  return url ? redirect(url) : new Response(RESTING, { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
