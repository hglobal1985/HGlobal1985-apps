/** 每天清掉過期的紀錄（後台改過什麼、量到的速度、操作紀錄）。 */
import { rows, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { daysAgo, iso, MISHAPS, SPEED_KINDS } from "../../shared.ts";

/** 每一項設定留最近幾次修改。 */
const KEEP_EDITS = 200;
const KEEP_DAYS = 90;
export async function sweepOps(j: Job): Promise<{ note: string }> {
  const keys = await rows<{ key: string }>(j.db, "SELECT DISTINCT key FROM setting_log");
  const old = iso(Date.now() - KEEP_DAYS * 86_400_000);
  const day = daysAgo(KEEP_DAYS);
  const n = [
    ...(await write(j.db, [
      ...keys.map((k) => st(j.db, "DELETE FROM setting_log WHERE key = ?1 AND at < (SELECT at FROM setting_log WHERE key = ?1 ORDER BY at DESC LIMIT 1 OFFSET ?2)", k.key, KEEP_EDITS - 1)),
      // 操作紀錄照編號就是照時間：從最舊的看 2000 筆，過期的才刪，不用整張表掃過去。
      st(j.db, "DELETE FROM audit WHERE id IN (SELECT id FROM (SELECT id, at FROM audit ORDER BY id LIMIT 2000) WHERE at < ?)", old),
      st(j.db, "DELETE FROM error_marks WHERE at < ?", old),
      st(j.db, "DELETE FROM cloud_days WHERE day < ?", daysAgo(400)),
      st(j.db, "DELETE FROM app_outages WHERE since < ?", daysAgo(400)),
    ])),
    ...(await write(j.events, Object.keys({ ...SPEED_KINDS, ...MISHAPS }).map((k) => st(j.events, "DELETE FROM speed_days WHERE kind = ? AND day < ?", k, day)))),
  ];
  return { note: `清掉 ${n.reduce((a, b) => a + b, 0)} 筆` };
}
