/** 會員真的感受到的速度：前台量到就送來，只加一格的次數，不存是誰。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { daysAgo, isSpeed, SPEED_KINDS, type SpeedKind, type SpeedLine, speedBox, speedLine, twDay } from "../../shared.ts";

/** POST /speed { list: [{ k: "open", ms: 1200 }] } */
export async function postSpeed(c: Ctx): Promise<{ ok: true }> {
  const { list } = await c.body<{ list?: { k?: unknown; ms?: unknown }[] }>();
  const good = (Array.isArray(list) ? list : []).slice(0, 10).filter((x): x is { k: SpeedKind; ms: number } => isSpeed(x?.k) && typeof x.ms === "number" && x.ms > 0 && x.ms < 120_000);
  const key = `speed:${c.ip}`;
  const n = c.mem.note<number>(key) ?? 0;
  // 同一個地方（整個會場的 Wi-Fi）一分鐘最多收 60 次：夠看出快慢了，也不會被洗。
  if (good.length && n < 60) {
    c.mem.keep(key, n + 1, 60_000);
    c.after(write(c.events, good.map((x) => st(c.events, "INSERT INTO speed_days (day, kind, b, n) VALUES (?, ?, ?, 1) ON CONFLICT(kind, day, b) DO UPDATE SET n = n + 1", twDay(c.ms), x.k, speedBox(x.ms)))), "記錄速度");
  }
  return { ok: true };
}
type Box = { kind: SpeedKind; day: string; b: number; n: number };
/** 最近 n 天的速度（三條線）。 */
export async function speedLines(b: Base, n = 14): Promise<SpeedLine[]> {
  const kinds = Object.keys(SPEED_KINDS) as SpeedKind[];
  const list = await rows<Box>(b.events, `SELECT kind, day, b, n FROM speed_days WHERE kind IN (${kinds.map(() => "?").join(", ")}) AND day >= ?`, ...kinds, daysAgo(Math.max(n, 3) - 1, b.ms));
  return kinds.map((k) => speedLine(k, list.filter((x) => x.kind === k), twDay(b.ms), n));
}
