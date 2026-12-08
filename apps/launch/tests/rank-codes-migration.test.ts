import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { currentRankCode } from "../src/rank-codes.ts";

test("0187：獎銜代碼換成官方英文名稱（串接指令 2026-12-09.11，檢查清單第 62 項）", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).filter((x) => x.endsWith(".sql")).sort();
  const mig = files.find((f) => f.startsWith("0187"))!;
  for (const f of files.filter((x) => x < mig)) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const before = db.prepare("SELECT code, name, sort_order FROM ranks ORDER BY sort_order").all() as { code: string; name: string; sort_order: number }[];
  db.exec("INSERT INTO courses (id, title, status, min_rank_code) VALUES ('c1', '甲', 'published', 'r15'), ('c2', '乙', 'published', 'f_platinum'), ('c3', '丙', 'published', 'none')");
  db.exec(`INSERT INTO lessons (id, course_id, position, title, media_type, sharer_rank, extra_sharers) VALUES
    ('l1', 'c1', 1, '一', 'demo', 'r15b', '[{"name":"甲","rank":"double_diamond","title":""},{"name":"乙","rank":"","title":"講師"}]'),
    ('l2', 'c1', 2, '二', 'demo', '', '[]')`);
  db.exec("INSERT INTO album_permissions (key, upload_min_rank) VALUES ('group:edm', 'g_exec_diamond') ON CONFLICT(key) DO UPDATE SET upload_min_rank = excluded.upload_min_rank");
  db.exec("INSERT INTO review_log (id, field_key, field_label, applicant_name, from_text, to_text, final_text) VALUES ('r1', 'rank', '獎銜', '王', 'f_triple_diamond', 'r06', 'r12a'), ('r2', 'job_title', '職稱', '王', 'gold', 'gold', '')");
  db.exec(readFileSync(new URL(mig, dir), "utf8"));

  const after = db.prepare("SELECT code, name, sort_order FROM ranks ORDER BY sort_order").all() as { code: string; name: string; sort_order: number }[];
  assert.deepEqual(after.map((r) => [r.name, r.sort_order]), before.map((r) => [r.name, r.sort_order]), "名稱與順序不變");
  assert.deepEqual(after.map((r) => r.code), before.map((r) => currentRankCode(r.code)), "代碼全部換成新代碼");
  assert.ok(after.some((r) => r.code === "Founders_Crown_Ambassador") && !after.some((r) => /^(r\d|f_|g_)/.test(r.code)), "沒有舊代碼殘留");
  const one = (sql: string) => Object.values(db.prepare(sql).get() as Record<string, unknown>);
  assert.deepEqual(one("SELECT group_concat(min_rank_code, ',') FROM (SELECT min_rank_code FROM courses WHERE id IN ('c1','c2','c3') ORDER BY id)"), ["Percent_15,Founders_Platinum,none"]);
  assert.deepEqual(one("SELECT sharer_rank, extra_sharers FROM lessons WHERE id = 'l1'"), ["Bronze", '[{"name":"甲","rank":"Double_Diamond","title":""},{"name":"乙","rank":"","title":"講師"}]']);
  assert.deepEqual(one("SELECT extra_sharers FROM lessons WHERE id = 'l2'"), ["[]"]);
  assert.deepEqual(one("SELECT upload_min_rank FROM album_permissions WHERE key = 'group:edm'"), ["GAR_Executive_Diamond"]);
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
