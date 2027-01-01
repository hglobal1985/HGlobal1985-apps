/** 系列：名稱、封面、清單長相、短網址、固定的主辦和指導單位。只有超級管理員能改；改了整個系列馬上跟著變。 */
import { artKeys, cleanRules, FIRST_RULES, RULE_FIELDS, type SeriesCard, type SeriesDoc, type SeriesEdit, type SeriesRow, type SeriesRules, clip, norm, tidyArt, UNIT_SEP } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, st } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { unitsList } from "../../kernel/org.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { coverOf, seriesPath } from "../catalog/cards.ts";
import { rowNames, seriesOrder } from "../find/series.ts";
import type { Catalog, Series } from "../catalog/types.ts";
import { readLater } from "../albums/texts.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { commit, insertAll, updateAll } from "./bulk.ts";
import { cleanCourse } from "./clean.ts";
import { publish, PUBLISH_MAX } from "./publish.ts";
import { HQ_GUIDANCE, UNSORTED, unsortedOf, wholeSystem } from "./rules.ts";
import { setSlug } from "./slugs.ts";
import { type Template, fromTemplate } from "./template.ts";
import { fillScope, renameAll } from "./urls.ts";

type Row = Record<string, string | number | null>;
const find = async (c: Ctx, id: string): Promise<{ cat: Catalog; s: Series; r: Row }> => {
  const [cat, r] = await Promise.all([c.catalog(), row<Row>(c.db, "SELECT * FROM series WHERE id = ?", id)]);
  const s = cat.series.get(id);
  return r && s ? { cat, s, r } : notFound("這個系列");
};
const S = (v: unknown): string => (v == null ? "" : String(v));
const docOf = (s: Series, r: Row): SeriesDoc => ({
  name: s.name, shown: S(r.shown_name), listType: s.listType as "mixed", sheetTitle: s.sheetTitle as "date", sheetOrder: s.sheetOrder as "desc", sheetStrip: s.sheetStrip, urlMode: s.urlMode as "number", showInAll: s.showInAll, guidance: s.guidanceUnit,
  host: s.host, edm: s.art.edm, cover: s.art.cover, posters: s.art.posters, rect: s.art.rect, viewY: s.art.viewY, slug: s.slug ?? "", rules: s.rules,
});
const headOf = (s: Series) => s.courses.find((x) => x.status !== "archived")?.head ?? "courses";
export async function seriesList(c: Ctx): Promise<{ items: SeriesRow[] }> {
  const cat = await c.catalog();
  return { items: [...cat.series.values()].map((s) => ({ id: s.id, name: s.name, title: s.title, count: s.courses.length, head: headOf(s), slug: s.slug ?? "", pic: coverOf(s.art) })) };
}
export async function seriesOne(c: Ctx, id: string): Promise<SeriesEdit> {
  const { s, r } = await find(c, id);
  const n = new Map((await rows<{ course_id: string; n: number }>(c.db, "SELECT e.course_id, COUNT(*) n FROM enrollments e JOIN courses k ON k.id = e.course_id WHERE k.series_id = ? GROUP BY e.course_id", id)).map((x) => [x.course_id, x.n]));
  const inherits = new Set((await rows<{ id: string }>(c.db, "SELECT id FROM courses WHERE series_id = ? AND inherit = 1", id)).map((x) => x.id));
  const row = rowNames(s, s.courses);
  const courses = seriesOrder(s, s.courses).map((x): SeriesCard => ({ id: x.id, title: x.title, row: row(x), path: x.path, status: x.status, starts: x.starts, hidden: x.seriesHidden, enrolled: n.get(x.id) ?? 0, inherit: inherits.has(x.id) }));
  return { id, path: seriesPath(s), head: headOf(s), ver: S(r.updated_at), doc: docOf(s, r), template: fromTemplate(parse<Template>(S(r.template_json), {})), courses };
}

