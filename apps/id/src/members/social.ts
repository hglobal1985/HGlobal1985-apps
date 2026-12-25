/** 社群連結：會員自己排順序，最多 30 個；平台（名字、圖示、順序）由後台管。 */
import type { Ctx } from "../env.ts";
import { type Who, Work } from "../lib/changes.ts";
import { randomToken } from "../lib/crypto.ts";
import { rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { imageType } from "./avatar.ts";
import { cleanText } from "./check.ts";

export type PlatformRow = { key: string; name: string; pos: number; icon: string | null; icon_key: string | null; icon_type: string | null; icon_ver: number; custom: number; active: number };
export type LinkRow = { id: string; member_id: string; platform: string; url: string; label: string | null; icon_key: string | null; icon_type: string | null; pos: number; created_at: string };
export type LinkView = { id: string; platform: string; name: string; label: string | null; url: string; icon: string; custom: boolean };
const MAX = 30;

export const platformsOf = (c: Ctx): Promise<PlatformRow[]> => rows<PlatformRow>(c.roster, "SELECT key, name, pos, icon, icon_key, icon_type, icon_ver, custom, active FROM social_platforms ORDER BY pos, key");
export const platformIcon = (c: Ctx, p: { key: string; icon_ver: number }): string => `${c.issuer}/icons/social/platform/${encodeURIComponent(p.key)}?v=${p.icon_ver}`;

export async function linksOf(c: Ctx, member: string): Promise<LinkView[]> {
  if (!member) return [];
  const list = await rows<LinkRow & { name: string | null; icon_ver: number | null; custom: number | null }>(
    c.roster,
    "SELECT l.*, s.name, s.icon_ver, s.custom FROM social_links l LEFT JOIN social_platforms s ON s.key = l.platform WHERE l.member_id = ? ORDER BY l.pos, l.created_at",
    member,
  );
  return list.map((l) => ({
    id: l.id, platform: l.platform, name: l.label ?? l.name ?? "連結", label: l.label, url: l.url, custom: l.custom === 1,
    icon: l.icon_key ? `${c.issuer}/icons/social/link/${l.id}?v=${l.icon_key.slice(-6)}` : platformIcon(c, { key: l.platform, icon_ver: l.icon_ver ?? 1 }),
  }));
}

/** 會員貼的網址：沒寫 https:// 就補上；只收網頁的網址。 */
export function cleanLink(raw: unknown): string {
  const no = (message: string): never => fail(422, "invalid_field", message, { field: "url" });
  let v = typeof raw === "string" ? raw.normalize("NFC").trim() : "";
  if (!v || v.length > 300) return no("請貼上網址，最多 300 個字");
  if (/[\u0000-\u001F\u007F\s]/.test(v)) return no("網址裡不可以有空白");
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
    if (!/^https?:\/\//i.test(v)) return no("只能放 http:// 或 https:// 開頭的網址");
  } else if (/^(javascript|data|vbscript|mailto|tel|file|blob|about):/i.test(v)) return no("只能放網址");
  else v = `https://${v.replace(/^\/\//, "")}`;
  try {
    const u = new URL(v);
    if (!u.username && !u.password && u.hostname.includes(".")) return u.toString();
  } catch {
    // 不是網址
  }
  return no("網址格式不正確");
}

/** 整份存：順序就是送來的順序；沒有送來的就是刪掉。icon＝自己取名字的那一種可以放小圖示。 */
export async function saveLinks(c: Ctx, member: string, raw: unknown, who: Who): Promise<{ batch: string | null; members: string[] }> {
  if (!Array.isArray(raw)) return fail(422, "invalid_field", "格式不正確");
  if (raw.length > MAX) return fail(409, "too_many", `最多 ${MAX} 個社群連結`);
  const [platforms, had] = await Promise.all([platformsOf(c), rows<LinkRow>(c.roster, "SELECT * FROM social_links WHERE member_id = ? ORDER BY pos", member)]);
  const w = new Work(c, "me.social", who);
  const keep = new Set<string>();
  raw.forEach((r, i) => {
    const x = (r ?? {}) as { id?: unknown; platform?: unknown; url?: unknown; label?: unknown };
    const old = had.find((h) => h.id === x.id);
    const label = cleanText(x.label ?? "", 30);
    if (!label.ok) return fail(422, "invalid_field", `名稱：${label.message}`, { field: "label" });
    const next = { url: cleanLink(x.url), label: label.value as string | null, pos: (i + 1) * 10 };
    if (old) (keep.add(old.id), w.set(member, "social_links", { id: old.id }, old, next));
    else {
      const p = platforms.find((s) => s.key === x.platform && s.active) ?? fail(422, "invalid_field", "沒有這個社群平台", { field: "platform" });
      w.add(member, "social_links", { id: randomToken().slice(0, 16) }, { member_id: member, platform: p.key, ...next, icon_key: null, icon_type: null, created_at: c.at });
    }
  });
  for (const h of had) if (!keep.has(h.id)) (({ id, ...rest }) => w.drop(member, "social_links", { id }, rest))(h);
  if (w.changed) w.touch(member, "social_links");
  return w.save();
}
/** 小圖示：畫面先縮好再送（64 KB 以內）。 */
export async function putIcon(c: Ctx, folder: string, b: Uint8Array): Promise<{ key: string; type: string }> {
  if (b.length > 64 * 1024) return fail(413, "too_big", "圖示太大，請選小一點的圖");
  const type = imageType(b) ?? fail(422, "bad_image", "只能放 JPG、PNG、WebP 的圖片");
  const files = c.env.FILES ?? fail(503, "no_files", "現在不能上傳圖片，請稍後再試");
  const key = `${folder}/${randomToken().slice(0, 16)}`;
  await files.put(key, b, { httpMetadata: { contentType: type } });
  return { key, type };
}
export async function saveLinkIcon(c: Ctx, member: string, id: string, b: Uint8Array, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const [l] = await rows<LinkRow & { custom: number }>(c.roster, "SELECT l.*, s.custom FROM social_links l JOIN social_platforms s ON s.key = l.platform WHERE l.id = ? AND l.member_id = ?", id, member);
  if (!l) return fail(404, "not_found", "找不到這個連結");
  if (!l.custom) return fail(409, "not_custom", "只有自己取名字的連結可以換圖示");
  const icon = b.length ? await putIcon(c, "social", b) : { key: null, type: null };
  const w = new Work(c, "me.social", who);
  if (w.set(member, "social_links", { id }, l, { icon_key: icon.key, icon_type: icon.type })) w.touch(member, "social_links");
  return w.save();
}
