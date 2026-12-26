/**
 * 公開的圖片：GET /api/v2/media/pub?k=鑰匙&v=版本&w=寬度（分享出去的、手機快取裡的都是這個網址，不可以改）。
 * 順序：機房快取 → 存好的縮圖 → 讀原圖現做。縮不了、額度用完就給原圖，圖一定出得來。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { logError } from "../../kernel/log.ts";
import { skinFile } from "../../shared.ts";
import { skinAt } from "../core/festivals.ts";
import { FACE, MAX_BYTES, WIDTHS, makeJpeg, makeThumb, readTwice, rulesOf, takeThumb, thumbKey } from "./thumbs.ts";
import { fromEdge, toEdge } from "./edge.ts";
import { isPublic } from "./keys.ts";

const YEAR = "public, max-age=31536000, immutable";
export const noFile = (): Response => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
const send = (body: BodyInit | null, type: string, cache = YEAR, note = ""): Response =>
  new Response(body, { headers: { "content-type": type, "cache-control": cache, "x-content-type-options": "nosniff", "content-security-policy": "sandbox", "access-control-allow-origin": "*", ...(note ? { "x-thumb": note } : {}) } });

export async function pub(c: Ctx): Promise<Response> {
  const q = c.url.searchParams;
  const key = q.get("k") ?? "";
  if (!isPublic(key)) return noFile();
  const ver = q.get("v") ?? "";
  const og = q.get("og") === "1";
  const want = Number(q.get("w"));
  const w = !og && c.env.IMAGES && WIDTHS.includes(want) ? want : 0;
  const name = `${og ? "og" : w || "full"}/${encodeURIComponent(key)}?v=${encodeURIComponent(ver)}&r=${encodeURIComponent(q.get("r") ?? "")}`;
  const hit = await fromEdge(c, name);
  if (hit) return hit;
  const keep = (res: Response): Response => {
    toEdge(c, name, res.clone());
    return res;
  };

  const rules = w ? await rulesOf(c) : null;
  const small = rules?.on ? thumbKey(key, ver, w, rules) : null;
  if (small) {
    const had = await c.env.MEDIA.get(small).catch(() => null);
    if (had) return keep(send(had.body, had.httpMetadata?.contentType ?? "image/webp", YEAR, "stored"));
  }
  const obj = await readTwice(c.env, key);
  if (!obj) return noFile();
  const type = obj.httpMetadata?.contentType ?? "image/jpeg";
  const can = c.env.IMAGES && obj.size <= MAX_BYTES && /^image\/(jpeg|png|webp|avif)$/.test(type);

  if (og && !/^image\/(jpeg|png)$/.test(type)) {
    try {
      if (!can) throw new Error("這種圖片不能轉");
      return keep(send(await makeJpeg(c.env, await obj.arrayBuffer()), "image/jpeg"));
    } catch {
      return new Response(null, { status: 302, headers: { location: `${c.url.origin}${skinFile(await skinAt(c), "share-card.jpg")}`, "cache-control": "public, max-age=600" } });
    }
  }
  if (small && rules && can) {
    const data = await obj.arrayBuffer();
    if (!(await takeThumb(c, key, rules).catch(() => true))) return send(data, type, "public, max-age=600", "quota");
    try {
      const out = await makeThumb(c.env, data, w, rules);
      const mime = `image/${rules.format}`;
      c.after(c.env.MEDIA.put(small, out, { httpMetadata: { contentType: mime } }), "存縮圖");
      return keep(send(out, mime, YEAR, w === FACE ? "face" : "made"));
    } catch (e) {
      c.after(logError(c, "做縮圖", e, { key, w }), "記錄錯誤");
      return send(data, type, "public, max-age=300", "fallback");
    }
  }
  const res = send(obj.body, type);
  return obj.size <= 20 * 1024 * 1024 ? keep(res) : res;
}
