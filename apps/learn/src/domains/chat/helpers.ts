/** 聊天首頁最上面的三位 AI助理：網友留言、報名與審核、LINE。所有的通知都在這三位那裡，再加上要處理的事、和官方 LINE 存好的網址。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { st } from "../../kernel/db.ts";
import { type Card, type ChatHelper, HELPER_NAME, NOTICE_HELPERS, type NoticeHelper, helperOf } from "../../shared.ts";
import { HIDDEN, typesOf } from "../notices/helper.ts";
import { mergedTitle } from "../notices/list.ts";
import { myTodos } from "../notices/todo.ts";
import { lineHelper } from "./line-log.ts";

/** 三位的數字加起來＝全部還沒看的通知＋LINE 存好還沒看的，和主選單「聊天」上的那一份一樣多（tests/notices-home.test.ts）。 */
export async function helpers(c: Ctx, me: Card): Promise<ChatHelper[]> {
  type Last = { type: string; title: string; n: number; at: string };
  const last = (h: NoticeHelper) => st(c.db, `SELECT type, title, n, created_at AS at FROM notices WHERE member_id = ? AND ${typesOf(h).sql} ORDER BY created_at DESC LIMIT 1`, me.id, typesOf(h).list);
  const [got, todos, line] = await Promise.all([
    c.db.batch([st(c.db, "SELECT type, COUNT(*) AS n FROM notices WHERE member_id = ? AND read_at IS NULL GROUP BY type", me.id), ...NOTICE_HELPERS.map(last)]),
    // 有職務的人才會有要處理的事；一般會員不用問。
    me.roles.length ? myTodos(c).catch(() => null) : null,
    lineHelper(c, me.id),
  ]);
  const unread = (got[0]!.results as { type: string; n: number }[]).filter((r) => !HIDDEN.includes(r.type));
  return NOTICE_HELPERS.map((key, i) => {
    const x = got[i + 1]!.results[0] as Last | undefined;
    const row: ChatHelper = { key, name: HELPER_NAME[key], text: x ? mergedTitle(x) : "", at: x?.at ?? "", unread: unread.reduce((a, r) => a + (helperOf(r.type) === key ? r.n : 0), 0) };
    if (key === "task" && todos?.n) row.text = `有 ${todos.n} 件等你處理`;
    // LINE 那一位有兩種：官方 LINE 存好的網址，和訂閱的頻道有新檔案的通知；顯示比較新的那一則。
    if (key === "line") return { ...(line.at >= row.at ? line : row), unread: line.unread + row.unread };
    return row;
  });
}
