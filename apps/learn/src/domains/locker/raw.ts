/**
 * 讀檔案的網址：有時效、有簽名，拿到網址的人才讀得到。發網址以前一定先確認過看不看得到（see.ts）。
 * 簽名和到期的算法和舊網站一模一樣：搬家以前拿到的網址，搬完還打得開；同一天的網址一樣，瀏覽器才記得住。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import { fail, sameText } from "../../kernel/http.ts";
import { fromEdge, toEdge } from "../media/edge.ts";
import { isNas, toNas } from "../media/nas.ts";
import { sendFile } from "../media/range.ts";

const DAY = 86_400;
/** 沒有設定鑰匙就不發網址；本機用固定的。 */
const secretOf = (env: Env): string => env.MEDIA_URL_SECRET || (env.DEV === "1" ? "dev" : "");
const KEY = /^(?:locker\/[\w-]+\/[\w.-]+|blob\/[\w./-]+|nas\/[\w-]+\.mp4)$/;
/** 可以直接在畫面上看的；其他的一律當成下載，免得有人把網頁檔放上來騙人點。 */
const SHOW = /^(?:image\/(?:jpeg|png|webp|avif|gif)|video\/(?:mp4|webm|quicktime)|audio\/(?:mp4|mpeg|aac|x-m4a|ogg|wav))$/;

/** 簽名的鑰匙只準備一次：打開一櫃要簽好幾百個網址。 */
const signers = new Map<string, CryptoKey>();
async function sign(secret: string, text: string): Promise<string> {
  let key = signers.get(secret);
  if (!key) signers.set(secret, (key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** NAS 影片的「下載」連簽名一起：拿播放用的網址自己加上下載的記號不算數。 */
const signedText = (key: string, until: number, download: boolean): string => `${key}|${until}${download && isNas(key) ? "|dl" : ""}`;
export async function rawUrl(env: Env, key: string | null | undefined, o: { name?: string; download?: boolean } = {}): Promise<string | null> {
  const secret = secretOf(env);
  if (!key || !secret) return null;
  const until = Math.floor(Date.now() / 1000 / DAY) * DAY + 2 * DAY;
  return `/api/v2/locker/raw?k=${encodeURIComponent(key)}&e=${until}&s=${await sign(secret, signedText(key, until, !!o.download))}${o.name ? `&n=${encodeURIComponent(o.name)}` : ""}${o.download ? "&dl=1" : ""}`;
}
async function keyOf(c: Ctx): Promise<string | null> {
  const [key, until, sig, secret] = [c.q("k") ?? "", Number(c.q("e")), c.q("s") ?? "", secretOf(c.env)];
  if (!secret || !KEY.test(key) || key.includes("..") || !Number.isInteger(until) || until < Date.now() / 1000) return null;
  return sameText(await sign(secret, signedText(key, until, c.q("dl") === "1")), sig) ? key : null;
}
/** GET、HEAD /api/v2/locker/raw：照片、影片（可以拖時間軸）、下載。 */
export async function raw(c: Ctx): Promise<Response> {
  const key = await keyOf(c);
  if (!key) return fail(403, "bad_link", "這個連結已經過期，請回到行動大學重新打開");
  if (isNas(key)) return toNas(c, key, { download: c.q("dl") === "1", name: c.q("n") ?? "" });
  const range = c.req.headers.get("range");
  // 縮圖很小、會一直重複看：放在機房快取，不用每次讀檔案桶。
  const small = /\.t\.jpg$|^blob\/t\//.test(key) && c.req.method === "GET" && !c.q("dl");
  const hit = small ? await fromEdge(c, `raw/${key}`) : null;
  if (hit) return hit;
  const name = c.q("n");
  const head = await c.env.MEDIA.head(key);
  const type = head?.httpMetadata?.contentType ?? "";
  const show = SHOW.test(type) && c.q("dl") !== "1";
  const res = head && (await sendFile(c, key, {
    "cache-control": "private, max-age=86400",
    "content-security-policy": "default-src 'none'; sandbox",
    ...(show ? {} : { "content-disposition": `attachment${name ? `; filename*=UTF-8''${encodeURIComponent(name)}` : ""}` }),
  }, show ? type : "application/octet-stream"));
  if (!res) return fail(404, "not_found", "找不到這個檔案，可能已經刪除");
  if (small && res.status === 200 && !range) toEdge(c, `raw/${key}`, res.clone());
  return res;
}
