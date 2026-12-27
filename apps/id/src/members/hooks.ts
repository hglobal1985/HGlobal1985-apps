/** 舊接法的通知（繳作業、點餐在用）：會員刪除、合併這種一次性的事，用過那款 App 的才送。送件在 jobs/hooks.ts。 */
import type { Ctx } from "../env.ts";
import { type Stmt, st } from "../lib/db.ts";

export const hookWork = (c: Ctx, members: string[], type: string, detail: Record<string, unknown> | null = null): Stmt[] => [
  st(
    `INSERT INTO hooks (id, app, member_id, type, detail_json, state, next_at, created_at)
     SELECT 'evt_' || lower(hex(randomblob(16))), a.id, ?, ?, ?, 'waiting', ?, ? FROM apps a WHERE a.hook_on = 1 AND a.state <> 'off' AND a.id IN (SELECT m.app FROM json_each(?) w JOIN app_members m ON m.member_id = w.value)`,
    members[0]!, type, detail && JSON.stringify(detail), c.at, c.at, JSON.stringify(members),
  ),
];
/** 送給指定的幾款 App（真的清除的那一刻：誰用過哪款 App 的紀錄已經鎖起來了）。 */
export const hookTo = (c: Ctx, apps: readonly string[], member: string, type: string): Stmt[] => [
  st(
    `INSERT INTO hooks (id, app, member_id, type, state, next_at, created_at)
     SELECT 'evt_' || lower(hex(randomblob(16))), a.id, ?, ?, 'waiting', ?, ? FROM apps a WHERE a.hook_on = 1 AND a.state <> 'off' AND a.id IN (SELECT value FROM json_each(?))`,
    member, type, c.at, c.at, JSON.stringify(apps),
  ),
];
