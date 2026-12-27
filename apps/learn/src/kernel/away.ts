/**
 * 刪除帳號、還在可以回來的期限內的人（docs/new/04-會員.md「刪除帳號」）：資料都還在，對外當作沒有這個人。
 * 名冊的名片最多會晚一分鐘，這一份是跟上會員中心那一刻就改的。人數很少，一次全部讀來記一分鐘。
 */
import type { Base } from "./base.ts";
import { rows } from "./db.ts";

const MEM = "away";
export async function awayOf(b: Base): Promise<ReadonlySet<string>> {
  const had = b.mem.note<ReadonlySet<string>>(MEM);
  if (had) return had;
  const out = new Set((await rows<{ id: string }>(b.db, "SELECT member_id AS id FROM away")).map((r) => r.id));
  b.mem.keep(MEM, out, 60_000);
  return out;
}
/** 名單剛改過：這一台記著的作廢。 */
export const awayChanged = (b: Base): void => void b.mem.notes.delete(MEM);
