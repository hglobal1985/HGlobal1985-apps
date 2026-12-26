/** 聲音檔的播放網址：播放器帶不了登入，所以由伺服器確認過權限後簽一個六小時內有效的網址。 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import { hmac, sameText } from "../../kernel/http.ts";
import { sendFile } from "./range.ts";

/** audio/ 是舊網站搬過來的，blob/ 是新傳的（全站的檔案都放在那裡），yt-audio/ 是 YouTube 影片附帶的聲音。 */
const FOLDERS = /^(audio|blob|yt-audio)\//;
const sign = async (env: Env, key: string, exp: number): Promise<string> => (await hmac(env.MEDIA_URL_SECRET ?? "", `${key}|${exp}`, "base64")).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** 沒設定簽章用的金鑰時回 null。本機沒有金鑰也要能播，用一個固定的字代替。 */
export async function audioUrl(env: Env, key: string, seconds = 6 * 3600): Promise<string | null> {
  const e = secretOf(env);
  if (!e || !FOLDERS.test(key)) return null;
  // 對齊到整點：同一個小時內網址都一樣，手機已經抓過的那一段不用重抓。
  const exp = Math.ceil(Date.now() / 1000 / 3600) * 3600 + seconds;
  return `/api/v2/media/audio?k=${encodeURIComponent(key)}&e=${exp}&s=${await sign(e, key, exp)}`;
}
const secretOf = (env: Env): Env | null => (env.MEDIA_URL_SECRET ? env : env.DEV === "1" ? { ...env, MEDIA_URL_SECRET: "dev" } : null);

export async function playAudio(c: Ctx): Promise<Response> {
  const q = c.url.searchParams;
  const key = q.get("k") ?? "";
  const exp = Number(q.get("e"));
  const env = secretOf(c.env);
  const ok = env && FOLDERS.test(key) && Number.isInteger(exp) && exp * 1000 > Date.now() && sameText(await sign(env, key, exp), q.get("s") ?? "");
  if (!ok) return new Response("Forbidden", { status: 403, headers: { "cache-control": "no-store" } });
  return (await sendFile(c, key, { "cache-control": "private, max-age=3600" })) ?? new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}
