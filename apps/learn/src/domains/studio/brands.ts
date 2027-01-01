/** 品牌：名稱、標誌、背景、分類、順序。每個品牌在找課都有一張自己的品牌卡，新增品牌時一起做好。只有超級管理員能改。 */
import { AMWAY, type BrandDoc, type BrandEdit, blankBlock, blankDoc, clip, isAmway, norm, studioId } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { unitsList } from "../../kernel/org.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { Brand, Catalog, Course } from "../catalog/types.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { commit, insertAll } from "./bulk.ts";
import { cleanCats, cleanCourse } from "./clean.ts";
import { publish } from "./publish.ts";

type Row = Record<string, string | number | null>;
const S = (v: unknown): string => (v == null ? "" : String(v));
/** 找課「安麗品牌館」裡的那一張。 */
export const cardOf = (cat: Catalog, id: string): Course | null => cat.list.find((x) => x.head === "brands" && x.status !== "archived" && x.brands.length === 1 && x.brands[0]!.id === id) ?? null;
const docOf = (b: Brand, r: Row): BrandDoc => ({ name: b.name, cats: b.cats, logo: b.logo, bg: b.bg, bgColor: b.bgColor, bgColorDark: S(r.bg_color_dark) });
const show = (cat: Catalog, b: Brand, r: Row): BrandEdit => {
  const card = cardOf(cat, b.id);
  return { id: b.id, ver: S(r.updated_at), doc: docOf(b, r), lessons: [...cat.lessons.values()].filter((l) => (l.block?.brands.length ? l.block.brands : l.course.brands).includes(b)).length, card: card && { id: card.id, path: card.path } };
};
export async function brandList(c: Ctx): Promise<{ items: BrandEdit[] }> {
  const [cat, list] = await Promise.all([c.catalog(), rows<Row>(c.db, "SELECT id, bg_color_dark, updated_at FROM brands")]);
  const at = new Map(list.map((r) => [S(r.id), r]));
  return { items: [...cat.brands.values()].map((b) => show(cat, b, at.get(b.id) ?? {})) };
}
const color = (v: unknown, had: string): string => (typeof v === "string" && /^(#[0-9a-f]{6})?$/i.test(v) ? v : had);
async function clean(c: Ctx, id: string | null, now: BrandDoc, v: Partial<Record<keyof BrandDoc, unknown>>): Promise<BrandDoc> {
  const art = cleanCourse({ edm: v.logo, cover: v.bg });
  const next: BrandDoc = {
    name: v.name === undefined ? now.name : clip(String(v.name ?? "").replace(/\s+/g, " ").trim(), 40),
    cats: v.cats === undefined ? now.cats : cleanCats(v.cats).slice(0, 60), logo: v.logo === undefined ? now.logo : art.edm, bg: v.bg === undefined ? now.bg : art.cover, bgColor: color(v.bgColor, now.bgColor), bgColorDark: color(v.bgColorDark, now.bgColorDark),
  };
  if (!next.name) return fail(400, "check", "請輸入品牌名稱");
  if ([...(await c.catalog()).brands.values()].some((b) => b.id !== id && norm(b.name) === norm(next.name))) return fail(409, "same_name", `已經有「${next.name}」這個品牌了`);
  return next;
}
const columns = (d: BrandDoc) => ({ name: d.name, cats_json: JSON.stringify(d.cats), logo_key: d.logo, bg_key: d.bg, bg_color: d.bgColor || "#FFFFFF", bg_color_dark: d.bgColorDark || null });
async function find(c: Ctx, id: string): Promise<{ cat: Catalog; b: Brand; r: Row }> {
  const [cat, r] = await Promise.all([c.catalog(), row<Row>(c.db, "SELECT * FROM brands WHERE id = ?", id)]);
  const b = cat.brands.get(id);
  return b && r ? { cat, b, r } : notFound("這個品牌");
}
export async function saveBrand(c: Ctx, id: string, b: { ver?: unknown; change?: Partial<Record<keyof BrandDoc, unknown>> }, label = "已儲存"): Promise<{ brand: BrandEdit; undo: UndoInfo | null }> {
  const { cat, b: had, r } = await find(c, id);
  if (typeof b.ver === "string" && b.ver !== S(r.updated_at)) return fail(409, "changed", "有人剛剛改過這個品牌，請重新整理後再改一次");
  const now = docOf(had, r);
  const next = await clean(c, id, now, b.change ?? {});
  const changed = (Object.keys(now) as (keyof BrandDoc)[]).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(next[k]));
  if (!changed.length) return { brand: show(cat, had, r), undo: null };
  const back = undoable(c, "studio.brand", label, { id, was: Object.fromEntries(changed.map((k) => [k, now[k]])) });
  const cols = Object.entries(columns(next));
  const images = (d: BrandDoc) => [d.logo, d.bg].filter((k): k is string => !!k);
  const card = cardOf(cat, id);
  const list: (Stmt | null)[] = [
    st(c.db, `UPDATE brands SET ${cols.map(([k]) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...cols.map(([, v]) => v), c.now, id),
    // 品牌改名，那張品牌卡的名稱跟著換（自己另外取過名字的不動）。
    changed.includes("name") && card?.title === now.name ? st(c.db, "UPDATE courses SET title = ?, updated_at = ? WHERE id = ?", next.name, c.now, card.id) : null,
    keepFiles(c, images(next).filter((k) => !images(now).includes(k))),
    audit(c, "brand", "brand", id, `品牌「${next.name}」`),
    back.stmt,
    bump(c.db, "catalog"),
  ];
  await commit(c, list);
  c.after(() => dropFiles(c, images(now).filter((k) => !images(next).includes(k)), "replaced", c.me.id), "收舊圖");
  const got = await find(c, id);
  return { brand: show(got.cat, got.b, got.r), undo: back.undo };
}
export const undoBrand = async (c: Ctx, d: { id: string; was: Partial<BrandDoc> }): Promise<void> => void (await saveBrand(c, d.id, { change: d.was }, "已復原"));

/** 品牌卡裡固定的幾個區塊。 */
const BLOCKS = ["新品特惠培訓直播", "產品示範", "宣傳短片", "媒體曝光", "專家說", "其他未分類"];
export async function addBrand(c: Ctx, name: unknown): Promise<{ id: string }> {
  const d = await clean(c, null, { name: "", cats: [], logo: null, bg: null, bgColor: "#FFFFFF", bgColorDark: "" }, { name });
  const id = newId("b");
  const top = await row<{ n: number }>(c.db, "SELECT COALESCE(MAX(pos), 0) + 1 n FROM brands");
  await commit(c, [insertAll(c.db, "brands", [{ id, ...columns(d), pos: top?.n ?? 1, created_at: c.now, updated_at: c.now }])!, audit(c, "brand.add", "brand", id, `新增品牌「${d.name}」`), bump(c.db, "catalog")]);
  const [cat, units] = await Promise.all([c.catalog(), unitsList(c)]);
  const amway = units.find((u) => u.active && u.kind === "branch" && isAmway(u)) ?? units.find((u) => u.name === AMWAY);
  // 封面照別張品牌卡同名區塊的那一張（例如「產品示範」）。
  const like = (title: string) => [...cat.blocks.values()].find((b) => b.course.head === "brands" && b.title === title && b.cover);
  const doc = blankDoc({ kind: "list", head: "brands", title: d.name, brands: [id], hosts: amway ? [{ unit: amway.id, name: amway.name }] : [], blockPhotos: true });
  for (const title of BLOCKS) {
    const b = blankBlock(studioId("b"), { title, cover: like(title)?.cover ?? null, poster: like(title)?.poster ?? null });
    doc.blocks[b.id] = b;
    doc.order.push(`#${b.id}`);
  }
  await publish(c, [{ id: null, as: "server", quiet: true, note: "新增品牌時自動做好", make: () => ({ doc }) }]);
  return { id };
}
/** 刪掉品牌：課程和區塊上的這個品牌標記一起拿掉，品牌卡進回收桶。 */
export async function removeBrand(c: Ctx, id: string): Promise<{ undo: UndoInfo }> {
  const { cat, b, r } = await find(c, id);
  const [courses, blocks] = await Promise.all([rows<Row>(c.db, "SELECT * FROM course_brands WHERE brand_id = ?", id), rows<Row>(c.db, "SELECT * FROM block_brands WHERE brand_id = ?", id)]);
  const card = cardOf(cat, id);
  const back = undoable(c, "studio.brand.gone", `已刪除「${b.name}」`, { row: r, courses, blocks, card: card?.id ?? null });
  const list: (Stmt | null)[] = [
    st(c.db, "DELETE FROM brands WHERE id = ?", id),
    card && st(c.db, "UPDATE courses SET trashed_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = courses.id)", c.now, card.id),
    audit(c, "brand.remove", "brand", id, `刪除品牌「${b.name}」`),
    back.stmt,
    bump(c.db, "catalog"),
  ];
  await commit(c, list);
  return { undo: back.undo };
}
export async function undoBrandGone(c: Ctx, d: { row: Row; courses: Row[]; blocks: Row[]; card: string | null }): Promise<void> {
  const list = [insertAll(c.db, "brands", [d.row]), insertAll(c.db, "course_brands", d.courses, { how: "OR IGNORE" }), insertAll(c.db, "block_brands", d.blocks, { how: "OR IGNORE" }), d.card ? st(c.db, "UPDATE courses SET trashed_at = NULL WHERE id = ?", d.card) : null, bump(c.db, "catalog")];
  await commit(c, list);
}
/** 找課上品牌卡的順序。 */
export async function orderBrands(c: Ctx, ids: unknown): Promise<{ undo: UndoInfo }> {
  const cat = await c.catalog();
  const now = [...cat.brands.keys()];
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && cat.brands.has(x)) : [];
  if (new Set(list).size !== now.length) return fail(409, "changed", "品牌剛剛有變動，請重新整理後再排一次");
  const back = undoable(c, "studio.brand.order", "已調整順序", { ids: now });
  await commit(c, [...placed(c, list), audit(c, "brand.order", "brand", "", "調整品牌順序"), back.stmt, bump(c.db, "catalog")]);
  return { undo: back.undo };
}
const placed = (c: Ctx, ids: readonly string[]): Stmt[] => [st(c.db, "UPDATE brands SET pos = j.key + 1 FROM json_each(?) j WHERE brands.id = j.value", JSON.stringify(ids))];
export async function undoBrandOrder(c: Ctx, d: { ids: string[] }): Promise<void> {
  await commit(c, [...placed(c, d.ids), bump(c.db, "catalog")]);
}
