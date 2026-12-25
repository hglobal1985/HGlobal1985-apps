/** 首頁要的個人資料：看課、澆水、今天做了什麼。每個資料庫各問一次，三個一起問。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { type HomeTree, addDays, iso, streakOf, treeStage, twDay } from "../../shared.ts";
import type { Today } from "./tasks.ts";

export type Mine = {
  today: Today;
  tree: Omit<HomeTree, "goal">;
  /** 沒看完的，最近的在前面。 */
  open: { play: string; course: string; pos: number; pct: number }[];
  /** 看過幾秒、看完幾支（新會員三步用）。 */
  total: { seconds: number; lessons: number };
  /** 今天的果實記過了沒。 */
  fruit: boolean;
};
type Watch = { play_id: string; course_id: string; pos_sec: number; pct: number };
export async function mineOf(c: Ctx, me: string): Promise<Mine> {
  const today = twDay(c.ms);
  /** 台灣今天零點（資料庫存世界時間）。 */
  const start = iso(Date.parse(`${today}T00:00:00Z`) - 8 * 3600_000);
  const [[days, open, done, totals], [did, orders, comments], reels] = await Promise.all([
    many<[{ day: string; seconds: number }, Watch, { play_id: string; done_at: string }, { seconds: number; lessons: number }]>(
      c.watch,
      st(c.watch, "SELECT day, seconds FROM watch_days WHERE member_id = ? AND seconds > 0 ORDER BY day DESC LIMIT 1500", me),
      st(c.watch, "SELECT play_id, course_id, pos_sec, pct FROM watch WHERE member_id = ? AND done_at IS NULL ORDER BY last_at DESC LIMIT 30", me),
      st(c.watch, "SELECT play_id, done_at FROM watch WHERE member_id = ? AND done_at IS NOT NULL", me),
      st(c.watch, "SELECT seconds, lessons FROM learn_totals WHERE member_id = ?", me),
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
    open: open.map((w) => ({ play: w.play_id, course: w.course_id, pos: w.pos_sec, pct: w.pct })),
    total, fruit: did.some((d) => d.what === "fruit" && d.day === today),
  };
}
