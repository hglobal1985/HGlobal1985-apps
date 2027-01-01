/**
 * 扭蛋連點排行榜（杜杜龍 2027-01-01）：這一週誰點得最多，星期一（台灣時間）重新開始。
 * 畫面把點的次數一小批一小批報上來，算不算數由這裡決定：比手指快的不算。每個點過的人都會上榜（2027-01-02 拿掉「我要上榜」的開關）；每週前三名各送幾次問 AI。
 */
import { addDays, rankPrizes, tapsCounted, type Card, type TapBoard, type TapMe, type TapRow, twDay, weekStart } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Base } from "../../kernel/base.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";

type Prize = { member_id: string; place: number; n: number };
type Row = { member_id: string; n: number; best: number; at: string };
/** 舊的留幾週。 */
const KEEP_WEEKS = 12;
const weekOf = (ms: number): string => weekStart(twDay(ms));

async function top(c: Base, week: string, many: number, me = ""): Promise<TapRow[]> {
  // 多拿幾位：離開的會員不列，才不會少一名。
  const list = await rows<Row>(c.db, `SELECT member_id, n, best, at FROM ask_tap_weeks WHERE week = ?1 ORDER BY n DESC, at LIMIT ?2`, week, many + 10);
  const cards = list.length ? await c.roster.cards(list.map((x) => x.member_id)) : new Map<string, Card>();
  const real = list.filter((x) => cards.get(x.member_id)?.state === "ok").slice(0, many);
  return real.map((x) => {
    const who = cards.get(x.member_id)!;
    return { place: real.findIndex((y) => y.n === x.n) + 1, id: x.member_id, name: who.name, sub: [who.rankName, who.center?.name].filter(Boolean).join("・"), pic: who.avatar, path: who.code ? `/${who.code}` : null, n: x.n, best: x.best, me: x.member_id === me };
  });
}
async function meIn(c: Ctx, week: string): Promise<TapMe> {
  const mine = await row<Row>(c.db, "SELECT member_id, n, best, at FROM ask_tap_weeks WHERE week = ? AND member_id = ?", week, c.me.id);
  if (!mine) return { n: 0, best: 0, place: 0, gap: 0 };
  const up = await row<{ many: number; next: number | null }>(c.db, `SELECT COUNT(*) AS many, MIN(n) AS next FROM ask_tap_weeks WHERE week = ?1 AND n > ?2`, week, mine.n);
  return { n: mine.n, best: mine.best, place: (up?.many ?? 0) + 1, gap: up?.next ? up.next - mine.n : 0 };
}
/** GET /tap-board */
export async function tapBoard(c: Ctx): Promise<TapBoard> {
  const rules = await c.settings("ask");
  const none = { n: 0, best: 0, place: 0, gap: 0 };
  if (!rules.on || !rules.tapRank) return { on: false, rows: [], last: [], me: none, top: rules.tapTop, prizes: [], won: null };
  const week = weekOf(c.ms);
  const before = addDays(week, -7);
  const [now, last, me, given] = await Promise.all([top(c, week, rules.tapTop, c.me.id), top(c, before, 3, c.me.id), meIn(c, week), rows<Prize>(c.db, "SELECT member_id, place, n FROM ask_tap_prizes WHERE week = ?", before)]);
  const got = new Map(given.map((x) => [x.member_id, x]));
  const mine = got.get(c.me.id);
  return { on: true, rows: now, last: last.map((x) => ({ ...x, ...(got.has(x.id) ? { prize: got.get(x.id)!.n } : {}) })), me, top: rules.tapTop, prizes: rankPrizes(rules), won: mine ? { place: mine.place, n: mine.n } : null };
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
  return meIn(c, week);
}
/**
 * 每天半夜看一次：上一週的前三名還沒送就送（星期一送；那天沒跑到，隔天補）。同分的名次一樣、次數也一樣；同一週最多送三個人。
 * 送的次數和連點送的放在同一份，沒用完會留著。不發通知：排行榜和扭蛋上面那一條會寫。
 */
export async function givePrizes(j: Job): Promise<void> {
  const rules = await j.settings("ask");
  const prizes = rules.on ? rankPrizes(rules) : [];
  const week = addDays(weekOf(j.ms), -7);
  if (!prizes.some(Boolean) || (await row(j.db, "SELECT 1 AS y FROM ask_tap_prizes WHERE week = ? LIMIT 1", week))) return;
  const won = (await top(j, week, prizes.length)).map((x) => ({ ...x, prize: prizes[x.place - 1] ?? 0 })).filter((x) => x.prize);
  // 記帳和送次數在同一批：兩台同時做，第二台整批不算，不會送兩次。
  if (won.length)
    await write(j.db, won.flatMap((x) => [
      st(j.db, "INSERT INTO ask_tap_prizes (week, member_id, place, n, at) VALUES (?, ?, ?, ?, ?)", week, x.id, x.place, x.prize, new Date(j.ms).toISOString()),
      st(j.db, "INSERT INTO ai_gifts (member_id, n) VALUES (?1, ?2) ON CONFLICT(member_id) DO UPDATE SET n = n + ?2", x.id, x.prize),
    ]));
}
export async function sweepTaps(j: Job): Promise<void> {
  await run(j.db, "DELETE FROM ask_tap_weeks WHERE week < ?", addDays(weekOf(j.ms), -7 * KEEP_WEEKS));
  await run(j.db, "DELETE FROM ask_tap_prizes WHERE week < ?", addDays(weekOf(j.ms), -7 * KEEP_WEEKS));
}
