/**
 * 「今天」：到了該催的日子，還有中心沒上傳課表（負責：3 後台）。一個月一件，不是一個中心一件；自動提醒開著的時候不用他管。
 * 提醒過就先收起來，隔幾天還沒上傳才再出現；「這個月不用了」就不再問。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { run, row, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { unitsList } from "../../kernel/org.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { undoable, type UndoInfo } from "../../kernel/undo.ts";
import { addDays, canPage, twDay } from "../../shared.ts";
import { uploadedSchedules } from "../centers/schedules.ts";
import { remindMonth } from "./remind.ts";

const LINK = "/admin/schedule-remind";
/** 沒有設定隔幾天再催時，提醒過幾天才再問。 */
const GAP = 7;
/** day_marks：名稱＝哪個月，day＝到哪一天以前先不要問。 */
const mark = (ym: string) => `sched-ask:${ym}`;

/** 提醒過了：先收起來幾天。 */
export async function askLater(c: Ctx, ym: string): Promise<void> {
  const { everyDays } = await c.settings("schedule_remind");
  await run(c.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES (?, ?)", mark(ym), addDays(twDay(c.ms), everyDays || GAP));
}
/** POST /admin/schedule-remind/skip { month }：這個月不用再問。 */
export async function skipMonth(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { month } = await c.body<{ month?: string }>();
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month ?? "")) return fail(400, "bad_month", "沒有這個月");
  // 這個月過完就用不到了（每天的清理會收掉）。
  const day = `${remindMonth({ target: "next" }, Date.parse(`${month}-15T00:00:00Z`))}-28`;
  const u = undoable(c, "schedule.skip", "這個月不再問了", { name: mark(month!), day });
  await write(c.db, [st(c.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES (?, ?)", mark(month!), day), u.stmt]);
  return { undo: u.undo };
}
export const undoSkip = async (c: Ctx, d: { name: string; day: string }): Promise<void> => void (await run(c.db, "DELETE FROM day_marks WHERE name = ? AND day = ?", d.name, d.day));

export const scheduleTodo: TodoSource = {
  kind: "schedule", label: "課表還沒上傳", unit: "件", icon: "ph-calendar-blank-fill", tint: "teal", later: true,
  mine: async (c) => {
    const none = { n: 0, items: [] };
    if (!canPage(c.me, "schedule-remind")) return none;
    const s = await c.settings("schedule_remind");
    const today = twDay(c.ms);
    if (s.on || Number(today.slice(8)) < s.startDay) return none;
    const ym = remindMonth(s, c.ms);
    if (await row(c.db, "SELECT 1 AS x FROM day_marks WHERE name = ? AND day > ? LIMIT 1", mark(ym), today)) return none;
    const [done, units] = await Promise.all([uploadedSchedules(c, ym), unitsList(c)]);
    const left = units.filter((u) => u.kind === "center" && u.active && !done.has(u.id));
    if (!left.length) return none;
    const names = left.slice(0, 6).map((u) => u.name).join("、");
    return {
      n: 1,
      items: [{
        id: `schedule:${ym}`, kind: "schedule", title: `${Number(ym.slice(5))} 月課表，還有 ${left.length} 個中心沒上傳`, at: `${today}T00:00:00.000Z`, link: LINK, lines: [left.length > 6 ? `${names}…` : names],
        buttons: [
          { label: "提醒會長和音控", path: `${LINK}?month=${ym}`, tone: "main" },
          { label: "這個月不用了", path: `${LINK}/skip`, body: { month: ym }, tone: "no" },
        ],
      }],
    };
  },
  waiting: async () => [],
};
