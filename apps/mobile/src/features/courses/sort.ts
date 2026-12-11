import type { CourseSummary, Member, SortGroup } from "@/api/client";
import { todayStr } from "@/ui/date-select";
import { classify } from "./ribbons";

/** 課程排序用的日期：活動日期（沒有就是 null）。 */
export const startOf = (c: CourseSummary): string | null => c.eventStart;

/**
 * 全站日期排序統一規則（杜杜龍 2026-12-04 永久規則，取代 2026-11-17「離今天最近優先」與手動排序）：
 * **最新在上、最舊在下**（活動日期由新到舊，不分已過或未來）；沒有日期的放最後；同一天維持原本順序。
 * 梯次選單、系列頁、系列「顯示全部」、課程卡的「還有 N 個梯次」、全部課程清單都用這一個，不可另寫排序。
 */
export function newestFirst<T extends CourseSummary>(items: T[], order: "desc" | "asc" = "desc"): T[] {
  const sorted = items
    .map((c, i) => ({ c, i, d: startOf(c)?.slice(0, 10) ?? "" }))
    .sort((a, b) => (a.d && !b.d ? -1 : !a.d && b.d ? 1 : b.d.localeCompare(a.d)) || a.i - b.i)
    .map((x) => x.c);
  if (order === "desc") return sorted;
  // 遞增＝最舊在上；沒有日期的仍放最後
  const dated = sorted.filter((c) => startOf(c)).reverse();
  return [...dated, ...sorted.filter((c) => !startOf(c))];
}

/** 系列頁／梯次選單的項目排序：一律日期最新在上（見 newestFirst；不再依手動排序）。 */
export function seriesOrdered<T extends CourseSummary>(items: T[], order: "desc" | "asc" | "manual" = "desc"): T[] {
  // 手動排序（杜杜龍 2026-12-11）：依超級管理員排的順序（seriesOrder 1、2、3…）；還沒排過（0）的放最後、依日期新到舊。
  if (order === "manual") {
    const base = newestFirst(items, "desc");
    return [...base.filter((x) => x.seriesOrder > 0).sort((a, b) => a.seriesOrder - b.seriesOrder), ...base.filter((x) => !(x.seriesOrder > 0))];
  }
  return newestFirst(items, order);
}

/**
 * 「全部課程」排序：先依分組優先順序（由超級管理員在「課程排序與條件」設定），
 * 同一組內：最新在上、最舊在下（沒有日期的最後）。
 */
export function sortCourses(list: CourseSummary[], member: Member | null, groups: SortGroup[]): CourseSummary[] {
  const rank = new Map(groups.map((g, i) => [g, i]));
  return [...list].sort((a, b) => {
    const ga = rank.get(classify(a, member)) ?? 99;
    const gb = rank.get(classify(b, member)) ?? 99;
    if (ga !== gb) return ga - gb;
    const sa = startOf(a) ?? "";
    const sb = startOf(b) ?? "";
    return sa && !sb ? -1 : !sa && sb ? 1 : sb.localeCompare(sa); // 同一組內：最新在上
  });
}

export type SeriesEntry = { course: CourseSummary; siblings: CourseSummary[] };

/** 代表卡的挑選分數（越小越優先）：審核中 > 已開通 > 還沒開始且日期最近 > 已結束且最近結束。 */
function repScore(c: CourseSummary, today: string): number {
  if (c.enrollment === "pending") return 0;
  if (c.enrollment === "opened") return 1;
  const d = startOf(c) ?? "9999-12-31";
  const days = Math.abs(Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return d >= today ? 2 + days / 100000 : 3 + days / 100000;
}

/**
 * 同系列的課只留一張代表卡（沒有填系列的課不合併），順序依代表卡在原清單的位置。
 * siblings＝同系列的其他梯次（從 all 找，不受分類或單位篩選影響）。
 */
export function collapseSeries(list: CourseSummary[], all: CourseSummary[]): SeriesEntry[] {
  const today = todayStr();
  const best = new Map<string, CourseSummary>();
  for (const c of list) {
    if (!c.series) continue;
    const cur = best.get(c.series);
    if (!cur || repScore(c, today) < repScore(cur, today)) best.set(c.series, c);
  }
  return list
    .filter((c) => !c.series || best.get(c.series) === c)
    .map((c) => ({ course: c, siblings: c.series ? newestFirst(all.filter((x) => x.series === c.series && x.id !== c.id)) : [] }));
}

/** 課程在卡片、封面、首頁上顯示的名稱：有系列就顯示系列名稱，沒有系列才顯示課程名稱（「未分類」不是真正的系列，一律顯示課程名稱，杜杜龍 2026-11-20）。 */
export const displayName = (c: { series: string; title: string }): string => c.title; // 課程卡封面文字一律用課程標題，不用系列名稱（杜杜龍 2026-11-21）

/** 一群梯次裡「日期最近」的那一場：還沒結束的取最近的，都結束了取最近結束的；沒有日期的最後才用。緞帶文字以它為準。 */
export function nearestOf(list: CourseSummary[]): CourseSummary {
  const today = todayStr();
  const key = (c: CourseSummary): [number, string] => {
    const d = startOf(c);
    if (!d) return [2, ""];
    return (c.eventEnd ?? d) >= today ? [0, d] : [1, d];
  };
  return [...list].sort((a, b) => {
    const [ra, da] = key(a);
    const [rb, db] = key(b);
    if (ra !== rb) return ra - rb;
    return ra === 0 ? da.localeCompare(db) : db.localeCompare(da);
  })[0]!;
}

export type SeriesGroup = { key: string; nearest: CourseSummary; sessions: CourseSummary[] };

/**
 * 「全部課程」用：同系列合成一組（沒有系列的課各自一組）。順序依該組在 list 裡第一次出現的位置；
 * sessions＝同系列的全部梯次（從 all 找，不受篩選影響）；nearest＝日期最近的梯次（緞帶判斷用）。
 */
export function groupBySeries(list: CourseSummary[], all: CourseSummary[]): SeriesGroup[] {
  const seen = new Set<string>();
  const out: SeriesGroup[] = [];
  for (const c of list) {
    const key = c.series ? `s:${c.series}` : `c:${c.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sessions = c.series ? all.filter((x) => x.series === c.series) : [c];
    out.push({ key, nearest: nearestOf(sessions), sessions });
  }
  return out;
}

/**
 * 「全部課程 > 系列」小卡的手動排序（超級管理員在「課程排序與條件」設定）：
 * 有列在 order 裡的小卡依設定的順序排前面；沒列到的（例如新增的系列）維持原本順序、接在後面。
 */
export function orderGroups(groups: SeriesGroup[], order: string[]): SeriesGroup[] {
  if (!order.length) return groups;
  const pos = new Map(order.map((k, i) => [k, i]));
  const listed = groups.filter((g) => pos.has(g.key)).sort((a, b) => pos.get(a.key)! - pos.get(b.key)!);
  return [...listed, ...groups.filter((g) => !pos.has(g.key))];
}
