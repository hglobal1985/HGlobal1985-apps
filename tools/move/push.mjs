/**
 * 搬資料第 3 步：把換好的新資料庫放上雲端，再整份抄回來，一筆一筆和本機的比對。
 * 用法：node tools/move/push.mjs <新資料夾> [--prefix rehearsal-1-] [--only learn,watch] [--check]
 *   --prefix  演練用：資料庫名稱前面加字（一定要 rehearsal- 開頭）。沒寫＝正式的名稱。
 *   --check   只比對，不寫。
 *   --redo    上次放到一半停住、或換回舊網站以後要重來：先把放過的表拿掉再放。只有 launch.mjs 會用（它記得是不是自己放的）。
 * 保護：沒寫 --redo 時，雲端那一個已經有資料就停，不會蓋掉。所以建表檔裡不可以預放資料。
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readFlags } from "../../apps/learn/scripts/flags.mjs";
import { cloudDb, createDb, findDb, pages, pool, q } from "./lib/cloud.mjs";
import { NEW, ROOT, SKIP_TABLE } from "./lib/dbs.mjs";

const flags = readFlags(process.argv.slice(2), { on: ["--check", "--redo"], text: ["--prefix", "--only"] });
const [dir] = flags.rest;
const prefix = flags.get("--prefix") ?? "";
const only = (flags.get("--only") ?? "").split(",").filter(Boolean);
const [checkOnly, redo] = [flags.has("--check"), flags.has("--redo")];
if (!dir) throw new Error("用法：node tools/move/push.mjs <新資料夾> [--prefix rehearsal-1-] [--only learn,watch] [--check]");
if (prefix && !/^rehearsal-/.test(prefix)) throw new Error("--prefix 一定要 rehearsal- 開頭");

const STATEMENT = 90_000; // D1 一句最多 100 KB
const REQUEST = 900_000;
const bytes = (s) => Buffer.byteLength(s);
const literal = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" || typeof v === "bigint" ? String(v) : v instanceof Uint8Array ? `X'${Buffer.from(v).toString("hex")}'` : `'${String(v).replaceAll("'", "''")}'`);
const print = (row) => createHash("sha256").update(JSON.stringify(row.map((x) => (x instanceof Uint8Array ? { b: Buffer.from(x).toString("hex") } : x ?? null)))).digest("base64").slice(0, 22);

/** 本機的表：父表排前面（雲端會檢查「指到的那一筆在不在」）；自動算出來的欄位不寫。 */
function tablesOf(db) {
  const list = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all().filter((t) => !SKIP_TABLE.test(t.name));
  const out = new Map(list.map((t) => [t.name, {
    name: t.name,
    noRowid: /WITHOUT\s+ROWID/i.test(t.sql),
    cols: db.prepare(`PRAGMA table_xinfo(${q(t.name)})`).all().filter((c) => c.hidden === 0),
    up: db.prepare(`PRAGMA foreign_key_list(${q(t.name)})`).all().map((f) => f.table).filter((x) => x !== t.name),
  }]));
  const done = [];
  const seen = new Set();
  const add = (t) => {
    if (!t || seen.has(t.name)) return;
    seen.add(t.name);
    t.up.forEach((x) => add(out.get(x)));
    done.push(t);
  };
  out.forEach(add);
  return done;
}

