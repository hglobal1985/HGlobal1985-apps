/** 停機以後抄舊資料（tools/move/pull.mjs --still、--same）：沒有人在寫才算數；還有上線步驟的規則、版本號的起點。上線以後就用不到了（tools/move/retire.mjs 會拿掉）。 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { openD1 } from "../../../packages/devkit/src/index.ts";
import { makeWorld } from "./launch-world.ts";

type Plan = {
  todo(names: string[], done: Record<string, string>, to?: string): string[];
  whyNot(names: string[], state: { openAt?: string; idOpen?: boolean }, again: string): string;
  untilQuiet(now: Date): number;
};
type Dbs = { stampVersions(db: DatabaseSync, now: string): void };
const tool = async (path: string): Promise<unknown> => import(new URL(`../../../${path}`, import.meta.url).href); // 沒有型別檔，用變數載入
const { todo, whyNot, untilQuiet } = (await tool("tools/move/lib/plan.mjs")) as Plan;
const { stampVersions } = (await tool("tools/move/lib/dbs.mjs")) as Dbs;

const w = await makeWorld();
after(() => w.close());
const NAME = "learn-v2";
/** 雲端的舊資料庫：一張有編號的、一張沒有的。write＝有人又寫了一筆。 */
function old() {
  const dir = w.fresh();
  mkdirSync(dir);
  const d = { name: NAME, db: new DatabaseSync(":memory:"), mark: 1 };
  d.db.exec("CREATE TABLE courses (id TEXT, title TEXT, pic BLOB); CREATE TABLE tags (k TEXT PRIMARY KEY, n INTEGER) WITHOUT ROWID; CREATE TABLE audit_log (x); CREATE INDEX c_title ON courses (title)");
  d.db.exec("INSERT INTO courses VALUES ('a', '甲', X'0102'), ('b', '乙', NULL); INSERT INTO tags VALUES ('x', 1), ('y', NULL)");
  w.cloud.dbs.set("11111111-1111-4111-8111-111111111111", d);
  let n = 0;
  const write = () => (d.db.exec(`INSERT INTO courses VALUES ('new-${++n}', '新的', NULL)`), d.mark++);
  const file = join(dir, "old-learn.sqlite");
  const pull = (...args: string[]) => w.run("tools/move/real-pull.mjs", [NAME, file, "--skip", "audit_log", ...args]);
  const rows = (f = file) => {
    const db = new DatabaseSync(f, { readOnly: true });
    const out = db.prepare("SELECT id FROM courses ORDER BY rowid").all().map((r) => r["id"]);
    db.close();
    return out;
  };
  /** 抄到這張表的時候做一件事，最多做幾次。 */
  const during = (times: number, run: () => void) => {
    w.cloud.before = (a) => {
      if (times > 0 && /FROM \\"courses\\"\s+ORDER/.test(a.body.toString())) times--, run();
    };
  };
  return { d, write, file, pull, rows, during };
}

test("停機後的最後一份：沒有人在寫就抄一次；抄到一半有人寫，再抄到內容不變為止", async () => {
  const quiet = old();
  const r = await quiet.pull("--still");
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.match(/courses\t/g)!.length, 1);
  assert.deepEqual(quiet.rows(), ["a", "b"]);
  const busy = old();
  busy.during(1, busy.write);
  const again = await busy.pull("--still");
  assert.equal(again.code, 0, again.out);
  assert.deepEqual(busy.rows(), ["a", "b", "new-1"], "後來寫進去的那一筆也要抄到");
  assert.ok(again.out.match(/courses\t/g)!.length >= 2);
});

test("只改了內容、筆數沒變，也看得出來；一直有人在寫就停下來，不會拿抄到一半的往下搬", async () => {
  const x = old();
  x.during(1, () => (x.d.db.exec("UPDATE tags SET n = 9 WHERE k = 'x'"), x.d.mark++));
  assert.equal((await x.pull("--still")).code, 0);
  const db = new DatabaseSync(x.file, { readOnly: true });
  assert.equal(db.prepare("SELECT n FROM tags WHERE k = 'x'").get()!["n"], 9);
  db.close();
  const never = old();
  never.during(99, never.write);
  const r = await never.pull("--still");
  assert.notEqual(r.code, 0);
  assert.match(r.out, /還一直有人在寫/);
  assert.ok(!existsSync(`${never.file}.still.json`));
});

test("資料庫的時間點記號：讀不到、或只是資料庫自己整理，就改成比兩次的內容", async () => {
  const x = old();
  w.cloud.before = (a) => (a.url.pathname.endsWith("/bookmark") ? { status: 400, body: { success: false, errors: ["沒有權限"] } } : undefined);
  const r = await x.pull("--still");
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.match(/courses\t/g)!.length, 2);
  const y = old();
  y.during(99, () => y.d.mark++);
  assert.equal((await y.pull("--still")).code, 0);
});

