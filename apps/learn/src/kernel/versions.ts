/**
 * 版本號：大家都看得到的內容一改，就把對應的號碼加一；每個執行個體看到號碼變了，就把記憶體裡的舊資料換掉。
 * 改資料的同一個 batch 裡一定要放 bump(...)，資料和號碼才會一起生效。
 */
import type { D1Database } from "../shared.ts";
import { type Stmt, st } from "./db.ts";

/** speech＝哪些影片有逐字稿、改錯字的詞庫（domains/speech）。 */
export const VERSION_KEYS = ["catalog", "settings", "people", "centers", "reels", "speech"] as const;
export type VersionKey = (typeof VERSION_KEYS)[number];

export const bump = (db: D1Database, ...keys: [VersionKey, ...VersionKey[]]): Stmt =>
  st(db, `INSERT INTO versions (k, n) VALUES ${keys.map(() => "(?, 1)").join(", ")} ON CONFLICT(k) DO UPDATE SET n = n + 1`, ...keys);
export const versionsStmt = (db: D1Database): Stmt => st(db, "SELECT k, n FROM versions");
export type VersionRow = { k: string; n: number };
