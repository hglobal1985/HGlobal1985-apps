// 儲存櫃「誰看得到」的「自訂」（杜杜龍 2026-12-17）：條件整理、符合判斷、順位。
import test from "node:test";
import assert from "node:assert/strict";
import { cleanLockerRule, levelRank, lockerRuleText, ruleAllows, toLevel, LOCKER_TIER } from "../src/contract/locker.ts";
import { canSeeRow, levelsUpTo } from "../src/core/locker.ts";
import { CARD_LEVELS } from "../src/line-actions.ts";

const who = (sub: string, centers: string[] = [], ranks: string[] = []) => ({ sub, centers, ranks });

test("自訂條件：格式不對的丟掉、重複的會員只留一個", () => {
  assert.deepEqual(cleanLockerRule("亂寫"), {});
  assert.deepEqual(cleanLockerRule({ members: "yes", minRank: "none", centers: ["", " 新竹 ", "新竹"], people: [{ sub: "a", name: "甲" }, { sub: "a" }, { name: "沒編號" }] }), { centers: ["新竹"], people: [{ sub: "a", name: "甲" }] });
  assert.deepEqual(cleanLockerRule('{"members":true,"minRank":"Platinum"}'), { members: true, minRank: "Platinum" });
});

test("自訂條件：符合任何一項就看得到，訪客一律看不到", () => {
  assert.equal(ruleAllows({ members: true }, null), false);
  assert.equal(ruleAllows({ members: true }, who("x")), true);
  assert.equal(ruleAllows({ minRank: "Platinum" }, who("x", [], ["Silver"])), false);
  assert.equal(ruleAllows({ minRank: "Platinum" }, who("x", [], ["Silver", "Platinum"])), true);
  assert.equal(ruleAllows({ centers: ["新竹 中心"] }, who("x", ["新竹 中心"])), true);
  assert.equal(ruleAllows({ centers: ["新竹中心"] }, who("x", ["台北中心"])), false);
  assert.equal(ruleAllows({ people: [{ sub: "a", name: "甲" }] }, who("a")), true);
  assert.equal(ruleAllows({ people: [{ sub: "a", name: "甲" }] }, who("b")), false);
  assert.equal(ruleAllows({}, who("a")), false);
});

test("自訂：照順位只有主人看得到，其他人（含超級管理員、白金）要符合條件", () => {
  assert.equal(toLevel("custom"), "custom");
  assert.equal(levelRank("custom"), LOCKER_TIER.owner);
  const row = { level: "custom", level_rule: JSON.stringify({ people: [{ sub: "a", name: "甲" }] }) };
  assert.equal(canSeeRow({ tier: LOCKER_TIER.owner, viewer: who("owner") }, row), true);
  assert.equal(canSeeRow({ tier: LOCKER_TIER.platinum, viewer: who("boss") }, row), false);
  assert.equal(canSeeRow({ tier: LOCKER_TIER.everyone, viewer: who("a") }, row), true);
  assert.equal(canSeeRow({ tier: LOCKER_TIER.everyone, viewer: null }, row, true), false);
  assert.equal(canSeeRow(LOCKER_TIER.team, row), false);
  assert.ok(!levelsUpTo(LOCKER_TIER.platinum).includes("custom"));
  assert.ok(levelsUpTo(LOCKER_TIER.owner).includes("custom"));
});

test("LINE 卡片不提供「自訂」，說明文字", () => {
  assert.ok(!CARD_LEVELS.includes("custom"));
  assert.equal(lockerRuleText({}), "還沒有指定任何人（只有自己）");
  assert.equal(lockerRuleText({ members: true, minRank: "P", people: [{ sub: "a", name: "甲" }] }, () => "白金"), "所有會員、白金以上、指定 1 位會員");
});

test("自訂：相同中心／相同會後會小組（杜杜龍 2026-12-21）照看的人和主人的關係判斷", () => {
  const who = { sub: "v", centers: ["新竹"], ranks: [] };
  assert.deepEqual(cleanLockerRule({ sameCenter: true, sameAmg: "x" }), { sameCenter: true });
  assert.equal(ruleAllows({ sameCenter: true }, who), false);
  assert.equal(ruleAllows({ sameCenter: true }, { ...who, sameCenter: true }), true);
  assert.equal(ruleAllows({ sameAmg: true }, { ...who, sameCenter: true }), false);
  assert.equal(ruleAllows({ sameAmg: true }, { ...who, sameAmg: true }), true);
  assert.equal(ruleAllows({ sameAmg: true }, null), false);
  assert.equal(lockerRuleText({ sameCenter: true, sameAmg: true }), "相同中心、相同會後會小組");
});
