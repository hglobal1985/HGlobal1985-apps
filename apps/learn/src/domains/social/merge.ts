/** 帳號合併、拆回、刪除：這個人按過讚、留過言的地方，數字重新數一次（兩個帳號都按過同一個讚，只算一個）。 */
import type { Base } from "../../kernel/base.ts";
import { st, write } from "../../kernel/db.ts";

/** but＝數的時候不算誰：等一下就要刪掉的那個帳號。 */
const again = (b: Base, who: string, but = "") =>
  st(
    b.db,
    `UPDATE counts SET likes = (SELECT COUNT(*) FROM likes l WHERE l.kind = counts.kind AND l.target_id = counts.target_id AND l.member_id <> ?2),
       comments = (SELECT COUNT(*) FROM comments m WHERE m.kind = counts.kind AND m.target_id = counts.target_id AND m.status = 'ok' AND m.member_id <> ?2)
     WHERE (kind, target_id) IN (SELECT kind, target_id FROM likes WHERE member_id = ?1 UNION SELECT kind, target_id FROM comments WHERE member_id = ?1)`,
    who, but,
  );
export async function merged(b: Base, _from: string, to: string): Promise<void> {
  // 舊帳號訂閱過新帳號（或反過來）：不要變成訂閱自己
  await write(b.db, [again(b, to), st(b.db, "DELETE FROM follows WHERE kind = 'channel' AND member_id = ?1 AND target_id = ?1", to), st(b.db, "DELETE FROM comment_blocks WHERE member_id = ?1 AND blocked_id = ?1", to)]);
}
export const split = async (b: Base, from: string): Promise<void> => void (await again(b, from).run());
/** 刪除帳號、還在可以回來的期限內：他的留言先收起來（away），則數跟著少（按過的讚只是一個數字，照算）；回來就放回去。 */
export const left = async (b: Base, id: string): Promise<void> => void (await write(b.db, [st(b.db, "UPDATE comments SET status = 'away' WHERE member_id = ? AND status = 'ok'", id), again(b, id)]));
export const back = async (b: Base, id: string): Promise<void> => void (await write(b.db, [st(b.db, "UPDATE comments SET status = 'ok' WHERE member_id = ? AND status = 'away'", id), again(b, id)]));
export const gone = async (b: Base, id: string): Promise<void> => void (await again(b, id, id).run());

/** 還原備份以後：讚和留言的數字全部重新數一次（點閱、分享、訪客的讚照放回來的）。只改不對的那幾筆。 */
export async function recount(b: Base): Promise<void> {
  const n = (from: string, but = "") => `(SELECT COUNT(*) FROM ${from} x WHERE x.kind = c.kind AND x.target_id = c.target_id${but})`;
  await write(b.db, [
    st(b.db, "INSERT OR IGNORE INTO counts (kind, target_id) SELECT kind, target_id FROM likes UNION SELECT kind, target_id FROM comments"),
    st(b.db, `UPDATE counts SET likes = n.l, comments = n.m FROM (SELECT c.kind, c.target_id, ${n("likes")} AS l, ${n("comments", " AND x.status = 'ok'")} AS m FROM counts c) AS n
      WHERE counts.kind = n.kind AND counts.target_id = n.target_id AND (counts.likes <> n.l OR counts.comments <> n.m)`),
  ]);
}
