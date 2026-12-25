/**
 * 把某一天的備份放回去。順序：先把現在的樣子存一份 → 一份檔案一份檔案放回去 → 這段時間合併、刪除過的帳號再做一次 → 全站換成新的內容。
 * 只會補回不見的、（選了才）換回改過的；那一天之後才新增的資料不會動。
 */
import { type BackupTable, BEFORE, iso, NO_RESTORE, parentsFirst, type RestoreMode } from "../../../shared.ts";
import { putRows, type Shape, shapeOf, unpack } from "../../../../../../packages/shared/src/backup-io.ts";
import { auditBy } from "../../../kernel/audit.ts";
import type { Base } from "../../../kernel/base.ts";
import { parse, row, run, write } from "../../../kernel/db.ts";
import type { Job, JobOut } from "../../../kernel/jobs.ts";
import { allTables, dbOf, mergeMember, removeMember, type DbName } from "../../../kernel/tables.ts";
import { bump } from "../../../kernel/versions.ts";
import { backedUp, folder, makeBackup } from "./make.ts";

type State = { tables: string[]; label: string; mode: RestoreMode; saved?: boolean; order?: string[]; at?: number; file?: number; added?: number; changed?: number; left?: number };
export const tablesOf = async (b: Base, id: string): Promise<BackupTable[]> => parse<BackupTable[]>((await row<{ state_json: string }>(b.db, "SELECT state_json FROM backups WHERE id = ? AND done_at IS NOT NULL", id))?.state_json, []);
export async function readFile(b: Base, id: string, f: string): ReturnType<typeof unpack> {
  const file = await b.env.MEDIA.get(folder(id) + f);
  if (!file) throw new Error(`備份檔不見了：${f}`);
  return unpack(await file.arrayBuffer());
}
/** 現在的表長什麼樣子（同一次工作只問一次）。 */
export async function shapesOf(b: Base, names: readonly string[]): Promise<Map<string, Shape>> {
  const out = new Map<string, Shape>();
  await Promise.all(
    names.map(async (t) => {
      const s = await shapeOf(dbOf(b.env, allTables()[t]?.db), t);
      if (s) out.set(t, s);
    }),
  );
  return out;
}
export async function restoreJob(j: Job, p: { id: string }): Promise<JobOut> {
  const r = await row<{ backup_id: string; by_id: string; done_at: string | null; state_json: string }>(j.db, "SELECT backup_id, by_id, done_at, state_json FROM restores WHERE id = ?", p.id);
  if (!r || r.done_at) return { note: "已經做完了" };
  const s = parse<State>(r.state_json, { tables: [], label: "", mode: "missing" });
  const save = (note: string) => run(j.db, "UPDATE restores SET state_json = ?, n = ?, note = ? WHERE id = ?", JSON.stringify(s), (s.added ?? 0) + (s.changed ?? 0), note, p.id);
  if (!s.saved) {
    const out = await makeBackup(j, { id: BEFORE + p.id, only: s.tables });
    if (out?.again) {
      await save("先把現在的樣子存一份");
      return out;
    }
    s.saved = true;
  }
  const kept = await tablesOf(j, r.backup_id);
  const shapes = await shapesOf(j, s.tables);
  s.order ??= parentsFirst(s.tables.filter((t) => shapes.has(t) && !NO_RESTORE[t]), (t) => shapes.get(t)?.refs.map((x) => x.table) ?? []);
  for (s.at ??= 0; s.at < s.order.length; s.at++) {
    const t = kept.find((x) => x.t === s.order![s.at!]);
    for (s.file ??= 0; t && s.file < t.files.length; s.file++) {
      if (j.left() < 60_000) {
        await save(`放回去 ${Math.round((s.at / s.order.length) * 100)}%`);
        return { again: 1 };
      }
      const { cols, rows } = await readFile(j, r.backup_id, t.files[s.file]!.f);
      const did = await putRows(dbOf(j.env, t.db as DbName), t.t, shapes.get(t.t)!, cols, rows, s.mode);
      s.added = (s.added ?? 0) + did.added;
      s.changed = (s.changed ?? 0) + did.changed;
      s.left = (s.left ?? 0) + did.left;
    }
    s.file = 0;
  }
  const since = await row<{ at: string }>(j.db, "SELECT at FROM backups WHERE id = ?", r.backup_id);
  const people = await replayMembers(j, since?.at ?? j.now, p.id);
  const did = [s.added ? `補回 ${s.added} 筆` : "", s.changed ? `換回 ${s.changed} 筆` : ""].filter(Boolean).join("、") || "都還在，沒有東西要放";
  const note = [`${s.label}：${did}`, s.left ? `${s.left} 筆放不回去（它所屬的已經不在了，或現在有同名的）` : "", people ? `${people} 個後來合併或刪除的帳號也照樣處理好了` : ""].filter(Boolean).join("；");
  await write(j.db, [
    bump(j.db, "catalog", "settings", "people", "centers", "reels"),
    auditBy(j, r.by_id, "backup.restore", "backup", r.backup_id, note),
    j.db.prepare("UPDATE restores SET done_at = ?, ok = 1, n = ?, note = ?, state_json = ? WHERE id = ?").bind(iso(Date.now()), (s.added ?? 0) + (s.changed ?? 0), note, JSON.stringify(s), p.id),
  ]);
  return { note };
}
/** 那一天以後合併、刪除過的帳號：放回來的舊資料照樣再合併、再刪一次。合併以後又拆回去的不算。 */
async function replayMembers(j: Job, since: string, key: string): Promise<number> {
  const gone = new Set<string>();
  const merged = new Map<string, string>();
  for (let after = 0; ; ) {
    const list = await j.roster.events(after, 500);
    for (const e of list) {
      after = Math.max(after, e.seq);
      if (e.at < since || !e.member) continue;
      if (e.kind === "deleted") gone.add(e.member);
      else if (e.kind === "merged" && e.other) merged.set(e.member, e.other);
      else if (e.kind === "split") merged.delete(e.member);
    }
    if (list.length < 500) break;
  }
  const tables = Object.fromEntries(Object.entries(allTables()).filter(([t]) => backedUp().includes(t)));
  for (const [from, to] of merged) await mergeMember(j.env, tables, from, to, `${key}:${from}`, iso(Date.now()));
  for (const id of gone) await removeMember(j.env, tables, id);
  return merged.size + gone.size;
}
