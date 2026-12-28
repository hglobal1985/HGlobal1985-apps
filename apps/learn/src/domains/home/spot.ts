/** 看過的影片現在在哪一頁：「我的」的學習紀錄和按讚的內容共用。 */
import type { Tile } from "../../shared.ts";
import type { Catalog, Course, CourseGate, Lesson } from "../catalog/index.ts";
import { lessonTile } from "../find/tiles.ts";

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
