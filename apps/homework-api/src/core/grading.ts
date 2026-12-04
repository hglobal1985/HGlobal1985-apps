/** 繳作業 API 共用核心：批改：待批清單、評分、退回（2026-12-04 從 core.ts 拆出）。 */
import { pointsFor, type QueueEntry } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { access, needActive, needTeacher } from "./access.ts";
import { canSeeSubmission } from "./activity.ts";
import { type Ctx, type Row, fail, now, num, rid, str } from "./base.ts";
import { notify } from "./notify.ts";
import { itemCard, submissionView } from "./views.ts";

// ───────────── 批改 ─────────────
export async function queue(c: Ctx, activityId: string): Promise<QueueEntry[]> {
  const a = await access(c, activityId);
  needActive(a);
  const db = c.env.DB;
  let rows: Row[];
  if (a.teacher) {
    rows = (await db.prepare("SELECT s.* FROM submissions s JOIN members m ON m.activity_id = s.activity_id AND m.member_id = s.member_id AND m.role = 'student' WHERE s.activity_id = ? AND s.status IN ('submitted','leader_ok') ORDER BY s.submitted_at").bind(activityId).all<Row>()).results;
  } else if ((a.m?.isLeader || a.m?.isVice) && a.m.groupId) {
    rows = (
      await db
        .prepare("SELECT s.* FROM submissions s JOIN members m ON m.activity_id = s.activity_id AND m.member_id = s.member_id WHERE s.activity_id = ? AND m.group_id = ? AND s.member_id != ? AND s.status = 'submitted' ORDER BY s.submitted_at")
        .bind(activityId, a.m.groupId, c.sub)
        .all<Row>()
    ).results;
  } else return [];
  const items = new Map((await db.prepare("SELECT * FROM items WHERE activity_id = ?").bind(activityId).all<Row>()).results.map((r) => [String(r.id), r]));
  const lessons = new Map((await db.prepare("SELECT id, title FROM lessons WHERE activity_id = ?").bind(activityId).all<Row>()).results.map((r) => [String(r.id), String(r.title)]));
  const groupOf = new Map((await db.prepare("SELECT m.member_id, g.name FROM members m LEFT JOIN groups g ON g.id = m.group_id WHERE m.activity_id = ?").bind(activityId).all<Row>()).results.map((r) => [String(r.member_id), (r.name as string) ?? null]));
  const out: QueueEntry[] = [];
  for (const s of rows) {
    const it = items.get(String(s.item_id));
    if (!it) continue;
    out.push({ submission: await submissionView(c, s, { hideScores: false, withComments: true }), item: itemCard(it), lessonTitle: lessons.get(String(it.lesson_id)) ?? "", groupName: groupOf.get(String(s.member_id)) ?? null });
  }
  return out;
}

/** 花園日誌：記下一份繳交的重要動作（只增不改）。 */
export async function logEvent(db: D1Database, s: Row, event: string, note = "", points: number | null = null): Promise<void> {
  await db.prepare("INSERT INTO submission_log (id, submission_id, activity_id, member_id, event, note, points) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(rid(), s.id, s.activity_id, s.member_id, event, note.slice(0, 300), points).run();
}

export async function grade(c: Ctx, submissionId: string, body: Row): Promise<void> {
  const db = c.env.DB;
  const s = await db.prepare("SELECT * FROM submissions WHERE id = ?").bind(submissionId).first<Row>();
  if (!s) fail(404, "找不到這份作業");
  const a = await access(c, String(s!.activity_id));
  needTeacher(a);
  const item = (await db.prepare("SELECT * FROM items WHERE id = ?").bind(s!.item_id).first<Row>())!;
  const card = itemCard(item);
  if (s!.status === "draft") fail(400, "學員還沒送出");
  const g = { approved: num(body.approved), score: num(body.score), stars: num(body.stars) };
  if (card.mode === "count" && (g.approved == null || g.approved < 0 || g.approved > 1000)) fail(400, `請填核定的${card.unit}數`);
  if ((card.mode === "score" || card.mode === "onsite") && (g.score == null || g.score < 0 || g.score > (card.fullScore ?? 100))) fail(400, `分數要在 0～${card.fullScore ?? 100}`);
  if (card.mode === "stars" && (g.stars == null || g.stars < 1 || g.stars > 5)) fail(400, "請給 1～5 顆星");
  const points = pointsFor(card, g);
  await db
    .prepare("UPDATE submissions SET status = 'graded', approved = ?, score = ?, stars = ?, points = ?, comment = ?, graded_by = ?, graded_at = ?, updated_at = ? WHERE id = ?")
    .bind(card.mode === "count" ? Math.round(g.approved!) : null, g.score, g.stars, points, str(body.comment, 1000), c.sub, now(), now(), submissionId)
    .run();
  await logEvent(db, s!, "grade", str(body.comment, 300), points);
  await notify(db, [String(s!.member_id)], "班主任已評分", `「${card.name}」得 ${points} 分。`, `/item/${card.id}`);
}

export async function returnSubmission(c: Ctx, submissionId: string, body: Row): Promise<void> {
  const db = c.env.DB;
  const s = await db.prepare("SELECT * FROM submissions WHERE id = ?").bind(submissionId).first<Row>();
  if (!s) fail(404, "找不到這份作業");
  const see = await canSeeSubmission(c, s!);
  if (!see.a.teacher && !see.leaderOfIt) fail(403, "只有班主任或組長可以退回");
  if (!see.a.teacher && s!.status !== "submitted") fail(400, "這份作業已不在等你確認");
  if (!["submitted", "leader_ok", "graded"].includes(String(s!.status))) fail(400, "這份作業還沒送出");
  const comment = str(body.comment, 1000);
  if (!comment) fail(400, "退回時請寫原因，讓學員知道要改哪裡");
  const item = (await db.prepare("SELECT name, id FROM items WHERE id = ?").bind(s!.item_id).first<Row>())!;
  if (see.a.teacher)
    await db.prepare("UPDATE submissions SET status = 'returned', comment = ?, points = NULL, graded_by = ?, graded_at = NULL, updated_at = ? WHERE id = ?").bind(comment, c.sub, now(), submissionId).run();
  else await db.prepare("UPDATE submissions SET status = 'returned', leader_note = ?, updated_at = ? WHERE id = ?").bind(comment, now(), submissionId).run();
  await logEvent(db, s!, "return", comment);
  await notify(db, [String(s!.member_id)], "作業被退回重交", `「${item.name}」：${comment}`, `/item/${item.id}`);
}
