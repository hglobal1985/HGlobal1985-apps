/** 繳作業 API 共用核心：權限：成員身分與助教／班主任／學員判斷（2026-12-04 從 core.ts 拆出）。 */
import { type Role } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { type Ctx, type Row, fail, superAdmin } from "./base.ts";

// ───────────── 權限 ─────────────
export type Membership = { role: Role; status: string; groupId: string | null; isLeader: boolean; isVice: boolean } | null;
export async function membership(db: D1Database, activityId: string, sub: string): Promise<Membership> {
  const r = await db.prepare("SELECT role, status, group_id, is_leader, is_vice FROM members WHERE activity_id = ? AND member_id = ?").bind(activityId, sub).first<Row>();
  if (!r || r.status === "removed") return null;
  return { role: r.role as Role, status: String(r.status), groupId: (r.group_id as string) ?? null, isLeader: !!r.is_leader, isVice: !!r.is_vice };
}
export type Access = { activity: Row; m: Membership; role: Role; manager: boolean; teacher: boolean; active: boolean };
export async function access(c: Ctx, activityId: string): Promise<Access> {
  const activity = await c.env.DB.prepare("SELECT * FROM activities WHERE id = ?").bind(activityId).first<Row>();
  if (!activity) fail(404, "找不到這份作業");
  const m = await membership(c.env.DB, activityId, c.sub);
  const sa = await superAdmin(c);
  // 班主任與助教的權限完全一樣（杜杜龍 2026-12-02），各自可以有多位；role 保留實際身分給畫面顯示稱呼
  const manager = sa || ((m?.role === "manager" || m?.role === "teacher") && m.status === "active");
  const teacher = manager;
  if (!teacher) {
    if (!m) fail(403, "你還沒加入這份作業");
    if (activity!.status === "draft") fail(403, "這份作業還沒開放");
  }
  return { activity: activity!, m, role: sa ? "manager" : manager ? (m!.role as "manager" | "teacher") : "student", manager, teacher, active: teacher || m?.status === "active" };
}
export const needActive = (a: Access) => {
  if (!a.active) fail(403, "你還沒有加入這份作業");
};
export const needTeacher = (a: Access) => {
  if (!a.teacher) fail(403, "只有班主任可以做這件事");
};
export const needManager = (a: Access) => {
  if (!a.manager) fail(403, "只有班主任或助教可以做這件事");
};
