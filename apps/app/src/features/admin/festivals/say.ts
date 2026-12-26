/** 節日的日子怎麼說給人聽、換一種重複方式時先放什麼。 */
import type { How, When } from "@shared/festival-set.ts";
import { twDay } from "@shared/time.ts";

export const HOWS: { key: How; label: string }[] = [
  { key: "solar", label: "國曆每年" },
  { key: "lunar", label: "農曆每年" },
  { key: "nth", label: "第幾個星期幾" },
  { key: "once", label: "只有一次" },
];
export const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
export const NTH = ["", "第一個", "第二個", "第三個", "第四個", "最後一個"];
const LUNAR_DAY = ["初", "十", "廿"];
const NUM = ["十", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
export const lunarMonth = (m: number): string => (m === 1 ? "正月" : m === 11 ? "十一月" : m === 12 ? "十二月" : `${m === 10 ? "十" : NUM[m]}月`);
export const lunarDayName = (d: number): string => (d === 10 ? "初十" : d === 20 ? "二十" : d === 30 ? "三十" : `${LUNAR_DAY[Math.floor(d / 10)]}${NUM[d % 10]}`);
/** 12-01 → 12 月 1 日。 */
export const mdText = (md: string): string => `${Number(md.slice(-5, -3))} 月 ${Number(md.slice(-2))} 日`;
export const spanText = ([from, to]: readonly [string, string]): string => {
  const year = twDay().slice(0, 4);
  const say = (d: string, y: string) => `${d.slice(0, 4) === y ? "" : `${d.slice(0, 4)} 年 `}${mdText(d)}`;
  return from === to ? say(from, year) : `${say(from, year)}～${say(to, from.slice(0, 4))}`;
};
const around = (w: { before: number; after: number }): string => `${w.before ? `，前 ${w.before} 天` : ""}${w.after ? `${w.before ? "、" : "，"}後 ${w.after} 天` : ""}`;
export function repeatText(w: When): string {
  if (w.how === "solar") return `每年 ${mdText(w.from)}～${mdText(w.to)}`;
  if (w.how === "lunar") return `每年農曆${lunarMonth(w.month)}${lunarDayName(w.day)}${around(w)}`;
  if (w.how === "nth") return `每年 ${w.month} 月${NTH[w.nth]}星期${WEEK[w.week]}${around(w)}`;
  return "只有一次";
}
export function startWhen(how: How): When {
  const today = twDay();
  if (how === "solar") return { how, from: today.slice(5), to: today.slice(5) };
  if (how === "lunar") return { how, month: 1, day: 1, before: 7, after: 7 };
  if (how === "nth") return { how, month: 5, nth: 2, week: 0, before: 6, after: 0 };
  return { how, from: today, to: today };
}
