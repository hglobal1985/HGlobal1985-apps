/**
 * 搬資料第 1 步：把雲端的舊資料庫整份抄到本機的 SQLite 檔（只讀，不會動到雲端的資料，也不會像官方匯出那樣讓網站暫停）。
 * 用法：node tools/move/pull.mjs <資料庫名稱或編號> <本機檔案> [--skip 表1,表2]
 * 本機檔案一律放在程式庫外面的暫存資料夾；裡面有會員資料，不可以提交。
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";

const [name, out, ...rest] = process.argv.slice(2);
if (!name || !out) throw new Error("用法：node tools/move/pull.mjs <資料庫名稱> <本機檔案> [--skip 表1,表2]");
const skip = new Set((rest[rest.indexOf("--skip") + 1] ?? "").split(",").filter((x) => x && rest.includes("--skip")));
const acc = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!acc) throw new Error("少了環境變數 CLOUDFLARE_ACCOUNT_ID");
const base = `https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database`;
const head = { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? "dummy"}`, "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url, init) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(url, { ...init, headers: head, signal: AbortSignal.timeout(90_000) });
      const j = await r.json();
      if (j.success) return j.result;
      throw new Error(JSON.stringify(j.errors));
    } catch (e) {
      if (n >= 5) throw e;
      await sleep(1000 * 2 ** n);
    }
  }
}
const uuid = /^[0-9a-f-]{36}$/.test(name) ? name : (await api(`${base}?name=${encodeURIComponent(name)}`)).find((d) => d.name === name)?.uuid;
if (!uuid) throw new Error(`找不到資料庫 ${name}`);
const raw = async (sql, params = []) => (await api(`${base}/${uuid}/raw`, { method: "POST", body: JSON.stringify({ sql, params }) }))[0].results;

if (fs.existsSync(out)) fs.rmSync(out);
const db = new DatabaseSync(out);
db.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA foreign_keys=OFF");
const q = (s) => `"${s.replace(/"/g, '""')}"`;
const master = await raw("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY type DESC, name");
const items = master.rows.map(([type, n, tbl, sql]) => ({ type, name: n, tbl, sql }));
let total = 0;
for (const t of items.filter((x) => x.type === "table")) {
  if (/^CREATE VIRTUAL/i.test(t.sql)) continue;
  db.exec(t.sql);
  if (skip.has(t.name)) { console.log(`略過 ${t.name}`); continue; }
  const cols = db.prepare(`PRAGMA table_info(${q(t.name)})`).all();
  const noRowid = /WITHOUT\s+ROWID/i.test(t.sql);
  const list = cols.map((c) => (/BLOB/i.test(c.type) ? `hex(${q(c.name)})` : q(c.name))).join(", ");
  const blobs = cols.map((c) => /BLOB/i.test(c.type));
  const ins = db.prepare(`INSERT INTO ${q(t.name)} (${cols.map((c) => q(c.name)).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
  let last = null, off = 0, n = 0, page = 1000;
  for (;;) {
    let rows;
    try {
      const r = noRowid
        ? await raw(`SELECT ${list} FROM ${q(t.name)} ORDER BY ${cols.filter((c) => c.pk).map((c) => q(c.name)).join(", ")} LIMIT ${page} OFFSET ${off}`)
        : await raw(`SELECT ${list}, rowid FROM ${q(t.name)} ${last === null ? "" : `WHERE rowid > ${last}`} ORDER BY rowid LIMIT ${page}`);
      rows = r.rows;
    } catch (e) {
      if (page > 20) { page = Math.floor(page / 4); continue; }
      throw e;
    }
    db.exec("BEGIN");
    for (const row of rows) {
      const v = row.slice(0, cols.length).map((x, i) => (blobs[i] && typeof x === "string" ? Buffer.from(x, "hex") : typeof x === "boolean" ? Number(x) : x));
      ins.run(...v);
    }
    db.exec("COMMIT");
    n += rows.length; off += rows.length;
    if (!noRowid && rows.length) last = rows[rows.length - 1][cols.length];
    if (rows.length < page) break;
  }
  total += n;
  const cloud = (await raw(`SELECT COUNT(*) FROM ${q(t.name)}`)).rows[0][0];
  console.log(`${t.name}\t${n}${cloud === n ? "" : `\t雲端現在 ${cloud}（抄的時候有人在用）`}`);
}
for (const x of items.filter((x) => x.type === "index")) db.exec(x.sql);
db.close();
console.log(`完成：${items.filter((x) => x.type === "table").length} 張表、${total} 筆 → ${out}`);
