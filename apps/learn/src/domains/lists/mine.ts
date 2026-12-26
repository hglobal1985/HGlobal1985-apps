/** 我的最愛：建立、改名、排序、放東西、備註、成效。按了就生效，都可以馬上復原。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, run, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound, randomText } from "../../kernel/http.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { LIST_ITEMS_MAX, LIST_NOTE_MAX, LIST_SUB_MAX, LIST_TITLE_MAX, type ListHead, type ListMarks, type ListQuota, type ListStats, type MyLists, type TileRef, addDays, cleanListCover, isTileKind, listSlug, tileKey, twDay } from "../../shared.ts";
import { track } from "../achieve/uses.ts";
import { COUNTED, type Counted, type ItemRow, type ListRow, headsOf, itemsOf, myList, quotaOf } from "./data.ts";

const line = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const mineRows = (c: Ctx): Promise<Counted[]> => rows<Counted>(c.db, `${COUNTED} WHERE l.member_id = ? ORDER BY l.pos, l.created_at`, c.me.id);

/** GET /lists */
export async function myLists(c: Ctx): Promise<MyLists> {
  const [list, quota] = await Promise.all([mineRows(c), quotaOf(c)]);
  return { items: await headsOf(c, list, c.me.code), quota };
}
/** GET /lists/marks：全站的「加入清單」按鈕都用這一份。 */
export async function listMarks(c: Ctx): Promise<ListMarks> {
  const [lists, items] = await many<[{ id: string; title: string; count: number }, { list_id: string; kind: string; ref: string }]>(
    c.db,
    st(c.db, "SELECT id, title, (SELECT COUNT(*) FROM list_items i WHERE i.list_id = l.id) AS count FROM lists l WHERE member_id = ? ORDER BY pos, created_at", c.me.id),
    st(c.db, "SELECT list_id, kind, ref FROM list_items WHERE list_id IN (SELECT id FROM lists WHERE member_id = ?)", c.me.id),
  );
  const out: Record<string, string[]> = {};
  for (const r of items) (out[tileKey({ kind: r.kind, id: r.ref })] ??= []).push(r.list_id);
  return { lists, marks: out };
}

/** 額度用完：把還可以怎麼多幾份一起告訴他。 */
async function room(c: Ctx): Promise<ListQuota> {
  const q = await quotaOf(c);
  return q.used >= q.max ? fail(409, "list_full", q.more.some((m) => !m.done) ? `可以建立的 ${q.max} 份都用完了，完成指定的學習成就可以再多幾份` : `可以建立的 ${q.max} 份都用完了`, { quota: q }) : q;
}
async function thing(c: Ctx, v: unknown): Promise<TileRef> {
  const r = (v ?? {}) as Partial<TileRef>;
  if (!isTileKind(r.kind) || typeof r.id !== "string") return fail(400, "bad_input", "不知道要加入哪一個內容");
  const ref: TileRef = { kind: r.kind, id: r.id, ...(typeof r.on === "string" && r.on && r.on.length <= 64 ? { on: r.on } : {}) };
  return (await tilesOf(c, [ref])).size ? ref : notFound("這個內容");
}
const addItem = (c: Ctx, list: string, r: TileRef): Stmt =>
  // 新加的放最上面。
  st(c.db, "INSERT OR IGNORE INTO list_items (id, list_id, kind, ref, on_course, pos, at) SELECT ?1, ?2, ?3, ?4, ?5, COALESCE(MIN(pos), 1) - 1, ?6 FROM list_items WHERE list_id = ?2", newId("i"), list, r.kind, r.id, r.on ?? "", c.now);
/** 新的清單放最下面。 */
export const newList = (c: Ctx, o: { id: string; title: string; sub?: string; cover?: string }): Stmt =>
  st(c.db, "INSERT INTO lists (id, member_id, title, sub, slug, pos, cover_json, created_at, updated_at) SELECT ?1, ?2, ?3, ?4, ?5, COALESCE(MAX(pos), 0) + 1, ?6, ?7, ?7 FROM lists WHERE member_id = ?2", o.id, c.me.id, o.title, o.sub ?? "", randomText(6).toLowerCase(), o.cover ?? "{}", c.now);

