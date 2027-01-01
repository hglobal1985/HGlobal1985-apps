/**
 * 扭蛋連點排行榜（杜杜龍 2027-01-01）：這一週誰點得最多，星期一（台灣時間）重新開始。
 * 畫面把點的次數一小批一小批報上來，算不算數由這裡決定：比手指快的不算。不想上榜的人可以自己關掉，次數照樣幫他記。
 */
import { addDays, tapsCounted, type Card, type TapBoard, type TapMe, type TapRow, twDay, weekStart } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";

type Row = { member_id: string; n: number; best: number; at: string };
/** 舊的留幾週。 */
const KEEP_WEEKS = 12;
const SHOWN = "member_id NOT IN (SELECT member_id FROM ask_tap_off)";
const weekOf = (ms: number): string => weekStart(twDay(ms));

async function top(c: Ctx, week: string, many: number): Promise<TapRow[]> {
  // 多拿幾位：離開的會員不列，才不會少一名。
  const list = await rows<Row>(c.db, `SELECT member_id, n, best, at FROM ask_tap_weeks WHERE week = ?1 AND ${SHOWN} ORDER BY n DESC, at LIMIT ?2`, week, many + 10);
  const cards = list.length ? await c.roster.cards(list.map((x) => x.member_id)) : new Map<string, Card>();
  const real = list.filter((x) => cards.get(x.member_id)?.state === "ok").slice(0, many);
  return real.map((x) => {
    const who = cards.get(x.member_id)!;
    return { place: real.findIndex((y) => y.n === x.n) + 1, id: x.member_id, name: who.name, sub: [who.rankName, who.center?.name].filter(Boolean).join("・"), pic: who.avatar, path: who.code ? `/${who.code}` : null, n: x.n, best: x.best, me: x.member_id === c.me.id };
  });
}
const hides = async (c: Ctx): Promise<boolean> => !!(await row(c.db, "SELECT 1 AS y FROM ask_tap_off WHERE member_id = ?", c.me.id));
async function meIn(c: Ctx, week: string, hidden: boolean): Promise<TapMe> {
  const mine = await row<Row>(c.db, "SELECT member_id, n, best, at FROM ask_tap_weeks WHERE week = ? AND member_id = ?", week, c.me.id);
  if (!mine || hidden) return { n: mine?.n ?? 0, best: mine?.best ?? 0, place: 0, gap: 0 };
  const up = await row<{ many: number; next: number | null }>(c.db, `SELECT COUNT(*) AS many, MIN(n) AS next FROM ask_tap_weeks WHERE week = ?1 AND n > ?2 AND ${SHOWN}`, week, mine.n);
  return { n: mine.n, best: mine.best, place: (up?.many ?? 0) + 1, gap: up?.next ? up.next - mine.n : 0 };
}
/** GET /tap-board */
export async function tapBoard(c: Ctx): Promise<TapBoard> {
  const rules = await c.settings("ask");
  const none = { n: 0, best: 0, place: 0, gap: 0 };
  if (!rules.on || !rules.tapRank) return { on: false, rows: [], last: [], me: none, hidden: false, top: rules.tapTop };
  const week = weekOf(c.ms);
  const hidden = await hides(c);
  const [now, last, me] = await Promise.all([top(c, week, rules.tapTop), top(c, addDays(week, -7), 3), meIn(c, week, hidden)]);
  return { on: true, rows: now, last, me, hidden, top: rules.tapTop };
}
/** POST /tap-board：{ n, best }＝又點了幾下、這一段最長連點幾下。回現在的名次。 */
export async function addTaps(c: Ctx): Promise<TapMe> {
  const b = await c.body<{ n?: unknown; best?: unknown }>();
  const rules = await c.settings("ask");
  if (!rules.on || !rules.tapRank) return fail(409, "off", "排行榜沒有打開");
  const week = weekOf(c.ms);
  const was = await row<Row>(c.db, "SELECT member_id, n, best, at FROM ask_tap_weeks WHERE member_id = ? ORDER BY week DESC LIMIT 1", c.me.id);
  const n = tapsCounted(b.n, was ? c.ms - Date.parse(was.at) : 86_400_000);
  const at = new Date(c.ms).toISOString();
  const said = Number(b.best);
  const best = Number.isInteger(said) && said > 0 ? said : 0;
  // at 沒變才加：同時送兩次的，第二次照新的時間重算就會被擋下來。
  if (n) await run(c.db, "INSERT INTO ask_tap_weeks (week, member_id, n, best, at) VALUES (?1, ?2, ?3, MIN(?3, ?4), ?5) ON CONFLICT(week, member_id) DO UPDATE SET n = n + ?3, best = MIN(n + ?3, MAX(best, ?4)), at = ?5 WHERE at = ?6", week, c.me.id, n, best, at, was?.at ?? "");
  return meIn(c, week, await hides(c));
}
/** PUT /tap-board：{ show }＝我要不要上榜。 */
export async function showTaps(c: Ctx): Promise<{ hidden: boolean }> {
  const b = await c.body<{ show?: unknown }>();
  if (typeof b.show !== "boolean") return fail(400, "bad", "請說要不要上榜");
  if (b.show) await run(c.db, "DELETE FROM ask_tap_off WHERE member_id = ?", c.me.id);
  else await run(c.db, "INSERT OR IGNORE INTO ask_tap_off (member_id, at) VALUES (?, ?)", c.me.id, new Date(c.ms).toISOString());
  return { hidden: !b.show };
}
export async function sweepTaps(j: Job): Promise<void> {
  await run(j.db, "DELETE FROM ask_tap_weeks WHERE week < ?", addDays(weekOf(j.ms), -7 * KEEP_WEEKS));
}
