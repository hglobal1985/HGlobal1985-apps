/** 課程算在哪裡：系列，或「教育中心・○○中心」。判斷寫在 packages/shared/src/where.ts，這裡只是拿目錄裡的課程去問。 */
import { centerBelong, centersIn, UNSORTED } from "../../shared.ts";
import type { Course, Series } from "./types.ts";

/** 真的選了系列才算；「未分類」那一格當成沒有。 */
export const seriesOf = (x: Pick<Course, "series">): Series | null => (x.series && x.series.name !== UNSORTED ? x.series : null);
/** 寫在畫面上的：系列名稱 → 教育中心・○○中心 → 空白。 */
export const belongOf = (x: Pick<Course, "series" | "hosts">): string => ((s) => (s ? s.title || s.name : centerBelong(x.hosts)))(seriesOf(x));
/** 還沒歸到系列、也不是中心辦的：等杜杜龍歸類的就是這些。（完全沒有系列欄位的不算：那種在找課裡是自己一張卡，看得到。） */
export const isLost = (x: Pick<Course, "series" | "hosts">): boolean => x.series?.name === UNSORTED && !centersIn(x.hosts).length;
/** 統計照系列分組時算哪一組；沒有系列的分成「教育中心」和「還沒歸到系列」兩組。 */
export function groupOf(x: Pick<Course, "series" | "hosts"> | undefined): { key: string; name: string; series: Series | null } {
  const s = x ? seriesOf(x) : null;
  if (s) return { key: s.id, name: s.title || s.name, series: s };
  return x && centersIn(x.hosts).length ? { key: ":centers", name: "教育中心（沒有選系列的）", series: null } : { key: "", name: "沒有系列", series: null };
}
