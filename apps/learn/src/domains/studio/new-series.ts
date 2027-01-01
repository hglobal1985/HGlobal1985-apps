/**
 * 編輯課程時順便新增的系列（杜杜龍 2026-12-27）：按「發布」那一刻才真的建立，和那張卡一起成功或一起沒做。
 * 已經有同名的就直接用那一個；按復原時，沒有別的卡在用就一起收回。
 */
import { type Edits, type StudioDoc, isSuper, norm, readNewSeries } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Stmt } from "../../kernel/db.ts";
import { st } from "../../kernel/db.ts";
import { HttpError, fail, newId } from "../../kernel/http.ts";
import { bump } from "../../kernel/versions.ts";
import { slugKey } from "../catalog/load.ts";
import type { Catalog, Series } from "../catalog/types.ts";
import { commit } from "./bulk.ts";
import { type Desk, unsortedOf } from "./rules.ts";
import { blankSeries, newSeriesStmts } from "./series.ts";
import { setSlug } from "./slugs.ts";

const sameName = (cat: Catalog, name: string): Series | undefined => [...cat.series.values()].find((s) => norm(s.name) === norm(name) || norm(s.title) === norm(name));

/** 前台送來的還沒建立的系列，如果已經有同名的（例如上一次其實存好了、只是斷線），先換成那一個，才不會說「有人改了同一個地方」。 */
export async function knownSeries(c: Ctx, edits: Edits): Promise<Edits> {
  const e = edits["c.series"];
  const want = e && readNewSeries(String(e[1] ?? ""));
  if (!e || !want) return edits;
  c.fresh = true;
  const had = sameName(await c.catalog(), want.name);
  return had ? { ...edits, "c.series": [e[0], had.id] } : edits;
}

/** 這張卡選的是還沒建立的系列：替它取編號、放進這一批的目錄裡，回要寫的（和建了哪一個）。 */
export function makeSeries(c: Ctx, d: Desk, doc: StudioDoc): { doc: StudioDoc; stmts: Stmt[]; id: string | null } {
  const want = readNewSeries(doc.course.series);
  if (!want) return { doc, stmts: [], id: null };
  if (!isSuper(d.me)) return fail(403, "forbidden", "新增系列只有超級管理員可以做");
  const put = (id: string): StudioDoc => ({ ...doc, course: { ...doc.course, series: id } });
  const had = sameName(d.cat, want.name);
  if (had) return { doc: put(had.id), stmts: [], id: null };
  const id = newId("s-");
  let slugs: Stmt[] = [];
  try {
    slugs = want.slug ? setSlug(c, d.cat, "series", id, want.slug) : [];
  } catch (e) {
    if (e instanceof HttpError) return fail(400, "check", `系列的英文網址：${e.message}`, { problems: [{ path: "c.series", text: `系列的英文網址：${e.message}` }] });
    throw e;
  }
  const s = blankSeries(want.name);
  const born: Series = {
    id, name: s.name, title: s.name, pos: 0, listType: s.listType, sheetTitle: s.sheetTitle, sheetOrder: s.sheetOrder, sheetStrip: s.sheetStrip, urlMode: s.urlMode, showInAll: s.showInAll, guidanceUnit: "", host: null,
    art: { edm: null, cover: null, posters: [], rect: null, viewY: 0, ver: 0 }, slug: want.slug || null, rules: s.rules, courses: [],
  };
  // 目錄是大家共用的一份，不可以直接改：換一份只有這一批看得到的。
  d.cat = {
    ...d.cat, series: new Map(d.cat.series).set(id, born),
    ...(want.slug ? { slugs: new Map(d.cat.slugs).set(slugKey(want.slug), { kind: "series", id, moved: false }), slugOf: new Map(d.cat.slugOf).set(`series:${id}`, want.slug) } : {}),
  };
  return { doc: put(id), stmts: [...newSeriesStmts(c, id, s), ...slugs], id };
}

/** 復原發布以後：那一次順便建的系列，沒有別的卡在用就收回；回收桶裡的卡改放「未分類」，30 天內還是拿得回來。 */
export async function dropMade(c: Ctx, ids: readonly string[]): Promise<void> {
  const cat = await c.catalog();
  const gone = ids.filter((id) => cat.series.has(id) && !cat.series.get(id)!.courses.length);
  if (!gone.length) return;
  const list = JSON.stringify(gone);
  const those = "(SELECT value FROM json_each(?))";
  await commit(c, [
    st(c.db, `UPDATE courses SET series_id = ? WHERE series_id IN ${those}`, unsortedOf(cat)?.id ?? null, list),
    st(c.db, `DELETE FROM slugs WHERE kind = 'series' AND target_id IN ${those}`, list),
    st(c.db, `DELETE FROM series WHERE id IN ${those}`, list),
    bump(c.db, "catalog"),
  ]);
}
