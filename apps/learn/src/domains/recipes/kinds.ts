/** 食譜分類：總部的人可以新增、改名、排順序、刪除。 */
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, row, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { canManage } from "./data.ts";

const NAME_MAX = 12;
const KINDS_MAX = 20;
type Kind = { id: string; name: string; pos: number };
const boss = (c: Ctx): void => void (canManage(c) || fail(403, "forbidden", "只有總部可以整理食譜分類"));
const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, NAME_MAX) : "") || fail(400, "need_name", "請寫分類的名稱");
const all = async (c: Ctx): Promise<Kind[]> => (await many<[Kind]>(c.db, st(c.db, "SELECT id, name, pos FROM recipe_kinds ORDER BY pos, name")))[0];

/** POST /recipe-kinds { name } */
export async function addKind(c: Ctx) {
  boss(c);
  const name = clean((await c.body<{ name?: unknown }>()).name);
  const list = await all(c);
  if (list.some((k) => k.name === name)) return fail(409, "same_name", "已經有這個分類了");
  if (list.length >= KINDS_MAX) return fail(409, "kinds_full", `最多 ${KINDS_MAX} 個分類`);
  const id = newId("rk");
  await write(c.db, [st(c.db, "INSERT INTO recipe_kinds (id, name, pos) VALUES (?, ?, ?)", id, name, (list.at(-1)?.pos ?? 0) + 1), audit(c, "recipe.kind.add", "recipe", id, name)]);
  return { kinds: await all(c), id };
}
/** PUT /recipe-kinds { ids?, id?, name? }：排順序、改名字。 */
export async function setKinds(c: Ctx) {
  boss(c);
  const b = await c.body<{ ids?: unknown; id?: unknown; name?: unknown }>();
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string").slice(0, KINDS_MAX);
  await write(c.db, [...ids.map((id, i) => st(c.db, "UPDATE recipe_kinds SET pos = ? WHERE id = ?", i, id)), ...(typeof b.id === "string" ? [st(c.db, "UPDATE recipe_kinds SET name = ? WHERE id = ?", clean(b.name), b.id)] : []), audit(c, "recipe.kind.edit", "recipe", "", "改食譜分類")]);
  return { kinds: await all(c) };
}
/** DELETE /recipe-kinds/:id：裡面的食譜變成沒有分類。 */
export async function removeKind(c: Ctx): Promise<{ undo: UndoInfo }> {
  boss(c);
  const k = (await row<Kind>(c.db, "SELECT id, name, pos FROM recipe_kinds WHERE id = ?", c.params.id!)) ?? notFound("這個分類");
  const [inside] = await many<[{ id: string }]>(c.db, st(c.db, "SELECT id FROM recipes WHERE kind_id = ?", k.id));
  const back = undoable(c, "recipes.kind", `已刪除分類「${k.name}」`, { kind: k, ids: inside.map((r) => r.id) });
  await write(c.db, [st(c.db, "DELETE FROM recipe_kinds WHERE id = ?", k.id), st(c.db, "UPDATE recipes SET kind_id = '' WHERE kind_id = ?", k.id), audit(c, "recipe.kind.remove", "recipe", k.id, k.name), back.stmt]);
  return { undo: back.undo };
}
export const undoKind = async (c: Ctx, d: { kind: Kind; ids: string[] }): Promise<void> =>
  void (await write(c.db, [st(c.db, "INSERT OR IGNORE INTO recipe_kinds (id, name, pos) VALUES (?, ?, ?)", d.kind.id, d.kind.name, d.kind.pos), st(c.db, "UPDATE recipes SET kind_id = ? WHERE id IN (SELECT value FROM json_each(?))", d.kind.id, JSON.stringify(d.ids))]));
