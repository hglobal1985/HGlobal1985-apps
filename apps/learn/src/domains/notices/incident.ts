import type { Base } from "../../kernel/base.ts";
import { run } from "../../kernel/db.ts";
import { clip } from "../../shared.ts";

const DAY = 86_400_000;
/**
 * 剛發生的失敗（寄信、推播、同步…）：24 小時內同一種累計次數，由「主動提醒」每小時看一次。
 * 只有「資料庫裡查不到、只發生在當下」的才用這個；自己絕對不會再丟出錯誤。
 */
export async function recordIncident(b: Base, kind: string, note: string): Promise<void> {
  await run(
    b.db,
    "INSERT INTO owner_incidents (kind, note, n, at) VALUES (?1, ?2, 1, ?3) ON CONFLICT(kind) DO UPDATE SET n = CASE WHEN owner_incidents.at < ?4 THEN 1 ELSE owner_incidents.n + 1 END, note = excluded.note, at = excluded.at",
    kind, clip(note, 200), new Date().toISOString(), new Date(Date.now() - DAY).toISOString(),
  ).catch((e) => console.error("失敗紀錄沒寫成：", e));
}
