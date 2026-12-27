/** GET /studio/urls：編輯時網址打一個字就看得到完整網址要用的資料。算法和發布時同一支（planUrls），看到的就是發布後的。 */
import { type UrlInfo, blankDoc, readNewSeries, slugWhy } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { slugKey } from "../catalog/load.ts";
import { deskOf } from "./rules.ts";
import { autoName, planUrls, taken } from "./urls.ts";

export async function urlInfo(c: Ctx): Promise<UrlInfo> {
  const d = await deskOf(c);
  const { cat } = d;
  const id = c.q("id") ?? "";
  const course = cat.courses.get(id) ?? null;
  if (course ? !d.reach.course(course).edit : !d.reach.create) return fail(403, "forbidden", "你沒有編輯這張卡的權限");
  const [series, unit, starts, title] = [c.q("series") ?? "", c.q("unit") || null, c.q("starts") || null, (c.q("title") ?? "").slice(0, 200)];
  const born = readNewSeries(series);
  const now = (scope: string | null | undefined): string | null => (scope && course ? ([...cat.courseSlugs].find(([k, v]) => k.startsWith(`${scope}/`) && v.course === course && !v.moved)?.[0].slice(scope.length + 1) ?? null) : null);
  const doc = blankDoc({ series, hosts: unit ? [{ unit, name: "" }] : [], starts, title });
  const plan = planUrls(c, cat, id, { course, urlName: now(course?.hosts[0]?.unit), matUrl: now(course?.series?.id) }, doc);
  const host = unit && cat.slugOf.get(`center:${unit}`);
  const slug = born ? born.slug : (cat.series.get(series)?.slug ?? "");
  const why = born ? slugWhy(born.slug) || (born.slug && cat.slugs.has(slugKey(born.slug)) ? "已經有人用了，請換一個" : "") : "";
  return {
    center: host && plan.urlName ? { name: d.units.find((u) => u.id === unit)?.name ?? "", path: `/${host}/${plan.urlName}` } : null,
    series: slug && !why ? (born ? { slug, auto: autoName("number", new Set(), starts, title), used: [] } : { slug, auto: plan.matUrl!, used: [...taken(cat, series, id)] }) : null,
    plain: `/course/${course ? course.no : ((await row<{ n: number | null }>(c.db, "SELECT MAX(no) n FROM courses"))?.n ?? 0) + 1}`,
    fresh: !course,
    asked: series,
    slugWhy: why,
    nos: Object.fromEntries(course?.nos ?? []),
    last: Math.max(0, ...(course?.byNo.keys() ?? [])),
  };
}