const oneOf = <T extends string>(v: unknown, ok: readonly T[], def: T): T => (ok.includes(v as T) ? (v as T) : def);
/** 往下帶的設定：每一格的整理和課程用同一份規則；一組不完整就不收。 */
const readRules = (v: unknown): SeriesRules => {
  const given = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const all = cleanCourse(given) as Record<string, unknown>;
  return cleanRules(Object.fromEntries(Object.keys(given).filter((k) => RULE_FIELDS.has(k)).map((k) => [k, all[k]])));
};
/** 只收有給的欄位；圖片、位置的整理和課程用同一份規則。 */
async function clean(c: Ctx, id: string | null, now: SeriesDoc, v: Partial<Record<keyof SeriesDoc, unknown>>): Promise<SeriesDoc> {
  const has = (k: keyof SeriesDoc) => v[k] !== undefined;
  const text = (k: "name" | "shown" | "sheetStrip", max: number) => (has(k) ? clip(String(v[k] ?? "").replace(/\s+/g, " ").trim(), max) : now[k]);
  const art = cleanCourse({ edm: v.edm, cover: v.cover, posters: v.posters, rect: v.rect, viewY: v.viewY });
  const next: SeriesDoc = {
    ...now, name: text("name", 60), shown: text("shown", 60), sheetStrip: text("sheetStrip", 100),
    listType: oneOf(v.listType, ["mixed", "shorts", "theme"], now.listType), sheetTitle: oneOf(v.sheetTitle, ["date", "number", "year", "month", "name"], now.sheetTitle), sheetOrder: oneOf(v.sheetOrder, ["desc", "asc", "manual"], now.sheetOrder), urlMode: oneOf(v.urlMode, ["number", "year", "month", "day"], now.urlMode),
    showInAll: typeof v.showInAll === "boolean" ? v.showInAll : now.showInAll, guidance: has("guidance") ? (v.guidance === HQ_GUIDANCE ? HQ_GUIDANCE : "") : now.guidance,
    edm: has("edm") ? art.edm : now.edm, cover: has("cover") ? art.cover : now.cover, posters: has("posters") ? art.posters : now.posters, rect: has("rect") ? art.rect : now.rect, viewY: has("viewY") ? art.viewY : now.viewY, slug: has("slug") ? String(v.slug ?? "").trim().toLowerCase() : now.slug, rules: has("rules") ? readRules(v.rules) : now.rules,
  };
  if (has("host")) {
    const want = (v.host ?? null) as { unit?: string } | null;
    const u = want && ((await unitsList(c)).find((x) => x.id === want.unit && x.active) ?? fail(400, "bad_host", "主辦單位只能選會員中心有的中心"));
    next.host = u ? { unit: u.id, name: u.name } : null;
  }
  if (!next.name) return fail(400, "check", "請輸入系列名稱");
  const cat = await c.catalog();
  if ([...cat.series.values()].some((s) => s.id !== id && norm(s.name) === norm(next.name))) return fail(409, "same_name", `已經有「${next.name}」這個系列了`);
  if (now.name === UNSORTED && next.name !== UNSORTED) return fail(400, "kept", "「未分類」是放還沒歸類的卡用的，不能改名");
  return tidyArt(next);
}
/** 這個系列用到的圖：直式封面、其他海報、橫式封面。 */
const artFiles = (d: Pick<SeriesDoc, "edm" | "cover" | "posters">): string[] => [...artKeys(d), ...(d.cover ? [d.cover] : [])];
const columns = (d: SeriesDoc) => ({
  name: d.name, shown_name: d.shown, list_type: d.listType, sheet_title: d.sheetTitle, sheet_order: d.sheetOrder, sheet_strip: d.sheetStrip, url_mode: d.urlMode, show_in_all: d.showInAll ? 1 : 0, guidance_unit: d.guidance, host_name: d.host?.name ?? "", host_unit_id: d.host?.unit ?? null,
  edm_key: d.edm, cover_key: d.cover, posters_json: JSON.stringify(d.posters), cover_rect_json: d.rect && JSON.stringify(d.rect), edm_view_y: d.viewY, rules_json: JSON.stringify(d.rules),
});
const WORDS: Record<keyof SeriesDoc, string> = { name: "名稱", shown: "顯示名稱", listType: "每一筆的小標籤", sheetTitle: "清單每列寫什麼", sheetOrder: "清單排序", sheetStrip: "標題要去掉的字", urlMode: "網址編號方式", showInAll: "顯示在所有系列", guidance: "指導單位", host: "主辦單位", edm: "直式封面", cover: "橫式封面", posters: "海報", rect: "封面位置", viewY: "封面位置", slug: "短網址", rules: "底下的卡繼承的設定" };

