/** 從 R2 拿檔案，支援「只要其中一段」（影片拖時間軸、下載斷線續傳、PDF 一頁一頁看）。 */
import type { R2Range } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";

/** bytes=5-、bytes=5-9、bytes=-500；看不懂的當作要整個檔。 */
export function readRange(h: string | null, size: number): { from: number; to: number } | "bad" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return from >= size || to < from ? "bad" : { from, to };
}
/** 可以直接在畫面上打開的：照片、聲音、影片、PDF、純文字。 */
const SHOW = /^(?:(?:image|audio|video)\/[\w.-]+|application\/pdf|text\/(?:plain|csv))(?:;|$)/i;
/** 瀏覽器會當成網頁或程式打開的種類。 */
const RUNS = /^text\/|[+/]xml(?:;|$)|html|script/i;
/** 其他種類一律當成下載：上傳的人可以放任何檔案，不可以在我們的網域當成網頁打開。 */
function safely(headers: Record<string, string>): Record<string, string> {
  const type = headers["content-type"]!;
  if (SHOW.test(type)) return headers;
  return {
    ...headers,
    "content-type": RUNS.test(type) ? "application/octet-stream" : type,
    "content-disposition": (headers["content-disposition"] ?? "attachment").replace(/^inline/, "attachment"),
    "content-security-policy": "default-src 'none'; sandbox",
  };
}
/** 找不到檔案回 null。type 不給＝用存檔時記的。 */
export async function sendFile(c: Ctx, key: string, headers: Record<string, string>, type?: string): Promise<Response | null> {
  const env: Env = c.env;
  const head = await env.MEDIA.head(key);
  if (!head) return null;
  const size = head.size;
  const base = safely({ "content-type": type || head.httpMetadata?.contentType || "application/octet-stream", "accept-ranges": "bytes", "x-content-type-options": "nosniff", etag: `"${head.etag}"`, ...headers });
  const r = readRange(c.req.headers.get("range"), size);
  if (r === "bad") return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
  if (c.req.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(size) } });
  const part: R2Range | undefined = r ? { offset: r.from, length: r.to - r.from + 1 } : undefined;
  const obj = await env.MEDIA.get(key, part ? { range: part } : undefined);
  if (!obj) return null;
  if (!r) return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
  return new Response(obj.body, { status: 206, headers: { ...base, "content-range": `bytes ${r.from}-${r.to}/${size}`, "content-length": String(r.to - r.from + 1) } });
}
