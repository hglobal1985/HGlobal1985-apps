/** 看過的影片現在在哪一頁：首頁的「接著看」、「我的」的學習紀錄和按讚的內容共用。 */
import type { HomeResume, Tile } from "../../shared.ts";
import type { Catalog, Course, CourseGate, Lesson } from "../catalog/index.ts";
import { lessonTile } from "../find/tiles.ts";
import type { OpenRow } from "./data.ts";

/** 先找他看的那門課，沒有再找別門。從網址打開過的課也算；下架或現在看不到的回 null。 */
export function spotOf(cat: Catalog, g: CourseGate, play: string, course = ""): { l: Lesson; on: Course; tile: Tile } | null {
  const from = cat.courses.get(course);
  const here = (l: Lesson): boolean => !!from?.nos.has(l.id);
  const list = cat.plays.get(play) ?? [];
  for (const l of [...list.filter(here), ...list.filter((x) => !here(x))]) {
    const on = here(l) ? from! : l.course;
    const gate = g.lesson(l, true);
    // 只給網址的課：打得開、但不列在清單上（see 是 false）；他自己看過的還是要找得到。
    if (on.status === "published" && (gate.see || gate.open)) return { l, on, tile: { ...lessonTile(g, l, on), gate } };
  }
  return null;
}
/** 沒看完、現在還打得開的那幾支。 */
export function resumeOf(cat: Catalog, g: CourseGate, open: readonly OpenRow[]): HomeResume[] {
  const out: HomeResume[] = [];
  for (const w of open) {
    const at = spotOf(cat, g, w.play_id, w.course_id);
    if (at?.l.media && at.tile.gate?.open) out.push({ tile: at.tile, pos: w.pos_sec ?? 0, pct: w.pct });
    if (out.length >= 10) break;
  }
  return out;
}
