/** 食譜怎麼讀：列表、單道、卡片、搜尋。直接讀資料庫（筆數不多），剛改好的人馬上看得到。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, marks, st } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import type { TileSource } from "../../kernel/tiles.ts";
import { type Card, type RecipeCard, type RecipePage, type RecipeState, type RecipesPage, type ShareTexts, isHq, recipeParts, recipePath } from "../../shared.ts";
import { PHOTOS, type PhotoRow, photoOf } from "../albums/photos.ts";

export type RecipeRow = { id: string; no: number | null; title: string; kind_id: string; body: string; state: RecipeState; why: string; told: string; by_id: string; created_at: string; updated_at: string };
/** 總部可以審核、換上傳者、整理分類。 */
export const canManage = (c: Ctx): boolean => isHq(c.viewer);
/** 還沒上線的：作者本人和總部看得到。 */
export const canSee = (c: Ctx, r: RecipeRow): boolean => r.state === "on" || r.by_id === c.viewer?.id || (canManage(c) && r.state === "wait");
export const canEdit = (c: Ctx, r: RecipeRow): boolean => canManage(c) || (!!c.viewer && r.by_id === c.viewer.id);

const pathOf = (s: ShareTexts, r: RecipeRow): string => (r.state === "on" && r.no ? recipePath(s, r.no) : `/recipes/${r.id}`);
type Need = { share: ShareTexts; kinds: ReadonlyMap<string, string>; cards: ReadonlyMap<string, Card>; photos: ReadonlyMap<string, PhotoRow[]>; me: string | null };
/** 誰寫的；刪除帳號的人不寫名字，食譜照樣看得到。 */
const authorOf = (n: Need, r: RecipeRow): Card | null => {
  const who = n.cards.get(r.by_id);
  return who && who.state !== "gone" ? who : null;
};
export function recipeCard(r: RecipeRow, n: Need): RecipeCard {
  const who = authorOf(n, r);
  const pics = n.photos.get(r.id) ?? [];
  return {
    id: r.id, no: r.no, path: pathOf(n.share, r), title: r.title || "還沒取名的食譜", kind: { id: r.kind_id, name: n.kinds.get(r.kind_id) ?? "" }, state: r.state,
    pic: pics[0] ? photoOf(pics[0]).pic : null, photos: pics.length, videos: recipeParts(r.body).filter((p) => "video" in p).length,
    by: who?.name ?? "", center: who?.center?.name ?? "", at: r.created_at, mine: r.by_id === n.me,
  };
}
export const byTarget = (list: readonly PhotoRow[]): Map<string, PhotoRow[]> => {
  const out = new Map<string, PhotoRow[]>();
  for (const p of list) out.set(p.target_id, [...(out.get(p.target_id) ?? []), p]);
  return out;
};
const need = async (b: Base, me: string | null, kinds: readonly { id: string; name: string }[], list: readonly RecipeRow[], photos: readonly PhotoRow[]): Promise<Need> => {
  const [share, cards] = await Promise.all([b.settings("share"), b.roster.cards([...new Set(list.map((r) => r.by_id).filter(Boolean))])]);
  return { share, cards, kinds: new Map(kinds.map((k) => [k.id, k.name])), photos: byTarget(photos), me };
};
const KINDS = "SELECT id, name FROM recipe_kinds ORDER BY pos, name";

