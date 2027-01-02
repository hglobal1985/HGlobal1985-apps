/**
 * 放在杜杜龍 NAS 上的影片：檔案不搬過來，從 NAS 直接播（杜杜龍 2027-01-02 決定）。
 * 檔案位置寫 nas/<編號>.mp4；這裡只發有期限、有簽名的網址，NAS 那邊的小程式（apps/nas）用同一把鑰匙核對。
 * 看不看得到、能不能下載照舊由原本的那一套決定，走到這裡都已經確認過了。
 */
import { hmac, redirect } from "../../kernel/http.ts";
import type { Env } from "../../kernel/env.ts";

export const NAS_KEY = /^nas\/[\w-]{1,64}\.mp4$/;
export const isNas = (key: string | null | undefined): boolean => !!key && NAS_KEY.test(key);
/** 一次給三小時：看到一半手機休眠再回來還能接著播。 */
const LIVE_SEC = 3 * 3600;

/** how：inline 在畫面裡看、attachment 下載。簽名連檔名一起算，別人改不了。 */
export async function nasUrl(env: Env, key: string, ms: number, o: { name?: string; download?: boolean; /** 有效幾秒（短影音會先存起來下次打開用，要久一點）。 */ sec?: number } = {}): Promise<string | null> {
  const home = env.NAS_URL?.replace(/\/+$/, "");
  if (!home || !env.NAS_SECRET || !isNas(key)) return null;
  const q = new URLSearchParams({ e: String(Math.floor(ms / 1000) + (o.sec ?? LIVE_SEC)), d: o.download ? "1" : "0", n: o.name ?? "" });
  const path = `/v/${key.slice(4)}`;
  q.set("s", await hmac(env.NAS_SECRET, `${path}\n${q.get("e")}\n${q.get("d")}\n${q.get("n")}`));
  return `${home}${path}?${q}`;
}
/** 轉去 NAS。播放器每要一段都會先來這裡，所以不可以記住（簽名會過期）。 */
export async function toNas(env: Env, key: string, ms: number, o: { name?: string; download?: boolean }): Promise<Response> {
  const url = await nasUrl(env, key, ms, o);
  return url ? redirect(url) : new Response("放影片的主機還沒有接上，請稍後再試", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
