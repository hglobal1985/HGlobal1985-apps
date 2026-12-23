import type { Env } from "./d1.ts";

/**
 * 前幾版網頁的程式檔（杜杜龍 2026-12-23：網站更新後，手機裡還開著的舊畫面點到還沒下載的頁面就壞掉；規則見 docs/rules/performance-ops.md「更新後舊畫面照常能用」）。
 * 每次部署（正式、預覽）都把這一版的程式檔留一份在雲端儲存空間 static-old/（scripts/keep-static.mjs，保留 14 天、至少 10 版）。
 * 檔名有內容編號，不會和新版混在一起。文字類大檔存的是壓好的 Brotli（檔名多 .br），現在的瀏覽器都收。
 */
const TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", svg: "image/svg+xml", ttf: "font/ttf", png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp3: "audio/mpeg", woff2: "font/woff2" };
export const OLD_STATIC = "static-old";
export const isBuildFile = (path: string): boolean => /^\/(_expo\/static|assets)\/.+\.[a-z0-9]+$/i.test(path);

/** 存放的名稱：頁面檔名常有「[...path]」，連續的點會被 Cloudflare 的上傳介面擋下（403），換成別的字。scripts/keep-static.mjs 用同一條規則。 */
export const oldKey = (path: string): string => `${OLD_STATIC}${path.replace(/\.{2,}/g, "_dots_")}`;

/** 找得到就回檔案，找不到回 null（照常 404，App 會自己重新載入最新版）。 */
export async function serveOldStatic(req: Request, env: Env, pathname: string): Promise<Response | null> {
  if (!env.MEDIA || (req.method !== "GET" && req.method !== "HEAD")) return null;
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (!isBuildFile(path)) return null;
  const packed = await env.MEDIA.get(`${oldKey(path)}.br`);
  const obj = packed ?? (await env.MEDIA.get(oldKey(path)));
  if (!obj) return null;
  const headers = new Headers({
    "content-type": TYPES[/\.([a-z0-9]+)$/i.exec(path)![1]!.toLowerCase()] ?? "application/octet-stream",
    "content-length": String(obj.size),
    "cache-control": "public, max-age=31536000, immutable",
    ...(packed ? { "content-encoding": "br", vary: "accept-encoding" } : {}),
  });
  return new Response(req.method === "HEAD" ? null : obj.body, { headers, ...(packed ? { encodeBody: "manual" } : {}) } as ResponseInit);
}
