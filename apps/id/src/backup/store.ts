/** 備份檔放在哪裡、怎麼讀寫、怎麼一輪一輪接著做。 */
import { type BackupFile, type BackupTable, rowsIn } from "../../../../packages/shared/src/backup.ts";
import { type Cell, pack, unpack } from "../../../../packages/shared/src/backup-io.ts";
import type { D1Database, R2Bucket } from "../../../../packages/shared/src/cloud.ts";
import { type Ctx, later } from "../env.ts";
import { batch, row, st } from "../lib/db.ts";
import { type DbName, TABLES } from "../tables.ts";

/** 舊會員中心的備份在 backups/，新的一定用 backup/。 */
const ROOT = "backup/";
export const folder = (id: string): string => `${ROOT}${id}/`;
/** 刪除名單：一個人一個小檔，檔名是會員編號、內容是刪掉的時間，沒有別的資料。資料庫整個不見時也還在。 */
const GONE = `${ROOT}gone/`;

export function files(c: Ctx): R2Bucket {
  if (!c.env.FILES) throw new Error("沒有接檔案桶，不能備份");
  return c.env.FILES;
}
export const dbOf = (c: Ctx, db: string): D1Database => (db === "vault" ? c.vault : c.roster);
export const what = (t: BackupTable): string => TABLES[t.db as DbName]?.[t.t]?.what ?? t.t;

export async function writeFile(c: Ctx, id: string, name: string, cols: readonly string[], rows: readonly Cell[][], f: string): Promise<BackupFile> {
  const data = await pack(name, cols, rows);
  await files(c).put(folder(id) + f, data, { httpMetadata: { contentType: "application/gzip" } });
  return { f, n: rows.length, b: data.byteLength };
}
export async function readFile(c: Ctx, id: string, f: string): ReturnType<typeof unpack> {
  const file = await files(c).get(folder(id) + f);
  if (!file) throw new Error(`備份檔不見了：${id} 的 ${f}`);
  return unpack(await file.arrayBuffer());
}

/** 說明檔：資料庫整個不見的時候，光靠檔案桶裡這一份也知道有哪些檔案、怎麼放回去。 */
export type Manifest = { v: 1; id: string; at: string; doneAt: string; sha: string; tables: BackupTable[] };
export async function writeManifest(c: Ctx, m: Omit<Manifest, "v" | "sha">): Promise<void> {
  await files(c).put(`${folder(m.id)}manifest.json`, JSON.stringify({ v: 1, sha: c.env.SHA ?? "", ...m }), { httpMetadata: { contentType: "application/json" } });
}
export async function readManifest(c: Ctx, id: string): Promise<Manifest | null> {
  const file = await files(c).get(`${folder(id)}manifest.json`);
  return file ? (JSON.parse(await file.text()) as Manifest) : null;
}
export const sizeOf = (tables: readonly BackupTable[]): { rows: number; bytes: number } => ({ rows: tables.reduce((a, t) => a + rowsIn(t), 0), bytes: tables.reduce((a, t) => a + t.files.reduce((b, f) => b + f.b, 0), 0) });
/** 整個資料夾刪掉。 */
export async function dropFolder(c: Ctx, id: string): Promise<void> {
  for (;;) {
    const page = await files(c).list({ prefix: folder(id), limit: 1000 });
    if (page.objects.length) await files(c).delete(page.objects.map((o) => o.key));
    if (!page.truncated) return;
  }
}

/** 刪掉幾天以後，才從舊備份和封存的舊資料庫拿掉他：這三個星期誤刪的還救得回來。 */
export const WAIT_DAYS = 21;
export const rememberGone = async (c: Ctx, members: readonly string[], at = c.at): Promise<void> => void (await Promise.all(members.map((m) => files(c).put(GONE + m, at))));
/** 刪除名單上的每一個人。since＝只要這個時間以後刪的。 */
export async function goneList(c: Ctx): Promise<string[]> {
  const out: string[] = [];
  for (let cursor: string | undefined; ; ) {
    const page = await files(c).list({ prefix: GONE, limit: 1000, ...(cursor ? { cursor } : {}) });
    out.push(...page.objects.map((o) => o.key.slice(GONE.length)));
    if (!page.truncated || !page.cursor) return out;
    cursor = page.cursor;
  }
}

/** 還剩多少時間（毫秒）：排程每分鐘叫一次，一輪做不完就記下做到哪，下一分鐘接著做。 */
export type Left = () => number;
export function timer(ms = 25_000): Left {
  const end = Date.now() + ms;
  return () => end - Date.now();
}
/** 剩不到這麼多就先收工。 */
export const STOP = 5_000;

type Table = "backups" | "restores";
/** 搶這一件：別輪正在做就拿不到。做到一半斷掉的，三分鐘後可以接手。 */
export const take = async <T>(c: Ctx, tbl: Table, id: string): Promise<T | null> => row<T>(c.vault, `UPDATE ${tbl} SET busy = ? WHERE id = ? AND done_at IS NULL AND (busy IS NULL OR busy <= ?) RETURNING *`, later(c, 180), id, c.at);
/** 這一輪先做到這裡，下一輪接著做。 */
export const rest = (c: Ctx, tbl: Table, id: string): Promise<unknown> => batch(c.vault, [st(`UPDATE ${tbl} SET busy = NULL WHERE id = ?`, id)]);
/** 失敗了：記下原因，五分鐘後再試。回一共失敗過幾次。 */
export async function failed(c: Ctx, tbl: Table, id: string, why: string): Promise<number> {
  const x = await row<{ tries: number }>(c.vault, `UPDATE ${tbl} SET busy = ?, tries = tries + 1, note = ? WHERE id = ? RETURNING tries`, later(c, 300), why, id);
  return x?.tries ?? 0;
}
