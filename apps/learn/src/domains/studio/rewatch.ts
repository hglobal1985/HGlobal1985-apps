/**
 * 改了起訖（切頭尾、手動改開始和結束），看到哪裡、看過哪幾格跟著搬：
 * 「上次停在哪裡」記的是這一段裡的第幾秒，開頭切掉二十分鐘，不搬的話每個人都會接錯地方。
 * 看完了沒、算過的學習時數都不變。只有同一支影片、同一個播放編號才搬；換了影片、併到別的編號的不動。
 */
import { countCells, shareCells } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows, run } from "../../kernel/db.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";

type Row = { m: string; cells: string; pos: number | null };
/** 一次最多搬幾個人：再多的排到下一批，寫入一批一百人。 */
const MOST = 5000;
const BATCH = 100;

export async function moveWatch(b: Base, was: Catalog, now: Catalog, courses: readonly string[]): Promise<void> {
  for (const id of courses) {
    const course = now.courses.get(id);
    for (const l of course ? new Set([...course.items, ...course.full]) : []) {
      const old = was.lessons.get(l.id);
      if (old && old.course.id === id && old.media?.id === l.media?.id && old.play === l.play && (old.start !== l.start || old.end !== l.end)) await moveOne(b, was, old, l);
    }
  }
}
async function moveOne(b: Base, was: Catalog, old: Lesson, l: Lesson): Promise<void> {
  const [a, z] = [spanOf(old), spanOf(l)];
  if (!a || !z) return; // 還不知道影片多長：格子對不起來，先不動
  // 連結區塊也會把這一筆放進別的課：從哪一門看的，紀錄就寫哪一門。
  const from = [...was.courses.values()].filter((c) => c.items.includes(old) || c.full.includes(old)).map((c) => c.id);
  const list = await rows<Row>(b.watch, "SELECT member_id AS m, cells, pos_sec AS pos FROM watch WHERE course_id IN (SELECT value FROM json_each(?)) AND play_id = ? LIMIT ?", JSON.stringify(from), l.play, MOST);
  const next = list.map((r) => {
    const cells = shareCells({ ...a, cells: r.cells }, z);
    return { ...r, to: cells, pct: countCells(cells), at: r.pos === null ? null : Math.round(Math.min(z.long, Math.max(0, r.pos + a.start - z.start)) * 10) / 10 };
  });
  for (let i = 0; i < next.length; i += BATCH)
    // 剛好正在看的人又回報了新的：和讀到的不一樣就不蓋。
    await run(
      b.watch,
      `UPDATE watch SET cells = json_extract(j.value, '$.to'), pct = json_extract(j.value, '$.pct'), pos_sec = json_extract(j.value, '$.at') FROM json_each(?1) j
       WHERE watch.member_id = json_extract(j.value, '$.m') AND watch.play_id = ?2 AND watch.cells = json_extract(j.value, '$.cells') AND watch.pos_sec IS json_extract(j.value, '$.pos')`,
      JSON.stringify(next.slice(i, i + BATCH)), l.play,
    );
}
function spanOf(l: Lesson): { start: number; long: number } | null {
  const start = l.start ?? 0;
  const long = (l.end ?? l.media?.seconds ?? 0) - start;
  return long > 0 ? { start, long } : null;
}
