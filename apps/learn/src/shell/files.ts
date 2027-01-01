/** 不是畫面的網址：打包好的檔案（這一版和前幾版）、離線程式、加到主畫面的設定檔、機器人亂試的檔名。 */
import { skinSeen } from "../domains/core/festivals.ts";
import { manifestWith } from "../domains/session/keep.ts";
import type { Ctx } from "../kernel/ctx.ts";
import { storedAt, storedFile, storedHeaders } from "./stored.ts";
import type { ShellAssets } from "./types.ts";

const plainText = (text: string, status: number, headers: Record<string, string> = {}): Response => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", ...headers } });

/** 打包好的 shell.json：這一版的程式檔名、舞台、安全設定要的編號。同一個執行環境只讀一次（本機每次都讀，重新打包後不用重開）。 */
export async function shellAssets(c: Ctx): Promise<ShellAssets> {
  const had = c.mem.slots.get("shell");
  if (had && c.env.DEV !== "1") return had.value as ShellAssets;
  const res = await c.env.ASSETS?.fetch(new URL("/shell.json", c.url.origin).href);
  if (!res?.ok) throw new Error("找不到 shell.json：前台還沒打包");
  const value = (await res.json()) as ShellAssets;
  c.mem.slots.set("shell", { stamp: value.v, value });
  return value;
}

const JUNK = /^\/(?:\.|wp-|cgi-bin\/)|\.(?:php\d?|aspx?|jsp|cgi|env|git|sql|bak)$/i;
const ONE_FILE = /^\/[^/]+\.(?:zip|gz|ya?ml|ini|log|sh|xml|txt|ico|png|jpe?g|gif|webp|svg|js|mjs|css|map|json|html?)$/i;
const own = async (c: Ctx, path: string): Promise<Response | null> => {
  const res = await c.env.ASSETS?.fetch(new URL(path, c.url.origin).href);
  return res?.ok ? res : null;
};
/** 是檔案就回答，不是（要畫畫面的網址）回 null。 */
export async function fileAt(c: Ctx, path: string): Promise<Response | null> {
  if (storedAt(path)) {
    const res = await own(c, path); // 本機：直接讀打包好的資料夾
    if (res) return new Response(res.body, { headers: storedHeaders(path) });
    // 檔名有內容編號，找不到就是太舊了：App 會自己重新載入最新版。
    return (await storedFile(c.env.MEDIA, path, c.req.method === "HEAD")) ?? plainText("沒有這個檔案", 404, { "cache-control": "no-store" });
  }
  // 離線程式：手機每次都會來問有沒有新的。萬一它有錯，部署時加 --no-sw 就給「關掉」的那一支。
  if (path === "/sw.js") {
    const res = await own(c, c.env.SW_OFF === "1" ? "/sw-off.js" : path);
    return res ? new Response(res.body, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } }) : plainText("沒有這個檔案", 404, { "cache-control": "no-store" });
  }
  if (path === "/manifest.webmanifest") {
    const res = await own(c, path);
    if (!res) return plainText("沒有這個檔案", 404);
    const body = manifestWith((await res.json()) as Record<string, unknown>, c.q("t"), await skinSeen(c));
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "no-store" } });
  }
  // 網站沒有的檔案（/wp-login.php、/robots.txt、/.well-known/…）：簡單說沒有，不用查資料庫、不用畫整頁。
  // 資料夾、標籤的名稱可以有「.jpg」這種字，所以一般的檔名只看第一層。
  if (JUNK.test(path) || ONE_FILE.test(path)) return plainText("沒有這個檔案", 404, { "cache-control": "public, max-age=300" });
  return null;
}
