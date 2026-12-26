/**
 * 每月演練：拿最新的備份真的放回去一次，確定救得回來。
 * 一張表一張表放進暫時表，每一筆讀出來和備份比對，對完就刪掉；正式的資料完全不碰。
 */
import { rowsIn } from "../../../../packages/shared/src/backup.ts";
import { compareRows, emptyCopy, putRows, shapeOf } from "../../../../packages/shared/src/backup-io.ts";
import type { Ctx } from "../env.ts";
import { batch, row, rows, st } from "../lib/db.ts";
import { dbOf, type Left, readFile, readManifest, STOP, what } from "./store.ts";

const PRE = "drill_";
type State = { at: number; file: number; n: number; bad: string[]; made: boolean };
const run = (c: Ctx, sql: string): Promise<unknown> => c.vault.prepare(sql).run();

/** 回結果；null＝時間到了，下一輪接著做。 */
export async function drill(c: Ctx, r: { id: string; backup_id: string; state_json: string }, left: Left): Promise<{ ok: boolean; note: string } | null> {
  const s: State = { at: 0, file: 0, n: 0, bad: [], made: false, ...(JSON.parse(r.state_json) as Partial<State>) };
  const m = await readManifest(c, r.backup_id);
  if (!m) return { ok: false, note: `找不到 ${r.backup_id} 這一份備份` };
  const list = m.tables;
  const save = () => batch(c.vault, [st("UPDATE restores SET state_json = ?, n = ?, note = ? WHERE id = ?", JSON.stringify(s), s.n, `演練到第 ${s.at + 1} 種，一共 ${list.length} 種`, r.id)]);
  // 上一輪沒做完留下來的暫時表，不是現在要接著用的就刪掉
  const using = s.made && list[s.at] ? PRE + list[s.at]!.t : "";
  for (const x of await rows<{ name: string }>(c.vault, "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'drill\\_%' ESCAPE '\\'")) if (x.name !== using) await run(c, `DROP TABLE IF EXISTS "${x.name}"`);
  for (; s.at < list.length; s.at++, s.file = 0, s.made = false) {
    const t = list[s.at]!;
    const shape = await shapeOf(dbOf(c, t.db), t.t);
    if (!shape) {
      s.bad.push(`${what(t)}：現在的網站沒有這張表`);
      continue;
    }
    if (!s.made) {
      await run(c, emptyCopy(PRE + t.t, shape));
      s.made = true;
    }
    for (; s.file < t.files.length; s.file++) {
      if (left() < STOP) {
        await save();
        return null;
      }
      const f = t.files[s.file]!;
      const { cols, rows: data } = await readFile(c, r.backup_id, f.f);
      await putRows(c.vault, PRE + t.t, { ...shape, refs: [] }, cols, data, "missing");
      const no = await compareRows(c.vault, PRE + t.t, shape, cols, data);
      const lost = no.missing.length + no.changed.length + Math.abs(f.n - data.length);
      if (lost) s.bad.push(`${what(t)}有 ${lost} 筆還原不回來`);
      s.n += data.length - no.missing.length - no.changed.length;
    }
    const now = (await row<{ n: number }>(c.vault, `SELECT COUNT(*) n FROM "${PRE + t.t}"`))?.n ?? 0;
    if (now !== rowsIn(t) && !s.bad.some((x) => x.startsWith(what(t)))) s.bad.push(`${what(t)}應該有 ${rowsIn(t)} 筆，只還原出 ${now} 筆`);
    await run(c, `DROP TABLE IF EXISTS "${PRE + t.t}"`);
  }
  await save();
  const ok = !s.bad.length && s.n > 0;
  return { ok, note: ok ? `${list.length} 種資料、${s.n.toLocaleString("en-US")} 筆，每一筆都還原得回來` : (s.bad.slice(0, 5).join("；") || "備份裡是空的").slice(0, 500) };
}
