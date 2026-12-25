/** 備份的純計算：留哪幾份、先放哪一張、分哪一類。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { backupDay, groupOf, keepBackups, parentsFirst } from "../src/backup.ts";
import { addDays } from "../src/time.ts";

const daily = (from: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: addDays(from, i), at: `${addDays(from, i - 1)}T19:12:00Z` }));
test("每天的留 14 天、每星期留 8 份、每月留 6 份；其他的可以刪", () => {
  const today = "2026-12-25";
  const keep = keepBackups(daily("2026-04-01", 269), today);
  const ids = [...keep.keys()].sort();
  assert.equal(ids.at(-1), today);
  for (let i = 0; i < 14; i++) assert.ok(keep.has(addDays(today, -i)), `少了 ${i} 天前的`);
  // 每星期日那一份、每月 1 日那一份。
  assert.equal(keep.get("2026-11-08"), "week");
  assert.equal(keep.get("2026-11-01"), "month");
  assert.equal(keep.get("2026-08-01"), "month");
  assert.equal(keep.has("2026-10-25"), false);
  assert.equal(keep.has("2026-05-01"), false);
  assert.ok(ids.length <= 14 + 8 + 7, `留了 ${ids.length} 份`);
  // 刪掉過期的以後再算一次，留下來的不會變少。
  const left = daily("2026-04-01", 269).filter((x) => keep.has(x.id));
  assert.deepEqual([...keepBackups(left, today).keys()].sort(), ids);
});
test("自己按的那幾份跟著那一天留；還原前自動存的留 60 天", () => {
  const list = [{ id: "2026-12-25", at: "2026-12-24T19:12:00Z" }, { id: "2026-12-25-1530", at: "2026-12-25T07:30:00Z" }, { id: "before-rs1", at: "2026-11-01T00:00:00Z" }, { id: "before-rs2", at: "2026-10-01T00:00:00Z" }];
  const keep = keepBackups(list, "2026-12-25");
  assert.equal(keep.has("2026-12-25-1530"), true);
  assert.equal(keep.get("before-rs1"), "before");
  assert.equal(keep.has("before-rs2"), false);
  assert.equal(backupDay("before-rs1"), null);
});
test("被指到的先放回去；互相指來指去也不會卡住", () => {
  const refs: Record<string, string[]> = { lessons: ["blocks", "courses", "media"], blocks: ["courses"], courses: ["series"], a: ["b"], b: ["a"] };
  const order = parentsFirst(["lessons", "blocks", "courses", "a", "b"], (t) => refs[t] ?? []);
  assert.deepEqual(order, ["courses", "blocks", "lessons", "b", "a"]);
});
test("每一區都分得到類別；沒登記過的算其他", () => {
  assert.equal(groupOf("lessons", "catalog"), "course");
  assert.equal(groupOf("settings", "core"), "settings");
  assert.equal(groupOf("audit", "core"), "other");
  assert.equal(groupOf("new_table", "brand_new"), "other");
});
