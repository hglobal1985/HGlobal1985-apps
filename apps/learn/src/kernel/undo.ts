/**
 * 復原：按了就生效，不再問「確定嗎」；要還原的內容先存起來，畫面上五秒內可以按「復原」
 * （伺服器多留 10 分鐘，網路慢的人也來得及）。怎麼還原由各區在 undos 登記。
 * 會員中心改的東西，要還原什麼它自己留著：編號是「種類:代號」（id.batch:<批號>），這裡不用存，能不能復原也由它判斷。
 */
import type { Ctx } from "./ctx.ts";
import { type Stmt, parse, row, run, st } from "./db.ts";
import { fail, newId } from "./http.ts";
import { iso, isSuper } from "../shared.ts";

export type UndoRun = (c: Ctx, data: never) => Promise<void>;
export type Undos = Record<string, UndoRun>;
/** 只有這幾種是別的地方（會員中心）自己留著、也自己檢查能不能復原的；其他的一律要找得到自己剛剛留下的那一筆。 */
const KEPT_ELSEWHERE: readonly string[] = ["id.batch"];
/** 回給前台的：{ undo: { id, label } } → 畫面下方出現「已刪除　復原」。 */
export type UndoInfo = { id: string; label: string };

export function undoable(c: Ctx, kind: string, label: string, data: unknown): { stmt: Stmt; undo: UndoInfo } {
  const id = newId("un");
  return { undo: { id, label }, stmt: st(c.db, "INSERT INTO undo (id, by_id, at, until, kind, label, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)", id, c.me.id, c.now, iso(c.ms + 600_000), kind, label, JSON.stringify(data)) };
}
export async function runUndo(c: Ctx, id: string, undos: Undos): Promise<{ ok: true }> {
  const [kind = "", data] = id.split(":");
  if (data) {
    const how = (KEPT_ELSEWHERE.includes(kind) ? undos[kind] : undefined) ?? fail(404, "not_found", "找不到可以復原的動作");
    await how(c, data as never);
    return { ok: true };
  }
  const r = await row<{ by_id: string; until: string; kind: string; data_json: string; used_at: string | null }>(c.db, "SELECT by_id, until, kind, data_json, used_at FROM undo WHERE id = ?", id);
  if (!r || (r.by_id !== c.me.id && !isSuper(c.me))) return fail(404, "not_found", "找不到可以復原的動作");
  if (r.used_at) return { ok: true };
  if (r.until < c.now) return fail(410, "too_late", "已經超過可以復原的時間");
  const how = undos[r.kind];
  if (!how) return fail(500, "error", "這個動作不能復原");
  // 先佔住再做，連按兩下也只還原一次。
  if (!(await run(c.db, "UPDATE undo SET used_at = ? WHERE id = ? AND used_at IS NULL", c.now, id))) return { ok: true };
  try {
    await how(c, parse(r.data_json, null) as never);
  } catch (e) {
    // 這次沒有還原成功：放開，讓他可以再按一次（不可以下一次回「好了」卻什麼都沒做）。
    await run(c.db, "UPDATE undo SET used_at = NULL WHERE id = ?", id);
    throw e;
  }
  return { ok: true };
}
