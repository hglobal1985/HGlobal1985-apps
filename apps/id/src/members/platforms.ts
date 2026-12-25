/** 後台：社群平台清單（名稱、順序、圖示、停用、刪除）。 */
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { randomToken } from "../lib/crypto.ts";
import { row, rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { cleanText, must } from "./check.ts";
import { BUILTIN_ICONS } from "./icons.ts";
import { platformIcon, type PlatformRow, platformsOf, putIcon } from "./social.ts";

/** 內建的圖示有哪些可以選。 */
const BUILTIN = Object.keys(BUILTIN_ICONS);
type Done = { batch: string | null; members: string[] };
export async function platformList(c: Ctx) {
  const [list, used] = await Promise.all([platformsOf(c), rows<{ platform: string; n: number }>(c.roster, "SELECT platform, COUNT(*) AS n FROM social_links GROUP BY platform")]);
  return { builtin: BUILTIN, list: list.map((p) => ({ key: p.key, name: p.name, icon: platformIcon(c, p), own: !!p.icon_key, custom: p.custom === 1, active: p.active === 1, links: used.find((x) => x.platform === p.key)?.n ?? 0 })) };
}
const COLS = "key, name, pos, icon, icon_key, icon_type, icon_ver, custom, active, updated_at";
const at = async (c: Ctx, key: unknown): Promise<PlatformRow & { updated_at: string }> => (await row<PlatformRow & { updated_at: string }>(c.roster, `SELECT ${COLS} FROM social_platforms WHERE key = ?`, String(key ?? ""))) ?? fail(404, "not_found", "找不到這個平台");

export async function platformSave(c: Ctx, v: Record<string, unknown>, who: Who): Promise<Done & { key: string }> {
  const now = v.key ? await at(c, v.key) : null;
  const name = v.name === undefined && now ? now.name : (must("名稱", "name", cleanText(v.name ?? "", 30)) as string | null);
  if (!name) return fail(422, "invalid_field", "平台要有名稱", { field: "name", reason: "required" });
  const all = await platformsOf(c);
  if (all.some((p) => p.name === name && p.key !== now?.key)) return fail(409, "same_name", `已經有「${name}」了`);
  if (now?.custom === 1 && v.active === false) return fail(409, "needed", "「自己取名字的連結」不能停用");
  const key = now?.key ?? `p_${randomToken().replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toLowerCase()}`;
  const icon = v.icon === undefined ? (now?.icon ?? null) : BUILTIN.includes(v.icon as string) ? (v.icon as string) : null;
  const w = new Work(c, "platform.save", who);
  const next: Row = { name, icon, active: v.active === undefined ? (now?.active ?? 1) : v.active ? 1 : 0, updated_at: c.at };
  if (now) w.set(null, "social_platforms", { key }, now as unknown as Row, { ...next, icon_ver: now.icon_ver + (icon !== now.icon ? 1 : 0) });
  else w.add(null, "social_platforms", { key }, { ...next, pos: Math.max(0, ...all.map((p) => p.pos)) + 10, icon_key: null, icon_type: null, icon_ver: 1, custom: 0 });
  return { ...(await w.save()), key };
}
/** 換圖示；空的＝用回內建的。 */
export async function platformIconSave(c: Ctx, key: string, bytes: Uint8Array, who: Who): Promise<Done> {
  const now = await at(c, key);
  const file = bytes.length ? await putIcon(c, "icons/platform", bytes) : null;
  const w = new Work(c, "platform.save", who);
  w.set(null, "social_platforms", { key: now.key }, now as unknown as Row, { icon_key: file?.key ?? null, icon_type: file?.type ?? null, icon_ver: now.icon_ver + 1, updated_at: c.at });
  return w.save();
}
export async function platformOrder(c: Ctx, keys: string[], who: Who): Promise<Done> {
  const all = await platformsOf(c);
  const w = new Work(c, "platform.save", who);
  for (const p of all) if (keys.includes(p.key)) w.set(null, "social_platforms", { key: p.key }, p as unknown as Row, { pos: (keys.indexOf(p.key) + 1) * 10 });
  return w.save();
}
/** 刪除：沒有人在用才可以；有人用的請改成停用（他們的連結照樣看得到）。 */
export async function platformDrop(c: Ctx, key: unknown, who: Who): Promise<Done> {
  const now = await at(c, key);
  if (now.custom === 1) return fail(409, "needed", "「自己取名字的連結」不能刪除");
  const used = await row<{ n: number }>(c.roster, "SELECT COUNT(*) AS n FROM social_links WHERE platform = ?", now.key);
  if (used?.n) return fail(409, "in_use", `有 ${used.n} 個連結正在用這個平台，請改成停用`);
  const w = new Work(c, "platform.save", who);
  const { key: k, ...others } = now;
  w.drop(null, "social_platforms", { key: k }, others as unknown as Row);
  return w.save();
}
