/** 繳作業 API 共用核心：人員與分組（2026-12-04 從 core.ts 拆出）。 */
import { type GroupView, type PeopleView, type Person, type Role } from "../contract.ts";
import { access, needActive, needManager, needTeacher } from "./access.ts";
import { type Ctx, type Row, busy, fail, str, superAdmin } from "./base.ts";
import { notify } from "./notify.ts";
import { nameOr, names } from "./views.ts";

// ───────────── 人員與分組 ─────────────
export async function people(c: Ctx, activityId: string): Promise<PeopleView> {
  const a = await access(c, activityId);
  needActive(a);
  const db = c.env.DB;
  const leaderGroup = !a.teacher && (a.m?.isLeader || a.m?.isVice) ? a.m.groupId : null;
  const groups = (await db.prepare("SELECT * FROM groups WHERE activity_id = ? ORDER BY position, created_at").bind(activityId).all<Row>()).results;
  const ms = (await db.prepare("SELECT * FROM members WHERE activity_id = ? AND status != 'removed' ORDER BY joined_at").bind(activityId).all<Row>()).results;
  const nm = await names(db, ms.map((m) => String(m.member_id)));
  const totals = new Map<string, number>();
  if (a.teacher || leaderGroup) {
    const t = (
      await db
        .prepare("SELECT s.member_id, SUM(s.points) AS t FROM submissions s JOIN items i ON i.id = s.item_id WHERE s.activity_id = ? AND s.status = 'graded' AND i.in_total = 1 GROUP BY s.member_id")
        .bind(activityId)
        .all<Row>()
    ).results;
    for (const r of t) totals.set(String(r.member_id), Math.round(Number(r.t) * 10) / 10);
  }
  const person = (m: Row): Person => ({
    memberId: String(m.member_id),
    name: nameOr(nm, String(m.member_id)),
    avatarUrl: nm.get(String(m.member_id))?.avatarUrl ?? null,
    role: m.role as Role,
    groupId: (m.group_id as string) ?? null,
    isLeader: !!m.is_leader,
    isVice: !!m.is_vice,
    total: m.role === "student" && (a.teacher || (leaderGroup && m.group_id === leaderGroup)) ? (totals.get(String(m.member_id)) ?? 0) : null,
  });
  const students = ms.filter((m) => m.role === "student" && m.status === "active");
  const visibleGroups = a.teacher ? groups : groups.filter((g) => g.id === a.m?.groupId);
  const gv: GroupView[] = visibleGroups.map((g) => ({
    id: String(g.id),
    name: String(g.name),
    joinCode: a.teacher || g.id === leaderGroup ? String(g.join_code) : null,
    members: students.filter((m) => m.group_id === g.id).map(person),
  }));
  return {
    canManage: a.manager,
    canEditGroupId: a.teacher ? null : leaderGroup,
    groups: gv,
    unassigned: a.teacher || leaderGroup ? students.filter((m) => !m.group_id).map(person) : [],
    staff: a.teacher ? ms.filter((m) => m.role !== "student" && m.status === "active").map(person) : [],
  };
}

export async function personAction(c: Ctx, activityId: string, memberId: string, body: Row): Promise<void> {
  const a = await access(c, activityId);
  needActive(a);
  const db = c.env.DB;
  const target = await db.prepare("SELECT * FROM members WHERE activity_id = ? AND member_id = ?").bind(activityId, memberId).first<Row>();
  if (!target || target.status === "removed") fail(404, "找不到這位成員");
  const action = str(body.action, 20);
  const leaderGroup = !a.teacher && (a.m?.isLeader || a.m?.isVice) ? a.m.groupId : null;
  const title = String(a.activity.title);
  switch (action) {
    case "remove":
      needManager(a);
      if (memberId === c.sub) fail(400, "不能移除自己");
      await db.prepare("UPDATE members SET status = 'removed', group_id = NULL, is_leader = 0, is_vice = 0 WHERE activity_id = ? AND member_id = ?").bind(activityId, memberId).run();
      return;
    case "role": {
      needManager(a);
      const role = str(body.role, 10);
      if (!["student", "teacher", "manager"].includes(role)) fail(400, "身分不正確");
      if (memberId === c.sub && role === "student" && !(await superAdmin(c))) {
        if (c.unsure) busy();
        fail(400, "不能把自己的班主任或助教身分拿掉");
      }
      await db.prepare("UPDATE members SET role = ?, group_id = CASE WHEN ? = 'student' THEN group_id ELSE NULL END, is_leader = CASE WHEN ? = 'student' THEN is_leader ELSE 0 END, is_vice = CASE WHEN ? = 'student' THEN is_vice ELSE 0 END WHERE activity_id = ? AND member_id = ?").bind(role, role, role, role, activityId, memberId).run();
      return;
    }
    case "group": {
      const groupId = str(body.groupId, 40) || null;
      if (target!.role !== "student") fail(400, "只有學員能分組");
      if (groupId) {
        const g = await db.prepare("SELECT id FROM groups WHERE id = ? AND activity_id = ?").bind(groupId, activityId).first<Row>();
        if (!g) fail(404, "找不到這一組");
      }
      if (!a.teacher) {
        // 組長：只能把「還沒分組」的人拉進自己這組，或把自己組的人移出
        if (!leaderGroup) fail(403, "只有班主任或組長可以分組");
        const pullIn = !target!.group_id && groupId === leaderGroup;
        const moveOut = target!.group_id === leaderGroup && groupId === null && memberId !== c.sub;
        if (!pullIn && !moveOut) fail(403, "組長只能把還沒分組的人拉進本組，或把組員移出");
      }
      await db.prepare("UPDATE members SET group_id = ?, is_leader = 0, is_vice = 0 WHERE activity_id = ? AND member_id = ?").bind(groupId, activityId, memberId).run();
      return;
    }
    case "leader": {
      needTeacher(a);
      if (!target!.group_id) fail(400, "請先把他分到某一組");
      await db.batch([
        db.prepare("UPDATE members SET is_leader = 0 WHERE activity_id = ? AND group_id = ?").bind(activityId, target!.group_id),
        db.prepare("UPDATE members SET is_leader = 1, is_vice = 0 WHERE activity_id = ? AND member_id = ?").bind(activityId, memberId),
      ]);
      await notify(db, [memberId], "你被指定為組長", `「${title}」：你可以確認或退回組員的作業。`, `/activity/${activityId}`);
      return;
    }
    case "vice": {
      // 副組長：班主任、助教或本組組長可以指定／取消（一組可有多位）；組長本人不能同時是副組長
      if (!(a.teacher || (a.m?.isLeader && target!.group_id && target!.group_id === a.m.groupId))) fail(403, "只有班主任或本組組長可以指定副組長");
      if (target!.role !== "student" || !target!.group_id) fail(400, "請先把他分到某一組");
      if (target!.is_leader) fail(400, "他已經是組長了");
      const on = body.on === true;
      await db.prepare("UPDATE members SET is_vice = ? WHERE activity_id = ? AND member_id = ?").bind(on ? 1 : 0, activityId, memberId).run();
      if (on) await notify(db, [memberId], "你被指定為副組長", `「${title}」：你可以和組長一起確認或退回組員的作業。`, `/activity/${activityId}`);
      return;
    }
    default:
      fail(400, "不認得的動作");
  }
}
