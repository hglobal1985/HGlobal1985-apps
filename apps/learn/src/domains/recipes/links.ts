/** 食譜的網址和預覽卡：/icook/001（開頭可以在後台改，舊的開頭也一直能用）。 */
import type { AtHook, CardHook } from "../../kernel/at.ts";
import { row } from "../../kernel/db.ts";
import { NOWHERE, recipeLead, recipePath } from "../../shared.ts";
import { ogImage } from "../share/cards.ts";

export const recipeAt: AtHook = async (c, parts) => {
  const [head, no] = parts;
  if (parts.length !== 2 || !/^\d{1,9}$/.test(no!)) return null;
  const s = await c.settings("share");
  if (![s.recipePrefix, ...s.recipeAliases].some((x) => x.toLowerCase() === head!.toLowerCase())) return null;
  const r = await row<{ id: string; title: string; no: number }>(c.db, "SELECT id, title, no FROM recipes WHERE no = ? AND state = 'on'", Number(no));
  if (!r) return null;
  const path = recipePath(s, r.no);
  return { ...NOWHERE, kind: "recipe", id: r.id, title: r.title, first: [`/recipes/${r.id}`], to: `/${head}/${no}` === path ? null : path };
};
export const recipeOg: CardHook = async (c, { at, parts }) => {
  const id = at?.kind === "recipe" ? at.id : parts[0] === "recipes" ? parts[1] : null;
  if (!id) return null;
  const r = await row<{ title: string; body: string; pic: string | null }>(c.db, "SELECT title, body, (SELECT file_key FROM photos p WHERE p.kind = 'recipe' AND p.target_id = r.id ORDER BY pos, id LIMIT 1) AS pic FROM recipes r WHERE id = ? AND state = 'on'", id);
  return r && { name: r.title, description: recipeLead(r.body), image: r.pic ? ogImage(r.pic, 0) : null };
};
