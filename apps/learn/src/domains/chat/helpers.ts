/** 聊天首頁最上面的三位 AI助理：網友留言、報名與審核、LINE。內容分別是通知、待辦、和官方 LINE 的往來紀錄。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { st } from "../../kernel/db.ts";
import { type Card, type ChatHelper, HELPER_NAME, NOTICE_TYPES, noticeDef } from "../../shared.ts";
import { mergedTitle } from "../notices/list.ts";
import { myTodos } from "../notices/todo.ts";
import { LIST } from "./people.ts";
import { lineHelper } from "./line-log.ts";

/** 留言類的歸「網友留言」，其他全部歸「報名與審核」（只負責響手機的不算）。 */
const TYPES = Object.keys(NOTICE_TYPES).filter((k) => !noticeDef(k)!.hidden);
export const COMMENT_TYPES = TYPES.filter((k) => noticeDef(k)!.group === "comment");
const OTHER_TYPES = TYPES.filter((k) => noticeDef(k)!.group !== "comment");

export async function helpers(c: Ctx, me: Card): Promise<ChatHelper[]> {
  type Last = { type: string; title: string; n: number; at: string };
  const last = (types: string[]) => st(c.db, `SELECT type, title, n, created_at AS at FROM notices WHERE member_id = ? AND type IN ${LIST} ORDER BY created_at DESC LIMIT 1`, me.id, JSON.stringify(types));
  const [got, todos, line] = await Promise.all([
    c.db.batch([last(COMMENT_TYPES), last(OTHER_TYPES), st(c.db, "SELECT type, COUNT(*) AS n FROM notices WHERE member_id = ? AND read_at IS NULL GROUP BY type", me.id)]),
    // 有職務的人才會有要處理的事；一般會員不用問。
    me.roles.length ? myTodos(c).catch(() => null) : null,
    lineHelper(c, me.id),
  ]);
  const unread = new Map((got[2]!.results as { type: string; n: number }[]).map((r) => [r.type, r.n]));
  const row = (key: "comment" | "task", x: Last | undefined, types: string[]): ChatHelper => ({ key, name: HELPER_NAME[key], text: x ? mergedTitle(x) : "", at: x?.at ?? "", unread: types.reduce((a, t) => a + (unread.get(t) ?? 0), 0) });
  const task = row("task", got[1]!.results[0] as Last | undefined, OTHER_TYPES);
  if (todos?.n) task.text = `有 ${todos.n} 件等你處理`;
  return [row("comment", got[0]!.results[0] as Last | undefined, COMMENT_TYPES), task, line];
}
