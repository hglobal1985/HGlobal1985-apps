/** 獎銜階梯和獎章圖（好幾套樣式）。圖放在 R2 的 badges/<樣式>/ 底下，換圖版本就加一，舊快取才不會一直出現。 */
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { row, rows } from "../lib/db.ts";
import { randomToken } from "../lib/crypto.ts";
import { fail } from "../lib/errors.ts";
import { forget } from "../roster/handler.ts";
import { badgeUrl } from "../roster/ladder.ts";
import { cleanText, must } from "./check.ts";
import { rankEnglish, shortRank } from "./rank-names.ts";
import type { RankRow } from "./place.ts";

const MAX = 4 * 1024 * 1024;
const SIDE = 4000;
type BadgeRow = { set_id: string; rank: string; image_key: string; image_of: string | null; version: number; width: number; height: number; art_left: number; art_top: number; art_right: number; art_bottom: number; plate: number; full_left: number; full_top: number; full_right: number; full_bottom: number };
export type RankView = { code: string; name: string; english: string | null; short: string; level: number; active: boolean; members: number; badges: Record<string, { url: string; own: boolean; of: string | null; width: number; height: number; art: number[]; full: number[]; plate: number } | null> };

export async function rankList(c: Ctx): Promise<{ ranks: RankView[]; sets: { id: string; name: string; main: boolean; display: number }[] }> {
  const [ranks, sets, badges, shared, own] = await Promise.all([
    rows<RankRow>(c.roster, "SELECT code, name, level, active FROM ranks ORDER BY level, code"),
    rows<{ id: string; name: string; is_default: number; display: number }>(c.roster, "SELECT id, name, is_default, display FROM badge_sets ORDER BY pos, id"),
    rows<BadgeRow>(c.roster, "SELECT * FROM badges ORDER BY set_id, rank"),
    rows<{ rank: string; n: number }>(c.roster, "SELECT d.rank, COUNT(*) AS n FROM persons p CROSS JOIN dists d ON d.id = p.dist WHERE p.state = 'ok' AND p.registered = 1 AND p.rank_own IS NULL AND d.rank IS NOT NULL GROUP BY d.rank"),
    rows<{ rank: string; n: number }>(c.roster, "SELECT rank_own AS rank, COUNT(*) AS n FROM persons WHERE state = 'ok' AND registered = 1 AND rank_own IS NOT NULL GROUP BY rank_own"),
  ]);
  const people = (code: string): number => [...shared, ...own].filter((x) => x.rank === code).reduce((n, x) => n + x.n, 0);
  return {
    sets: sets.map((s) => ({ id: s.id, name: s.name, main: s.is_default === 1, display: s.display })),
    ranks: ranks.map((r) => ({
      code: r.code, name: r.name, english: rankEnglish(r.code), short: shortRank(r.name), level: r.level, active: r.active === 1, members: people(r.code),
      badges: Object.fromEntries(sets.map((s) => {
        const b = badges.find((x) => x.set_id === s.id && x.rank === r.code);
        return [s.id, b ? { url: badgeUrl(c.issuer, b), own: !b.image_of, of: b.image_of, width: b.width, height: b.height, art: [b.art_left, b.art_top, b.art_right, b.art_bottom], full: [b.full_left, b.full_top, b.full_right, b.full_bottom], plate: b.plate } : null];
      })),
    })),
  };
}

/** 新增、改名、改高低、停用一個獎銜。代碼一定下來就不能改（別的 App 都認代碼）。 */
export async function rankSave(c: Ctx, v: Record<string, unknown>, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const code = typeof v.code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v.code) ? v.code : fail(422, "invalid_field", "代碼只能用英文、數字和底線", { field: "code", reason: "format" });
  const now = await row<RankRow>(c.roster, "SELECT code, name, level, active FROM ranks WHERE code = ?", code);
  if (!now && v.create !== true) return fail(404, "not_found", "找不到這個獎銜");
  const name = v.name === undefined ? now?.name : (must("獎銜", "name", cleanText(v.name, 40)) as string | null);
  if (!name) return fail(422, "invalid_field", "獎銜要有名字", { field: "name", reason: "required" });
  const same = await row<{ code: string }>(c.roster, "SELECT code FROM ranks WHERE name = ? AND code <> ?", name, code);
  if (same) return fail(409, "same_name", `已經有「${name}」了`);
  const level = v.level === undefined ? (now?.level ?? 0) : Number(v.level);
  if (!Number.isInteger(level) || level < 0 || level > 100_000) return fail(422, "invalid_field", "高低要填整數", { field: "level", reason: "format" });
  const w = new Work(c, "rank.save", who);
  w.put(null, "ranks", { code }, now as unknown as Row | null, { ...(now ? {} : { code }), name, level, active: v.active === undefined ? (now?.active ?? 1) : v.active ? 1 : 0 });
  w.tellApps("unit", null, "ranks");
  return done(c, w);
}
/** 名冊窗口把階梯記 30 秒；自己這邊改完馬上忘掉。 */
const done = async (c: Ctx, w: Work): Promise<{ batch: string | null; members: string[] }> => {
  const r = await w.save();
  forget(c.roster);
  return r;
};

