/** 資料表的規矩：每張表都登記、個資不可以放進名冊、名冊窗口不可以有任何寫入。 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import type { FakeD1 } from "../../../packages/devkit/src/index.ts";
import { FILE_KEYS, KEYS, NOT_MEMBERS, ROSTER_TABLES, type TableRule, VAULT_TABLES } from "../src/tables.ts";
import { rosterDb, vaultDb } from "./helpers.ts";

const tablesOf = (db: FakeD1) => (db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations' ORDER BY name").all() as { name: string }[]).map((x) => x.name);
const columnsOf = (db: FakeD1, t: string) => (db.raw.prepare(`PRAGMA table_xinfo(${t})`).all() as { name: string }[]).map((x) => x.name);
/** 名字看起來像「哪一個人」的欄位。 */
const LOOKS_LIKE_PERSON = /^(id|.*member_id|.*_by|by_id|target_id|suggest_id|first_id|kept|dropped|a|b|merged_into|other)$/;

for (const [name, db, rules] of [["名冊", rosterDb(), ROSTER_TABLES], ["保險箱", vaultDb(), VAULT_TABLES]] as [string, FakeD1, Record<string, TableRule>][]) {
  test(`${name}：每張資料表都登記，沒有多也沒有少`, () => {
    assert.deepEqual(Object.keys(rules).sort(), tablesOf(db));
  });
  test(`${name}：登記的會員編號欄位都真的存在，而且沒有漏掉的`, () => {
    for (const [t, rule] of Object.entries(rules)) {
      const cols = columnsOf(db, t);
      for (const c of Object.keys(rule.members ?? {})) assert.ok(cols.includes(c), `${t}.${c} 不存在`);
      for (const c of cols.filter((x) => LOOKS_LIKE_PERSON.test(x))) {
        // 自己的編號（id）只有 persons 是會員編號，其他表的 id 不是人
        if (c === "id" && t !== "persons") continue;
        assert.ok(rule.members?.[c] || NOT_MEMBERS[`${t}.${c}`], `${t}.${c} 看起來是會員編號，要在 tables.ts 登記`);
      }
    }
  });
  test(`${name}：清空的欄位可以是空的`, () => {
    for (const [t, rule] of Object.entries(rules)) {
      const info = db.raw.prepare(`PRAGMA table_xinfo(${t})`).all() as { name: string; notnull: number }[];
      for (const [c, m] of Object.entries(rule.members ?? {})) if (m.gone === "blank") assert.equal(info.find((x) => x.name === c)?.notnull, 0, `${t}.${c} 刪除帳號時要清空，欄位就不能規定一定要有值`);
    }
  });
}

test("合併要搬的表：主鍵和建表檔一樣，沒有漏掉的", () => {
  // 這幾張不用一筆一筆搬：拆字重算、通知直接換人、幾分鐘就過期的代碼刪掉
  const apart = ["person_parts", "notices", "codes", "oauth_codes"];
  for (const [db, rules] of [[rosterDb(), ROSTER_TABLES], [vaultDb(), VAULT_TABLES]] as const)
    for (const [t, rule] of Object.entries(rules)) {
      if (!Object.values(rule.members ?? {}).some((m) => m.merge !== "stay") || apart.includes(t)) continue;
      const pk = (db.raw.prepare(`PRAGMA table_xinfo(${t})`).all() as { name: string; pk: number }[]).filter((x) => x.pk).sort((a, b) => a.pk - b.pk).map((x) => x.name);
      assert.deepEqual(KEYS[t], pk, t);
    }
});
test("名冊裡沒有電話、生日、信箱、登入鑰匙的欄位", () => {
  const db = rosterDb();
  for (const t of tablesOf(db)) for (const c of columnsOf(db, t)) assert.doesNotMatch(c, /phone|birth|email|secret|token|password|credential|google_sub|subject/i, `${t}.${c}`);
});
test("存檔案鑰匙的欄位都登記了", () => {
  const db = rosterDb();
  const found = tablesOf(db).flatMap((t) => columnsOf(db, t).filter((c) => c.endsWith("_key")).map((c) => `${t}.${c}`)).sort();
  assert.deepEqual(FILE_KEYS.map((x) => `${x.table}.${x.column}`).sort(), found);
});
test("名冊窗口的程式沒有任何寫入", () => {
  const dir = new URL("../src/roster/", import.meta.url);
  for (const f of readdirSync(dir)) {
    const text = readFileSync(new URL(f, dir), "utf8");
    assert.doesNotMatch(text, /\b(INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE)\b/, `${f} 出現會改資料的 SQL`);
    assert.doesNotMatch(text, /\.run\(|db\.exec\(/i, `${f} 用了會改資料的函式`);
  }
  const config = readFileSync(new URL("../wrangler.roster.jsonc", import.meta.url), "utf8");
  assert.doesNotMatch(config, /hg-vault|r2_buckets|"routes"/);
  assert.match(config, /"workers_dev": false/);
  assert.match(config, /"preview_urls": false/);
});
