/** 一個人上台分享過、現在看得到的教材：個人頁的「他的分享」、「我的上台」都用這一份。最近的在前面。 */
import type { CourseGate, Lesson, Person } from "../catalog/index.ts";

export function saidBy(g: CourseGate, who: readonly Person[]): Lesson[] {
  const day = (l: Lesson): string => l.on ?? l.course.starts ?? l.course.createdAt.slice(0, 10);
  return [...new Set(who.flatMap((p) => p.lessons))].filter((l) => l.course.status === "published" && g.lesson(l, true).see).sort((a, b) => day(b).localeCompare(day(a)));
}
