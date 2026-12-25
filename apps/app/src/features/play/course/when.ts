/** 課程的時間和地點寫成一行：「10/12（日）19:00～21:00・中正中心」。 */
import type { CourseCard } from "@shared/content.ts";
import { dayText, realDay, twDay, twStamp } from "@shared/time.ts";

/** 「2026-10-12」或「2026-10-12T11:00:00Z」→ 台灣的日期和幾點（只有日期就沒有幾點）。 */
function parts(v: string): { day: string; hour: string } {
  if (realDay(v)) return { day: v, hour: "" };
  const s = twStamp(v);
  return { day: s.slice(0, 10), hour: s.slice(11) };
}
export function whenLine(x: Pick<CourseCard, "starts" | "ends" | "location" | "online">): string {
  const place = x.online ? "線上" : x.location;
  if (!x.starts) return place;
  const a = parts(x.starts);
  const b = x.ends ? parts(x.ends) : null;
  const to = !b ? "" : b.day !== a.day ? `～${dayText(b.day)}${b.hour ? ` ${b.hour}` : ""}` : b.hour && b.hour !== a.hour ? `～${b.hour}` : "";
  return [`${dayText(a.day)}${a.hour ? ` ${a.hour}` : ""}${to}`, place].filter(Boolean).join("・");
}
/** 已經辦過了。 */
export const isOver = (x: Pick<CourseCard, "starts" | "ends">): boolean => {
  const v = x.ends ?? x.starts;
  return !!v && parts(v).day < twDay();
};
