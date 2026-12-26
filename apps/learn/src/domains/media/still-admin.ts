/** 後台「影片封面」：每支影片的封面抓好了沒、抓不到的有哪些、再試一次；縮圖這個月做了幾張。 */
import type { CoverRulesBoard } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { type Routes, get, post } from "../../kernel/router.ts";
import { MAX_TRIES } from "./stills.ts";

const STUCK = "still_tries > 0 AND still_tries >= ? AND still_due IS NULL";
async function board(c: Ctx): Promise<CoverRulesBoard> {
  const month = c.now.slice(0, 7);
  const [cat, set, due, stuck, used] = await Promise.all([
    c.catalog(), c.settings("thumbs"),
    rows<{ id: string }>(c.db, "SELECT id FROM lessons WHERE still_due IS NOT NULL"),
    rows<{ id: string }>(c.db, `SELECT id FROM lessons WHERE ${STUCK} LIMIT 500`, MAX_TRIES),
    rows<{ kind: string; n: number }>(c.db, "SELECT kind, n FROM thumb_use WHERE month = ?", month),
  ]);
  const waiting = new Set(due.map((x) => x.id));
  const sum = { all: 0, own: 0, ok: 0, wait: 0 };
  for (const x of cat.list) {
    if (x.status === "archived") continue;
    for (const l of [...x.lessons, ...x.full]) {
      if (l.media?.type !== "youtube" && l.media?.type !== "mux") continue;
      sum.all++;
      if (l.cover) sum.own++;
      else if (waiting.has(l.id)) sum.wait++;
      else if (l.still) sum.ok++;
    }
  }
  const items = stuck.flatMap(({ id }) => {
    const l = cat.lessons.get(id);
    const x = l && !l.cover && l.course;
    return x ? [{ id, title: l.title, sub: x.title, course: x.id, type: l.media?.type === "mux" ? "Mux" : "YouTube", has: !!l.still }] : [];
  });
  const n = (kind: string) => used.find((x) => x.kind === kind)?.n ?? 0;
  return { sum, items, thumbs: { used: n("cover") + n("album"), monthly: set.monthly } };
}
/** 抓不到的再試一次；不給 id＝全部。一輪最多抓 20 張，其他的接著排。 */
async function again(c: Ctx): Promise<{ n: number }> {
  const { id } = await c.body<{ id?: string }>();
  if (id !== undefined && typeof id !== "string") return fail(400, "bad_input", "請重新整理後再按一次");
  const [n] = await write(c.db, [
    st(c.db, `UPDATE lessons SET still_due = ?, still_tries = 0 WHERE ${STUCK}${id ? " AND id = ?" : ""}`, c.now, MAX_TRIES, ...(id ? [id] : [])),
    audit(c, "lesson.still", "lesson", id ?? "", id ? "再抓一次封面畫面" : "抓不到畫面的全部再試一次"),
  ]);
  if (id && n) await enqueue(c, { kind: "media.still", key: `still:${id}`, payload: { id } });
  return { n: n ?? 0 };
}
export const stillRoutes: Routes = [get("/admin/cover-rules", "page:cover-rules", board), post("/admin/cover-rules/again", "page:cover-rules", again)];
