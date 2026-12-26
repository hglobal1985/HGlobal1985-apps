/**
 * 每天把全部要留的資料備份一份：一張表一張表讀，存成壓縮檔放在檔案桶的 backup/<編號>/。
 * 做到一半時間到了、程式更新了都沒關係：每做完一張表就記下來，下一輪接著做。
 */
import { type BackupFile, type BackupTable, iso, keepBackups, rowsIn } from "../../../shared.ts";
import { pack, readPage, shapeOf } from "../../../../../../packages/shared/src/backup-io.ts";
import { parse, row, rows, run } from "../../../kernel/db.ts";
import { enqueue, type Job, type JobOut } from "../../../kernel/jobs.ts";
import { allTables, dbOf } from "../../../kernel/tables.ts";

export const folder = (id: string): string => `backup/${id}/`;
/** 一段先讀幾筆；讀起來不大就一次多讀一點。 */
const START = 50;
const MOST = 4000;
/** 一段大約多少字（壓縮前）。 */
const SMALL = 1_000_000;
const BIG = 3_000_000;

/** 要備份的表。only＝只備份這幾張（還原之前先存一份用的）。 */
export const backedUp = (only?: readonly string[]): string[] => Object.entries(allTables()).filter(([t, r]) => r.backup === true && (!only || only.includes(t))).map(([t]) => t);

export async function makeBackup(j: Job, p: { id: string; only?: string[] }): Promise<JobOut> {
  await run(j.db, "INSERT OR IGNORE INTO backups (id, at) VALUES (?, ?)", p.id, iso(Date.now()));
  const had = await row<{ done_at: string | null; state_json: string }>(j.db, "SELECT done_at, state_json FROM backups WHERE id = ?", p.id);
  if (!had || had.done_at) return { note: "已經備份好了" };
  const got = new Map(parse<BackupTable[]>(had.state_json, []).map((t) => [t.t, t]));
  const names = backedUp(p.only);
  const save = (done: boolean) => {
    const list = [...got.values()];
    const files = list.flatMap((t) => t.files);
    return run(j.db, "UPDATE backups SET state_json = ?, rows = ?, bytes = ?, done_at = ? WHERE id = ?", JSON.stringify(list), files.reduce((a, f) => a + f.n, 0), files.reduce((a, f) => a + f.b, 0), done ? iso(Date.now()) : null, p.id);
  };
  for (const name of names) {
    if (got.get(name)?.done) continue;
    const { db = "db" } = allTables()[name]!;
    const s = await shapeOf(dbOf(j.env, db), name);
    if (!s?.pk.length) throw new Error(`${name} 沒有主鍵，沒辦法備份`);
    const t: BackupTable = got.get(name) ?? { db, t: name, cols: s.cols, pk: s.pk, files: [] };
    got.set(name, t);
    for (let limit = START; ; ) {
      const list = await readPage(dbOf(j.env, db), name, t, t.after, limit);
      if (list.length) {
        const text = await pack(name, t.cols, list);
        const file: BackupFile = { f: `${name}.${t.files.length + 1}.gz`, n: list.length, b: text.byteLength };
        await j.env.MEDIA.put(folder(p.id) + file.f, text, { httpMetadata: { contentType: "application/gzip" } });
        t.files.push(file);
        t.after = t.pk.map((k) => list.at(-1)![t.cols.indexOf(k)]!);
      }
      if (list.length < limit) break;
      const size = JSON.stringify(list).length;
      limit = size < SMALL ? Math.min(MOST, limit * 3) : size > BIG ? Math.max(20, limit >> 1) : limit;
      if (j.left() < 60_000) {
        await save(false);
        return { again: 1, note: `備份到第 ${got.size} 種，一共 ${names.length} 種` };
      }
    }
    delete t.after;
    t.done = true;
    await save(false);
    if (j.left() < 60_000 && name !== names.at(-1)) return { again: 1, note: `備份到第 ${got.size} 種，一共 ${names.length} 種` };
  }
  await writeManifest(j, p.id, [...got.values()]);
  await save(true);
  const n = await cleanBackups(j);
  const total = [...got.values()].reduce((a, t) => a + rowsIn(t), 0);
  return { note: `${got.size} 種、${total.toLocaleString("en-US")} 筆${n ? `；清掉過期的 ${n} 份` : ""}` };
}
/** 資料庫整個不見的時候，光靠這一份也看得懂檔案裡是什麼。 */
export const writeManifest = (j: Job, id: string, tables: readonly BackupTable[]): Promise<unknown> =>
  j.env.MEDIA.put(`${folder(id)}manifest.json`, JSON.stringify({ v: 1, id, sha: j.env.GIT_SHA ?? "", tables }), { httpMetadata: { contentType: "application/json" } });
/** 過期的刪掉。沒有做完、放了兩天的也刪。 */
async function cleanBackups(j: Job): Promise<number> {
  const list = await rows<{ id: string; at: string; done_at: string | null }>(j.db, "SELECT id, at, done_at FROM backups");
  const keep = keepBackups(list.filter((x) => x.done_at));
  const cut = iso(Date.now() - 2 * 86_400_000);
  const old = list.filter((x) => (x.done_at ? !keep.has(x.id) : x.at < cut));
  for (const x of old) {
    for (;;) {
      const page = await j.env.MEDIA.list({ prefix: folder(x.id), limit: 1000 });
      if (page.objects.length) await j.env.MEDIA.delete(page.objects.map((o) => o.key));
      if (!page.truncated) break;
    }
    await run(j.db, "DELETE FROM backups WHERE id = ?", x.id);
  }
  return old.length;
}
/** 每天凌晨、按「現在備份一次」：排一件背景工作。 */
export const startBackup = (b: Parameters<typeof enqueue>[0], id: string): Promise<void> => enqueue(b, { kind: "ops.backup", key: `backup:${id}`, payload: { id } });
