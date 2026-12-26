/**
 * 封面庫、沒有人在用的檔案、回收桶（後台，只有超級管理員）。
 * 「沒有人在用」是半夜數儲存空間（ops/storage.ts）時順便記的名單；真的要動之前，一律再查一次有沒有人在用。
 */
import {
  type CoverItem, type CoverKind, type CoverPage, type LooseDone, type LooseItem, type LooseKind, type LoosePage, type LooseSum,
  COVER_KINDS, LOOSE_BATCH, isCoverKind, iso, norm, placeOf, typeOfFile,
} from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, inserts, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type Routes, get, post } from "../../kernel/router.ts";
import { type UndoInfo, type Undos, undoable } from "../../kernel/undo.ts";
import { pubUrl, seriesPath } from "../catalog/cards.ts";
import type { Art, Catalog } from "../catalog/types.ts";
import { pathOf } from "../people/who.ts";
import { UNSORTED } from "../studio/rules.ts";
import { openFile } from "./dl.ts";
import { canDrop, isPublic } from "./keys.ts";
import { eraseFile, forgetFiles, usedKeys } from "./store.ts";

// ───────────── 正在用的封面 ─────────────
const PAGE = 48;
type Found = CoverItem & { kind: CoverKind };
/** 有封面、或只有海報的，都算一張。 */
const artOf = (a: Art): Pick<CoverItem, "pic" | "whole"> | null => {
  const key = a.cover ?? a.edm;
  return key ? { pic: pubUrl(key, a.ver), whole: a.edm ? pubUrl(a.edm, a.ver) : null } : null;
};
function* coversOf(cat: Catalog): Generator<Found> {
  for (const s of cat.series.values()) {
    const art = s.name === UNSORTED ? null : artOf(s.art);
    if (art) yield { kind: "series", id: s.id, title: s.title || s.name, sub: "", ...art, path: seriesPath(s) };
  }
  for (const x of cat.list) {
    if (x.status === "archived") continue;
    const art = artOf(x.art);
    const sub = x.series && x.series.name !== UNSORTED ? x.series.title || x.series.name : "";
    if (art) yield { kind: x.kind, id: x.id, title: x.title, sub, ...art, path: x.path };
    for (const l of [...x.lessons, ...x.full]) if (l.cover) yield { kind: "lesson", id: l.id, title: l.title, sub: x.title, pic: pubUrl(l.cover, l.ver), whole: null, path: l.no ? `${x.path}?${l.no}` : x.path };
  }
  for (const p of cat.people.values())
    for (const f of p.photos) yield { kind: "person", id: f.id, title: p.name, sub: p.title, pic: pubUrl(f.key, f.ver), whole: null, path: pathOf(null, p) };
}
/** GET /admin/covers?kind=&q=&after=：kind 不給＝第一種有東西的。 */
async function covers(c: Ctx): Promise<CoverPage> {
  const asked = c.q("kind");
  if (asked && !isCoverKind(asked)) return notFound("這一種封面");
  const word = norm(c.q("q"));
  const from = c.qn("after", 0, 0, 1_000_000);
  const counts = Object.fromEntries(Object.keys(COVER_KINDS).map((k) => [k, 0])) as CoverPage["counts"];
  const found = [...coversOf(await c.catalog())].filter((x) => !word || norm(x.title + x.sub).includes(word));
  for (const x of found) counts[x.kind]++;
  const kind = isCoverKind(asked) ? asked : ((Object.keys(COVER_KINDS) as CoverKind[]).find((k) => counts[k]) ?? "list");
  const items = found.filter((x) => x.kind === kind).slice(from, from + PAGE).map(({ kind: _, ...x }): CoverItem => x);
  // 人物照留有沒裁切的整張：拿來重新框的時候畫質才不會越剪越差。
  if (kind === "person" && items.length) {
    const orig = await rows<{ id: string; orig_key: string }>(c.db, "SELECT id, orig_key FROM person_photos WHERE orig_key IS NOT NULL AND id IN (SELECT value FROM json_each(?))", JSON.stringify(items.map((x) => x.id)));
    for (const r of orig) items.find((x) => x.id === r.id)!.whole = pubUrl(r.orig_key);
  }
  const next = from + items.length;
  return { kind, items, next: next < counts[kind] ? String(next) : null, counts };
}

