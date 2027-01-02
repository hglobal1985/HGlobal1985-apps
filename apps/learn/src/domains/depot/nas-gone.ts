/**
 * NAS 上刪掉的影片自動下架（杜杜龍 2027-01-02）。
 * 只是收起來：標籤、分類、讚都還在，檔案放回資料夾就會自己回來（nas.ts 再收到那一支時打開）。不通知會員。
 * 一次不見太多，多半是 NAS 或同步出問題，不是真的要刪：先不動，等管理員在「NAS 影片庫」確認。
 */
import { DEPOT, type FilmsGone, iso } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, row, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { AWAY } from "../locker/edit.ts";
import { nasBody, refOf } from "./nas.ts";

/** 十支以內直接下架：本來就沒幾支時，刪兩支也會超過兩成。 */
const FEW = 10;
/** 連續三輪沒再說，就是已經好了。 */
const freshAfter = async (b: Base): Promise<string> => iso(b.ms - (await b.settings("nas")).every * 3 * 60_000);
const OK_FOR = 86_400_000;
type Hold = { n: number; total: number; at: string; ok_n: number; ok_at: string | null };
const holdOf = (b: Base): Promise<Hold | null> => row<Hold>(b.db, "SELECT n, total, at, ok_n, ok_at FROM nas_watch WHERE id = 1");
const agreed = (b: Base, h: Hold | null, n: number): boolean => Boolean(h?.ok_at && h.ok_at > iso(b.ms - OK_FOR) && n <= h.ok_n);

/** POST /depot/nas/gone { ids, n, total }：n＝這次一共不見幾支、total＝原本登記幾支。hold＝先不下架，下一輪再問。 */
export async function nasGone(c: Ctx): Promise<{ hold: boolean; n: number }> {
  const b = await nasBody<{ ids?: unknown; n?: unknown; total?: unknown }>(c, 200_000);
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string").slice(0, 500);
  const [n, total] = [Math.max(ids.length, Math.round(Number(b.n) || 0)), Math.round(Number(b.total) || 0)];
  if (n > FEW && n > (total * (await c.settings("nas")).gonePct) / 100 && !agreed(c, await holdOf(c), n)) {
    await run(c.db, "INSERT INTO nas_watch (id, n, total, at) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET n = excluded.n, total = excluded.total, at = excluded.at", n, total, c.now);
    return { hold: true, n: 0 };
  }
  const off = await run(c.db, `UPDATE locker_files SET deleted_at = ?, deleted_by = '${AWAY}' WHERE owner_id = ? AND src_ref IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`, c.now, DEPOT, JSON.stringify(ids.map(refOf)));
  if (off) await write(c.db, [bump(c.db, "reels")]);
  return { hold: false, n: off };
}

/** 行動大學現在有幾支 NAS 上的影片（「;」就排在「:」後面，這樣寫用得到索引）。 */
export const nasLive = async (b: Base): Promise<number> => (await row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM locker_files WHERE src_ref >= 'nas:' AND src_ref < 'nas;' AND owner_id = ? AND deleted_at IS NULL", DEPOT))?.n ?? 0;
/** 後台看的：已經自動下架幾支；等你確認的有幾支。 */
export async function goneNow(b: Base): Promise<FilmsGone> {
  const fresh = await freshAfter(b);
  const [[off], [h]] = await many<[{ n: number }, Hold]>(
    b.db,
    st(b.db, `SELECT COUNT(*) AS n FROM locker_files WHERE deleted_at IS NOT NULL AND deleted_by = '${AWAY}' AND owner_id = ?`, DEPOT),
    st(b.db, "SELECT n, total, at, ok_n, ok_at FROM nas_watch WHERE id = 1"),
  );
  const ask = h && h.at > fresh && !agreed(b, h, h.n);
  return { off: off?.n ?? 0, ask: ask ? { n: h.n, total: h.total } : null };
}
/** POST /admin/nas/gone { n }：同意下架這麼多支，一天內有效；NAS 下一輪才真的下架。 */
export async function agreeGone(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { n } = await c.body<{ n?: unknown }>();
  const h = await holdOf(c);
  if (!h || h.n !== n) return fail(409, "changed", "數量已經變了，請重新整理再確認一次");
  const u = undoable(c, "depot.gone", `${h.n} 支會在 ${(await c.settings("nas")).every} 分鐘內下架`, {});
  await write(c.db, [st(c.db, "UPDATE nas_watch SET ok_n = n, ok_at = ?, ok_by = ? WHERE id = 1", c.now, c.me.id), audit(c, "reels.films", "reel", "", `同意下架 NAS 上已經刪掉的 ${h.n} 支微信影片`), u.stmt]);
  return { undo: u.undo };
}
export const undoGone = async (c: Ctx): Promise<void> => void (await run(c.db, "UPDATE nas_watch SET ok_n = 0, ok_at = NULL WHERE id = 1"));
