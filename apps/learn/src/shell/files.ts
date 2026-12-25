/** 不是畫面的網址：打包好的檔案、前幾版的程式檔、加到主畫面的設定檔、機器人亂試的檔名。 */
import { manifestWith } from "../domains/session/keep.ts";
import type { Ctx } from "../kernel/ctx.ts";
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

const BUILT = /^\/(_expo|assets|_hg)\/.+\.([a-z0-9]+)$/i;
const TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", svg: "image/svg+xml", ttf: "font/ttf", png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp3: "audio/mpeg", m4a: "audio/mp4", woff2: "font/woff2" };
/**
 * 這一版沒有的程式檔：手機裡還開著更新前的畫面。每次部署都把那一版的檔案留一份在 static-old/（scripts/keep-static.mjs，至少 10 版、14 天），
 * 檔名有內容編號，不會和新版搞混。找不到就 404，App 會自己重新載入最新版。
 */
async function oldBuild(c: Ctx, path: string, ext: string): Promise<Response> {
  const key = `static-old${path.replace(/\.{2,}/g, "_dots_")}`; // 連續的點，上傳時會被 Cloudflare 擋下
  const packed = await c.env.MEDIA.get(`${key}.br`);
  const obj = packed ?? (await c.env.MEDIA.get(key));
  if (!obj) return plainText("沒有這個檔案", 404, { "cache-control": "no-store" });
  return new Response(obj.body, {
    headers: { "content-type": TYPES[ext.toLowerCase()] ?? "application/octet-stream", "cache-control": "public, max-age=31536000, immutable", ...(packed ? { "content-encoding": "br", vary: "accept-encoding" } : {}) },
    ...(packed ? { encodeBody: "manual" } : {}),
  } as ResponseInit);
}

const JUNK = /^\/(?:\.|wp-|cgi-bin\/)|\.(?:php\d?|aspx?|jsp|cgi|env|git|sql|bak)$/i;
const ONE_FILE = /^\/[^/]+\.(?:zip|gz|ya?ml|ini|log|sh|xml|txt|ico|png|jpe?g|gif|webp|svg|js|mjs|css|map|json|html?)$/i;
/** 是檔案就回答，不是（要畫畫面的網址）回 null。 */
export async function fileAt(c: Ctx, path: string): Promise<Response | null> {
  const built = BUILT.exec(path);
  if (built) return oldBuild(c, path, built[2]!);
  if (path === "/manifest.webmanifest") {
    const res = await c.env.ASSETS?.fetch(new URL(path, c.url.origin).href);
    if (!res?.ok) return plainText("沒有這個檔案", 404);
    const body = manifestWith((await res.json()) as Record<string, unknown>, c.q("t"));
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "no-store" } });
  }
  // 網站沒有的檔案（/wp-login.php、/robots.txt、/.well-known/…）：簡單說沒有，不用查資料庫、不用畫整頁。
  // 資料夾、標籤的名稱可以有「.jpg」這種字，所以一般的檔名只看第一層。
  if (JUNK.test(path) || ONE_FILE.test(path)) return plainText("沒有這個檔案", 404, { "cache-control": "public, max-age=300" });
  return null;
}
