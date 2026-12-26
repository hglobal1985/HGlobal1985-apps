/** 舊的、新的資料庫各叫什麼名字、建表檔在哪裡。 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { VERSION_KEYS } from "../../../apps/learn/src/kernel/versions.ts";
import { openD1 } from "../../../packages/devkit/src/d1.ts";

export const ROOT = new URL("../../../", import.meta.url).pathname;
/** 舊資料庫：代號 → 本機檔名、雲端名稱。skip＝抄的時候略過的大表（不搬，留在舊資料庫）。 */
export const OLD = {
  learn: { file: "old-learn.sqlite", cloud: "learn-v2" },
  chat: { file: "old-chat.sqlite", cloud: "learn-chat" },
  id: { file: "old-id.sqlite", cloud: "hglobal-id", skip: ["audit_log"] },
};
/** 新資料庫：代號 → 本機檔名、雲端名稱、建表檔。 */
export const NEW = {
  roster: { file: "hg-roster.sqlite", cloud: "hg-roster", folder: "apps/id/migrations-roster" },
  vault: { file: "hg-vault.sqlite", cloud: "hg-vault", folder: "apps/id/migrations-vault" },
  learn: { file: "hg-learn.sqlite", cloud: "hg-learn", folder: "apps/learn/migrations" },
  watch: { file: "hg-learn-watch.sqlite", cloud: "hg-learn-watch", folder: "apps/learn/migrations-watch" },
  events: { file: "hg-learn-events.sqlite", cloud: "hg-learn-events", folder: "apps/learn/migrations-events" },
  chat: { file: "hg-chat.sqlite", cloud: "hg-chat", folder: "apps/learn/migrations-chat" },
};
/** 資料庫自己的表，和搜尋用的特殊表（…_find 和它自己帶出來的那幾張）：搜尋的內容由背景工作從逐字稿重新做，不用搬。 */
export const SKIP_TABLE = /^(sqlite_|_cf_|d1_migrations$)|_find(_(data|idx|content|docsize|config))?$/;

const tablesOf = (db) =>
  new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name).filter((n) => !SKIP_TABLE.test(n)));

/** 開舊資料（只讀）。 */
export function openOld(dir) {
  return Object.fromEntries(
    Object.entries(OLD).map(([k, d]) => {
      const p = join(dir, d.file);
      if (!existsSync(p)) throw new Error(`少了舊資料 ${p}（先用 tools/move/pull.mjs 抄下來）`);
      const db = new DatabaseSync(p, { readOnly: true });
      const tables = tablesOf(db);
      return [k, { db, tables, has: (t) => tables.has(t), all: (sql, ...a) => db.prepare(sql).all(...a), one: (sql, ...a) => db.prepare(sql).get(...a) ?? null, rows: (t) => db.prepare(`SELECT * FROM "${t}"`).all(), count: (t) => Number(db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n) }];
    }),
  );
}
/** 建新的（每次都重新建，不會接著舊的寫）。 */
export function makeNew(dir) {
  mkdirSync(dir, { recursive: true });
  return Object.fromEntries(
    Object.entries(NEW).map(([k, d]) => {
      const p = join(dir, d.file);
      for (const x of ["", "-wal", "-shm"]) rmSync(p + x, { force: true });
      const db = openD1({ file: p, folders: [join(ROOT, d.folder)], foreignKeys: false }).raw;
      db.exec("PRAGMA journal_mode = DELETE; PRAGMA synchronous = OFF");
      return [k, db];
    }),
  );
}
export const newTables = tablesOf;
/**
 * 內容的版本號從這次搬家的時間（秒）開始數。首頁、目錄的快照照「程式版本＋版本號」認新舊，存三十天：
 * 換回舊網站以後用同一版程式再上線時，號碼如果又從頭數，就會拿到上一次搬的那一份舊目錄。
 */
export function stampVersions(db, now) {
  const one = db.prepare("INSERT INTO versions (k, n) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET n = excluded.n");
  for (const k of VERSION_KEYS) one.run(k, Math.floor(Date.parse(now) / 1000));
}
