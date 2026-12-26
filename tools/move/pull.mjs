/**
 * 搬資料第 1 步：把雲端的舊資料庫整份抄到本機的 SQLite 檔（只讀，不會動到雲端的資料，也不會像官方匯出那樣讓網站暫停）。
 * 用法：node tools/move/pull.mjs <資料庫名稱或編號> <本機檔案> [--skip 表1,表2] [--still | --same]
 *   --still  停機以後的最後一份：確定抄的時候沒有人在寫。還有人在寫（舊網站沒跑完的背景工作）就等一下再抄一次。
 *   --same   開放以前再看一眼：上次 --still 抄完以後，雲端那一份有沒有再變過。變過就算失敗，本機那一份不動。
 * 怎麼知道沒有人寫：資料庫有「時間點記號」，抄以前和抄以後一樣，中間就沒有人寫過。記號不一樣不一定真的有改
 * （資料庫自己整理也會變），這時候再抄一次、比兩次的內容，一模一樣也算。
 * 本機檔案一律放在程式庫外面的暫存資料夾；裡面有會員資料，不可以提交。
 */
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { readFlags } from "../../apps/learn/scripts/flags.mjs";
import { cloudDb, findDb, pages, pool, q } from "./lib/cloud.mjs";

const flags = readFlags(process.argv.slice(2), { on: ["--still", "--same"], text: ["--skip"] });
const [name, out] = flags.rest;
if (!name || !out) throw new Error("用法：node tools/move/pull.mjs <資料庫名稱> <本機檔案> [--skip 表1,表2] [--still | --same]");
const skip = new Set((flags.get("--skip") ?? "").split(",").filter(Boolean));
const [still, same] = [flags.has("--still"), flags.has("--same")];
const ROUNDS = 5;
const PAUSE = 10_000;
const uuid = await findDb(name);
if (!uuid) throw new Error(`找不到資料庫 ${name}`);
const cloud = cloudDb(uuid);
/** 抄完時的記號和內容指紋，放在本機那一份旁邊。 */
const slip = `${out}.still.json`;

/** 每張表現在有幾筆：很多句一次送，一來一回就好。 */
async function counts(names) {
  const got = new Map();
  for (let i = 0; i < names.length; i += 60) {
    const part = names.slice(i, i + 60);
    const said = await cloud.many(part.map((n) => `SELECT COUNT(*) FROM ${q(n)}`));
    part.forEach((n, k) => got.set(n, said[k].rows[0][0]));
  }
  return got;
}
/** 整份抄一次。回內容指紋，和「抄到的筆數跟雲端對不上」的表。 */
async function copy(file) {
  if (fs.existsSync(file)) fs.rmSync(file);
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA foreign_keys=OFF");
  const master = await cloud.raw("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY type DESC, name");
  const items = master.rows.map(([type, n, tbl, sql]) => ({ type, name: n, tbl, sql }));
  const tables = items.filter((x) => x.type === "table" && !/^CREATE VIRTUAL/i.test(x.sql));
  for (const t of tables) db.exec(t.sql);
  const wanted = tables.filter((t) => !skip.has(t.name));
  for (const t of tables) if (skip.has(t.name)) console.log(`略過 ${t.name}`);
  const before = await counts(wanted.map((t) => t.name));
  const got = new Map(wanted.map((t) => [t.name, 0]));
  const prints = new Map(wanted.map((t) => [t.name, createHash("sha256")]));
  // 八張表同時抄（同一張表還是照順序一頁一頁來）；大的先抄，最後才不會只剩一張在等。
  await pool(wanted.filter((t) => before.get(t.name)).sort((a, b) => before.get(b.name) - before.get(a.name)), 8, async (t) => {
    const cols = db.prepare(`PRAGMA table_info(${q(t.name)})`).all();
    const ins = db.prepare(`INSERT INTO ${q(t.name)} (${cols.map((c) => q(c.name)).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
    for await (const rows of pages(cloud, { name: t.name, cols, noRowid: /WITHOUT\s+ROWID/i.test(t.sql) })) {
      db.exec("BEGIN");
      for (const row of rows) {
        ins.run(...row);
        prints.get(t.name).update(JSON.stringify(row.map((x) => (x instanceof Uint8Array ? { b: Buffer.from(x).toString("hex") } : x ?? null))));
      }
      db.exec("COMMIT");
      got.set(t.name, got.get(t.name) + rows.length);
    }
  });
  const after = await counts(wanted.map((t) => t.name));
  const uneven = [...got].filter(([n, c]) => after.get(n) !== c).map(([n]) => n);
  for (const [n, c] of got) console.log(`${n}\t${c}${after.get(n) === c ? "" : `\t雲端現在 ${after.get(n)}（抄的時候有人在用）`}`);
  for (const x of items.filter((x) => x.type === "index")) db.exec(x.sql);
  db.close();
  const print = createHash("sha256").update([...prints].map(([n, h]) => `${n} ${h.digest("hex")}`).sort().join("\n")).digest("hex");
  return { print, uneven, tables: tables.length, rows: [...got.values()].reduce((a, n) => a + n, 0) };
}
const mark = () => cloud.bookmark().catch((e) => (console.log(`讀不到資料庫的時間點記號，改成抄兩次比內容（${String(e.message).slice(0, 120)}）`), null));
/** 抄到確定沒有人在寫的那一份。 */
async function quietCopy(file) {
  let last = "";
  for (let round = 1; ; round++) {
    const from = await mark();
    const r = await copy(file);
    const to = await mark();
    if (!r.uneven.length && ((from && from === to) || r.print === last)) return { ...r, bookmark: to };
    if (round >= ROUNDS) throw new Error(`${name} 停機以後還一直有人在寫（抄了 ${round} 次都不一樣）。舊網站的背景工作最久跑 15 分鐘，等一下再跑一次同一個指令`);
    console.log(`${name}：抄的時候${last ? "還有" : "可能有"}人在寫，等一下再抄一次來比`);
    last = r.print;
    await new Promise((ok) => setTimeout(ok, PAUSE));
  }
}

if (same) {
  const was = fs.existsSync(slip) ? JSON.parse(fs.readFileSync(slip, "utf8")) : null;
  const now = was && (await mark());
  if (!was) console.log(`${name}：這台機器沒有停機那一份的記錄，這次沒辦法比`);
  else if (now && now === was.bookmark) console.log(`${name}：抄完以後沒有人再寫過`);
  else {
    const r = await quietCopy(`${out}.again`);
    fs.rmSync(`${out}.again`);
    if (r.print !== was.print) throw new Error(`${name} 在抄完以後又有人寫過（舊網站還沒跑完的背景工作）。請重抄：原本的指令後面加 --again 抄舊資料`);
    console.log(`${name}：抄完以後內容沒有變`);
  }
} else {
  if (fs.existsSync(slip)) fs.rmSync(slip);
  const r = await (still ? quietCopy(out) : copy(out));
  if (still) fs.writeFileSync(slip, JSON.stringify({ bookmark: r.bookmark, print: r.print }));
  console.log(`完成：${r.tables} 張表、${r.rows} 筆 → ${out}`);
}
