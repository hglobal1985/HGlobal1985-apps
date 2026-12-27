/**
 * 這張卡的網址：有主辦中心用 /中心/號碼（每個中心各自從 1 起），沒有才用 /系列/名稱，都沒有就是 /course/流水號。
 * 名稱給過就不再變（改日期也不變）；換中心、換系列、自己改名時，舊的留著轉到新的，不會被別張卡拿去用。
 */
import { type StudioDoc, URL_KEPT } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st } from "../../kernel/db.ts";
import { slugKey } from "../catalog/load.ts";
import type { Catalog, Course } from "../catalog/types.ts";

/** 哪一年、月、日：活動日期優先；清單常沒有日期，改看標題裡的「2026年11月15日」「2026年11月」「2017年」。 */
export function dayParts(starts: string | null, title: string): { y?: string; m?: string; d?: string } {
  const e = /^(\d{4})-(\d{2})-(\d{2})/.exec(starts ?? "");
  if (e) return { y: e[1], m: e[2], d: e[3] };
  const y = /(?:^|[^\d])((?:19|20)\d{2})(?!\d)/.exec(title)?.[1];
  const md = y ? new RegExp(`${y}\\s*年\\s*(\\d{1,2})\\s*月(?:\\s*(\\d{1,2})\\s*日)?`).exec(title) : null;
  const two = (s: string | undefined, max: number) => (s && Number(s) >= 1 && Number(s) <= max ? s.padStart(2, "0") : undefined);
  const m = two(md?.[1], 12);
  return { y, m, d: m && two(md?.[2], 31) };
}
/** 這個網址底下已經用掉的名稱（含舊名稱），自己用過的除外：自己的可以拿回來。 */
export const taken = (cat: Catalog, scope: string, id: string, claimed: ReadonlySet<string> = new Set()): Set<string> => {
  const at = `${scope}/`;
  const used = [...cat.courseSlugs].flatMap(([k, v]) => (k.startsWith(at) && v.course.id !== id ? [k] : []));
  return new Set([...used, ...[...cat.heldSlugs, ...claimed].filter((k) => k.startsWith(at))].map((k) => k.slice(at.length)));
};
/** 以前在這裡用過的名稱：換走又換回來時拿回原本的，不給新號碼。 */
const before = (cat: Catalog, scope: string, id: string): string | undefined => [...cat.courseSlugs].find(([k, v]) => k.startsWith(`${scope}/`) && v.course.id === id)?.[0].slice(scope.length + 1);
const smallest = (used: ReadonlySet<string>): string => {
  let n = 1;
  while (used.has(String(n))) n++;
  return String(n);
};
export function autoName(mode: string, used: ReadonlySet<string>, starts: string | null, title: string): string {
  const { y, m, d } = dayParts(starts, title);
  const base = mode === "number" || !y ? "" : mode === "year" ? y : mode === "month" || !d ? `${y}${m ?? ""}` : `${y}${m}${d}`;
  if (!base) return smallest(used);
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
  return name;
}

export type UrlPlan = { urlName: string | null; matUrl: string | null; stmts: Stmt[]; /** 網址有沒有變（要重讀才知道新網址）。 */ problem: string | null };
type Had = { course: Course | null; urlName: string | null; matUrl: string | null };
/** claimed＝同一批前面幾張卡剛拿走的名稱（目錄裡還看不到）；這一張拿到的也會放進去。 */
export function planUrls(b: Base, cat: Catalog, id: string, had: Had, doc: StudioDoc, claimed: Set<string> = new Set()): UrlPlan {
  const stmts: Stmt[] = [];
  const old = had.course;
  const move = (scope: string | null | undefined, from: string | null, to: string | null, next: string | null | undefined) => {
    if (scope && from && (scope !== next || from !== to)) stmts.push(st(b.db, "UPDATE course_slugs SET moved = 1 WHERE scope_id = ? AND name = ? AND course_id = ?", scope, from, id));
    if (!next || !to || (scope === next && from === to)) return;
    const mine = cat.courseSlugs.get(`${next}/${slugKey(to)}`)?.course.id === id;
    // 別人剛好同時拿走同一個名稱：這裡會失敗，整批重來一次就會取到下一個號碼。
    stmts.push(mine ? st(b.db, "UPDATE course_slugs SET moved = 0 WHERE scope_id = ? AND name = ? AND course_id = ?", next, to, id) : st(b.db, "INSERT INTO course_slugs (scope_id, name, course_id, moved) VALUES (?, ?, ?, 0)", next, to, id));
  };

  const unit = doc.course.hosts[0]?.unit ?? null;
  const center = unit && cat.slugOf.has(`center:${unit}`) ? unit : null;
  const wasCenter = old?.hosts[0]?.unit ?? null;
  const urlName = !center ? (unit === wasCenter ? had.urlName : null) : center === wasCenter && had.urlName ? had.urlName : (before(cat, center, id) ?? smallest(taken(cat, center, id, claimed)));
  if (center && urlName) claimed.add(`${center}/${slugKey(urlName)}`);
  move(wasCenter, had.urlName, urlName, center ?? (unit === wasCenter ? wasCenter : null));

  const s = cat.series.get(doc.course.series);
  const scope = s?.slug ? s.id : null;
  const wasSeries = old?.series?.id ?? null;
  const own = doc.course.url;
  let matUrl: string | null = null;
  let problem: string | null = null;
  if (scope) {
    const used = taken(cat, scope, id, claimed);
    if (own && used.has(slugKey(own))) problem = "這個網址已經被同系列的另一張卡用了，請換一個";
    const auto = (n: string | null) => !!n && /^\d+(-\d+)?$/.test(n);
    const back = scope === wasSeries ? had.matUrl : (before(cat, scope, id) ?? null);
    matUrl = own || (auto(back) ? back : autoName(s!.urlMode, new Set([...used, ...URL_KEPT]), doc.course.starts, doc.course.title));
    if (matUrl) claimed.add(`${scope}/${slugKey(matUrl)}`);
  }
  move(wasSeries, had.matUrl, matUrl, scope);
  return { urlName, matUrl, stmts, problem };
}

