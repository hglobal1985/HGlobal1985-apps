import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

// 串接指令 2026-12-09.11：獎銜舊代碼（r15b、f_platinum…）與 .10 無底線寫法（FoundersPlatinum…）一次換成有底線的新代碼。
const dir = new URL("../migrations/", import.meta.url);
const files = readdirSync(dir).filter((x) => x.endsWith(".sql")).sort();
const TARGET = "0187_rank_codes_official.sql";

test("獎銜代碼一次性轉換：課程門檻、主講人獎銜、相簿門檻、階梯都換成新代碼，已有新代碼列只刪舊列", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const f of files.filter((f) => f < TARGET)) db.exec(readFileSync(new URL(f, dir), "utf8"));
  // 模擬正式站：中央同步過的舊代碼、以及 .10 時已同步進來的無底線新代碼（和舊代碼同時存在）。
  db.exec(`INSERT OR IGNORE INTO ranks (code, name, sort_order) VALUES ('r15b','15%銅章',900001),('f_platinum','F白金',900002),('g_exec_diamond','全球獎銜執行專才鑽石',900003),('FoundersRuby','F紅寶石',900004),('f_ruby','F紅寶石舊',900005)`);
  db.exec(`INSERT INTO courses (id, title, min_rank_code) VALUES ('c1','一','r15b'),('c2','二','f_platinum'),('c3','三','FoundersRuby'),('c4','四','f_ruby'),('c5','五','none')`);
  db.exec(`INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, sharer_rank) VALUES ('l1','c1',1,'x',0,'demo','g_exec_diamond'),('l2','c1',2,'y',0,'demo','')`);
  db.exec(`INSERT OR REPLACE INTO album_permissions (key, upload_min_rank) VALUES ('group:treasure','platinum')`);
  db.exec(readFileSync(new URL(TARGET, dir), "utf8"));
  const rows = (sql: string) => db.prepare(sql).all() as Record<string, unknown>[];
  assert.deepEqual(rows("SELECT id, min_rank_code AS r FROM courses WHERE id LIKE 'c_' ORDER BY id").map((r) => r.r), ["Bronze", "Founders_Platinum", "Founders_Ruby", "Founders_Ruby", "none"]);
  assert.deepEqual(rows("SELECT sharer_rank AS r FROM lessons WHERE id IN ('l1','l2') ORDER BY id").map((r) => r.r), ["GAR_Executive_Diamond", ""]);
  assert.equal(rows("SELECT upload_min_rank AS r FROM album_permissions WHERE key='group:treasure'")[0]!.r, "Platinum");
  const codes = rows("SELECT code FROM ranks").map((r) => String(r.code));
  for (const old of ["r15b", "f_platinum", "g_exec_diamond", "FoundersRuby", "f_ruby", "platinum", "silver", "diamond"]) assert.ok(!codes.includes(old), `舊代碼 ${old} 已移除`);
  for (const nu of ["Bronze", "Founders_Platinum", "GAR_Executive_Diamond", "Founders_Ruby", "Platinum", "Silver_Producer", "Diamond", "none"]) assert.ok(codes.includes(nu), `新代碼 ${nu} 存在`);
  assert.equal(rows("SELECT name FROM ranks WHERE code='Bronze'")[0]!.name, "15%銅章", "名稱沿用");
  assert.equal(rows("SELECT COUNT(*) AS n FROM ranks WHERE name LIKE '%' || char(1) || '%' OR sort_order >= 20000000")[0]!.n, 0, "沒有殘留暫存列");
  assert.deepEqual(rows("PRAGMA foreign_key_check"), [], "外鍵都對得上");
});
