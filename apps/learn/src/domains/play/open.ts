/** 打開課程、播一筆教材的次數；從「學習中」拿掉。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { run, st, write } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { seen } from "../stats/track.ts";

const plusOne = (c: Ctx, list: readonly (readonly [kind: string, id: string])[]) =>
  write(c.db, [
    st(
      c.db,
      `INSERT INTO counts (kind, target_id, views) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), 1 FROM json_each(?) WHERE true
       ON CONFLICT(kind, target_id) DO UPDATE SET views = views + 1`,
      JSON.stringify(list),
    ),
  ]);

/** 打開一次課程頁：課程、它的系列、主辦的中心，點閱都加一（不分是不是同一個人，重新整理也算）。 */
export async function openCourse(c: Ctx): Promise<{ ok: true }> {
  const x = (await c.catalog()).courses.get(c.params["id"]!) ?? notFound("這門課");
  if (x.status === "published") {
    c.after(plusOne(c, [["course", x.id], ...(x.series ? [["series", x.series.id] as const] : []), ...x.hosts.flatMap((h) => (h.unit ? [["center", h.unit] as const] : []))]), "點閱加一");
  }
  if (c.viewer) {
    c.after(
      run(c.watch, "INSERT INTO course_state (member_id, course_id, opened_at) VALUES (?1, ?2, ?3) ON CONFLICT(member_id, course_id) DO UPDATE SET opened_at = excluded.opened_at", c.viewer.id, x.id, c.now),
      "記下打開過",
    );
  }
  return { ok: true };
}
/** 播滿三秒算看一次（訪客也算）。前台每次進到那一筆只送一次。 */
export async function played(c: Ctx): Promise<{ ok: true }> {
  const l = (await c.catalog()).lessons.get(c.params["id"]!) ?? notFound("這一筆教材");
  c.after(Promise.all([plusOne(c, [["play", l.play]]), seen(c, "lesson", l.id)]), "觀看加一");
  return { ok: true };
}
/** 從「學習中」拿掉；之後又看了這門課會再出現。on＝false 是復原。 */
export async function hideCourse(c: Ctx): Promise<{ ok: true }> {
  const { on } = await c.body<{ on?: boolean }>();
  await run(c.watch, "INSERT INTO course_state (member_id, course_id, hidden) VALUES (?, ?, ?) ON CONFLICT(member_id, course_id) DO UPDATE SET hidden = excluded.hidden", c.me.id, c.params["id"]!, on === false ? 0 : 1);
  return { ok: true };
}
