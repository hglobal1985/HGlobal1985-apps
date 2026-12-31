/** 播放放在我們自己主機的短影片：開場短影音、相簿裡的短片。檔案小，整支放進機房快取，拖時間軸、重播都很快。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fromEdge, hasEdge, toEdge } from "./edge.ts";
import { mayShut, noFile, OWN } from "./pub.ts";
import { sendFile, typed } from "./range.ts";

const YEAR = "public, max-age=31536000, immutable";
const SMALL = 40 * 1024 * 1024;

export async function playSmall(c: Ctx, ok: RegExp): Promise<Response> {
  const key = c.url.searchParams.get("k") ?? "";
  if (!ok.test(key) || (await mayShut(c, key))) return noFile();
  const name = `file/${encodeURIComponent(key)}`;
  const range = c.req.headers.get("range");
  const hit = await fromEdge(c, name, range);
  if (hit) return hit;
  const res = await sendFile(c, key, { "cache-control": YEAR });
  if (!res) return noFile();
  const size = Number(/\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1] ?? res.headers.get("content-length") ?? 0);
  if (hasEdge() && res.ok && size && size <= SMALL) {
    c.after(async () => {
      const whole = await c.env.MEDIA.get(key);
      if (whole) toEdge(c, name, new Response(whole.body, { headers: { ...typed(whole.httpMetadata?.contentType ?? "video/mp4"), "x-content-type-options": "nosniff", "content-length": String(whole.size), "accept-ranges": "bytes", "cache-control": YEAR } }));
    }, "短片放進快取");
  }
  return res;
}
/** 設了只給誰看的短片（albums/shut.ts 先看過身分）：不進機房快取。 */
export const ownClip = async (c: Ctx, key: string): Promise<Response> => (key && (await sendFile(c, key, { "cache-control": OWN }))) || noFile();
/** 開場短影音的播放網址。 */
export const clipUrl = (key: string): string => `/api/v3/media/clip?k=${encodeURIComponent(key)}`;