export async function saveSeries(c: Ctx, id: string, b: { ver?: unknown; change?: Partial<Record<keyof SeriesDoc, unknown>> }, by = "已儲存"): Promise<{ series: SeriesEdit; undo: UndoInfo | null }> {
  const { cat, s, r } = await find(c, id);
  if (typeof b.ver === "string" && b.ver !== S(r.updated_at)) return fail(409, "changed", "有人剛剛改過這個系列，請重新整理後再改一次");
  const now = docOf(s, r);
  const next = await clean(c, id, now, b.change ?? {});
  const changed = (Object.keys(WORDS) as (keyof SeriesDoc)[]).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(next[k]));
  if (!changed.length) return { series: await seriesOne(c, id), undo: null };
  // 固定主辦、指導單位會改到底下每一張卡：每一張原本的樣子一起記著，復原才回得去。
  const all = (changed.includes("host") && next.host) || (changed.includes("guidance") && next.guidance);
  const [hosts, courses] = all
    ? await Promise.all([
        rows<Row>(c.db, "SELECT h.course_id, h.pos, h.unit_id, h.name FROM course_hosts h JOIN courses k ON k.id = h.course_id WHERE k.series_id = ? AND k.inherit = 1", id),
        rows<Row>(c.db, "SELECT id, url_name, guidance_unit FROM courses WHERE series_id = ? AND inherit = 1", id),
      ])
    : [[], []];
  const back = undoable(c, "studio.series", by, { id, was: Object.fromEntries(changed.map((k) => [k, now[k]])), hosts, courses });
  const cols = columns(next);
  const had = columns(now) as Record<string, unknown>;
  const set = Object.entries(cols).filter(([k, v]) => had[k] !== v);
  const was = new Set(artFiles(now));
  const list: (Stmt | null)[] = [
    st(c.db, `UPDATE series SET ${[...set.map(([k]) => `${k} = ?`), "updated_at = ?"].join(", ")} WHERE id = ?`, ...set.map(([, v]) => v as string), c.now, id),
    ...(changed.includes("host") && next.host ? hostAll(c, id, next.host) : []),
    ...(changed.includes("guidance") && next.guidance ? [st(c.db, "UPDATE courses SET guidance_unit = ? WHERE series_id = ? AND inherit = 1", next.guidance, id)] : []),
    ...(changed.includes("slug") ? setSlug(c, cat, "series", id, next.slug) : []),
    keepFiles(c, artFiles(next).filter((k) => !was.has(k))),
    ...artKeys(next).filter((k) => !was.has(k)).map((k) => readLater(c, k, "poster")),
    audit(c, "series.settings", "series", id, `「${next.name}」改了${[...new Set(changed.map((k) => WORDS[k]))].join("、")}`),
    back.stmt,
    bump(c.db, "catalog"),
  ];
  await commit(c, list);
  c.after(() => dropFiles(c, artFiles(now).filter((k) => !artFiles(next).includes(k)), "replaced", c.me.id), "收舊圖");
  await tidyUrls(c, id, { slug: changed.includes("slug") && !now.slug, mode: changed.includes("urlMode") ? next.urlMode : null, center: changed.includes("host") ? (next.host?.unit ?? null) : null });
  return { series: await seriesOne(c, id), undo: back.undo };
}
/** 現在的主辦中心底下，這幾張卡正在用的號碼（set＝要改成什麼）。 */
const centerNames = (c: Ctx, moved: 0 | 1, where: string, ...v: (string | null)[]): Stmt =>
  st(c.db, `UPDATE course_slugs SET moved = ${moved} WHERE (scope_id, name) IN (SELECT h.unit_id, k.url_name FROM courses k JOIN course_hosts h ON h.course_id = k.id AND h.pos = 0 WHERE k.url_name IS NOT NULL AND ${where})`, ...v);
