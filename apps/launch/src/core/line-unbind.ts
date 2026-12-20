/**
 * 解除 LINE 綁定（杜杜龍 2026-12-20：會員自己解除、超級管理員也可以代替會員解除）。
 * - 已經存進雲頻道的檔案不受影響。
 * - 記進 line_unbound：LINE 登入的自動綁定不會再綁回去（會員自己按綁定連結重新綁定時才清掉）。
 * - 記進 line_friends：重新綁定時畫面直接從「取連結」開始（杜杜龍 2026-12-16 建議二）。
 * - 創辦人（王儷凱）的綁定永久不可改：一律拒絕。
 */
import type { D1Database, Env } from "../d1.ts";
import { fail } from "./base.ts";
import { isFounder } from "./founder.ts";
import { unlinkBoundMenu } from "../line-menu.ts";

export const FOUNDER_BIND_LOCKED = "寰宇創辦人的 LINE 綁定永久不可改，不能解除。";

/** 解除這位會員所有的 LINE 綁定；回傳解除了幾個 LINE 帳號，與要在背景做的事（下方選單換回預設）。 */
export async function unbindLines(env: Env, db: D1Database, memberSub: string, bySub: string): Promise<{ count: number; job: Promise<unknown> }> {
  if (await isFounder(db, memberSub)) fail(403, "bind_locked", FOUNDER_BIND_LOCKED);
  const lines = (await db.prepare("SELECT line_user_id FROM line_binds WHERE member_sub = ?").bind(memberSub).all<{ line_user_id: string }>()).results;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO line_friends (member_sub, line_user_id) SELECT member_sub, line_user_id FROM line_binds WHERE member_sub = ?").bind(memberSub),
    db.prepare("INSERT INTO line_unbound (member_sub, line_user_id, by_sub) SELECT member_sub, line_user_id, ?2 FROM line_binds WHERE member_sub = ?1 ON CONFLICT(member_sub, line_user_id) DO UPDATE SET by_sub = excluded.by_sub, at = excluded.at").bind(memberSub, bySub),
    db.prepare("DELETE FROM line_binds WHERE member_sub = ?").bind(memberSub),
  ]);
  const job = Promise.all(lines.map((l) => unlinkBoundMenu(env, l.line_user_id))).catch(() => undefined);
  return { count: lines.length, job };
}
