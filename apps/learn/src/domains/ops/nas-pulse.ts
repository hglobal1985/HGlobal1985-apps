/** NAS 每次同步時回報的現況：只留最新的一份。 */
import type { Base } from "../../kernel/base.ts";
import { parse, row, type Stmt, st } from "../../kernel/db.ts";
import { cleanPulse, type NasPulse } from "../../shared.ts";

export const pulseStmt = (b: Base, now: unknown): Stmt =>
  st(b.db, "INSERT INTO nas_pulse (id, at, now_json) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, now_json = excluded.now_json", b.now, JSON.stringify(cleanPulse(now)));
export async function pulseNow(b: Base): Promise<(NasPulse & { at: string }) | null> {
  const r = await row<{ at: string; now_json: string }>(b.db, "SELECT at, now_json FROM nas_pulse WHERE id = 1");
  return r && { ...cleanPulse(parse(r.now_json, {})), at: r.at };
}
