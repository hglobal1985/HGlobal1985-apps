/** 一份清單長什麼樣子：封面怎麼決定、分享網址、可以建立幾份。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, marks, parse, rows, st } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import { type ListBackdrop, type ListCover, type ListCoverSet, type ListHead, type ListItem, type ListQuota, type Tile, type TileKind, cleanListCover, tileKey } from "../../shared.ts";
import { badgeBook } from "../achieve/data.ts";
import { pubUrl } from "../catalog/index.ts";

export type ListRow = { id: string; member_id: string; title: string; sub: string; slug: string; pos: number; cover_json: string; show_card: number; clicks: number; people: number; shares: number; copies: number; created_at: string; updated_at: string };
export type ItemRow = { id: string; list_id: string; kind: TileKind; ref: string; on_course: string; note: string; pos: number; clicks: number; at: string };
export type Counted = ListRow & { n: number };
export const COUNTED = "SELECT l.*, (SELECT COUNT(*) FROM list_items i WHERE i.list_id = l.id) AS n FROM lists l";
export const setOf = (r: Pick<ListRow, "cover_json">): ListCoverSet => cleanListCover(parse(r.cover_json, null));

/** 封面底圖（管理員上傳的，不多）；改了要 bump("settings")。 */
export const backdrops = (b: Base): Promise<ListBackdrop[]> =>
  b.snapshot("list-backdrops", ["settings"], async () => (await rows<{ id: string; name: string; pic_key: string }>(b.db, "SELECT id, name, pic_key FROM list_backdrops ORDER BY pos, at")).map((r) => ({ id: r.id, name: r.name, pic: { src: pubUrl(r.pic_key) } })));

/** 文字封面＝底圖或底色＋字；內容封面＝指定那一個的圖，沒指定就用第一個有圖的，都沒有就回到文字封面。 */
export function drawCover(set: ListCoverSet, title: string, bgs: readonly ListBackdrop[], items: readonly { id: string; tile: Tile | null }[]): ListCover {
  if (set.mode === "item") {
    const pic = (items.find((x) => x.id === set.item)?.tile ?? null)?.pic ?? items.find((x) => x.tile?.pic)?.tile?.pic;
    if (pic) return { text: "", color: set.color, pic };
  }
  return { text: set.text || title, color: set.color, pic: bgs.find((x) => x.id === set.bg)?.pic ?? null };
}
export async function itemsOf(c: Ctx, list: readonly ItemRow[]): Promise<ListItem[]> {
  const tiles = await tilesOf(c, list.map((r) => ({ kind: r.kind, id: r.ref, on: r.on_course || undefined })));
  return list.map((r) => ({ id: r.id, kind: r.kind, ref: r.ref, note: r.note, tile: tiles.get(tileKey({ kind: r.kind, id: r.ref })) ?? null }));
}
export const headOf = (r: Counted, code: string | null, cover: ListCover): ListHead => ({ id: r.id, title: r.title, sub: r.sub, slug: r.slug, path: code ? `/${code}/${r.slug}` : null, count: r.n, cover, clicks: r.clicks, people: r.people });
/** 好幾份一起：內容封面的才需要去看裡面有什麼。 */
export async function headsOf(c: Ctx, list: readonly Counted[], code: string | null): Promise<ListHead[]> {
  const need = list.filter((r) => setOf(r).mode === "item").map((r) => r.id);
  const [bgs, items] = await Promise.all([backdrops(c), need.length ? rows<ItemRow>(c.db, `SELECT * FROM list_items WHERE list_id IN (${marks(need.length)}) ORDER BY pos`, ...need) : []]);
  const shown = await itemsOf(c, items);
  const of = new Map(items.map((r, i) => [shown[i]!, r.list_id]));
  return list.map((r) => headOf(r, code, drawCover(setOf(r), r.title, bgs, shown.filter((x) => of.get(x) === r.id))));
}

/** 我可以建立幾份。 */
export async function quotaOf(c: Ctx): Promise<ListQuota> {
  const [limits, book, [[used], got]] = await Promise.all([
    c.settings("lists"),
    badgeBook(c),
    many<[{ n: number }, { id: string }]>(c.db, st(c.db, "SELECT COUNT(*) AS n FROM lists WHERE member_id = ?", c.me.id), st(c.db, "SELECT badge_id AS id FROM member_badges WHERE member_id = ?", c.me.id)),
  ]);
  const mine = new Set(got.map((r) => r.id));
  const more = limits.more.flatMap((m) => {
    const b = book.find((x) => x.id === m.badge);
    return b ? [{ badge: b.id, title: b.title, about: b.about, add: m.add, done: mine.has(b.id) }] : [];
  });
  return { base: limits.base, used: used?.n ?? 0, more, max: limits.base + more.reduce((n, m) => n + (m.done ? m.add : 0), 0) };
}
/** 網址上的這一份；不是我的就當作沒有。 */
export async function myList(c: Ctx): Promise<Counted> {
  const [r] = await rows<Counted>(c.db, `${COUNTED} WHERE l.id = ? AND l.member_id = ?`, c.params.id!, c.me.id);
  return r ?? notFound("這份清單");
}
