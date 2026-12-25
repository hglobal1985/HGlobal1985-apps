/** 會員和 LINE 帳號的綁定。 */
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";

const KEY = (member: string) => `line:ids:${member}`;
/** 這位會員綁了哪幾個 LINE（很少改，記十分鐘）。 */
export async function lineIdsOf(b: Base, member: string): Promise<string[]> {
  const had = b.mem.note<string[]>(KEY(member));
  if (had) return had;
  const list = (await rows<{ id: string }>(b.db, "SELECT line_user_id AS id FROM line_binds WHERE member_id = ?", member)).map((r) => r.id);
  b.mem.keep(KEY(member), list, 600_000);
  return list;
}
/** 綁定改過了：忘掉記住的。 */
export const forgetLineIds = (b: Base, member: string): void => void b.mem.notes.delete(KEY(member));
