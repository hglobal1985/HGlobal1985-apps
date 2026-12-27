/** Cloudflare Worker 進入點：/api/* → API；/f/* → 作業檔案下載（憑證）；/z/* → 一鍵下載備份的壓縮檔（憑證）；其他 → App 網頁版（打包進 Worker 的靜態檔，單頁應用；做法與行動大學相同）。 */
import { files } from "homework:static";
import { serveStatic } from "../../../packages/server-shared/src/site.ts";
import { handleApi, handleFile, handleZip, scheduled } from "./api.ts";
import type { Env } from "./env.ts";
import { injectOg, ogDescription } from "./og.ts";

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
};

export default {
  async fetch(req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/api/")) return handleApi(req, env, (p) => ctx.waitUntil(p.catch(() => {})));
    if (path.startsWith("/f/")) return handleFile(req, env);
    if (path.startsWith("/z/")) return handleZip(req, env);
    const res = env.ASSETS ? await env.ASSETS.fetch(req) : serveStatic(req, files);
    // 加入／邀請連結：標題與說明換成分享預覽卡的固定格式（見 og.ts）
    if (req.method === "GET" && /^\/(join|lead|teach|admin)\//.test(path) && (res.headers.get("content-type") ?? "").startsWith("text/html")) {
      const u = new URL(req.url);
      const html = injectOg(await res.text(), u.origin, u.origin + u.pathname, await ogDescription(env, path).catch(() => null));
      const out = new Response(html, { status: res.status, headers: res.headers });
      out.headers.delete("content-length");
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
      return out;
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    // 花園 3D 頁面（2026-12-10，可移除）：要嵌在網頁版自己的花園頁裡，只開放同一個網站嵌入
    if (path.startsWith("/flower-garden-3d/")) out.headers.set("x-frame-options", "SAMEORIGIN");
    return out;
  },
  async scheduled(_e: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(scheduled(env));
  },
};
