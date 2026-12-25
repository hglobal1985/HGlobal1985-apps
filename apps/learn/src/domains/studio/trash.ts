/** 刪除一張卡：先進回收桶 30 天，隨時可以拿回來；有人報名過的不能刪，請改用封存。永久刪除才要打 ok。 */
import { type DeleteImpact, type TrashRow, addDays, iso, twDay } from "../../shared.ts";
import { audit, auditBy } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, row, rows, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { dropFiles } from "../media/store.ts";
import { commit } from "./bulk.ts";
import { loadCourse } from "./load.ts";
import { canOf, deskOf } from "./rules.ts";
import { keysOf } from "./save.ts";
import { openCourse } from "./view.ts";

const DAYS = 30;
/** 丟進回收桶、拿回來。網址和分享編號都留著，拿回來就跟原本一樣。 */
export async function trash(c: Ctx, ids: readonly string[], on: boolean, extra: Stmt[] = []): Promise<void> {
  await commit(c, [
    st(c.db, "UPDATE courses SET trashed_at = ? WHERE id IN (SELECT value FROM json_each(?))", on ? c.now : null, JSON.stringify(ids)),
    ...ids.map((id) => audit(c, on ? "course.trash" : "course.untrash", "course", id)),
    ...extra,
    bump(c.db, "catalog"),
  ]);
}
/** 只有這張卡在用的播放編號（同一支影片在別張卡還有的，留言不會消失）。 */
const ONLY_HERE = "SELECT play_id FROM lessons WHERE course_id = ?1 EXCEPT SELECT play_id FROM lessons WHERE course_id <> ?1";
export async function impactOf(c: Ctx, id: string): Promise<DeleteImpact> {
  const { d, cur } = await openCourse(c, id);
  const [people, comments] = await many<[{ state: string; n: number }, { n: number }]>(
    c.db,
    st(c.db, "SELECT state, COUNT(*) n FROM enrollments WHERE course_id = ? GROUP BY state", id),
    st(c.db, `SELECT COUNT(*) n FROM comments WHERE (kind = 'course' AND target_id = ?1) OR (kind = 'play' AND target_id IN (${ONLY_HERE}))`, id),
  );
  const n = (s: string) => people.find((r) => r.state === s)?.n ?? 0;
  const used = [...d.cat.blocks.values()].filter((b) => b.link?.course.id === id && b.course.id !== id);
  return { ok: n("ok"), pending: n("pending"), comments: comments[0]?.n ?? 0, lessons: Object.keys(cur.doc.lessons).length, usedBy: [...new Map(used.map((b) => [b.course.id, { title: b.course.title, path: b.course.path }])).values()] };
}
export async function removeCourse(c: Ctx, id: string): Promise<{ undo: UndoInfo }> {
  const { d } = await openCourse(c, id);
  if (!canOf(d, id).remove) return fail(403, "forbidden", "你沒有刪除這張卡的權限");
  const n = (await row<{ n: number }>(c.db, "SELECT COUNT(*) n FROM enrollments WHERE course_id = ?", id))?.n ?? 0;
  if (n) return fail(409, "has_enrolled", `這張卡已經有 ${n} 個人報名，不能刪除，請改用「封存」（名單和紀錄都會留著）`);
  const back = undoable(c, "studio.trash", "已刪除", { ids: [id] });
  await trash(c, [id], true, [back.stmt]);
  return { undo: back.undo };
}

type Gone = { id: string; title: string; trashed_at: string; n: number; by_id: string; unit: string | null };
const GONE = "SELECT c.id, c.title, c.trashed_at, c.by_id, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) n, (SELECT unit_id FROM course_hosts h WHERE h.course_id = c.id ORDER BY pos LIMIT 1) unit FROM courses c WHERE c.trashed_at IS NOT NULL";
async function inReach(c: Ctx, list: Gone[]): Promise<Gone[]> {
  const { reach } = await deskOf(c);
  const unit = reach.unit ?? reach.editor?.unit;
  return list.filter((r) => reach.all || (!!unit && r.unit === unit && (!!reach.unit || r.by_id === c.me.id || !!reach.editor?.deleteOthers)));
}
export async function trashList(c: Ctx): Promise<{ items: TrashRow[] }> {
  const all = (await c.reach()).all;
  const list = await inReach(c, await rows<Gone>(c.db, `${GONE} ORDER BY c.trashed_at DESC LIMIT 200`));
  return { items: list.map((r) => ({ id: r.id, title: r.title, at: r.trashed_at, until: addDays(twDay(Date.parse(r.trashed_at)), DAYS), lessons: r.n, canDelete: all })) };
}
const mine = async (c: Ctx, id: string): Promise<Gone> => (await inReach(c, await rows<Gone>(c.db, `${GONE} AND c.id = ?`, id)))[0] ?? notFound("這張卡");
export async function putBack(c: Ctx, id: string): Promise<{ ok: true }> {
  await mine(c, id);
  await trash(c, [id], false);
  return { ok: true };
}
/** 永久刪除（救不回來，畫面上要打 ok）。 */
export async function eraseCourse(c: Ctx, id: string): Promise<{ ok: true }> {
  if (!(await c.reach()).all) return fail(403, "forbidden", "永久刪除只有總部可以做");
  await mine(c, id);
  await erase(c, id, (title) => audit(c, "course.erase", "course", id, title));
  return { ok: true };
}
async function erase(b: Base, id: string, log: (title: string) => Stmt): Promise<void> {
  const cur = await loadCourse(b, id);
  if (!cur?.trashed) return;
  const plays = JSON.stringify((await rows<{ play_id: string }>(b.db, ONLY_HERE, id)).map((r) => r.play_id));
  const gone = (table: string) => st(b.db, `DELETE FROM ${table} WHERE (kind = 'play' AND target_id IN (SELECT value FROM json_each(?1))) OR (kind = 'course' AND target_id = ?2)`, plays, id);
  await b.db.batch([gone("comments"), gone("likes"), gone("counts"), st(b.db, "DELETE FROM follows WHERE kind = 'course' AND target_id = ?", id), st(b.db, "DELETE FROM courses WHERE id = ?", id), log(cur.doc.course.title), bump(b.db, "catalog")]);
  await dropFiles(b, keysOf(cur.doc), "deleted");
}
/** 每天：在回收桶放滿 30 天的真的刪掉（這段時間又有人報名的留著）。 */
export async function sweepTrash(j: Job): Promise<JobOut> {
  let n = 0;
  while (j.left() > 60_000) {
    const r = await row<{ id: string }>(j.db, "SELECT id FROM courses WHERE trashed_at < ? AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = courses.id) ORDER BY trashed_at LIMIT 1", iso(j.ms - DAYS * 86_400_000));
    if (!r) break;
    await erase(j, r.id, (title) => auditBy(j, "", "course.erase", "course", r.id, title));
    n++;
  }
  return { note: `永久刪除 ${n} 張` };
}