/** 系列設了主辦：新舊的卡一律跟著換。網址跟著中心走：原本中心的號碼留著轉過去，新中心的號碼存好後再補（tidyUrls）。 */
const hostAll = (c: Ctx, id: string, h: { unit: string | null; name: string }): Stmt[] => {
  // 系列設成整個系統（安麗公司）時，已經選了它底下中心的卡不動。
  const whole = wholeSystem(h);
  const mine = `SELECT k.id FROM courses k WHERE k.series_id = ?1 AND k.inherit = 1${whole ? " AND NOT EXISTS (SELECT 1 FROM course_hosts w WHERE w.course_id = k.id AND w.pos = 0 AND substr(w.name, 1, length(?2)) = ?2)" : " AND ?2 IS NOT NULL"}`;
  const head = whole ? whole + UNIT_SEP : "";
  return [
    st(c.db, `UPDATE course_slugs SET moved = 1 WHERE (scope_id, name) IN (SELECT h.unit_id, k.url_name FROM courses k JOIN course_hosts h ON h.course_id = k.id AND h.pos = 0 WHERE k.url_name IS NOT NULL AND k.id IN (${mine}) AND h.unit_id IS NOT ?3)`, id, head, h.unit),
    st(c.db, `UPDATE courses SET url_name = NULL WHERE id IN (${mine}) AND EXISTS (SELECT 1 FROM course_hosts h WHERE h.course_id = courses.id AND h.pos = 0 AND h.unit_id IS NOT ?3)`, id, head, h.unit),
    st(c.db, `INSERT OR REPLACE INTO course_hosts (course_id, pos, unit_id, name) SELECT x.id, 0, ?3, ?4 FROM (${mine}) x`, id, head, h.unit, h.name),
    st(c.db, `DELETE FROM course_hosts WHERE pos > 0 AND course_id IN (${mine})`, id, head),
  ];
};
/** 系列第一次有短網址、換了主辦中心：底下的卡補上名稱；換編號方式：重排（舊網址照樣能開）。 */
async function tidyUrls(c: Ctx, id: string, x: { slug: boolean; mode: string | null; center: string | null }): Promise<void> {
  if (!x.slug && !x.mode && !x.center) return;
  const cat = await c.catalog();
  const list = [...(x.mode ? renameAll(c, cat, id, x.mode) : x.slug ? fillScope(c, cat, "series", id) : []), ...(x.center && cat.slugOf.has(`center:${x.center}`) ? fillScope(c, cat, "center", x.center) : [])];
  if (!list.length) return;
  await commit(c, [...list, bump(c.db, "catalog")]);
}
const blank: SeriesDoc = { name: "", shown: "", listType: "mixed", sheetTitle: "date", sheetOrder: "desc", sheetStrip: "", urlMode: "number", showInAll: true, guidance: "", host: null, edm: null, cover: null, posters: [], rect: null, viewY: 0, slug: "", rules: FIRST_RULES };
/** 建一個新系列要寫的（排在最後面）。 */
export const newSeriesStmts = (c: Ctx, id: string, d: SeriesDoc): Stmt[] => {
  const cols = Object.entries({ id, ...columns(d), created_at: c.now, updated_at: c.now });
  return [st(c.db, `INSERT INTO series (pos, ${cols.map(([k]) => k).join(", ")}) SELECT COALESCE(MAX(pos), 0) + 1, ${cols.map((_, i) => `?${i + 1}`).join(", ")} FROM series`, ...cols.map(([, v]) => v)), audit(c, "series.add", "series", id, `新增系列「${d.name}」`)];
};
export const blankSeries = (name: string): SeriesDoc => ({ ...blank, name });
export async function addSeries(c: Ctx, b: { name?: unknown; slug?: unknown }): Promise<{ id: string }> {
  const d = await clean(c, null, blank, { name: b.name, slug: b.slug });
  const id = newId("s-");
  await commit(c, [...newSeriesStmts(c, id, d), ...(d.slug ? setSlug(c, await c.catalog(), "series", id, d.slug) : []), bump(c.db, "catalog")]);
  return { id };
}
/** 刪掉系列：底下的卡都還在，移到「未分類」。 */
export async function removeSeries(c: Ctx, id: string): Promise<{ undo: UndoInfo }> {
  const { cat, s, r } = await find(c, id);
  const other = unsortedOf(cat);
  if (s.name === UNSORTED) return fail(400, "kept", "「未分類」是放還沒歸類的卡用的，不能刪除");
  if (s.courses.length && !other) return fail(409, "has_courses", `這個系列還有 ${s.courses.length} 張卡，請先移到別的系列`);
  const slugs = await rows<Row>(c.db, "SELECT * FROM slugs WHERE kind = 'series' AND target_id = ?", id);
  const back = undoable(c, "studio.series.gone", `已刪除「${s.name}」`, { row: r, slugs, courses: s.courses.map((x) => x.id) });
  await commit(c, [
    st(c.db, "UPDATE courses SET series_id = ? WHERE series_id = ?", other?.id ?? null, id),
    st(c.db, "DELETE FROM slugs WHERE kind = 'series' AND target_id = ?", id),
    st(c.db, "DELETE FROM series WHERE id = ?", id),
    audit(c, "series.remove", "series", id, `刪除系列「${s.name}」（${s.courses.length} 張卡移到未分類）`),
    back.stmt,
    bump(c.db, "catalog"),
  ]);
  return { undo: back.undo };
}
export async function undoSeries(c: Ctx, d: { id: string; was: Partial<SeriesDoc>; hosts: Row[]; courses: Row[] }): Promise<void> {
  const { slug, ...was } = d.was;
  // 第一次取的短網址不收回：可能已經分享出去了。
  await saveSeries(c, d.id, { change: slug ? { ...was, slug } : was }, "已復原");
  if (!d.courses.length) return;
  const ids = JSON.stringify(d.courses.map((r) => r.id));
  const these = "k.id IN (SELECT value FROM json_each(?))";
  await commit(c, [centerNames(c, 1, these, ids), st(c.db, "DELETE FROM course_hosts WHERE course_id IN (SELECT value FROM json_each(?))", ids), insertAll(c.db, "course_hosts", d.hosts), updateAll(c.db, "courses", d.courses), centerNames(c, 0, these, ids), bump(c.db, "catalog")]);
}
export async function undoSeriesGone(c: Ctx, d: { row: Row; slugs: Row[]; courses: string[] }): Promise<void> {
  await commit(c, [insertAll(c.db, "series", [d.row])!, insertAll(c.db, "slugs", d.slugs), st(c.db, "UPDATE courses SET series_id = ? WHERE id IN (SELECT value FROM json_each(?))", String(d.row.id), JSON.stringify(d.courses)), bump(c.db, "catalog")]);
}
/** 系列裡的卡手動排序：只在這個系列原本占的位置裡互換，別的系列不動。 */
export async function orderSeries(c: Ctx, id: string, ids: unknown): Promise<{ undo: UndoInfo }> {
  const { s } = await find(c, id);
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  if (list.length !== s.courses.length || new Set(list).size !== list.length || list.some((x) => !s.courses.some((k) => k.id === x))) return fail(409, "changed", "這個系列的卡剛剛有變動，請重新整理後再排一次");
  const back = undoable(c, "studio.series.order", "已調整順序", { id, ids: s.courses.map((x) => x.id), order: s.sheetOrder });
  await commit(c, [...placed(c, s, list), st(c.db, "UPDATE series SET sheet_order = 'manual', updated_at = ? WHERE id = ?", c.now, id), audit(c, "series.order", "series", id, `「${s.name}」手動排序`), back.stmt, bump(c.db, "catalog")]);
  return { undo: back.undo };
}
/** 底下的卡要不要繼承（可以一次全部）：走編輯工作室的 publish()，舊版本、復原和單張編輯一樣；網站上看到的馬上換。 */
export async function inheritSeries(c: Ctx, id: string, b: { ids?: unknown; on?: unknown }): Promise<{ undo: UndoInfo | null }> {
  const { s } = await find(c, id);
  if (s.name === UNSORTED) return fail(400, "kept", "「未分類」的卡各自設定，沒有系列的設定可以繼承");
  const want = new Set(Array.isArray(b.ids) ? b.ids : []);
  const list = s.courses.filter((x) => want.has(x.id));
  const on = b.on !== false;
  if (!list.length || list.length > PUBLISH_MAX) return fail(400, "bad_input", `請選 1～${PUBLISH_MAX} 張卡`);
  const label = on ? `${list.length} 張卡改成繼承系列的設定` : `${list.length} 張卡改成單獨設定`;
  const { undo } = await publish(c, list.map((x) => ({ id: x.id, as: "server", quiet: true, note: label, make: (now) => ({ doc: { ...now!.doc, course: { ...now!.doc.course, inherit: on } } }) })), label);
  return { undo };
}
const placed = (c: Ctx, s: Series, ids: readonly string[]): Stmt[] => {
  let slots = s.courses.map((x) => x.pos).sort((a, b) => a - b);
  // 位置有重複的（從沒排過）：先攤開成不一樣的號碼。
  if (new Set(slots).size !== slots.length) slots = slots.map((_, i) => slots[0]! + i);
  return [st(c.db, "UPDATE courses SET pos = j.value ->> 1 FROM json_each(?) j WHERE courses.id = j.value ->> 0", JSON.stringify(ids.map((id, i) => [id, slots[i]])))];
};
export async function undoOrder(c: Ctx, d: { id: string; ids: string[]; order: string }): Promise<void> {
  const { s } = await find(c, d.id);
  await commit(c, [...placed(c, s, d.ids.filter((x) => s.courses.some((k) => k.id === x))), st(c.db, "UPDATE series SET sheet_order = ? WHERE id = ?", d.order, d.id), bump(c.db, "catalog")]);
}
