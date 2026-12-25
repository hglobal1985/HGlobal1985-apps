/**
 * 搬資料第 1 步：把雲端的舊資料庫整份抄到本機的 SQLite 檔（只讀，不會動到雲端的資料，也不會像官方匯出那樣讓網站暫停）。
 * 用法：node tools/move/pull.mjs <資料庫名稱或編號> <本機檔案> [--skip 表1,表2]
 * 本機檔案一律放在程式庫外面的暫存資料夾；裡面有會員資料，不可以提交。
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { cloudDb, findDb, pages, q } from "./lib/cloud.mjs";

const [name, out, ...rest] = process.argv.slice(2);
if (!name || !out) throw new Error("用法：node tools/move/pull.mjs <資料庫名稱> <本機檔案> [--skip 表1,表2]");
const skip = new Set((rest[rest.indexOf("--skip") + 1] ?? "").split(",").filter((x) => x && rest.includes("--skip")));
const uuid = await findDb(name);
if (!uuid) throw new Error(`找不到資料庫 ${name}`);
const cloud = cloudDb(uuid);

if (fs.existsSync(out)) fs.rmSync(out);
const db = new DatabaseSync(out);
db.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA foreign_keys=OFF");
const master = await cloud.raw("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY type DESC, name");
const items = master.rows.map(([type, n, tbl, sql]) => ({ type, name: n, tbl, sql }));
let total = 0;
for (const t of items.filter((x) => x.type === "table")) {
  if (/^CREATE VIRTUAL/i.test(t.sql)) continue;
  db.exec(t.sql);
  if (skip.has(t.name)) { console.log(`略過 ${t.name}`); continue; }
  const cols = db.prepare(`PRAGMA table_info(${q(t.name)})`).all();
  const ins = db.prepare(`INSERT INTO ${q(t.name)} (${cols.map((c) => q(c.name)).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
  let n = 0;
  for await (const rows of pages(cloud, { name: t.name, cols, noRowid: /WITHOUT\s+ROWID/i.test(t.sql) })) {
    db.exec("BEGIN");
    for (const row of rows) ins.run(...row);
    db.exec("COMMIT");
    n += rows.length;
  }
  total += n;
  const now = (await cloud.raw(`SELECT COUNT(*) FROM ${q(t.name)}`)).rows[0][0];
  console.log(`${t.name}\t${n}${now === n ? "" : `\t雲端現在 ${now}（抄的時候有人在用）`}`);
}
for (const x of items.filter((x) => x.type === "index")) db.exec(x.sql);
db.close();
console.log(`完成：${items.filter((x) => x.type === "table").length} 張表、${total} 筆 → ${out}`);
