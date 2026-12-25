/**
 * 每月演練：拿最新的備份真的還原一次，確定救得回來。
 * 一張表一張表放進另一個資料庫的暫時表，每一筆讀出來和備份比對，對完就刪掉；正式的資料完全不碰。成功或失敗都通知一次。
 */
import { iso, rowsIn } from "../../../shared.ts";
import { compareRows, emptyCopy, putRows, shapeOf } from "../../../../../../packages/shared/src/backup-io.ts";
import type { Base } from "../../../kernel/base.ts";
import { parse, row, rows, run, write, st } from "../../../kernel/db.ts";
import { enqueue, type Job, type JobOut } from "../../../kernel/jobs.ts";
import { notify } from "../../../kernel/notify.ts";
import { holders } from "../../../kernel/org.ts";
import { allTables, dbOf } from "../../../kernel/tables.ts";
import { readFile, tablesOf } from "./restore.ts";

const LINK = "/admin/backups";
const PRE = "drill_";
type State = { at?: number; file?: number; n?: number; bad?: string[]; made?: boolean };

/** 開始一次演練（id 一樣的不會重複做）。 */
export async function startDrill(b: Base, id: string, by = ""): Promise<string | null> {
  const last = await row<{ id: string }>(b.db, "SELECT id FROM backups WHERE done_at IS NOT NULL AND id NOT LIKE 'before-%' ORDER BY at DESC LIMIT 1");
  if (!last) return null;
  await run(b.db, "INSERT OR IGNORE INTO restores (id, kind, backup_id, by_id, at) VALUES (?, 'drill', ?, ?, ?)", id, last.id, by, iso(Date.now()));
  await enqueue(b, { kind: "ops.drill", key: `drill:${id}`, payload: { id } });
  return last.id;
}
export async function drillJob(j: Job, p: { id: string }): Promise<JobOut> {
  const r = await row<{ backup_id: string; done_at: string | null; state_json: string }>(j.db, "SELECT backup_id, done_at, state_json FROM restores WHERE id = ?", p.id);
  if (!r || r.done_at) return { note: "已經做完了" };
  const s = parse<State>(r.state_json, {});
  const list = await tablesOf(j, r.backup_id);
  const save = () => run(j.db, "UPDATE restores SET state_json = ?, n = ?, note = ? WHERE id = ?", JSON.stringify(s), s.n ?? 0, `演練到第 ${(s.at ?? 0) + 1} 種，一共 ${list.length} 種`, p.id);
  // 上一輪沒做完留下來的暫時表，不是現在要接著用的就刪掉。
  const using = s.made ? PRE + list[s.at ?? 0]?.t : "";
  for (const x of await rows<{ name: string }>(j.events, "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'drill\\_%' ESCAPE '\\'")) if (x.name !== using) await run(j.events, `DROP TABLE IF EXISTS "${x.name}"`);
  s.bad ??= [];
  for (s.at ??= 0; s.at < list.length; s.at++) {
    const t = list[s.at]!;
    const what = allTables()[t.t]?.what ?? t.t;
    const shape = await shapeOf(dbOf(j.env, allTables()[t.t]?.db), t.t);
    if (shape) {
      const plain = { ...shape, refs: [] };
      if (!s.made) {
        await run(j.events, `DROP TABLE IF EXISTS "${PRE + t.t}"`);
        await run(j.events, emptyCopy(PRE + t.t, shape));
        s.made = true;
      }
      for (s.file ??= 0; s.file < t.files.length; s.file++) {
        if (j.left() < 60_000) {
          await save();
          return { again: 1 };
        }
        const f = t.files[s.file]!;
        const { cols, rows: data } = await readFile(j, r.backup_id, f.f);
        await putRows(j.events, PRE + t.t, plain, cols, data, "missing");
        const no = await compareRows(j.events, PRE + t.t, plain, cols, data);
        const lost = no.missing.length + no.changed.length + Math.abs(f.n - data.length);
        if (lost) s.bad.push(`${what}有 ${lost} 筆還原不回來`);
        s.n = (s.n ?? 0) + data.length - no.missing.length - no.changed.length;
      }
      const now = (await row<{ n: number }>(j.events, `SELECT COUNT(*) n FROM "${PRE + t.t}"`))?.n ?? 0;
      if (now !== rowsIn(t) && !s.bad.some((x) => x.startsWith(what))) s.bad.push(`${what}應該有 ${rowsIn(t)} 筆，只還原出 ${now} 筆`);
      await run(j.events, `DROP TABLE IF EXISTS "${PRE + t.t}"`);
    } else s.bad.push(`${what}：現在的網站沒有這張表`);
    Object.assign(s, { file: 0, made: false });
    await save();
  }
  const ok = !s.bad.length && !!list.length;
  const note = ok ? `${list.length} 種資料、${(s.n ?? 0).toLocaleString("en-US")} 筆，每一筆都還原得回來` : (s.bad.slice(0, 5).join("；") || "備份裡是空的").slice(0, 500);
  await write(j.db, [st(j.db, "UPDATE restores SET done_at = ?, ok = ?, n = ?, note = ? WHERE id = ?", iso(Date.now()), ok ? 1 : 0, s.n ?? 0, note, p.id)]);
  await notify(j, { type: "drill", to: await holders(j, ["super_admin"]), title: ok ? "還原演練成功，備份救得回來" : "還原演練沒有成功", body: note, link: LINK });
  return { note };
}