// ───────────── 沒有人在用的 ─────────────
type Loose = { key: string; kind: LooseKind; bytes: number; at: string };
const looseRows = (b: Base, list: readonly Loose[]): Stmt[] => inserts(b.db, "loose_files", ["key", "kind", "bytes", "at"], list.map((x) => [x.key, x.kind, x.bytes, x.at]), "OR IGNORE");
const without = (b: Base, table: "loose_files" | "file_trash", keys: readonly string[]): Stmt => st(b.db, `DELETE FROM ${table} WHERE key IN (SELECT value FROM json_each(?))`, JSON.stringify(keys));
/** 會員雲端檔案裡收走的不算：那是他自己的，後台看不到也不能動。 */
const TRASH = "file_trash WHERE reason <> 'own'";
export const looseKind = (key: string): LooseKind => (typeOfFile(key) === "photo" ? "pic" : "file");

/** 半夜數完檔案交過來的名單：只寫有變的那幾個。最多記五千個，清掉一些隔天就會看到後面的。 */
export async function saveLoose(b: Base, list: readonly { key: string; bytes: number; at: string }[]): Promise<void> {
  const now = new Map(list.filter((x) => canDrop(x.key)).slice(0, 5000).map((x) => [x.key, x]));
  const had = new Set((await rows<{ key: string }>(b.db, "SELECT key FROM loose_files")).map((r) => r.key));
  const gone = [...had].filter((k) => !now.has(k));
  const add = [...now.values()].filter((x) => !had.has(x.key)).map((x): Loose => ({ ...x, kind: looseKind(x.key) }));
  const parts: Stmt[] = [];
  for (let i = 0; i < gone.length; i += 1000) parts.push(without(b, "loose_files", gone.slice(i, i + 1000)));
  await write(b.db, [...parts, ...looseRows(b, add)]);
}
type Tab = LooseKind | "trash";
const tabOf = (v: unknown): Tab => (v === "file" || v === "trash" ? v : "pic");
type Line = { key: string; bytes: number; at: string; until?: string };
const itemOf = (r: Line): LooseItem => ({
  key: r.key, name: placeOf(r.key), type: typeOfFile(r.key), pic: isPublic(r.key) && typeOfFile(r.key) === "photo" ? pubUrl(r.key) : null, bytes: r.bytes, at: r.at, ...(r.until ? { until: r.until } : {}),
});
/** GET /admin/loose?tab=pic|file|trash&after= */
async function loose(c: Ctx): Promise<LoosePage> {
  const tab = tabOf(c.q("tab"));
  const from = c.qn("after", 0, 0, 1_000_000);
  const [list, sums, trash, days] = await Promise.all([
    tab === "trash"
      ? rows<Line>(c.db, `SELECT key, bytes, at, purge_at until FROM ${TRASH} ORDER BY purge_at DESC LIMIT ? OFFSET ?`, PAGE + 1, from)
      : rows<Line>(c.db, "SELECT key, bytes, at FROM loose_files WHERE kind = ? ORDER BY at DESC LIMIT ? OFFSET ?", tab, PAGE + 1, from),
    rows<{ kind: LooseKind } & LooseSum>(c.db, "SELECT kind, COUNT(*) n, SUM(bytes) bytes FROM loose_files GROUP BY kind"),
    row<LooseSum>(c.db, `SELECT COUNT(*) n, COALESCE(SUM(bytes), 0) bytes FROM ${TRASH}`),
    row<{ at: string }>(c.events, "SELECT at FROM file_days ORDER BY day DESC LIMIT 1"),
  ]);
  const sum = (k: LooseKind): LooseSum => {
    const x = sums.find((r) => r.kind === k);
    return { n: x?.n ?? 0, bytes: x?.bytes ?? 0 };
  };
  return { items: list.slice(0, PAGE).map(itemOf), next: list.length > PAGE ? String(from + PAGE) : null, sums: { pic: sum("pic"), file: sum("file"), trash: trash ?? { n: 0, bytes: 0 } }, at: days?.at ?? null };
}
/** 要動哪些：給一串鑰匙，或整個分頁（一次先拿一批）。 */
async function chosen(c: Ctx, tab: Tab): Promise<Loose[]> {
  const b = await c.body<{ keys?: unknown }>();
  const cols = tab === "trash" ? `key, 'pic' kind, bytes, at FROM ${TRASH}` : "key, kind, bytes, at FROM loose_files WHERE 1";
  if (Array.isArray(b.keys)) return rows<Loose>(c.db, `SELECT ${cols} AND key IN (SELECT value FROM json_each(?))`, JSON.stringify(b.keys.slice(0, LOOSE_BATCH).map(String)));
  return tab === "trash" ? rows<Loose>(c.db, `SELECT ${cols} ORDER BY purge_at LIMIT ?`, LOOSE_BATCH) : rows<Loose>(c.db, `SELECT ${cols} AND kind = ? ORDER BY at LIMIT ?`, tab, LOOSE_BATCH);
}
const leftOf = async (c: Ctx, tab: Tab): Promise<number> =>
  (await (tab === "trash" ? row<{ n: number }>(c.db, `SELECT COUNT(*) n FROM ${TRASH}`) : row<{ n: number }>(c.db, "SELECT COUNT(*) n FROM loose_files WHERE kind = ?", tab)))?.n ?? 0;

