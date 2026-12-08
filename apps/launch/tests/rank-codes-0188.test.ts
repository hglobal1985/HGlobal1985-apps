import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { currentRankCode } from "../src/rank-codes.ts";

test("0188：其他分享者與獎銜審核紀錄的舊代碼換成新代碼（0187 漏掉的兩處）", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).filter((x) => x.endsWith(".sql")).sort();
  const mig = files.find((f) => f.startsWith("0188"))!;
  for (const f of files.filter((x) => x < mig)) db.exec(readFileSync(new URL(f, dir), "utf8"));
  db.exec("INSERT INTO courses (id, title, status, min_rank_code) VALUES ('c1', '甲', 'published', 'none')");
  db.exec(`INSERT INTO lessons (id, course_id, position, title, media_type, extra_sharers) VALUES
    ('l1', 'c1', 1, '一', 'demo', '[{"name":"甲","rank":"double_diamond","title":""},{"name":"乙","rank":"","title":"講師"},{"name":"丙","rank":"FoundersPlatinum","title":""}]'),
    ('l2', 'c1', 2, '二', 'demo', '[]'),
    ('l3', 'c1', 3, '三', 'demo', '[{"name":"丁","rank":"Diamond","title":""}]')`);
  db.exec("INSERT INTO review_log (id, field_key, field_label, applicant_name, from_text, to_text, final_text) VALUES ('r1', 'rank', '獎銜', '王', 'f_triple_diamond', 'r06', 'r12a'), ('r2', 'job_title', '職稱', '王', 'gold', 'gold', '')");
  db.exec(readFileSync(new URL(mig, dir), "utf8"));
  const one = (sql: string) => Object.values(db.prepare(sql).get() as Record<string, unknown>);
  assert.deepEqual(JSON.parse(String(one("SELECT extra_sharers FROM lessons WHERE id = 'l1'")[0])), [
    { name: "甲", rank: "Double_Diamond", title: "" },
    { name: "乙", rank: "", title: "講師" },
    { name: "丙", rank: "Founders_Platinum", title: "" },
  ]);
  assert.deepEqual(one("SELECT extra_sharers FROM lessons WHERE id = 'l2'"), ["[]"]);
  assert.deepEqual(one("SELECT extra_sharers FROM lessons WHERE id = 'l3'"), ['[{"name":"丁","rank":"Diamond","title":""}]'], "已是新代碼的不動");
  assert.deepEqual(one("SELECT from_text, to_text, final_text FROM review_log WHERE id = 'r1'"), ["Founders_Triple_Diamond", "Percent_6", "Percent_12_Basic"]);
  assert.deepEqual(one("SELECT from_text, to_text FROM review_log WHERE id = 'r2'"), ["gold", "gold"], "不是獎銜的審核紀錄不動");
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name = '_rank_map'").get()!.n, 0);
});

test("收到舊代碼自動換成新代碼；新代碼與其他值原樣、不轉小寫", () => {
  assert.equal(currentRankCode("r15b"), "Bronze");
  assert.equal(currentRankCode("g_f_crown"), "GAR_Founders_Crown");
  assert.equal(currentRankCode("FoundersPlatinum"), "Founders_Platinum", "2026-12-09.10 的無底線寫法");
  assert.equal(currentRankCode("Percent12Basic"), "Percent_12_Basic");
  assert.equal(currentRankCode("Founders_Platinum"), "Founders_Platinum");
  assert.equal(currentRankCode("none"), "none");
  assert.equal(currentRankCode("PLATINUM"), "PLATINUM");
});
