/** 卡片上寫什麼字：日期、倒數、幾支、多久、為什麼還不能看。純計算，測試看 tests/content.test.ts。 */
import type { CourseCard, LessonRow, Who } from "../../../shared/src/content.ts";
import type { GateResult } from "../../../shared/src/gate.ts";
import { RIBBONS, type Ribbons } from "../../../shared/src/settings/ribbons.ts";
import { clock, dayDiff } from "../../../shared/src/time.ts";

/** 右上角的日期標：還沒到＝倒數，正在進行，過了＝已結束；哪幾種要標、寫什麼字由後台決定（tags）。 */
export function whenTag(starts: string | null, ends: string | null, today: string, tags: Ribbons = RIBBONS): { label: string; over: boolean } | null {
  if (!starts && !ends) return null;
  const n = starts ? dayDiff(today, starts) : -1;
  const over = n < 0 && (ends ?? starts)! < today;
  const tag = n >= 0 ? tags.soon : over ? tags.over : tags.now;
  if (!tag.on) return null;
  return { label: n === 0 ? "今天" : n === 1 ? "明天" : tag.text.replace("{n}", String(n)), over };
}
const md = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const WEEK = "日一二三四五六";
const weekday = (d: string): string => WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]!;
/** 1/10（六）；不是今年的加年份；兩天以上寫頭尾。 */
export function dayRange(starts: string | null, ends: string | null, today: string): string {
  if (!starts) return "";
  const year = starts.slice(0, 4) === today.slice(0, 4) ? "" : `${starts.slice(0, 4)}/`;
  return ends && ends !== starts ? `${year}${md(starts)}–${md(ends)}` : `${year}${md(starts)}（${weekday(starts)}）`;
}
/** 90 分 → 1 小時 30 分。 */
export const minutesText = (m: number): string => (m < 60 ? `${m} 分鐘` : m % 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m / 60} 小時`);
/** 幾支、總共多久；都沒有就不寫。 */
export const amountText = (lessons: number, minutes: number): string => [lessons ? `${lessons} 個教材` : "", minutes ? minutesText(minutes) : ""].filter(Boolean).join("・");
/** 「林示範、會長範例」；超過三位寫「等 5 位」。 */
export function whoText(list: readonly Who[]): string {
  const names = [...new Set(list.map((p) => p.name))];
  return names.length > 3 ? `${names.slice(0, 2).join("、")}等 ${names.length} 位` : names.join("、");
}
/** 一定要說明的鎖（身分、獎銜、中心不符）。要登入、要報名的不蓋鎖：點進去就會說怎麼做。 */
export const lockText = (g: GateResult | null): string | null => (g && !g.open && ["audience", "partner", "center", "link", "rank"].includes(g.why ?? "") ? g.text : null);

/** 還差一步就能看的（登入、報名、等審核）：一列裡放得下的短句。 */
export const stepText = (g: GateResult | null): string | null => (g && !g.open && !lockText(g) ? ({ login: "登入後就能看", enroll: "報名後就能看", pending: "報名審核中" }[g.why as string] ?? g.text) : null);

/** 系列名稱：和課名重複的不寫，寫了只是多一行一樣的字；沒有系列、中心辦的寫「教育中心・○○中心」。 */
const seriesName = (x: CourseCard): string => (x.series ? (x.title.includes(x.series.name) ? "" : x.series.name) : (x.place?.name ?? ""));
/** 課程卡第二、三行。 */
export function courseLines(x: CourseCard, today: string): { sub: string; meta: string } {
  const people = x.who ? [x.who.name, x.who.rank].filter(Boolean).join(" ") : "";
  const place = x.online ? "線上" : x.location || x.hosts.map((h) => h.name).join("、");
  return x.starts ? { sub: [dayRange(x.starts, x.ends, today), place].filter(Boolean).join("・"), meta: people || seriesName(x) } : { sub: people || seriesName(x), meta: amountText(x.lessons, x.minutes) };
}
/** 教材一列第二、三行；where＝要不要寫在哪一門課（已經在那門課裡就不用）。 */
export function lessonLines(r: LessonRow, where = true): { sub: string; meta: string } {
  return { sub: whoText(r.people), meta: [where ? r.course.title : "", r.on ? r.on.replaceAll("-", "/") : ""].filter(Boolean).join("・") };
}
/** 封面右下角的時間；檔案寫種類。 */
export const lessonTime = (r: Pick<LessonRow, "seconds" | "media" | "files">): string => (r.seconds ? clock(r.seconds) : r.media ? "" : (r.files[0]?.type ?? "").replace(/^\./, "").slice(0, 5).toUpperCase());
