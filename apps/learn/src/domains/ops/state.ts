/** 網站現在的樣子：速度、錯誤、花費（「今天」的小卡和健康看板共用）。 */
import type { Base } from "../../kernel/base.ts";
import { row, rows } from "../../kernel/db.ts";
import { type SiteState, type SpeedKind, speedAt, twDay } from "../../shared.ts";
import { costToday } from "./cost.ts";

const DAY = 86_400_000;
/** 某一種速度這幾天的格子。 */
export const speedBoxes = (b: Base, kind: SpeedKind, from: string) => rows<{ day: string; b: number; n: number }>(b.events, "SELECT day, b, n FROM speed_days WHERE kind = ? AND day >= ?", kind, from);

export async function siteState(b: Base): Promise<SiteState> {
  const now = Date.now();
  const day = twDay(now);
  const [speed, cost, bad] = await Promise.all([
    speedBoxes(b, "open", twDay(now - 2 * DAY)),
    costToday(b).catch(() => null),
    row<{ n: number }>(b.db, "SELECT COALESCE(SUM(n), 0) AS n FROM errors WHERE day = ?", day),
  ]);
  const mine = speed.filter((x) => x.day === day);
  // 今天還沒幾個人打開過（清晨）：用這三天的。
  const few = mine.reduce((a, x) => a + x.n, 0) < 20;
  return { openSec: speedAt(few ? speed : mine, 0.5), errors: bad?.n ?? 0, cost };
}
