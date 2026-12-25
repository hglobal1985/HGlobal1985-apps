/** 這些東西真的刪掉了（過了可以救回的時間）：讚、留言、留言的讚、人數一起拿掉。 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st } from "../../kernel/db.ts";

export function forget(b: Base, kind: string, ids: readonly string[]): Stmt[] {
  const list = JSON.stringify(ids);
  const talk = "SELECT id FROM comments WHERE kind = ?1 AND target_id IN (SELECT value FROM json_each(?2))";
  return [
    st(b.db, `DELETE FROM likes WHERE kind = 'comment' AND target_id IN (${talk})`, kind, list),
    st(b.db, `DELETE FROM counts WHERE kind = 'comment' AND target_id IN (${talk})`, kind, list),
    st(b.db, "DELETE FROM comments WHERE kind = ?1 AND target_id IN (SELECT value FROM json_each(?2))", kind, list),
    st(b.db, "DELETE FROM likes WHERE kind = ?1 AND target_id IN (SELECT value FROM json_each(?2))", kind, list),
    st(b.db, "DELETE FROM counts WHERE kind = ?1 AND target_id IN (SELECT value FROM json_each(?2))", kind, list),
  ];
}
