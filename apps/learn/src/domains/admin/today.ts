/** 「今天」：要人決定的事（各區在 domain.ts 的 todos 登記）、主動提醒、正在幫你做的事、網站狀態。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { jobLabel } from "../../kernel/jobs.ts";
import { type Doing, type TodayPage, iso, isHq, isSuper } from "../../shared.ts";
import { watchList } from "../notices/owner.ts";
import { myTodos } from "../notices/todo.ts";
import { siteState } from "../ops/state.ts";

export async function today(c: Ctx): Promise<TodayPage> {
  const boss = isSuper(c.me);
  const [todo, alerts, work, site] = await Promise.all([myTodos(c), boss ? watchList(c) : [], isHq(c.me) ? doing(c) : [], boss ? siteState(c) : null]);
  return { ...todo, alerts: alerts.filter((w) => w.n > 0 && !w.off), doing: work, site };
}

/** 慢慢做的背景工作（影片、AI、匯入）現在做到哪裡；發通知、推播這種幾秒就好的不列。 */
export async function doing(c: Ctx): Promise<Doing[]> {
  type Live = { kind: string; run: number; wait: number; since: string; note: string };
  const live = await rows<Live>(
    c.db,
    "SELECT kind, SUM(status = 'run') AS run, SUM(status = 'wait') AS wait, MIN(created_at) AS since, MAX(note) AS note FROM jobs WHERE status IN ('run', 'wait') AND lane = 'heavy' GROUP BY kind",
  );
  if (!live.length) return [];
  // 這一批做完幾件：一批通常是同時排進來的，所以從「還沒做完的裡面最早那一件」往前一個小時開始算。
  const ended = await many<{ status: string; n: number }[]>(
    c.db,
    ...live.map((j) => st(c.db, "SELECT status, COUNT(*) AS n FROM jobs WHERE kind = ? AND status IN ('done', 'fail') AND created_at >= ? GROUP BY status", j.kind, iso(Date.parse(j.since) - 3600_000))),
  );
  return live
    .map((j, i): Doing => {
      const n = (s: string) => ended[i]!.find((r) => r.status === s)?.n ?? 0;
      return { kind: j.kind, label: jobLabel(j.kind), done: n("done"), total: n("done") + n("fail") + j.run + j.wait, bad: n("fail"), note: j.note, since: j.since };
    })
    .filter((j) => j.label)
    .sort((a, b) => b.total - a.total);
}
