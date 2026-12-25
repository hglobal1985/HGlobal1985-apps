/** 後台「清單封面底圖」：會員做文字封面時可以挑的圖。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, st, write } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { ListBackdrop } from "../../shared.ts";
import { pubUrl } from "../catalog/index.ts";
import { dropImages, keepImages, saveImage } from "../media/store.ts";
import { backdrops } from "./data.ts";

type Row = { id: string; name: string; pic_key: string; pos: number; by_id: string; at: string };
const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "");
const one = async (c: Ctx): Promise<Row> => (await row<Row>(c.db, "SELECT * FROM list_backdrops WHERE id = ?", c.params.id!)) ?? notFound("這張底圖");

/** GET /list-backdrops */
export const backdropList = async (c: Ctx): Promise<{ items: ListBackdrop[] }> => ({ items: await backdrops(c) });
/** POST /admin/list-backdrops?name=：內容就是圖檔本身。 */
export async function addBackdrop(c: Ctx): Promise<{ id: string; undo: UndoInfo }> {
  const id = newId("g");
  const name = clean(c.q("name")) || "底圖";
  const pic = await saveImage(c, await c.req.arrayBuffer(), { folder: "listbg", id, kind: "cover", by: c.me.id });
  const back = undoable(c, "lists.backdrop", "已新增底圖", { drop: id, put: null });
  await write(c.db, [st(c.db, "INSERT INTO list_backdrops (id, name, pic_key, pos, by_id, at) SELECT ?, ?, ?, COALESCE(MAX(pos), 0) + 1, ?, ? FROM list_backdrops", id, name, pic.key, c.me.id, c.now), audit(c, "backdrop.add", "list", id, name), back.stmt, bump(c.db, "settings")]);
  c.fresh = true;
  return { id, undo: back.undo };
}
/** PUT /admin/list-backdrops { ids?, id?, name? }：排順序、改名字。 */
export async function setBackdrops(c: Ctx) {
  const b = await c.body<{ ids?: unknown; id?: unknown; name?: unknown }>();
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string").slice(0, 200);
  await write(c.db, [...ids.map((id, i) => st(c.db, "UPDATE list_backdrops SET pos = ? WHERE id = ?", i, id)), ...(typeof b.id === "string" && clean(b.name) ? [st(c.db, "UPDATE list_backdrops SET name = ? WHERE id = ?", clean(b.name), b.id)] : []), bump(c.db, "settings")]);
  c.fresh = true;
  return backdropList(c);
}
/** DELETE /admin/list-backdrops/:id：用這張的清單會改用原本選的底色。 */
export async function removeBackdrop(c: Ctx): Promise<{ undo: UndoInfo }> {
  const r = await one(c);
  const back = undoable(c, "lists.backdrop", "已刪除底圖", { drop: null, put: r });
  await write(c.db, [st(c.db, "DELETE FROM list_backdrops WHERE id = ?", r.id), audit(c, "backdrop.remove", "list", r.id, r.name), back.stmt, bump(c.db, "settings")]);
  c.fresh = true;
  c.after(dropImages(c, [r.pic_key], "deleted", c.me.id), "收舊圖");
  return { undo: back.undo };
}
export async function undoBackdrop(c: Ctx, d: { drop: string | null; put: Row | null }): Promise<void> {
  const r = d.put;
  await write(c.db, [r ? st(c.db, "INSERT OR IGNORE INTO list_backdrops (id, name, pic_key, pos, by_id, at) VALUES (?, ?, ?, ?, ?, ?)", r.id, r.name, r.pic_key, r.pos, r.by_id, r.at) : st(c.db, "DELETE FROM list_backdrops WHERE id = ?", d.drop ?? ""), r ? keepImages(c, [r.pic_key]) : null, bump(c.db, "settings")]);
}
