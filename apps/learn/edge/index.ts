/**
 * 網站最前面的一層：程式檔、字型、圖示、公開的圖片和短片，由離會員最近的機房直接回答。
 * 和網站（learn）分成兩支，因為網站會跑在離資料庫最近的新加坡，圖片和程式檔不用陪它繞過去。
 * 第一個人來才真的去拿；之後 Cloudflare 的快取（wrangler.jsonc 的 cache）直接給，連這支程式都不用跑。
 *
 * 只接 wrangler.jsonc 寫的那幾種網址，全部是沒有登入也能看的東西。
 * 轉給網站以前先拿掉登入資料：誰來都是同一份答案，存起來才安全；要登入才能看的檔案絕對不可以走這裡。
 */
import type { R2Bucket, ServiceBinding } from "../src/shared.ts";
import { storedFile } from "../src/shell/stored.ts";

export type EdgeEnv = { MEDIA: R2Bucket; APP: ServiceBinding };

/** 網站的回答要怎麼存：找不到、出錯的不可以存（剛傳上來的圖會一直看不到）；完整的檔案要寫明「可以只拿一段」，iPhone 才播得動影片（切段由快取自己做）。 */
function toStore(res: Response): Response {
  const lost = !res.ok && res.status !== 304 && !res.headers.has("cache-control");
  const whole = res.status === 200 && !res.headers.has("accept-ranges") && !res.headers.has("content-encoding");
  if (!lost && !whole) return res;
  const out = new Response(res.body, res);
  if (lost) out.headers.set("cache-control", "no-store");
  if (whole) out.headers.set("accept-ranges", "bytes");
  return out;
}

export default {
  async fetch(req: Request, env: EdgeEnv): Promise<Response> {
    const read = req.method === "GET" || req.method === "HEAD";
    const file = read && (await storedFile(env.MEDIA, new URL(req.url).pathname, req.method === "HEAD"));
    if (file) return file;
    if (!read) return env.APP.fetch(req);
    const headers = new Headers(req.headers);
    for (const name of ["cookie", "authorization"]) headers.delete(name);
    return toStore(await env.APP.fetch(new Request(req, { headers })));
  },
};
