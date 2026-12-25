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
/** 找不到檔案回 null。type 不給＝用存檔時記的。 */
export async function sendFile(c: Ctx, key: string, headers: Record<string, string>, type?: string): Promise<Response | null> {
  const env: Env = c.env;
  const head = await env.MEDIA.head(key);
  if (!head) return null;
  const size = head.size;
  const base = { "content-type": type || head.httpMetadata?.contentType || "application/octet-stream", "accept-ranges": "bytes", "x-content-type-options": "nosniff", etag: `"${head.etag}"`, ...headers };
  const r = readRange(c.req.headers.get("range"), size);
  if (r === "bad") return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
  if (c.req.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(size) } });
  const part: R2Range | undefined = r ? { offset: r.from, length: r.to - r.from + 1 } : undefined;
  const obj = await env.MEDIA.get(key, part ? { range: part } : undefined);
  if (!obj) return null;
  if (!r) return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
  return new Response(obj.body, { status: 206, headers: { ...base, "content-range": `bytes ${r.from}-${r.to}/${size}`, "content-length": String(r.to - r.from + 1) } });
}
