/** POST /admin/todos/seen { ids }：「今天」裡的「確認沒問題」「略過」，一次可以好幾件，五秒內可以復原。 */
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { SEEN_KINDS } from "../../kernel/seen.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";

export async function seenTodos(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { ids } = await c.body<{ ids?: unknown }>();
  const keys = (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && x.length <= 200 && SEEN_KINDS.some((k) => x.startsWith(`${k}:`))).slice(0, 200);
  if (!keys.length) return fail(400, "bad", "沒有選到任何一件");
  const list = JSON.stringify(keys);
  const back = undoable(c, "todo.seen", "已處理", { keys });
  await write(c.db, [st(c.db, "INSERT OR IGNORE INTO todo_seen (key, by_id, at) SELECT value, ?2, ?3 FROM json_each(?1)", list, c.me.id, c.now), audit(c, "todo.seen", "todo", keys[0]!, `${keys.length} 件`), back.stmt]);
  return { undo: back.undo };
}
export const undoSeen = async (c: Ctx, d: { keys: string[] }): Promise<void> => void (await run(c.db, "DELETE FROM todo_seen WHERE key IN (SELECT value FROM json_each(?))", JSON.stringify(d.keys)));