/** POST /lists { title, item? } */
export async function createList(c: Ctx): Promise<{ list: ListHead; undo: UndoInfo }> {
  const b = await c.body<{ title?: unknown; item?: unknown }>();
  const title = line(b.title, LIST_TITLE_MAX) || fail(400, "need_title", "請幫清單取個名字");
  const [item] = await Promise.all([b.item ? thing(c, b.item) : null, room(c)]);
  const id = newId("l");
  const back = undoable(c, "lists.new", "已新增清單", { id });
  await write(c.db, [newList(c, { id, title }), ...(item ? [addItem(c, id, item)] : []), back.stmt]);
  track(c, "list_create", ...(item ? (["list_add"] as const) : []));
  const [r] = await rows<Counted>(c.db, `${COUNTED} WHERE l.id = ?`, id);
  return { list: (await headsOf(c, [r!], c.me.code))[0]!, undo: back.undo };
}
/** PUT /lists/:id { title?, sub?, slug?, cover?, showCard? }：送來哪幾項就改哪幾項。 */
export async function changeList(c: Ctx): Promise<{ list: ListHead; undo: UndoInfo }> {
  const [r, b] = await Promise.all([myList(c), c.body<{ title?: unknown; sub?: unknown; slug?: unknown; cover?: unknown; showCard?: unknown }>()]);
  const next = { ...r };
  if (b.title !== undefined) next.title = line(b.title, LIST_TITLE_MAX) || fail(400, "need_title", "請幫清單取個名字");
  if (b.sub !== undefined) next.sub = line(b.sub, LIST_SUB_MAX);
  if (b.cover !== undefined) next.cover_json = JSON.stringify(cleanListCover(b.cover));
  if (typeof b.showCard === "boolean") next.show_card = Number(b.showCard);
  if (b.slug !== undefined) {
    next.slug = listSlug(b.slug) ?? fail(400, "bad_slug", "網址名稱要 3～30 個英文、數字或連字號");
    if (next.slug !== r.slug && (await rows(c.db, "SELECT 1 AS n FROM lists WHERE member_id = ? AND slug = ? AND id <> ?", c.me.id, next.slug, r.id)).length) return fail(409, "slug_used", "你的另一份清單已經用了這個網址名稱");
  }
  const back = undoable(c, "lists.set", "已改好", r);
  // 改了網址名稱：已經傳出去的舊網址還是要打得開。
  const old = next.slug !== r.slug && c.me.code ? st(c.db, "INSERT OR REPLACE INTO list_links (path, list_id) VALUES (?, ?)", `${c.me.code}/${r.slug}`.toLowerCase(), r.id) : null;
  await write(c.db, [putList(c, { ...next, updated_at: c.now }), old, back.stmt]);
  return { list: (await headsOf(c, [next], c.me.code))[0]!, undo: back.undo };
}
const putList = (c: Ctx, r: ListRow): Stmt => st(c.db, "UPDATE lists SET title = ?, sub = ?, slug = ?, cover_json = ?, show_card = ?, updated_at = ? WHERE id = ? AND member_id = ?", r.title, r.sub, r.slug, r.cover_json, r.show_card, r.updated_at, r.id, c.me.id);

type Whole = { list: Record<string, string | number | null>; items: ItemRow[]; days: { day: string; source: string; n: number }[]; links: string[] };
/** DELETE /lists/:id：整份刪掉，可以馬上復原。 */
export async function removeList(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { n: _n, ...list } = await myList(c);
  const [items, days, links] = await many<[ItemRow, { day: string; source: string; n: number }, { path: string }]>(
    c.db,
    st(c.db, "SELECT * FROM list_items WHERE list_id = ?", list.id),
    st(c.db, "SELECT day, source, n FROM list_days WHERE list_id = ?", list.id),
    st(c.db, "SELECT path FROM list_links WHERE list_id = ?", list.id),
  );
  const back = undoable(c, "lists.remove", "已刪除清單", { list, items, days, links: links.map((x) => x.path) } satisfies Whole);
  await write(c.db, [st(c.db, "DELETE FROM lists WHERE id = ?", list.id), back.stmt]);
  return { undo: back.undo };
}
const insert = (c: Ctx, table: string, r: Record<string, string | number | null>): Stmt => st(c.db, `INSERT OR IGNORE INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`, ...Object.values(r));
export const undos = {
  "lists.new": async (c: Ctx, d: { id: string }) => void (await run(c.db, "DELETE FROM lists WHERE id = ? AND member_id = ?", d.id, c.me.id)),
  "lists.set": async (c: Ctx, d: ListRow) => void (await write(c.db, [putList(c, d)])),
  "lists.remove": async (c: Ctx, d: Whole) =>
    void (await write(c.db, [insert(c, "lists", d.list), ...d.items.map((r) => insert(c, "list_items", r)), ...d.days.map((r) => insert(c, "list_days", { list_id: d.list.id as string, ...r })), ...d.links.map((path) => insert(c, "list_links", { path, list_id: d.list.id as string }))])),
  "lists.item": async (c: Ctx, d: { put: ItemRow | null; drop: { list: string; kind: string; ref: string } | null }) =>
    void (await write(c.db, d.put ? [insert(c, "list_items", d.put)] : [st(c.db, "DELETE FROM list_items WHERE list_id = ? AND kind = ? AND ref = ?", d.drop!.list, d.drop!.kind, d.drop!.ref)])),
};

