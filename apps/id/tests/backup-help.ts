/** 備份測試共用：一分鐘叫一次排程、把整個資料庫倒出來比。 */
import assert from "node:assert/strict";
import { type FakeD1, openD1 } from "../../../packages/devkit/src/index.ts";
import { backupStep } from "../src/backup/index.ts";
import { backedUp } from "../src/backup/make.ts";
import type { RestoreState } from "../src/backup/restore.ts";
import type { Left } from "../src/backup/store.ts";
import { taiwanClock } from "../src/jobs/index.ts";
import { vaultDb } from "./helpers.ts";
import { rowsOf, world, type World } from "./world.ts";

export const DAY = "2026-12-25";
/** 排程叫一次。left＝這一輪還剩多少時間（預設很多）。 */
export const step = (w: World, left: Left = () => 60_000, env: Partial<World["env"]> = {}, only?: "restore") => backupStep({ ...w.ctx(), env: { ...w.env, ...env } }, taiwanClock(w.clock.now), left, only);
/** 一分鐘一次，做到沒事做為止。 */
export async function minutes(w: World, n = 6, left?: () => Left): Promise<void> {
  for (let i = 0; i < n; i++) {
    await step(w, left?.());
    await w.exec.drain();
    w.clock.tick(60);
  }
}
/** 每一輪只能做 n 小步就沒時間了。 */
export const short = (n: number) => (): Left => {
  let k = n;
  return () => (k-- > 0 ? 60_000 : 0);
};
export type Dump = Record<string, string[]>;
/** 每一張要備份的表，每一筆寫成一行。 */
export function dump(w: World, skip: string[] = []): Dump {
  const db = { roster: w.roster, vault: w.vault } as Record<string, FakeD1>;
  return Object.fromEntries(backedUp().filter((x) => !skip.includes(x.t)).map((x) => [x.t, rowsOf<object>(db[x.db]!, `SELECT * FROM ${x.t}`).map((r) => JSON.stringify(r)).sort()]));
}
/** 資料庫整個不見，重新建了兩個空的：檔案桶、簽憑證的鑰匙還是同一份。 */
export async function rebuilt(w: World): Promise<World> {
  const fresh = await world(undefined, false, { roster: openD1({ folders: [new URL("../migrations-roster", import.meta.url)] }), vault: vaultDb(), signing: w.env.OIDC_SIGNING_JWK!, at: w.clock.now.toISOString() });
  Object.assign(fresh.env, { FILES: w.env.FILES });
  return fresh;
}
export const backupRow = (w: World, id = DAY) => rowsOf<{ done_at: string | null; rows: number; bytes: number; state_json: string; note: string; tries: number }>(w.vault, "SELECT * FROM backups WHERE id = ?", id)[0];
/** 開始一次還原，做到完，回結果那一句。 */
export async function restore(w: World, how: Partial<RestoreState>, id = DAY, left?: () => Left): Promise<string> {
  const name = `r${rowsOf(w.vault, "SELECT 1 FROM restores WHERE kind = 'real'").length + 1}`;
  w.vault.raw.prepare("INSERT INTO restores (id, kind, backup_id, at, state_json) VALUES (?, 'real', ?, ?, ?)").run(name, id, w.clock.now.toISOString(), JSON.stringify(how));
  for (let i = 0; i < 60; i++) {
    await step(w, left?.());
    await w.exec.drain();
    w.clock.tick(60);
    const r = rowsOf<{ done_at: string | null; ok: number | null; note: string; tries: number }>(w.vault, "SELECT done_at, ok, note, tries FROM restores WHERE id = ?", name)[0]!;
    if (r.done_at) return r.note;
    if (r.tries) return `失敗：${r.note}`;
  }
  return assert.fail("還原一直沒有做完");
}

type Snap = [FakeD1, string, object[]][];
/** 把兩個資料庫現在的樣子記下來；rewind＝整個倒回去（和 D1 的 Time Travel 一樣，那之後的全部不見）。 */
export const snapshot = (w: World): Snap =>
  [w.roster, w.vault].flatMap((db) => rowsOf<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_%' ESCAPE '\\'").map((t): Snap[number] => [db, t.name, rowsOf<object>(db, `SELECT * FROM ${t.name}`)]));
export function rewind(snap: Snap): void {
  for (const [db, t, list] of snap) {
    const cols = rowsOf<{ name: string }>(db, `SELECT name FROM pragma_table_info('${t}')`).map((x) => x.name);
    db.raw.exec(`DELETE FROM ${t}`);
    const add = db.raw.prepare(`INSERT INTO ${t} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
    for (const r of list) add.run(...cols.map((c) => (r as Record<string, string | number | null>)[c] ?? null));
  }
}
