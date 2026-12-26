/**
 * 每週備份與還原的共用程式（packages/server-shared 的 weekly-backup、backup-restore，現在由繳作業在用）：
 * 設定怎麼讀、什麼時候備份、留幾份；還原不可以刪掉新資料、不可以因為覆蓋上一層就把下一層連鎖刪掉、備份檔不對就整個中止。
 * 原本放在舊的行動大學測試裡，舊程式收起來以後由這裡顧著。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { listBackups, planRestore, runRestore, type RestoreBucket, type RestoreDb } from "../../../packages/server-shared/src/backup-restore.ts";
import { type BackupBucket, backupsToDelete, type BackupDb, exportBackup, fetchBackupConfig, isBackupWindow, parseBackupConfig } from "../../../packages/server-shared/src/weekly-backup.ts";
import { createTestDb } from "./sqlite-d1.ts";

function memBucket() {
  const m = new Map<string, string>();
  const b = {
    put: async (k: string, v: string) => void m.set(k, v),
    head: async (k: string) => (m.has(k) ? {} : null),
    get: async (k: string) => (m.has(k) ? { text: async () => m.get(k)! } : null),
    delete: async (k: string | string[]) => void (Array.isArray(k) ? k : [k]).forEach((x) => m.delete(x)),
    list: async (o: { prefix: string; delimiter?: string }) => {
      const keys = [...m.keys()].filter((k) => k.startsWith(o.prefix));
      if (!o.delimiter) return { objects: keys.map((key) => ({ key })), delimitedPrefixes: [] as string[], truncated: false };
      const dirs = new Set(keys.map((k) => k.slice(0, o.prefix.length + k.slice(o.prefix.length).indexOf(o.delimiter!) + 1)));
      return { objects: [] as { key: string }[], delimitedPrefixes: [...dirs], truncated: false };
    },
    keys: () => [...m.keys()],
  };
  return b as typeof b & RestoreBucket;
}

// 一對有連鎖刪除的資料表：還原不可因為覆蓋 t_lists 而把 t_items 刪掉。
const TABLES = { t_words: ["id", "body"], t_lists: ["id", "title"], t_items: ["id", "list_id", "ref"] };
async function world() {
  const raw = createTestDb();
  await raw.prepare("CREATE TABLE t_words (id TEXT PRIMARY KEY, body TEXT NOT NULL)").run();
  await raw.prepare("CREATE TABLE t_lists (id TEXT PRIMARY KEY, title TEXT NOT NULL)").run();
  await raw.prepare("CREATE TABLE t_items (id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES t_lists(id) ON DELETE CASCADE, ref TEXT NOT NULL)").run();
  await raw.prepare("INSERT INTO t_words (id, body) VALUES ('q1', '原文')").run();
  const one = async (sql: string) => Object.values((await raw.prepare(sql).first<Record<string, unknown>>()) ?? {})[0];
  return { raw, db: raw as unknown as RestoreDb & BackupDb, bucket: memBucket(), one };
}
const backup = (db: BackupDb, bucket: unknown, tables: Record<string, string[]>) => exportBackup({ db, bucket: bucket as BackupBucket, appId: "homework", appLabel: "測試", tables, now: new Date("2026-11-29T00:00:00Z") }, "backups/2026-11-29/", "2026-11-29");

test("每週備份：設定解析、時間窗與舊份清理", () => {
  const conf = (weekly_backup: object) => ({ config: { eco_features: { weekly_backup } } });
  assert.equal(parseBackupConfig({ config: {} }), null);
  assert.equal(parseBackupConfig(conf({ enabled: false, weekday: 1, keep: 4 })), null);
  assert.deepEqual(parseBackupConfig(conf({ enabled: true, weekday: 1, keep: 4 })), { enabled: true, weekday: 1, keep: 4 });
  assert.deepEqual(parseBackupConfig(conf({ enabled: true, weekday: 9, keep: 0 })), { enabled: true, weekday: 0, keep: 8 });
  // 2026-11-29 星期日；台北 03:xx ＝ UTC 前一天 19:xx
  assert.ok(isBackupWindow(0, new Date("2026-11-28T19:10:00Z")));
  assert.ok(!isBackupWindow(0, new Date("2026-11-28T20:10:00Z")));
  assert.ok(!isBackupWindow(1, new Date("2026-11-28T19:10:00Z")));
  assert.deepEqual(backupsToDelete(["backups/2026-11-01/", "backups/2026-11-08/", "backups/2026-11-15/", "backups/x/"], 2), ["backups/2026-11-01/"]);
});

test("每週備份：讀會員中心的設定，連不上或關閉就這次不備份", async () => {
  const ask = (f: () => Promise<Response>) => fetchBackupConfig("https://c.test", "homework", () => f);
  assert.deepEqual(await ask(async () => Response.json({ config: { eco_features: { weekly_backup: { enabled: true, weekday: 3, keep: 5 } } } })), { enabled: true, weekday: 3, keep: 5 });
  assert.equal(await ask(async () => new Response("{}", { status: 500 })), null);
  assert.equal(await ask(async () => { throw new Error("down"); }), null);
});

test("還原：預覽、確認字樣、先備份現況、依主鍵補寫、不刪新資料、不觸發連鎖刪除", async () => {
  const { raw, db, bucket, one } = await world();
  await raw.prepare("INSERT INTO t_lists (id, title) VALUES ('l1', '清單')").run();
  await raw.prepare("INSERT INTO t_items (id, list_id, ref) VALUES ('i1', 'l1', 'c1'), ('i2', 'l1', 'c2')").run();
  await backup(db, bucket, TABLES);
  assert.deepEqual((await listBackups(bucket)).map((b) => b.date), ["2026-11-29"]);

  // 備份之後：改了一筆、新增兩筆、刪掉一筆
  await raw.prepare("UPDATE t_words SET body = '被改掉' WHERE id = 'q1'").run();
  await raw.prepare("INSERT INTO t_words (id, body) VALUES ('q2', '備份後新增')").run();
  await raw.prepare("INSERT INTO t_items (id, list_id, ref) VALUES ('i3', 'l1', 'c3')").run();
  await raw.prepare("DELETE FROM t_items WHERE id = 'i1'").run();

  const plan = await planRestore(db, bucket, TABLES, "2026-11-29");
  assert.ok(plan && plan.tables.length === 3 && plan.tables.every((t) => t.supported) && !plan.problems.length);
  assert.equal(await planRestore(db, bucket, TABLES, "2026-01-01"), null);

  const base = { db, bucket, appId: "homework", appLabel: "測試", tables: TABLES, date: "2026-11-29", now: new Date("2026-11-30T01:02:03Z") };
  await assert.rejects(runRestore({ ...base, confirm: "" }), /confirm_mismatch/);
  assert.equal(await one("SELECT body FROM t_words WHERE id = 'q1'"), "被改掉", "確認失敗不動資料");

  const r = await runRestore({ ...base, confirm: "2026-11-29" });
  assert.ok(r.pre_restore.startsWith("backups/pre-restore-"));
  assert.ok(bucket.keys().some((k) => k.startsWith(r.pre_restore + "/") && k.endsWith("manifest.json")), "還原前備份已寫入");
  assert.equal(await one("SELECT body FROM t_words WHERE id = 'q1'"), "原文");
  assert.equal(await one("SELECT body FROM t_words WHERE id = 'q2'"), "備份後新增", "備份後新增的資料不刪");
  assert.equal(await one("SELECT id FROM t_items WHERE id = 'i1'"), "i1", "被刪的列補回來");
  assert.equal(await one("SELECT id FROM t_items WHERE id = 'i3'"), "i3", "覆蓋清單時，下面備份後新增的項目沒有被連鎖刪掉");
  assert.deepEqual((await listBackups(bucket)).map((b) => b.date), ["2026-11-29"], "還原前備份不列入一般備份清單");
});

test("還原：備份檔有清單外的欄位或不完整就中止，且不動資料", async () => {
  const { raw, db, bucket, one } = await world();
  await backup(db, bucket, { t_words: TABLES.t_words });
  await raw.prepare("UPDATE t_words SET body = '現況' WHERE id = 'q1'").run();
  const base = { db, bucket, appId: "homework", appLabel: "測試", date: "2026-11-29", confirm: "2026-11-29", now: new Date("2026-11-29T00:00:00Z") };
  await assert.rejects(runRestore({ ...base, tables: { t_words: ["id"] } }), /backup_mismatch/);
  await assert.rejects(runRestore({ ...base, tables: { t_lists: TABLES.t_lists } }), /backup_mismatch/);
  await bucket.put("backups/2026-11-29/t_words.1.ndjson", "");
  await assert.rejects(runRestore({ ...base, tables: { t_words: TABLES.t_words } }), /backup_incomplete/);
  assert.equal(await one("SELECT body FROM t_words WHERE id = 'q1'"), "現況");
});
