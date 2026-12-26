/** 例行的事：沒存成的再試、還沒收好的先保留的再收、過期的清掉。 */
import { iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows, run, st, write } from "../../kernel/db.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { coded } from "./errors.ts";
import { HOLD_DAYS, MAX_TRIES, dropHeld, holdOne } from "./hold.ts";
import { catchUp } from "./inbox.ts";

const MIN = 60_000;
const DAY = 86_400_000;
/** 還沒處理完的（這個條件要原封不動寫出來，才用得到那個只收未完成的索引）。 */
const OPEN = "state IN ('wait', 'doing', 'hold')";

/** 十分鐘一次。 */
export async function sweepInbox(j: Job): Promise<JobOut> {
  const ago = (ms: number): string => iso(j.ms - ms);
  await write(j.db, [
    // 做到一半程式被關掉的：當作還沒做；已經試了 6 次的就停。
    st(
      j.db, `UPDATE line_inbox SET state = CASE WHEN tries >= ${MAX_TRIES} THEN 'fail' ELSE 'wait' END, note = CASE WHEN tries >= ${MAX_TRIES} THEN ? ELSE note END WHERE ${OPEN} AND state = 'doing' AND updated_at < ?`,
      coded("E09", `試了 ${MAX_TRIES} 次都沒有存完，請重新傳一次`), ago(6 * MIN),
    ),
    // 保留期限到了還沒綁定、存不成。
    st(j.db, `UPDATE line_inbox SET state = 'fail', note = ? WHERE ${OPEN} AND created_at < ?`, coded("E02", `已超過 ${HOLD_DAYS} 天保留期限，請重新傳一次`), ago(HOLD_DAYS * DAY)),
  ]);
  const gone = (await rows<{ id: string }>(j.db, "SELECT message_id AS id FROM line_inbox WHERE created_at < ? AND held = 1 AND state = 'fail' LIMIT 100", ago(HOLD_DAYS * DAY))).map((x) => x.id);
  await dropHeld(j, gone);
  if (gone.length) await run(j.db, "UPDATE line_inbox SET held = 0 WHERE message_id IN (SELECT value FROM json_each(?))", JSON.stringify(gone));
  // 剛收到的先讓收到的那一邊做完，兩分鐘後才接手。
  const [lines, held] = await Promise.all([
    rows<{ line: string }>(j.db, `SELECT DISTINCT line_id AS line FROM line_inbox INDEXED BY line_inbox_todo WHERE ${OPEN} AND state = 'wait' AND tries < ${MAX_TRIES} AND updated_at < ? AND EXISTS (SELECT 1 FROM line_binds b WHERE b.line_id = line_inbox.line_id) LIMIT 50`, ago(2 * MIN)),
    rows<{ id: string }>(j.db, `SELECT message_id AS id FROM line_inbox WHERE ${OPEN} AND state = 'hold' AND held = 0 AND kind <> 'text' AND tries < ${MAX_TRIES} AND updated_at < ? ORDER BY created_at LIMIT 30`, ago(2 * MIN)),
  ]);
  let down = 0;
  for (const x of lines) {
    if (j.left() < 2 * MIN) return { again: 1 };
    const out = await catchUp(j, x.line);
    if (out && out.again) return out;
    // 連三位都問不到＝會員中心在忙，這一輪先停。
    if (out && ++down >= 3) return out;
  }
  for (const x of held) {
    if (j.left() < 2 * MIN) return { again: 1 };
    await holdOne(j, x.id);
  }
}
/** 每天：處理過的事三天、收件匣三十天、綁定連結九十天、收回和上架的紀錄四百天。 */
export async function cleanLine(b: Base): Promise<void> {
  const ago = (days: number): string => iso(b.ms - days * DAY);
  await write(b.db, [
    st(b.db, "DELETE FROM line_events WHERE at < ?", ago(3)),
    st(b.db, "DELETE FROM line_inbox WHERE created_at < ?", ago(30)),
    st(b.db, "DELETE FROM line_codes WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM line_inbox i WHERE i.line_id = line_codes.line_id AND i.state = 'hold')", ago(90)),
    st(b.db, "DELETE FROM line_undos WHERE created_at < ?", ago(400)),
    st(b.db, "DELETE FROM line_offers WHERE created_at < ?", ago(400)),
  ]);
}
