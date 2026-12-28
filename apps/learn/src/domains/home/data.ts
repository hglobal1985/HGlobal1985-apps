/** 首頁要的個人資料：看課、澆水、今天做了什麼。每個資料庫各問一次，三個一起問。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, rows, st } from "../../kernel/db.ts";
import { type HomeTree, addDays, iso, streakOf, treeStage, twDay } from "../../shared.ts";
import type { Today } from "./tasks.ts";

export type Mine = {
  today: Today;
  tree: Omit<HomeTree, "goal">;
  /** 沒看完的，最近的在前面。 */
  open: OpenRow[];
  /** 看過幾秒、看完幾支（新會員三步用）。 */
  total: Total;
  /** 今天的果實記過了沒。 */
  fruit: boolean;
};
export type OpenRow = { play_id: string; course_id: string; pos_sec: number | null; pct: number };
export type Total = { seconds: number; lessons: number };
/** 首頁和「我的」都要的四句：哪幾天有看課、哪幾天有澆水、沒看完的、看過多少。 */
export const daysStmt = (c: Ctx, me: string): Stmt => st(c.watch, "SELECT day, seconds FROM watch_days WHERE member_id = ? AND seconds > 0 ORDER BY day DESC LIMIT 1500", me);
export const cameStmt = (c: Ctx, me: string): Stmt => st(c.db, "SELECT day FROM day_done WHERE member_id = ? AND what = 'water'", me);
/** 只打開沒有看的不算；從「學習中」拿掉的那門課也不列。 */
export const openStmt = (c: Ctx, me: string, startPct: number): Stmt =>
  st(
    c.watch,
    `SELECT play_id, course_id, pos_sec, pct FROM watch w WHERE member_id = ?1 AND done_at IS NULL AND pct >= ?2
       AND NOT EXISTS (SELECT 1 FROM course_state s WHERE s.member_id = ?1 AND s.course_id = w.course_id AND s.hidden = 1)
     ORDER BY last_at DESC LIMIT 30`,
    me, startPct,
  );
export const totalStmt = (c: Ctx, me: string): Stmt => st(c.watch, "SELECT seconds, lessons FROM learn_totals WHERE member_id = ?", me);
export type Learned = { seconds: number; lessons: number; streak: number };
/** 學習數字（學了多久、看完幾堂、連續幾天）：每個人的個人頁都有，沒登入也看得到（杜杜龍 2026-12-28）。看了哪些課不在這裡，只有本人和他同意的人看得到。 */
export async function learnedOf(c: Ctx, id: string): Promise<Learned> {
  const [[days, totals], came] = await Promise.all([many<[{ day: string }, Total]>(c.watch, daysStmt(c, id), totalStmt(c, id)), rows<{ day: string }>(c.db, "SELECT day FROM day_done WHERE member_id = ? AND what = 'water'", id)]);
  return learnedIn(days, came, totals[0], twDay(c.ms));
}
export const learnedIn = (days: readonly { day: string }[], came: readonly { day: string }[], t: Total | undefined, today: string): Learned => ({
  seconds: t?.seconds ?? 0, lessons: t?.lessons ?? 0, streak: streakOf(new Set([...days, ...came].map((x) => x.day)), today),
});
export async function mineOf(c: Ctx, me: string): Promise<Mine> {
  const today = twDay(c.ms);
  const { startPct } = await c.settings("learn");
  /** 台灣今天零點（資料庫存世界時間）。 */
  const start = iso(Date.parse(`${today}T00:00:00Z`) - 8 * 3600_000);
  const [[days, open, done, totals], [did, orders, comments], reels] = await Promise.all([
    many<[{ day: string; seconds: number }, OpenRow, { play_id: string; done_at: string }, Total]>(
      c.watch,
      daysStmt(c, me),
      openStmt(c, me, startPct),
      st(c.watch, "SELECT play_id, done_at FROM watch WHERE member_id = ? AND done_at IS NOT NULL", me),
      totalStmt(c, me),
    ),
    many<[{ day: string; what: string; n: number }, { course_id: string }, { n: number }]>(
      c.db,
      st(c.db, "SELECT day, what, n FROM day_done WHERE member_id = ?1 AND (day = ?2 OR what IN ('water', 'fruit'))", me, today),
      st(c.db, "SELECT course_id FROM orders WHERE member_id = ? AND at >= ? AND state <> 'back'", me, start),
      st(c.db, "SELECT COUNT(*) AS n FROM comments WHERE member_id = ? AND created_at >= ?", me, start),
    ),
    rows<{ n: number }>(c.events, "SELECT COUNT(*) AS n FROM reel_me WHERE member_id = ? AND at >= ? AND views > 0", me, start),
  ]);
  const came = new Set([...days.map((d) => d.day), ...did.filter((d) => d.what === "water").map((d) => d.day)]);
  const seconds = days.find((d) => d.day === today)?.seconds ?? 0;
  const total = totals[0] ?? { seconds: 0, lessons: 0 };
  return {
    today: {
      seconds, reels: reels[0]?.n ?? 0, orders: orders.map((o) => o.course_id), comments: comments[0]?.n ?? 0,
      finished: new Map(done.map((d) => [d.play_id, twDay(Date.parse(d.done_at))])), did: new Map(did.filter((d) => d.day === today).map((d) => [d.what, d.n])),
    },
    tree: {
      minutes: Math.floor(seconds / 60), streak: streakOf(came, today), days: came.size, fruits: did.filter((d) => d.what === "fruit").length,
      watered: did.some((d) => d.what === "water" && d.day === today), stage: treeStage(total.seconds), week: Array.from({ length: 7 }, (_, i) => came.has(addDays(today, i - 6))),
    },
    open, total, fruit: did.some((d) => d.what === "fruit" && d.day === today),
  };
}
