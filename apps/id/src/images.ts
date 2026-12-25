/** 公開的圖：頭像、獎章、社群圖示。只當圖片送出去；網址帶版本，換了圖網址就不同，所以可以放心記一年。 */
import type { Ctx } from "./env.ts";
import { fail } from "./lib/errors.ts";
import { row } from "./lib/db.ts";
import { builtinIcon } from "./members/icons.ts";

const YEAR = "public, max-age=31536000, immutable";
const head = (type: string, cache: string): Record<string, string> => ({
  "content-type": type, "cache-control": cache, "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin", "content-security-policy": "default-src 'none'; sandbox",
});
const none = (): never => fail(404, "not_found", "找不到這張圖");

async function file(c: Ctx, key: string | null | undefined, type: string | null, cache: string): Promise<Response> {
  const o = key ? await c.env.FILES?.get(key) : null;
  return o ? new Response(o.body as ReadableStream, { headers: head(type ?? o.httpMetadata?.contentType ?? "image/jpeg", cache) }) : none();
}
/** 網址有帶版本的記一年；沒帶的（以前存下來的舊網址）記一小時。 */
const cacheOf = (req: Request): string => (new URL(req.url).searchParams.has("v") ? YEAR : "public, max-age=3600");

export async function avatarImage(c: Ctx, req: Request, [id]: string[]): Promise<Response> {
  const p = await row<{ avatar: string | null; avatar_key: string | null; merged_into: string | null }>(c.roster, "SELECT avatar, avatar_key, merged_into FROM persons WHERE id = ?", id!);
  if (p?.merged_into) return avatarImage(c, req, [p.merged_into]);
  return file(c, p?.avatar_key, null, cacheOf(req));
}
/** 獎章。沒寫哪一套的是很舊的網址，給預設的那一套。 */
export async function badgeImage(c: Ctx, req: Request, [set, code]: string[]): Promise<Response> {
  const id = set || (await row<{ id: string }>(c.roster, "SELECT id FROM badge_sets WHERE is_default = 1 LIMIT 1"))?.id;
  const b = id ? await row<{ rank: string; image_of: string | null }>(c.roster, "SELECT rank, image_of FROM badges WHERE set_id = ? AND rank = ?", id, code!) : null;
  return b ? file(c, `badges/${id}/${b.image_of ?? b.rank}.png`, "image/png", set ? cacheOf(req) : "public, max-age=3600") : none();
}
export async function platformImage(c: Ctx, req: Request, [key]: string[]): Promise<Response> {
  const p = await row<{ icon: string | null; icon_key: string | null; icon_type: string | null }>(c.roster, "SELECT icon, icon_key, icon_type FROM social_platforms WHERE key = ?", decodeURIComponent(key!));
  if (p?.icon_key) return file(c, p.icon_key, p.icon_type, cacheOf(req));
  const x = builtinIcon(p?.icon);
  return new Response(x.base64 ? Uint8Array.from(atob(x.data), (ch) => ch.charCodeAt(0)) : x.data, { headers: head(x.mime, "public, max-age=86400") });
}
export async function linkImage(c: Ctx, req: Request, [id]: string[]): Promise<Response> {
  const l = await row<{ icon_key: string | null; icon_type: string | null }>(c.roster, "SELECT icon_key, icon_type FROM social_links WHERE id = ?", id!);
  return file(c, l?.icon_key, l?.icon_type ?? null, cacheOf(req));
}