/** PUT /lists/:id/items { kind, id, on?, put }：放進去或拿出來。 */
export async function putItem(c: Ctx): Promise<{ on: boolean; undo: UndoInfo | null }> {
  const [r, b] = await Promise.all([myList(c), c.body<Partial<TileRef> & { put?: unknown }>()]);
  const [had] = await rows<ItemRow>(c.db, "SELECT * FROM list_items WHERE list_id = ? AND kind = ? AND ref = ?", r.id, String(b.kind), String(b.id));
  if (b.put === false) {
    if (!had) return { on: false, undo: null };
    const back = undoable(c, "lists.item", "已從清單拿掉", { put: had, drop: null });
    await write(c.db, [st(c.db, "DELETE FROM list_items WHERE id = ?", had.id), back.stmt]);
    return { on: false, undo: back.undo };
  }
  if (had) return { on: true, undo: null };
  if (r.n >= LIST_ITEMS_MAX) return fail(409, "items_full", `一份清單最多放 ${LIST_ITEMS_MAX} 個，請放到另一份`);
  const ref = await thing(c, b);
  const back = undoable(c, "lists.item", `已加入「${r.title}」`, { put: null, drop: { list: r.id, kind: ref.kind, ref: ref.id } });
  await write(c.db, [addItem(c, r.id, ref), back.stmt]);
  track(c, "list_add");
  return { on: true, undo: back.undo };
}
/** PUT /lists/:id/items/:item { note } */
export async function noteItem(c: Ctx) {
  const r = await myList(c);
  const note = line((await c.body<{ note?: unknown }>()).note, LIST_NOTE_MAX);
  if (!(await run(c.db, "UPDATE list_items SET note = ? WHERE id = ? AND list_id = ?", note, c.params.item!, r.id))) return notFound("這個內容");
  return { note };
}
const orderOf = (c: Ctx, sql: string, ids: unknown, ...more: string[]): Stmt[] => (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string").slice(0, LIST_ITEMS_MAX).map((id, i) => st(c.db, sql, i, id, ...more));
/** PUT /lists/order { ids } */
export async function orderLists(c: Ctx) {
  await write(c.db, orderOf(c, "UPDATE lists SET pos = ? WHERE id = ? AND member_id = ?", (await c.body<{ ids?: unknown }>()).ids, c.me.id));
  return { ok: true };
}
/** PUT /lists/:id/items/order { ids } */
export async function orderItems(c: Ctx) {
  const r = await myList(c);
  await write(c.db, orderOf(c, "UPDATE list_items SET pos = ? WHERE id = ? AND list_id = ?", (await c.body<{ ids?: unknown }>()).ids, r.id));
  return { ok: true };
}

/** GET /lists/:id/stats：只有主人看得到。 */
export async function listStats(c: Ctx): Promise<ListStats> {
  const r = await myList(c);
  const today = twDay(c.ms);
  const [days, sources, items] = await many<[{ day: string; n: number }, { label: string; n: number }, ItemRow]>(
    c.db,
    st(c.db, "SELECT day, SUM(n) AS n FROM list_days WHERE list_id = ? AND day > ? GROUP BY day", r.id, addDays(today, -14)),
    st(c.db, "SELECT source AS label, SUM(n) AS n FROM list_days WHERE list_id = ? GROUP BY source ORDER BY n DESC", r.id),
    st(c.db, "SELECT * FROM list_items WHERE list_id = ? ORDER BY clicks DESC, pos", r.id),
  );
  const shown = (await itemsOf(c, items)).map((x, i) => ({ id: x.id, title: x.tile?.title ?? "已下架的內容", n: items[i]!.clicks }));
  const by = new Map(days.map((d) => [d.day, d.n]));
  return {
    clicks: r.clicks, people: r.people, shares: r.shares, copies: r.copies, sources,
    days: Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((day) => ({ day, n: by.get(day) ?? 0 })),
    top: shown.filter((x) => x.n).slice(0, 5),
    cold: shown.some((x) => x.n) ? shown.filter((x) => !x.n).map((x) => x.title) : [],
  };
}
