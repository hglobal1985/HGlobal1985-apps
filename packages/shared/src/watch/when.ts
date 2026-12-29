/** 課程的時間和地點要怎麼寫：第二排的「2026年10月12日 19:00～21:00」、地點、辦過了沒。 */
import type { CourseCard } from "../content.ts";
import { dayText, realDay, twDay, twStamp, weekWord } from "../time.ts";

/** 「2026-10-12」或「2026-10-12T11:00:00Z」→ 台灣的日期和幾點（只有日期就沒有幾點）。 */
function parts(v: string): { day: string; hour: string } {
  if (realDay(v)) return { day: v, hour: "" };
  const s = twStamp(v);
  return { day: s.slice(0, 10), hour: s.slice(11) };
}
/** 日期和時間；兩天以上寫頭尾，同一年的結束日不寫年份（杜杜龍 2026-12-29）。week＝加上星期幾（活動資訊用）。 */
export function dayLine(x: Pick<CourseCard, "starts" | "ends">, week = false): string {
  if (!x.starts) return "";
  const a = parts(x.starts);
  const b = x.ends ? parts(x.ends) : null;
  const say = (day: string, year = true) => `${year ? dayText(day) : dayText(day).replace(/^\d+年/, "")}${week ? `（${weekWord(day)}）` : ""}`;
  const to = !b ? "" : b.day !== a.day ? `～${say(b.day, b.day.slice(0, 4) !== a.day.slice(0, 4))}${b.hour ? ` ${b.hour}` : ""}` : b.hour && b.hour !== a.hour ? `～${b.hour}` : "";
  return `${say(a.day)}${a.hour ? ` ${a.hour}` : ""}${to}`;
}
export const placeLine = (x: Pick<CourseCard, "location" | "online">): string => (x.online ? "線上" : x.location);
/** 還沒開始：只有日期的看台灣的今天，有幾點的看時間。 */
export const isAhead = ({ starts }: Pick<CourseCard, "starts">, now: number = Date.now()): boolean => !!starts && (realDay(starts) ? starts > twDay(now) : Date.parse(starts) > now);
/** 已經辦過了。 */
export const isOver = (x: Pick<CourseCard, "starts" | "ends">): boolean => {
  const v = x.ends ?? x.starts;
  return !!v && parts(v).day < twDay();
};
