/** 卡片上的訂閱數、點閱數：兩分鐘重數一次，不用每個人打開都數一遍。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";

export type Tally = { follows: ReadonlyMap<string, number>; views: ReadonlyMap<string, number> };
const KINDS = ["center", "series", "course", "brand"] as const;
export async function tallyOf(b: Base): Promise<Tally> {
  const had = b.mem.note<Tally>("find.tally");
  if (had) return had;
  const [f, v] = await many<[{ k: string; n: number }, { k: string; n: number }]>(
    b.db,
    st(b.db, `SELECT kind || ':' || target_id AS k, COUNT(*) AS n FROM follows WHERE kind IN (${KINDS.map(() => "?").join(",")}) GROUP BY kind, target_id`, ...KINDS),
    st(b.db, `SELECT kind || ':' || target_id AS k, views AS n FROM counts WHERE kind IN (${KINDS.map(() => "?").join(",")}) AND views > 0`, ...KINDS),
  );
  const out: Tally = { follows: new Map(f.map((r) => [r.k, r.n])), views: new Map(v.map((r) => [r.k, r.n])) };
  b.mem.keep("find.tally", out, 120_000);
  return out;
}
/** 我訂閱了哪些（「種類:編號」）。 */
export async function myFollows(c: Ctx): Promise<ReadonlySet<string>> {
  if (!c.viewer) return new Set();
  return new Set((await rows<{ k: string }>(c.db, "SELECT kind || ':' || target_id AS k FROM follows WHERE member_id = ?", c.viewer.id)).map((r) => r.k));
}
