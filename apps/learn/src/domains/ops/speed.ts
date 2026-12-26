/** 會員真的感受到的速度、發生過幾次斷線和卡住：前台量到就送來，只加一格的次數，不存是誰。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { daysAgo, isSpeed, type MishapKind, type MishapLine, mishapLine, MISHAPS, SPEED_KINDS, type SpeedKind, type SpeedLine, speedBox, speedLine, twDay } from "../../shared.ts";

/** POST /speed { list: [{ k: "open", ms: 1200 }] } */
export async function postSpeed(c: Ctx): Promise<{ ok: true }> {
  const { list } = await c.body<{ list?: { k?: unknown; ms?: unknown }[] }>();
  const good = (Array.isArray(list) ? list : []).slice(0, 10).filter((x): x is { k: SpeedKind | MishapKind; ms: number } => isSpeed(x?.k) && typeof x.ms === "number" && x.ms > 0 && x.ms < 120_000);
  const key = `speed:${c.ip}`;
  const n = c.mem.note<number>(key) ?? 0;
  // 同一個地方（整個會場的 Wi-Fi）一分鐘最多收 60 次：夠看出快慢了，也不會被洗。
  if (good.length && n < 60) {
    c.mem.keep(key, n + 1, 60_000);
    c.after(write(c.events, good.map((x) => st(c.events, "INSERT INTO speed_days (day, kind, b, n) VALUES (?, ?, ?, 1) ON CONFLICT(kind, day, b) DO UPDATE SET n = n + 1", twDay(c.ms), x.k, speedBox(x.ms)))), "記錄速度");
  }
  return { ok: true };
}
export type SpeedBox = { kind: string; day: string; b: number; n: number };
/** 這幾種、從哪一天開始的格子。 */
export const speedBoxes = (b: Base, kinds: readonly string[], from: string): Promise<SpeedBox[]> =>
  rows<SpeedBox>(b.events, "SELECT kind, day, b, n FROM speed_days WHERE kind IN (SELECT value FROM json_each(?)) AND day >= ?", JSON.stringify(kinds), from);
/** 最近 n 天：每一種速度一條線、每一種狀況發生幾次。 */
export async function speedLines(b: Base, n = 14): Promise<{ speed: SpeedLine[]; mishaps: MishapLine[] }> {
  const [kinds, bad] = [Object.keys(SPEED_KINDS) as SpeedKind[], Object.keys(MISHAPS) as MishapKind[]];
  const list = await speedBoxes(b, [...kinds, ...bad], daysAgo(Math.max(n, 3) - 1, b.ms));
  const of = (k: string) => list.filter((x) => x.kind === k);
  return { speed: kinds.map((k) => speedLine(k, of(k), twDay(b.ms), n)), mishaps: bad.map((k) => mishapLine(k, of(k), twDay(b.ms), n)) };
}
