/** 開場短影音的後台：每一張大卡放幾支、試播、換掉、收起、刪除、排順序。播放在 domains/reels。 */
import {
  type OpenerBoard, type OpenerCard, type OpenerClip, type OpenerKind, type OpenerNew,
  OPENER_BYTES, OPENER_MAX, clip as cut,
} from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, inserts, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound, sha256 } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { type UndoInfo, type Undos, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { UNSORTED } from "../studio/rules.ts";
import { brandPath, coverOf, pubUrl, seriesPath } from "../catalog/cards.ts";
import type { Catalog, Course } from "../catalog/types.ts";
import { clipUrl } from "./clip.ts";
import { extOf, imageSize, realImage } from "./image.ts";
import { newKey } from "./keys.ts";
import { checkMp4 } from "./mp4.ts";
import { dropFiles, keepFiles } from "./store.ts";

type Row = { id: string; kind: OpenerKind; target_id: string; pos: number; title: string; file_key: string; cover_key: string | null; seconds: number; width: number; height: number; bytes: number; hidden: number; source: string; by_id: string; created_at: string; updated_at: string };
const COLS = ["id", "kind", "target_id", "pos", "title", "file_key", "cover_key", "seconds", "width", "height", "bytes", "hidden", "source", "by_id", "created_at", "updated_at"] as const;
const save = (c: Ctx, list: Row[]): Stmt[] => inserts(c.db, "clips", [...COLS], list.map((r) => COLS.map((k) => r[k])), "OR REPLACE");

const seen = (x: Course): boolean => x.status === "published";
/** 找課看得到的大卡：有內容的系列，和放在安麗品牌館的品牌。 */
function cardsOf(cat: Catalog): Omit<OpenerCard, "clips">[] {
  const series = [...cat.series.values()].filter((s) => s.name !== UNSORTED && s.courses.some(seen)).map((s): Omit<OpenerCard, "clips"> => {
    const first = s.courses.find(seen)!;
    return { kind: "series", id: s.id, name: s.title || s.name, head: first.head, path: seriesPath(s), pic: coverOf(s.art) ?? coverOf(first.art), logo: false };
  });
  const brands = [...cat.brands.values()].filter((b) => cat.list.some((x) => seen(x) && x.head === "brands" && x.brands.includes(b))).sort((a, z) => a.pos - z.pos)
    .map((b): Omit<OpenerCard, "clips"> => ({ kind: "brand", id: b.id, name: b.name, head: "brands", path: brandPath(b), pic: b.logo ? { src: pubUrl(b.logo, b.ver) } : null, logo: true }));
  const at = { courses: 0, amway: 1, brands: 2 };
  return [...series, ...brands].sort((a, z) => at[a.head] - at[z.head]);
}
const shape = (r: Row): OpenerClip => ({
  id: r.id, title: r.title, src: clipUrl(r.file_key), pic: r.cover_key && pubUrl(r.cover_key), seconds: r.seconds, ratio: r.width && r.height ? r.width / r.height : null, bytes: r.bytes, hidden: !!r.hidden, source: r.source, at: r.created_at,
});
async function board(c: Ctx): Promise<OpenerBoard> {
  const [cat, list] = await Promise.all([c.catalog(), rows<Row>(c.db, "SELECT * FROM clips ORDER BY kind, target_id, pos, created_at")]);
  return { items: cardsOf(cat).map((x) => ({ ...x, clips: list.filter((r) => r.kind === x.kind && r.target_id === x.id).map(shape) })) };
}
const mustTarget = async (c: Ctx, kind: unknown, id: unknown): Promise<{ kind: OpenerKind; id: string; name: string }> => {
  const cat = await c.catalog();
  const x = kind === "series" ? cat.series.get(String(id)) : kind === "brand" ? cat.brands.get(String(id)) : undefined;
  return x ? { kind: kind as OpenerKind, id: x.id, name: x.name } : notFound("這個系列或品牌");
};
const mine = async (c: Ctx): Promise<Row> => (await row<Row>(c.db, "SELECT * FROM clips WHERE id = ?", c.params.id!)) ?? notFound("這支短片");

/** 上傳剪好的短片，或它的封面圖：內容就是檔案本身。一天內沒有放進大卡的，之後會自己清掉。 */
async function upload(c: Ctx): Promise<{ key: string }> {
  const target = await mustTarget(c, c.q("kind"), c.q("target"));
  const data = await c.bytes(OPENER_BYTES / 1024 / 1024, "剪好的短片太大了，請重新挑一次");
  const b = new Uint8Array(data);
  if (!b.length) return fail(400, "empty", "沒有收到檔案，請再試一次");
  const pic = realImage(b);
  if (!pic) {
    const ok = checkMp4(b);
    if (ok === "not_mp4") return fail(400, "not_video", "這不是可以播的影片，請重新挑一次");
    if (ok === "slow") return fail(400, "slow_video", "這支影片要整支抓完才播得出來，請用這一頁重新剪一次");
  }
  const size = pic ? imageSize(b) : null;
  const key = newKey("clip", target.id, pic ? extOf(pic) : "mp4");
  await c.env.MEDIA.put(key, data, { httpMetadata: { contentType: pic ? `image/${pic}` : "video/mp4" } });
  await write(c.db, [st(c.db, "INSERT OR REPLACE INTO images (key, hash, kind, bytes, width, height, by_id, at) VALUES (?, ?, 'clip', ?, ?, ?, ?, ?)", key, await sha256(data), b.length, size?.width ?? 0, size?.height ?? 0, c.me.id, c.now)]);
  return { key };
}
const num = (v: unknown, max: number): number => Math.min(max, Math.max(0, Number(v) || 0));
const named = (v: unknown): string => cut(String(v ?? "").replace(/\s+/g, " ").trim(), 60);
async function proved(c: Ctx, key: unknown, video: boolean): Promise<number> {
  const k = String(key ?? "");
  const ok = /^clip\/[\w-]+\/[\w.-]+$/.test(k) && k.endsWith(".mp4") === video;
  const r = ok ? await row<{ bytes: number }>(c.db, "SELECT bytes FROM images WHERE key = ? AND kind = 'clip'", k) : null;
  return r?.bytes ?? fail(400, "no_file", "短片沒有傳完，請再試一次");
}
async function add(c: Ctx): Promise<{ id: string; undo: UndoInfo | null }> {
  const b = await c.body<Partial<OpenerNew>>();
  const target = await mustTarget(c, b.kind, b.target);
  const [bytes, , list] = await Promise.all([proved(c, b.file, true), proved(c, b.cover, false), rows<Row>(c.db, "SELECT * FROM clips WHERE kind = ? AND target_id = ? ORDER BY pos", target.kind, target.id)]);
  // 其實第一次就放好了，只是回答沒有傳回去（網路斷一下）：還是同一支，不要變成兩支。
  const same = list.find((r) => r.file_key === b.file);
  if (same) return { id: same.id, undo: null };
  const old = b.swap ? (list.find((r) => r.id === b.swap) ?? notFound("要換掉的那一支")) : null;
  if (!old && list.length >= OPENER_MAX) return fail(409, "full", `一張大卡最多放 ${OPENER_MAX} 支，先刪掉或換掉一支`);
  const id = newId("cp");
  const title = named(b.title) || `代表短片 ${list.length + 1}`;
  const next: Row = {
    id, kind: target.kind, target_id: target.id, pos: old ? old.pos : (list.at(-1)?.pos ?? 0) + 1, title, file_key: b.file!, cover_key: b.cover!, seconds: Math.round(num(b.seconds, 600) * 10) / 10,
    width: Math.round(num(b.width, 8000)), height: Math.round(num(b.height, 8000)), bytes, hidden: 0, source: cut(String(b.source ?? ""), 200), by_id: c.me.id, created_at: c.now, updated_at: c.now,
  };
  const { stmt, undo } = undoable(c, "opener", old ? `已換掉「${old.title}」` : `已放進「${target.name}」`, { back: old ? [old] : [], drop: [id] });
  await write(c.db, [...save(c, [next]), old && st(c.db, "DELETE FROM clips WHERE id = ?", old.id), stmt, audit(c, old ? "opener.swap" : "opener.add", "opener", id, `${target.name}：${title}`), bump(c.db, "reels")]);
  if (old) c.after(() => dropFiles(c, [old.file_key, old.cover_key], "replaced", c.me.id), "收走換掉的短片");
  return { id, undo };
}
async function edit(c: Ctx): Promise<{ ok: true }> {
  const [r, b] = [await mine(c), await c.body<{ title?: unknown; hidden?: unknown }>()];
  const title = b.title === undefined ? r.title : named(b.title) || fail(400, "check", "請輸入名稱");
  const hidden = typeof b.hidden === "boolean" ? Number(b.hidden) : r.hidden;
  await write(c.db, [st(c.db, "UPDATE clips SET title = ?, hidden = ?, updated_at = ? WHERE id = ?", title, hidden, c.now, r.id), hidden !== r.hidden && audit(c, hidden ? "opener.hide" : "opener.show", "opener", r.id, title), bump(c.db, "reels")]);
  return { ok: true };
}
async function order(c: Ctx): Promise<{ ok: true }> {
  const b = await c.body<{ kind?: unknown; target?: unknown; ids?: unknown }>();
  const target = await mustTarget(c, b.kind, b.target);
  const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 20) : [];
  await write(c.db, [...ids.map((id, i) => st(c.db, "UPDATE clips SET pos = ? WHERE id = ? AND kind = ? AND target_id = ?", i + 1, id, target.kind, target.id)), bump(c.db, "reels")]);
  return { ok: true };
}
async function remove(c: Ctx): Promise<{ undo: UndoInfo }> {
  const r = await mine(c);
  const { stmt, undo } = undoable(c, "opener", `已刪除「${r.title}」`, { back: [r], drop: [] });
  await write(c.db, [st(c.db, "DELETE FROM clips WHERE id = ?", r.id), stmt, audit(c, "opener.remove", "opener", r.id, r.title), bump(c.db, "reels")]);
  c.after(() => dropFiles(c, [r.file_key, r.cover_key], "deleted", c.me.id), "收走刪掉的短片");
  return { undo };
}
/** 復原：把刪掉、換掉的放回去，把後來加的拿掉。 */
async function back(c: Ctx, d: { back: Row[]; drop: string[] }): Promise<void> {
  const gone = d.drop.length ? await rows<Row>(c.db, "SELECT * FROM clips WHERE id = ?", d.drop[0]!) : [];
  await write(c.db, [...d.drop.map((id) => st(c.db, "DELETE FROM clips WHERE id = ?", id)), ...save(c, d.back), keepFiles(c, d.back.flatMap((r) => [r.file_key, r.cover_key])), bump(c.db, "reels")]);
  if (gone.length) await dropFiles(c, gone.flatMap((r) => [r.file_key, r.cover_key]), "replaced", c.me.id);
}
export const undos: Undos = { opener: back };
/** 每天：系列、品牌已經刪掉的，它的短片也收走。 */
export async function sweepOpeners(j: Job): Promise<{ note: string }> {
  const list = await rows<Row>(j.db, "SELECT * FROM clips WHERE (kind = 'series' AND target_id NOT IN (SELECT id FROM series)) OR (kind = 'brand' AND target_id NOT IN (SELECT id FROM brands)) LIMIT 50");
  if (list.length) await write(j.db, [...list.map((r) => st(j.db, "DELETE FROM clips WHERE id = ?", r.id)), bump(j.db, "reels")]);
  if (list.length) await dropFiles(j, list.flatMap((r) => [r.file_key, r.cover_key]), "deleted");
  return { note: `收走 ${list.length} 支` };
}

const WHO = "page:openers";
export const routes: Routes = [
  get("/admin/openers", WHO, board),
  post("/admin/openers", WHO, add),
  post("/admin/openers/file", WHO, upload),
  put("/admin/openers/order", WHO, order),
  put("/admin/openers/:id", WHO, edit),
  del("/admin/openers/:id", WHO, remove),
];