/** GET /recipes?q=：名稱、作法、照片裡看得到的東西都找。 */
export async function recipesPage(c: Ctx): Promise<RecipesPage> {
  const manage = canManage(c);
  const me = c.viewer?.id ?? null;
  const [kinds, list, photos] = await many<[{ id: string; name: string }, RecipeRow, PhotoRow]>(
    c.db,
    st(c.db, KINDS),
    st(c.db, "SELECT * FROM recipes WHERE state = 'on' OR by_id = ?1 OR (state = 'wait' AND ?2 = 1) ORDER BY created_at DESC, id DESC", me ?? "", Number(manage)),
    st(c.db, `${PHOTOS} WHERE p.kind = 'recipe' ORDER BY p.target_id, p.pos, p.id`),
  );
  const n = await need(c, me, kinds, list, photos);
  const words = (c.q("q") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (r: RecipeRow): boolean => {
    const text = [r.title, r.body, n.kinds.get(r.kind_id), ...(n.photos.get(r.id) ?? []).map((p) => p.scene)].join("\n").toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const shown = list.filter((r) => canSee(c, r) && hit(r));
  const first = (r: RecipeRow): number => (r.state === "wait" ? 0 : r.state === "draft" ? 1 : 2);
  return {
    kinds: kinds.map((k) => ({ ...k, count: list.filter((r) => r.state === "on" && r.kind_id === k.id).length })),
    items: shown.sort((a, b) => first(a) - first(b)).map((r) => recipeCard(r, n)),
    manage,
  };
}

/** 一道食譜和它的照片、分類、點閱。 */
export async function wholeRecipe(b: Base, id: string): Promise<{ r: RecipeRow; photos: PhotoRow[]; kinds: { id: string; name: string }[]; views: number }> {
  const [[r], photos, kinds, [v]] = await many<[RecipeRow, PhotoRow, { id: string; name: string }, { views: number }]>(
    b.db,
    st(b.db, "SELECT * FROM recipes WHERE id = ?", id),
    st(b.db, `${PHOTOS} WHERE p.kind = 'recipe' AND p.target_id = ? ORDER BY p.pos, p.id`, id),
    st(b.db, KINDS),
    st(b.db, "SELECT views FROM counts WHERE kind = 'recipe' AND target_id = ?", id),
  );
  return { r: r ?? notFound("這道食譜"), photos, kinds, views: v?.views ?? 0 };
}
/** GET /recipes/:id */
export async function recipePage(c: Ctx): Promise<RecipePage> {
  const { r, photos, kinds, views } = await wholeRecipe(c, c.params.id!);
  if (!canSee(c, r)) return notFound("這道食譜");
  const n = await need(c, c.viewer?.id ?? null, kinds, [r], photos);
  const who = authorOf(n, r);
  return {
    ...recipeCard(r, n), body: r.body, parts: recipeParts(r.body), pics: photos.map((p) => ({ id: p.id, pic: photoOf(p).pic })), views, why: r.why,
    author: who ? { id: who.id, code: who.code, name: who.name, avatar: who.avatar, center: who.center?.name ?? "" } : null,
    edit: canEdit(c, r), manage: canManage(c),
  };
}

/** 上線的食譜（搜尋、清單用）。 */
export async function recipesOn(b: Base, ids?: readonly string[]): Promise<RecipeCard[]> {
  if (ids && !ids.length) return [];
  // 食譜、照片、分類一趟拿齊。
  const pick = ids ? ` AND id IN (${marks(ids.length)})` : "";
  const of = ids ? ` AND p.target_id IN (${marks(ids.length)})` : "";
  const [list, photos, kinds] = await many<[RecipeRow, PhotoRow, { id: string; name: string }]>(
    b.db,
    st(b.db, `SELECT * FROM recipes WHERE state = 'on'${pick} ORDER BY created_at DESC`, ...(ids ?? [])),
    st(b.db, `${PHOTOS} WHERE p.kind = 'recipe'${of} ORDER BY p.target_id, p.pos, p.id`, ...(ids ?? [])),
    st(b.db, KINDS),
  );
  const n = await need(b, null, kinds, list, photos);
  return list.map((r) => recipeCard(r, n));
}
export const recipeTiles: TileSource = {
  recipe: async (c, refs) => (await recipesOn(c, refs.map((r) => r.id))).map((x) => ({ kind: "recipe", id: x.id, path: x.path, title: x.title, sub: ["食譜", x.by, x.center].filter(Boolean).join("・"), pic: x.pic, tint: "", on: null, seconds: 0, gate: null })),
};
/** 放在 batch 裡：這道食譜現在的樣子（復原用）。 */
export const putRecipe = (b: Base, r: RecipeRow): Stmt =>
  st(b.db, "UPDATE recipes SET title = ?, kind_id = ?, body = ?, state = ?, why = ?, told = ?, by_id = ?, updated_at = ? WHERE id = ?", r.title, r.kind_id, r.body, r.state, r.why, r.told, r.by_id, r.updated_at, r.id);