/** POST /admin/loose/drop?tab=pic|file {keys?}：放進回收桶，30 天內救得回來。 */
async function drop(c: Ctx): Promise<LooseDone & { undo?: UndoInfo }> {
  const tab = tabOf(c.q("tab"));
  if (tab === "trash") return fail(400, "check", "這些已經在回收桶裡了");
  const list = await chosen(c, tab);
  const used = await usedKeys(c, list.map((x) => x.key));
  const gone = list.filter((x) => !used.has(x.key));
  const { stmt, undo } = undoable(c, "files.drop", `${gone.length} 個放進回收桶`, gone);
  await write(c.db, [
    without(c, "loose_files", list.map((x) => x.key)),
    ...inserts(c.db, "file_trash", ["key", "bytes", "reason", "by_id", "at", "purge_at"], gone.map((x) => [x.key, x.bytes, "unused", c.me.id, c.now, iso(c.ms + 30 * 86_400_000)]), "OR IGNORE"),
    ...(gone.length ? [stmt, audit(c, "file.drop", "file", gone[0]!.key, `${gone.length} 個沒有人在用的${tab === "pic" ? "照片" : "檔案"}`)] : []),
  ]);
  return { done: gone.length, kept: list.length - gone.length, left: await leftOf(c, tab), ...(gone.length ? { undo } : {}) };
}
async function undrop(c: Ctx, list: Loose[]): Promise<void> {
  await write(c.db, [without(c, "file_trash", list.map((x) => x.key)), ...looseRows(c, list)]);
}
/** POST /admin/trash/keep {keys}：救回來，放回「沒有人在用」，可以再拿來當封面。 */
async function keep(c: Ctx): Promise<LooseDone> {
  const list = await chosen(c, "trash");
  const used = await usedKeys(c, list.map((x) => x.key));
  await undrop(c, list.map((x) => ({ ...x, kind: looseKind(x.key) })));
  if (used.size) await write(c.db, [without(c, "loose_files", [...used])]);
  return { done: list.length, kept: 0, left: await leftOf(c, "trash") };
}
/** POST /admin/trash/erase {keys?}：現在就真的刪掉。又有人在用的不刪，從回收桶拿出來。 */
async function erase(c: Ctx): Promise<LooseDone> {
  const list = await chosen(c, "trash");
  const used = await usedKeys(c, list.map((x) => x.key));
  const gone = list.filter((x) => !used.has(x.key)).map((x) => x.key);
  // 一次十個：太多個一起刪會被擋。
  for (let i = 0; i < gone.length; i += 10) await Promise.all(gone.slice(i, i + 10).map((k) => eraseFile(c, k)));
  await write(c.db, [
    without(c, "file_trash", list.map((x) => x.key)),
    ...forgetFiles(c, gone),
    gone.length > 0 && audit(c, "file.erase", "file", gone[0]!, `${gone.length} 個`),
  ]);
  return { done: gone.length, kept: used.size, left: await leftOf(c, "trash") };
}
/** GET /admin/loose/open?key=：打開來確認是什麼（不是照片的才需要）。 */
async function open(c: Ctx) {
  const key = c.q("key") ?? "";
  const x = await row<{ bytes: number }>(c.db, `SELECT bytes FROM loose_files WHERE key = ?1 UNION ALL SELECT bytes FROM ${TRASH} AND key = ?1 LIMIT 1`, key);
  if (!x) return notFound("這個檔案");
  const head = await c.env.MEDIA.head(key);
  if (!head) return notFound("這個檔案");
  const name = key.split("/").at(-1)!;
  const type = head.httpMetadata?.contentType ?? "application/octet-stream";
  return openFile(c, { id: `loose:${key}`.slice(0, 200), key, name, size: head.size, type }, false);
}
export const undos: Undos = { "files.drop": undrop };
export const routes: Routes = [
  get("/admin/covers", "super", covers),
  get("/admin/loose", "super", loose),
  get("/admin/loose/open", "super", open),
  post("/admin/loose/drop", "super", drop),
  post("/admin/trash/keep", "super", keep),
  post("/admin/trash/erase", "super", erase),
];
