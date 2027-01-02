/** 從 R2 拿檔案，支援「只要其中一段」（影片拖時間軸、下載斷線續傳、PDF 一頁一頁看）。 */
import type { R2Range } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import { isNas, toNas } from "./nas.ts";

/** bytes=5-、bytes=5-9、bytes=-500；看不懂的當作要整個檔。 */
export function readRange(h: string | null, size: number): { from: number; to: number } | "bad" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return from >= size || to < from ? "bad" : { from, to };
}
/** 網頁、程式這一類：在我們的網址打開會當成我們自己的頁面來跑，所以一律變成下載。 */
const PAGE = /^(?:text\/(?:html|xml|javascript|ecmascript)|application\/(?:xhtml\+xml|xml|javascript|ecmascript))\b/i;
/** 其他種類照常打開，但是裡面的程式不准跑（SVG 圖片可以藏程式）。瀏覽器的 PDF 閱讀器遇到 sandbox 會打不開，它本來就碰不到我們的網站，不用加。 */
export function typed(type: string, how = ""): Record<string, string> {
  if (PAGE.test(type)) return { "content-type": "application/octet-stream", "content-security-policy": "sandbox", "content-disposition": how.replace(/^inline/, "attachment") || "attachment" };
  return { "content-type": type, ...(/^application\/pdf(?:\s*;[^,]*)?$/i.test(type) ? {} : { "content-security-policy": "sandbox" }), ...(how ? { "content-disposition": how } : {}) };
}
/** 找不到檔案回 null。type 不給＝用存檔時記的。 */
export async function sendFile(c: Ctx, key: string, headers: Record<string, string>, type?: string): Promise<Response | null> {
  const env: Env = c.env;
  if (isNas(key)) {
    const how = headers["content-disposition"] ?? "";
    const name = /filename\*=UTF-8''([^;]+)/.exec(how)?.[1];
    return toNas(env, key, c.ms, { download: how.startsWith("attachment"), ...(name ? { name: decodeURIComponent(name) } : {}) });
  }
  const head = await env.MEDIA.head(key);
  if (!head) return null;
  const size = head.size;
  const { "content-disposition": how, ...more } = headers;
  const base = { ...typed(type || head.httpMetadata?.contentType || "application/octet-stream", how), "accept-ranges": "bytes", "x-content-type-options": "nosniff", etag: `"${head.etag}"`, ...more };
  const r = readRange(c.req.headers.get("range"), size);
  if (r === "bad") return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
  if (c.req.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(size) } });
  const part: R2Range | undefined = r ? { offset: r.from, length: r.to - r.from + 1 } : undefined;
  const obj = await env.MEDIA.get(key, part ? { range: part } : undefined);
  if (!obj) return null;
  if (!r) return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
  return new Response(obj.body, { status: 206, headers: { ...base, "content-range": `bytes ${r.from}-${r.to}/${size}`, "content-length": String(r.to - r.from + 1) } });
}
