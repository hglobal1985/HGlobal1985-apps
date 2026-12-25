/**
 * 頭像：自己上傳的，或 LINE／Google 帶來的。
 * 對方的圖片網址會過期（換了大頭照，舊網址就打不開），所以排程會把圖存一份回來，畫面上才不會破圖。
 */
import type { Ctx } from "../env.ts";
import { type Who, Work } from "../lib/changes.ts";
import { randomToken } from "../lib/crypto.ts";
import { batch, event, rows, row, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import type { What } from "../lib/what.ts";
import type { Person } from "./person.ts";

export const AVATAR_MAX = 2 * 1024 * 1024;
/** 看檔案開頭認格式，不相信對方寫的。 */
export function imageType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const at = (i: number, ...v: number[]) => v.every((x, n) => b[i + n] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50) ? "image/webp" : null;
}
/** 圖的網址帶版本：換了圖網址就不同，每個地方都可以放心記一年。 */
const urlOf = (c: Ctx, member: string): string => `${c.issuer}/avatar/${member}?v=${Math.floor(c.now.getTime() / 1000)}`;
const store = async (c: Ctx, member: string, b: Uint8Array): Promise<string> => {
  const type = imageType(b) ?? fail(422, "bad_image", "只能放 JPG、PNG、WebP 的圖片");
  const files = c.env.FILES ?? fail(503, "no_files", "現在不能上傳圖片，請稍後再試");
  const key = `avatars/${member}/${randomToken().slice(0, 12)}`;
  await files.put(key, b, { httpMetadata: { contentType: type } });
  return key;
};

export async function avatarSave(c: Ctx, x: Person, b: Uint8Array, who: Who, what: What): Promise<{ batch: string | null; members: string[] }> {
  if (!b.length) return fail(422, "bad_image", "沒有收到圖片，請再選一次");
  if (b.length > AVATAR_MAX) return fail(413, "too_big", "圖片太大，請選 2 MB 以內的");
  const key = await store(c, x.p.id, b);
  return put(c, x, { avatar: urlOf(c, x.p.id), avatar_key: key, avatar_from: "upload" }, who, what);
}
/** login＝換回 LINE／Google 的大頭照；none＝拿掉，用名字的第一個字。 */
export async function avatarBack(c: Ctx, x: Person, use: "login" | "none", who: Who, what: What): Promise<{ batch: string | null; members: string[] }> {
  if (use === "none") return put(c, x, { avatar: null, avatar_key: null, avatar_from: "upload" }, who, what);
  const from = await row<{ picture: string }>(c.vault, "SELECT picture FROM identities WHERE member_id = ? AND picture IS NOT NULL ORDER BY last_at DESC LIMIT 1", x.p.id);
  if (!from) return fail(404, "no_picture", "登入方式沒有帶大頭照過來，請自己上傳一張");
  return put(c, x, { avatar: from.picture, avatar_key: null, avatar_from: "login" }, who, what);
}
async function put(c: Ctx, x: Person, v: { avatar: string | null; avatar_key: string | null; avatar_from: "upload" | "login" }, who: Who, what: What) {
  const w = new Work(c, what, who);
  if (w.set(x.p.id, "persons", { id: x.p.id }, x.p, v)) w.touch(x.p.id, "avatar");
  // 舊的檔案先留著：按「復原」還要用；沒有人用的，排程晚一點會清掉
  return w.save();
}

/** 排程：把 LINE／Google 帶來的大頭照存一份回來，一次幾張。對方已經沒有這張圖了，就拿掉（用名字的第一個字）。 */
export async function keepLoginAvatars(c: Ctx, limit = 10): Promise<number> {
  if (!c.env.FILES) return 0;
  const list = await rows<{ id: string; avatar: string }>(c.roster, "SELECT id, avatar FROM persons WHERE avatar_from = 'login' AND avatar_key IS NULL AND avatar IS NOT NULL AND state = 'ok' LIMIT ?", limit);
  let done = 0;
  for (const p of list) {
    const got = await fetchImage(c, p.avatar);
    if (got === "later") continue;
    const next = got ? { url: urlOf(c, p.id), key: await store(c, p.id, got) } : { url: null, key: null };
    await batch(c.roster, [st("UPDATE persons SET avatar = ?, avatar_key = ?, ver = ver + 1, updated_at = ? WHERE id = ? AND avatar = ?", next.url, next.key, c.at, p.id, p.avatar), event(c, "card", p.id, "avatar")]);
    done++;
  }
  return done;
}
async function fetchImage(c: Ctx, url: string): Promise<Uint8Array | null | "later"> {
  try {
    const res = await c.fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.status === 404 || res.status === 403 || res.status === 410) return null;
    if (!res.ok) return "later";
    const b = new Uint8Array(await res.arrayBuffer());
    return b.length <= AVATAR_MAX && imageType(b) ? b : null;
  } catch {
    return "later";
  }
}