test("小的表湊在一起問：次數少很多，內容一筆不差；湊在一起問不到，就一張一張抄", async () => {
  const x = old();
  for (let i = 0; i < 90; i++) x.d.db.exec(`CREATE TABLE s${i} (a, b BLOB); INSERT INTO s${i} VALUES (${i}, NULL), ('字', X'00ff'), (1.5, X'')`);
  x.d.db.exec("CREATE TABLE big (n INTEGER PRIMARY KEY, t TEXT); WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 2500) INSERT INTO big SELECT n, 't' || n FROM c");
  const same = () => {
    const db = new DatabaseSync(x.file, { readOnly: true });
    for (const t of ["courses", "tags", "big", ...Array.from({ length: 90 }, (_, i) => `s${i}`)]) assert.deepEqual(db.prepare(`SELECT * FROM ${t}`).all(), x.d.db.prepare(`SELECT * FROM ${t}`).all(), t);
    db.close();
  };
  let asked = 0;
  w.cloud.before = () => void asked++;
  assert.equal((await x.pull("--still")).code, 0);
  same();
  assert.ok(asked <= 16, `九十三張表問了 ${asked} 次`);
  asked = 0;
  w.cloud.before = (a) => (asked++, /;\\nSELECT \\"a\\"/.test(a.body.toString()) ? { status: 500, body: { success: false, errors: ["太大了"] } } : undefined);
  const r = await x.pull("--still");
  assert.equal(r.code, 0, r.out);
  same();
  assert.ok(asked > 90, "這次是一張一張問的");
});

test("五分鐘內問太多次被擋住：照 Cloudflare 說的時間等完自己接著做，不會停在停機到一半", async () => {
  const x = old();
  w.block(3);
  const r = await x.pull("--still");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /等 30 秒自己接著做/);
});

test("開放以前再看一眼：抄完以後有人又寫過就擋下來，本機那一份不動", async () => {
  const x = old();
  assert.equal((await x.pull("--still")).code, 0);
  const n = w.cloud.dbs.size;
  assert.match((await x.pull("--same")).out, /沒有人再寫過/);
  x.d.mark++;
  assert.match((await x.pull("--same")).out, /內容沒有變/);
  const was = readFileSync(x.file);
  x.write();
  const r = await x.pull("--same");
  assert.notEqual(r.code, 0);
  assert.match(r.out, /--again 抄舊資料/);
  assert.deepEqual(readFileSync(x.file), was);
  assert.ok(!existsSync(`${x.file}.again`));
  assert.equal(w.cloud.dbs.size, n);
});

test("上線步驟的規則：--to 不會衝過頭；開放以後不准重抄；停機挑背景工作的空檔", () => {
  const names = ["準備", "試搬", "停會員中心", "抄舊資料", "放上去", "補抄檔案", "開會員中心", "開行動大學", "補送通知"];
  assert.deepEqual(todo(names, {}, "試搬"), ["準備", "試搬"]);
  assert.deepEqual(todo(names, { 準備: "x", 試搬: "x" }, "試搬"), []);
  assert.deepEqual(todo(names, { 準備: "x", 試搬: "x" }).slice(0, 1), ["停會員中心"]);
  for (const n of names.slice(0, 8)) assert.match(whyNot(names, { openAt: "x" }, n), /--undo/);
  assert.equal(whyNot(names, { openAt: "x" }, "補送通知"), "");
  assert.match(whyNot(names, { idOpen: true }, "抄舊資料"), /--again 停會員中心/);
  assert.equal(whyNot(names, { idOpen: true }, "停會員中心"), "");
  assert.equal(whyNot(names, { idOpen: true }, "開行動大學"), "");
  assert.equal(whyNot(names, {}, "抄舊資料"), "");
  const at = (t: string) => untilQuiet(new Date(`2026-12-27T03:${t}Z`));
  assert.deepEqual([at("07:00"), at("17:59"), at("00:00"), at("06:59"), at("08:00"), at("59:30")], [0, 0, 420, 1, 540, 450]);
});

test("每次搬家，內容的版本號都比上一次大：不會拿到上一次搬的那份舊目錄", () => {
  const db = openD1({ folders: [new URL("../migrations", import.meta.url)] }).raw;
  const all = () => db.prepare("SELECT k, n FROM versions ORDER BY k").all().map((r) => [r["k"], r["n"]] as [string, number]);
  stampVersions(db, "2026-12-27T01:00:00.000Z");
  const first = all();
  assert.deepEqual(first.map(([k]) => k), ["catalog", "centers", "people", "reels", "settings", "speech"]);
  db.exec("DELETE FROM versions");
  stampVersions(db, "2026-12-27T03:00:00.000Z");
  assert.ok(all().every(([, n], i) => n - first[i]![1] === 7200), "兩小時裡會員改幾千次內容也追不上");
});
