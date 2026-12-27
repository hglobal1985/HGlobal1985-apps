/** 還沒填本名的會員：全站先顯示登入帳號的名稱；填了本名馬上換；這個名稱只拿來顯示，不當真名用（杜杜龍 2026-12-27）。 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Review } from "../../../packages/shared/src/id-api.ts";
import { seedRoster } from "../dev/seed.ts";
import { as, rowsOf, world } from "./world.ts";

const DIR = new URL("../migrations-roster/", import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const sql = (f: string) => readFileSync(new URL(f, DIR), "utf8");
const SHOWN = files.find((f) => f.startsWith("0005"))!;

test("資料庫更新：資料一筆不少、索引都在，只有沒填本名的人顯示的字變了", () => {
  const db = new DatabaseSync(":memory:");
  for (const f of files.filter((x) => x < SHOWN)) db.exec(sql(f));
  seedRoster(db);
  const names: [string, string | null][] = [["n1", "  小明 LINE "], ["n2", "a.b@example.com"], ["n3", "0912345678"], ["n4", " "], ["n5", "長".repeat(45)], ["n6", "小安@台北"], ["n7", "新朋友"]];
  for (const [id, name] of names) {
    db.prepare("INSERT INTO persons (id, registered, name, dist, created_at, updated_at) VALUES (?, 1, ?, ?, '', '')").run(id, name, id);
    db.prepare("INSERT INTO person_names (norm, member_id, name, kind) VALUES (?, ?, ?, 'name')").run(name!.trim().toLowerCase(), id, name);
  }
  const look = () => ({
    rows: db.prepare("SELECT * FROM persons ORDER BY id").all().map(({ display: _, ...x }) => x),
    index: db.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('index', 'trigger', 'view') ORDER BY name").all(),
    old: db.prepare("SELECT id, display FROM persons WHERE registered = 0 OR legal_name IS NOT NULL ORDER BY id").all(),
  });
  const before = look();
  db.exec(sql(SHOWN));
  assert.deepEqual(look(), before);
  const shown = Object.fromEntries((db.prepare("SELECT id, display FROM persons WHERE registered = 1 AND legal_name IS NULL").all() as { id: string; display: string }[]).map((x) => [x.id, x.display]));
  assert.deepEqual(shown, { fresh: "剛來範例", n1: "小明 LINE", n2: "新朋友", n3: "新朋友", n4: "新朋友", n5: "長".repeat(30), n6: "小安@台北", n7: "新朋友" }, "像信箱、像電話的不給大家看");
  const parts = (id: string) => (db.prepare("SELECT part FROM person_parts WHERE member_id = ?").all(id) as { part: string }[]).map((x) => x.part);
  assert.ok(parts("fresh").includes("剛來範例") && parts("fresh").includes("範例"));
  assert.deepEqual([parts("n2"), parts("n3"), parts("n7")], [[], [], []]);
});

test("填了本名馬上換成本名；登入帳號的名稱就找不到人了", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const list = async (text: string) => (await boss.ok<{ list: { id: string; name: string; noName?: true }[] }>("people/list", { text })).list.map((x) => [x.id, x.name, x.noName]);
  assert.deepEqual(await list("剛來"), [["fresh", "剛來範例", true]]);
  await boss.ok("people/save", { id: "fresh", fields: { legal_name: "王真名" } });
  assert.deepEqual(await list("剛來"), []);
  assert.deepEqual(await list("真名"), [["fresh", "王真名", undefined]]);
});

test("不當真名用：人名簿比對、接上手、邀請人的名字都不拿登入帳號的名稱", async () => {
  const w = await world();
  const boss = await as(w, "super");
  // 人名簿剛好有同名的人：審核的提示不可以說「人名簿有這一位」
  w.roster.raw.exec("INSERT INTO persons (id, registered, name, dist, created_at, updated_at) VALUES ('p-same', 0, '剛來範例', 'p-same', '', ''); INSERT INTO person_names (norm, member_id, name, kind) VALUES ('剛來範例', 'p-same', '剛來範例', 'name'); INSERT INTO requests (id, member_id, field, value, state, unit, app, created_at) VALUES ('r-fresh', 'fresh', 'consumer', NULL, 'waiting', NULL, 'learn', '2026-12-25')");
  const ask = (await boss.ok<{ list: Review[] }>("review/list")).list.find((x) => x.id === "r-fresh")!;
  assert.deepEqual([ask.member.name, ask.member.noName, ask.hints.book], ["剛來範例", true, null]);
  // 從名單選他當上手：記得是誰，但不把這個名稱存成名字；畫面照樣看得到
  const r = await boss.ok<{ profile: { fields: Record<string, { text: string | null }> } }>("people/save", { id: "newbie", fields: { upline_platinum: { id: "fresh" } } });
  assert.equal(r.profile.fields.upline_platinum!.text, "剛來範例");
  assert.deepEqual(rowsOf(w.roster, "SELECT target_id, text, norm, state FROM uplines WHERE member_id = 'newbie' AND kind = 'platinum'"), [{ target_id: "fresh", text: null, norm: null, state: "linked" }]);
  // 夫妻：合寫的名字先空著，兩個人各自標清楚
  await boss.ok("couples/bind", { a: "fresh", b: "consumer" });
  const pair = (await boss.ok<{ list: { label: string | null; people: { id: string; name: string; noName?: true }[] }[] }>("couples/list")).list.find((x) => x.people.some((p) => p.id === "fresh"))!;
  assert.equal(pair.label, null);
  assert.deepEqual(pair.people.map((p) => [p.id, p.noName]).sort(), [["consumer", undefined], ["fresh", true]]);
});
