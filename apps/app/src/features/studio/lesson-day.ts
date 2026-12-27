/**
 * 課程沒有選日期、影片有日期時，畫面自動帶出影片的日期（杜杜龍 2026-12-27）。
 * 影片都是同一天的，發布時就存成課程的日期（publish.ts）；好幾天的只顯示最早那一天，要不要設由編輯的人自己選。
 * 課程有沒有日期，和要不要報名沒有關係。
 */
import type { StudioDoc } from "@shared/studio.ts";

/** 回「2026-10-13」（只有一天）、「2026-10-13+」（好幾天，最早的那一天）、空白（課程自己有日期，或影片都沒有日期）。 */
export function lessonDay(d: Pick<StudioDoc, "course" | "lessons">): string {
  if (d.course.starts || d.course.kind === "list") return "";
  const days = [...new Set(Object.values(d.lessons).flatMap((l) => (l.on ? [l.on.slice(0, 10)] : [])))].sort();
  return days.length > 1 ? `${days[0]}+` : (days[0] ?? "");
}
/** 「2026/10/13」「2026/10/13 起」。 */
export const lessonDayText = (day: string): string => `${day.slice(0, 10).replaceAll("-", "/")}${day.endsWith("+") ? " 起" : ""}`;