/** 補網址：中心或系列剛取好短網址時，底下還沒有名稱的卡一次補齊。 */
export function fillScope(b: Base, cat: Catalog, kind: "center" | "series", scope: string): Stmt[] {
  const used = taken(cat, scope, "");
  const list = cat.list.filter((c) => (kind === "center" ? c.hosts[0]?.unit === scope : c.series?.id === scope)).sort((x, y) => (x.starts ?? "9").localeCompare(y.starts ?? "9") || x.createdAt.localeCompare(y.createdAt));
  const have = new Set([...cat.courseSlugs].filter(([k, v]) => k.startsWith(`${scope}/`) && !v.moved).map(([, v]) => v.course.id));
  return list.filter((c) => !have.has(c.id)).flatMap((c) => {
    const old = before(cat, scope, c.id);
    const name = old ?? (kind === "center" ? smallest(used) : autoName(c.series!.urlMode, new Set([...used, ...URL_KEPT]), c.starts, c.title));
    used.add(name);
    return [
      st(b.db, `UPDATE courses SET ${kind === "center" ? "url_name" : "mat_url"} = ? WHERE id = ?`, name, c.id),
      old ? st(b.db, "UPDATE course_slugs SET moved = 0 WHERE scope_id = ? AND name = ?", scope, name) : st(b.db, "INSERT INTO course_slugs (scope_id, name, course_id, moved) VALUES (?, ?, ?, 0)", scope, name, c.id),
    ];
  });
}
/** 系列換了編號方式：數字、年份型的全部重排；自己取的英文名稱不動；舊的留著轉過去。 */
export function renameAll(b: Base, cat: Catalog, series: string, mode: string): Stmt[] {
  const s = cat.series.get(series);
  if (!s?.slug) return [];
  const names = [...cat.courseSlugs].filter(([k]) => k.startsWith(`${series}/`)).map(([k, v]) => ({ name: k.slice(series.length + 1), course: v.course.id, moved: v.moved }));
  const now = new Map(names.filter((x) => !x.moved).map((x) => [x.course, x.name]));
  const auto = (n: string | undefined) => !n || /^\d+(-\d+)?$/.test(n);
  const list = [...s.courses].sort((x, y) => (x.starts ?? "9").localeCompare(y.starts ?? "9") || x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id));
  const fresh = new Set<string>(URL_KEPT);
  return list.filter((c) => auto(now.get(c.id))).flatMap((c) => {
    // 別張卡用過的（現在的、以前的）一律不拿：以前分享出去的網址才不會跑到別張卡。
    const name = autoName(mode, new Set([...fresh, ...taken(cat, series, c.id)]), c.starts, c.title);
    fresh.add(name);
    if (name === now.get(c.id)) return [];
    return [
      st(b.db, "UPDATE course_slugs SET moved = 1 WHERE scope_id = ? AND course_id = ?", series, c.id),
      st(b.db, "INSERT INTO course_slugs (scope_id, name, course_id, moved) VALUES (?, ?, ?, 0) ON CONFLICT(scope_id, name) DO UPDATE SET moved = 0", series, name, c.id),
      st(b.db, "UPDATE courses SET mat_url = ? WHERE id = ?", name, c.id),
    ];
  });
}
