import type { Env } from "./d1.ts";

/**
 * 大型靜態檔（字幕字體 /fonts/、PDF 閱讀元件 /pdfjs/）：存在雲端儲存空間的 static-web/，不包進伺服器程式
 * （包進去會超過 Cloudflare 的大小上限；2026-12-17）。來源檔在 apps/launch/big-static/，用 scripts/upload-big-static.mjs 上傳。
 */
const TYPES: Record<string, string> = { woff2: "font/woff2", mjs: "text/javascript; charset=utf-8", bcmap: "application/octet-stream", txt: "text/plain; charset=utf-8" };
export const isBigStatic = (pathname: string) => /^\/(fonts|pdfjs|office)\/[\w./-]+$/.test(pathname) && !pathname.includes("..");
export async function serveBigStatic(req: Request, env: Env, pathname: string): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const obj = await env.MEDIA?.get(`static-web${pathname}`);
  if (!obj) return new Response("Not found", { status: 404 });
  const ext = /\.([a-z0-9]+)$/i.exec(pathname)?.[1]?.toLowerCase() ?? "";
  const headers = new Headers({ "content-type": TYPES[ext] ?? "application/octet-stream", "content-length": String(obj.size), "cache-control": "public, max-age=604800" });
  // /office/ 的元件由「隔離的小框」載入（那個小框沒有網站身分），要明確允許跨來源讀取；都是公開的程式檔。
  if (pathname.startsWith("/office/")) headers.set("access-control-allow-origin", "*");
  return new Response(req.method === "HEAD" ? null : obj.body, { headers });
}