/** 子表先拿掉（雲端會檢查有沒有別的表指過來）。 */
async function wipe(db, tables) {
  const order = tables.map((t) => t.name).reverse();
  const place = (n) => (order.includes(n) ? order.indexOf(n) : order.length);
  const have = (await db.raw("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => r[0]).filter((n) => !/^(sqlite_|_cf_)|_find_(data|idx|content|docsize|config)$/.test(n)); // 搜尋表帶出來的那幾張，拿掉搜尋表時會一起不見
  if (have.length) await db.exec(["PRAGMA defer_foreign_keys = on", ...have.sort((a, b) => place(a) - place(b)).map((n) => `DROP TABLE IF EXISTS ${q(n)}`)].join(";\n"));
}
async function migrate(db, folder) {
  await db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)");
  const done = new Set((await db.raw("SELECT name FROM d1_migrations")).rows.map((r) => r[0]));
  for (const f of readdirSync(join(ROOT, folder)).filter((x) => x.endsWith(".sql") && !done.has(x)).sort()) {
    await db.exec(`${readFileSync(join(ROOT, folder, f), "utf8").trimEnd().replace(/;?$/, ";")}\nINSERT INTO d1_migrations (name) VALUES ('${f}');`, { safe: false });
  }
}
/** 全部的表接在一起送（小表不用一張一次），一次最多 0.9 MB；太大的那一筆（逐字稿）單獨用參數送。 */
async function fill(db, local, tables) {
  let statement = "", statements = "";
  const close = () => {
    if (statement) statements += `${statement};\n`;
    statement = "";
  };
  const send = async () => {
    close();
    const sql = statements;
    statements = "";
    if (sql) await db.exec(sql, { safe: false });
  };
  for (const t of tables) {
    const cols = t.cols.map((c) => q(c.name)).join(", ");
    const into = `INSERT INTO ${q(t.name)} (${cols}) VALUES `;
    for (const r of local.prepare(`SELECT ${cols} FROM ${q(t.name)}`).iterate()) {
      const row = t.cols.map((c) => r[c.name]);
      const text = `(${row.map(literal).join(", ")})`;
      const size = bytes(text);
      if (size + into.length > STATEMENT) {
        await send();
        await db.run(`${into}(${row.map(() => "?").join(", ")})`, row, { safe: false });
        continue;
      }
      if (statement && bytes(statement) + size > STATEMENT) close();
      if (bytes(statements) + bytes(statement) + size > REQUEST) await send();
      statement += (statement ? ", " : into) + text;
    }
    close();
  }
  await send();
}
async function compare(db, local, t) {
  const want = new Map();
  let n = 0;
  for (const r of local.prepare(`SELECT ${t.cols.map((c) => q(c.name)).join(", ")} FROM ${q(t.name)}`).iterate()) {
    const p = print(t.cols.map((c) => r[c.name]));
    want.set(p, (want.get(p) ?? 0) + 1);
    n++;
  }
  let got = 0, extra = 0;
  for await (const rows of pages(db, t)) for (const row of rows) {
    got++;
    const p = print(row);
    const k = want.get(p) ?? 0;
    if (!k) extra++;
    else if (k === 1) want.delete(p);
    else want.set(p, k - 1);
  }
  const lost = [...want.values()].reduce((a, b) => a + b, 0);
  return { table: t.name, local: n, cloud: got, lost, extra };
}

let bad = 0;
const names = Object.entries(NEW).filter(([k]) => !only.length || only.includes(k));
await pool(names, 3, async ([k, d]) => {
  const began = Date.now();
  const name = prefix + d.cloud;
  const local = new DatabaseSync(join(dir, d.file), { readOnly: true });
  const broken = local.prepare("PRAGMA foreign_key_check").all();
  if (broken.length) throw new Error(`${k}：本機的資料有 ${broken.length} 筆指到不存在的東西（${[...new Set(broken.map((x) => `${x.table}→${x.parent}`))].join("、")}），先修好再放`);
  const tables = tablesOf(local);
  let uuid = await findDb(name);
  if (!uuid && checkOnly) throw new Error(`雲端沒有 ${name}`);
  if (!uuid) uuid = await createDb(name);
  const db = cloudDb(uuid);
  if (!checkOnly) {
    if (redo) await wipe(db, tables);
    await migrate(db, d.folder);
    // 全部是空的才寫；建表檔自己放的那幾筆（版本號）除外
    for (const part of chunks(tables, 5)) {
      const r = await db.raw(part.map((t) => `SELECT '${t.name}', COUNT(*) FROM ${q(t.name)}`).join(" UNION ALL "));
      const full = r.rows.filter((x) => x[1] > 0);
      if (full.length) throw new Error(`${name} 已經有資料了（${full.map((x) => `${x[0]} ${x[1]} 筆`).join("、")}），不會蓋掉`);
    }
    await fill(db, local, tables);
  }
  const out = [];
  await pool(tables, 6, async (t) => void out.push(await compare(db, local, t)));
  const wrong = out.filter((x) => x.lost || x.extra || x.local !== x.cloud);
  bad += wrong.length;
  const rows = out.reduce((a, x) => a + x.cloud, 0);
  console.log(`${wrong.length ? "✗" : "✓"} ${name}：${tables.length} 張表、${rows.toLocaleString()} 筆${wrong.length ? "" : "，每一筆都一樣"}（${Math.round((Date.now() - began) / 1000)} 秒）`);
  for (const x of wrong) console.log(`   ${x.table}：本機 ${x.local}、雲端 ${x.cloud}、少 ${x.lost}、多 ${x.extra}`);
});
process.exitCode = bad ? 1 : 0;

function chunks(list, n) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}
