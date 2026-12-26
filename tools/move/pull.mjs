/**
 * 搬資料第 1 步：把雲端的舊資料庫整份抄到本機的 SQLite 檔（只讀，不會動到雲端的資料，也不會像官方匯出那樣讓網站暫停）。
 * 用法：node tools/move/pull.mjs <資料庫名稱或編號> <本機檔案> [--skip 表1,表2]
 * 本機檔案一律放在程式庫外面的暫存資料夾；裡面有會員資料，不可以提交。
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { cloudDb, findDb, pages, pool, q } from "./lib/cloud.mjs";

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
/** 每張表現在有幾筆：很多句一次送，一來一回就好。 */
async function counts(names) {
  const out = new Map();
  for (let i = 0; i < names.length; i += 60) {
    const part = names.slice(i, i + 60);
    const said = await cloud.many(part.map((n) => `SELECT COUNT(*) FROM ${q(n)}`));
    part.forEach((n, k) => out.set(n, said[k].rows[0][0]));
  }
  return out;
}
const tables = items.filter((x) => x.type === "table" && !/^CREATE VIRTUAL/i.test(x.sql));
for (const t of tables) db.exec(t.sql);
const wanted = tables.filter((t) => !skip.has(t.name));
for (const t of tables) if (skip.has(t.name)) console.log(`略過 ${t.name}`);
const before = await counts(wanted.map((t) => t.name));
const got = new Map(wanted.map((t) => [t.name, 0]));
// 八張表同時抄（同一張表還是照順序一頁一頁來）；大的先抄，最後才不會只剩一張在等。
await pool(wanted.filter((t) => before.get(t.name)).sort((a, b) => before.get(b.name) - before.get(a.name)), 8, async (t) => {
  const cols = db.prepare(`PRAGMA table_info(${q(t.name)})`).all();
  const ins = db.prepare(`INSERT INTO ${q(t.name)} (${cols.map((c) => q(c.name)).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
  for await (const rows of pages(cloud, { name: t.name, cols, noRowid: /WITHOUT\s+ROWID/i.test(t.sql) })) {
    db.exec("BEGIN");
    for (const row of rows) ins.run(...row);
    db.exec("COMMIT");
    got.set(t.name, got.get(t.name) + rows.length);
  }
});
const after = await counts(wanted.map((t) => t.name));
for (const [name, n] of got) console.log(`${name}\t${n}${after.get(name) === n ? "" : `\t雲端現在 ${after.get(name)}（抄的時候有人在用）`}`);
for (const x of items.filter((x) => x.type === "index")) db.exec(x.sql);
db.close();
console.log(`完成：${tables.length} 張表、${[...got.values()].reduce((a, n) => a + n, 0)} 筆 → ${out}`);