/** PNG 的長寬；不是 PNG、太大都不收。 */
function pngSize(b: Uint8Array): { width: number; height: number } {
  if (b.length > MAX) return fail(422, "invalid_field", "圖片太大（上限 4 MB）");
  const sign = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 33 || !sign.every((x, i) => b[i] === x)) return fail(422, "invalid_field", "請上傳 PNG 圖片（要去背）");
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const [width, height] = [d.getUint32(16), d.getUint32(20)];
  return width && height && width <= SIDE && height <= SIDE ? { width, height } : fail(422, "invalid_field", `圖片尺寸不正確（每邊 1～${SIDE}），目前是 ${width}×${height}`);
}
/** 每換一次就是新的檔案：按復原才拿得回舊圖。沒人用的檔案，排程會整理掉。 */
const newKey = (set: string, rank: string): string => `badges/${set}/${rank}-${randomToken().slice(0, 10)}.png`;
/** 圖片網址後面的版本用時間：復原以後再換一次，也不會和換過的重複，手機才不會拿到以前存的圖。 */
const newVersion = (c: Ctx): number => Math.floor(c.now.getTime() / 1000);
const ints = (text: string | null, n: number): number[] | null => {
  const l = (text ?? "").split(",").map(Number);
  return l.length === n && l.every(Number.isInteger) ? l : null;
};
async function known(c: Ctx, set: string, rank: string): Promise<void> {
  const x = await row<{ s: number; r: number }>(c.roster, "SELECT EXISTS (SELECT 1 FROM badge_sets WHERE id = ?) AS s, EXISTS (SELECT 1 FROM ranks WHERE code = ?) AS r", set, rank);
  if (!x?.s || !x.r) fail(404, "not_found", "找不到這一套樣式或這個獎銜");
}
/**
 * 換一張獎章圖。網址帶 ?set=&rank=，還有畫面量好的範圍：
 * art＝獎章本身（左,上,右,下）、full＝含陰影、plate＝沿斜邊量的真實寬度（三樣決定每一顆看起來一樣大）。
 */
