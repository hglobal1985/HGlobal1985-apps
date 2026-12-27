/**
 * 每天把名冊和保險箱整份備份：一張表一張表讀，存成壓縮檔放在 backup/<編號>/。
 * 做到一半時間到了、程式更新了都沒關係：每做完一張表就記下來，下一分鐘接著做。
 */
import { type BackupTable, BEFORE, keepBackups } from "../../../../packages/shared/src/backup.ts";
import { readPage, shapeOf } from "../../../../packages/shared/src/backup-io.ts";
import { twDay } from "../../../../packages/shared/src/time.ts";
import type { Ctx } from "../env.ts";
import { batch, row, rows, st } from "../lib/db.ts";
import { type DbName, TABLES } from "../tables.ts";
import { dbOf, dropFolder, type Left, readManifest, rememberBack, rememberGone, rememberLeave, sizeOf, STOP, writeFile, writeManifest } from "./store.ts";

/** 一段先讀幾筆；讀起來不大就一次多讀一點。 */
const START = 50;
const MOST = 4000;
/** 一段大約多少字（壓縮前）。 */
const SMALL = 1_000_000;
const BIG = 3_000_000;
const DAY = 86_400_000;

/** 要備份的表（tables.ts 登記的）。 */
export const backedUp = (): { db: DbName; t: string }[] => (Object.keys(TABLES) as DbName[]).flatMap((db) => Object.entries(TABLES[db]).filter(([, r]) => r.backup === true).map(([t]) => ({ db, t })));

/** 名冊裡一個人都沒有＝資料庫剛重建、還沒放回來。這時候備份只會存下一份空的。 */
export const isEmpty = async (c: Ctx): Promise<boolean> => !(await row(c.roster, "SELECT 1 FROM persons LIMIT 1"));

/** 做一份。回 true＝全部做完了；false＝時間到了，下一輪接著做。 */
export async function makeBackup(c: Ctx, id: string, left: Left): Promise<boolean> {
  await batch(c.vault, [st("INSERT OR IGNORE INTO backups (id, at) VALUES (?, ?)", id, c.at)]);
  const had = await row<{ at: string; done_at: string | null; state_json: string }>(c.vault, "SELECT at, done_at, state_json FROM backups WHERE id = ?", id);
  if (!had || had.done_at) return true;
  const got = new Map((JSON.parse(had.state_json) as BackupTable[]).map((t) => [`${t.db}.${t.t}`, t]));
  if (!got.size) {
    // 紀錄不見了、檔案還在（資料庫重建過）：認回來就好，不可以拿現在的蓋掉它
    const old = await readManifest(c, id);
    if (old) {
      await finish(c, id, old.doneAt, old.tables);
      return true;
    }
    if (await isEmpty(c)) throw new Error("名冊是空的，沒有備份（不可以存下一份空的）");
  }
  const save = () => batch(c.vault, [st("UPDATE backups SET state_json = ? WHERE id = ?", JSON.stringify([...got.values()]), id)]);
  for (const { db, t: name } of backedUp()) {
    if (got.get(`${db}.${name}`)?.done) continue;
    const s = await shapeOf(dbOf(c, db), name);
    if (!s?.pk.length) throw new Error(`${name} 沒有主鍵，沒辦法備份`);
    const t: BackupTable = got.get(`${db}.${name}`) ?? { db, t: name, cols: s.cols, pk: s.pk, files: [] };
    got.set(`${db}.${name}`, t);
    for (let limit = START; ; ) {
      if (left() < STOP) {
        await save();
        return false;
      }
      const list = await readPage(dbOf(c, db), name, t, t.after, limit);
      if (list.length) {
        t.files.push(await writeFile(c, id, name, t.cols, list, `${db}.${name}.${t.files.length + 1}.gz`));
        t.after = t.pk.map((k) => list.at(-1)![t.cols.indexOf(k)]!);
      }
      if (list.length < limit) break;
      const size = JSON.stringify(list).length;
      limit = size < SMALL ? Math.min(MOST, limit * 3) : size > BIG ? Math.max(20, limit >> 1) : limit;
    }
    delete t.after;
    t.done = true;
    await save();
  }
  const tables = [...got.values()];
  await writeManifest(c, { id, at: had.at, doneAt: c.at, tables });
  await finish(c, id, c.at, tables);
  await keepGone(c);
  await clean(c);
  return true;
}
async function finish(c: Ctx, id: string, doneAt: string, tables: BackupTable[]): Promise<void> {
  const { rows: n, bytes } = sizeOf(tables);
  await batch(c.vault, [st("UPDATE backups SET state_json = ?, rows = ?, bytes = ?, done_at = ?, busy = NULL, note = '' WHERE id = ?", JSON.stringify(tables), n, bytes, doneAt, id)]);
}
/** 刪帳號、回來的當下就會寫進名單；這裡再補一次這三天的，免得那時候檔案桶剛好忙。 */
async function keepGone(c: Ctx): Promise<void> {
  const list = await rows<{ m: string; state: string; due: string; back: string | null }>(
    c.vault,
    "SELECT member_id AS m, state, due_at AS due, back_at AS back FROM deletions WHERE MAX(at, COALESCE(done_at, ''), COALESCE(back_at, '')) > ? ORDER BY at",
    new Date(c.now.getTime() - 3 * DAY).toISOString(),
  );
  // 同一個人刪除過好幾次：看最後一次現在是什麼樣子
  const last = [...new Map(list.map((x) => [x.m, x])).values()];
  await rememberGone(c, last.filter((x) => !x.back && x.state === "done").map((x) => x.m));
  for (const x of last) {
    if (x.back) await rememberBack(c, [x.m], x.state === "cancelled", x.back);
    else if (x.state === "waiting") await rememberLeave(c, [x.m], x.due);
  }
}
/** 過期的刪掉（每天的 14 天、每週的 8 份、每月的 6 份、還原前存的 60 天）。沒有做完、放了兩天的也刪。 */
async function clean(c: Ctx): Promise<void> {
  const list = await rows<{ id: string; at: string; done_at: string | null }>(c.vault, "SELECT id, at, done_at FROM backups");
  const keep = keepBackups(list.filter((x) => x.done_at), twDay(c.now.getTime()));
  const cut = new Date(c.now.getTime() - 2 * DAY).toISOString();
  for (const x of list.filter((b) => (b.done_at ? !keep.has(b.id) : b.at < cut))) {
    await dropFolder(c, x.id);
    await batch(c.vault, [st("DELETE FROM backups WHERE id = ?", x.id)]);
  }
}
/** 平常那一份比前一份少了一大半的人，多半是出事了：備份照留，但要講一聲。 */
export async function shrunk(c: Ctx, id: string): Promise<string | null> {
  const list = await rows<{ state_json: string }>(c.vault, `SELECT state_json FROM backups WHERE done_at IS NOT NULL AND id NOT LIKE '${BEFORE}%' AND id <= ? ORDER BY id DESC LIMIT 2`, id);
  const [now, was] = list.map((x) => sizeOf((JSON.parse(x.state_json) as BackupTable[]).filter((t) => t.t === "persons")).rows);
  return was && now! < was * 0.7 ? `名冊從 ${was} 人變成 ${now} 人` : null;
}
