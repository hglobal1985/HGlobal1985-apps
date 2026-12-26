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
export const gone = async (b: Base, id: string): Promise<void> => void (await again(b, id, id).run());