export async function badgePut(c: Ctx, q: URLSearchParams, bytes: Uint8Array, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const [set, rank] = [q.get("set") ?? "", q.get("rank") ?? ""];
  await known(c, set, rank);
  const { width, height } = pngSize(bytes);
  const inside = (r: number[] | null): r is number[] => !!r && r[0]! >= 0 && r[1]! >= 0 && r[2]! > r[0]! && r[3]! > r[1]! && r[2]! <= width && r[3]! <= height;
  const asked = ints(q.get("art"), 4);
  const art = inside(asked) ? asked : [0, 0, width, height];
  const shadow = ints(q.get("full"), 4);
  const full = inside(shadow) && shadow[0]! <= art[0]! && shadow[1]! <= art[1]! && shadow[2]! >= art[2]! && shadow[3]! >= art[3]! ? shadow : art;
  const plate = Number(q.get("plate"));
  const wide = art[2]! - art[0]!;
  const key = newKey(set, rank);
  await (c.env.FILES ?? fail(503, "server_error", "檔案庫沒有接上")).put(key, bytes, { httpMetadata: { contentType: "image/png" } });
  return save(c, set, rank, {
    image_key: key, image_of: null, width, height, art_left: art[0]!, art_top: art[1]!, art_right: art[2]!, art_bottom: art[3]!, plate: Number.isInteger(plate) && plate >= 1 && plate <= Math.ceil(wide * 1.5) ? plate : wide,
    full_left: full[0]!, full_top: full[1]!, full_right: full[2]!, full_bottom: full[3]!,
  }, who);
}
/** 還沒有自己的圖：先借另一個獎銜的。 */
export async function badgeBorrow(c: Ctx, set: string, rank: string, of: string, who: Who): Promise<{ batch: string | null; members: string[] }> {
  await known(c, set, rank);
  const src = (await row<BadgeRow>(c.roster, "SELECT * FROM badges WHERE set_id = ? AND rank = ?", set, of)) ?? fail(404, "not_found", "那個獎銜也沒有圖");
  if (of === rank) return fail(422, "invalid_field", "不能借自己的");
  const { set_id: _s, rank: _r, version: _v, ...copy } = src;
  return save(c, set, rank, { ...(copy as unknown as Row), image_of: src.image_of ?? src.rank }, who);
}
async function save(c: Ctx, set: string, rank: string, next: Row, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const now = await row<BadgeRow>(c.roster, "SELECT * FROM badges WHERE set_id = ? AND rank = ?", set, rank);
  const w = new Work(c, "badge.save", who);
  w.put(null, "badges", { set_id: set, rank }, now as unknown as Row | null, { ...next, version: newVersion(c), updated_at: c.at });
  // 借這張圖的獎銜也要跟著換版本，不然還看到舊的
  const borrowed = await rows<BadgeRow>(c.roster, "SELECT * FROM badges WHERE set_id = ? AND image_of = ?", set, rank);
  const { image_of: _i, ...size } = next;
  for (const b of borrowed) w.set(null, "badges", { set_id: set, rank: b.rank }, b as unknown as Row, { ...size, version: newVersion(c), updated_at: c.at });
  w.tellApps("unit", null, "ranks");
  return done(c, w);
}
export async function badgeDrop(c: Ctx, set: string, rank: string, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const now = (await row<BadgeRow>(c.roster, "SELECT * FROM badges WHERE set_id = ? AND rank = ?", set, rank)) ?? fail(404, "not_found", "本來就沒有圖");
  const used = await row<{ rank: string }>(c.roster, "SELECT rank FROM badges WHERE set_id = ? AND image_of = ?", set, rank);
  if (used) return fail(409, "in_use", "別的獎銜正在借這張圖，先換掉那一個再拿掉");
  const w = new Work(c, "badge.save", who);
  const { set_id, rank: code, ...rest } = now;
  w.drop(null, "badges", { set_id, rank: code }, rest as unknown as Row);
  w.tellApps("unit", null, "ranks");
  return done(c, w);
}
/** 樣式：改名、順序、顯示寬度、設成預設。 */
export async function badgeSetSave(c: Ctx, v: Record<string, unknown>, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const id = typeof v.id === "string" && /^\w{1,40}$/.test(v.id) ? v.id : fail(422, "invalid_field", "代碼只能用英文、數字和底線");
  const list = await rows<{ id: string; name: string; pos: number; is_default: number; display: number; updated_at: string }>(c.roster, "SELECT id, name, pos, is_default, display, updated_at FROM badge_sets ORDER BY pos, id");
  const now = list.find((x) => x.id === id) ?? null;
  const name = v.name === undefined && now ? now.name : must("樣式", "name", cleanText(v.name ?? "", 30));
  if (!name) return fail(422, "invalid_field", "樣式要有名字");
  const display = v.display === undefined ? (now?.display ?? 48) : Number(v.display);
  if (!Number.isInteger(display) || display < 10 || display > 110) return fail(422, "invalid_field", "顯示寬度要在 10～110");
  const w = new Work(c, "badge.save", who);
  const main = v.main === true || (!list.some((x) => x.is_default === 1) && !now);
  if (main) for (const x of list) if (x.id !== id && x.is_default === 1) w.set(null, "badge_sets", { id: x.id }, x, { is_default: 0 });
  const next: Record<string, SqlValue> = { name: String(name), display, pos: Number.isInteger(v.pos) ? (v.pos as number) : (now?.pos ?? list.length + 1), is_default: main ? 1 : (now?.is_default ?? 0), updated_at: c.at };
  w.put(null, "badge_sets", { id }, now, next);
  w.tellApps("unit", null, "ranks");
  return done(c, w);
}
