import assert from "node:assert/strict";
import { test } from "node:test";
import { selfPillLabels } from "../src/features/me/self-pill-labels.ts";

const FOUNDER = "寰宇創辦人";

test("一般學員不顯示「學員」膠囊（杜杜龍 2026-12-18）", () => {
  assert.deepEqual(selfPillLabels({ role: "student", titles: [] }, FOUNDER), []);
  assert.deepEqual(selfPillLabels({ role: "student" }, FOUNDER), []);
  assert.deepEqual(selfPillLabels({ role: "student", titles: null }, FOUNDER), []);
});

test("其他身份的膠囊照舊", () => {
  assert.deepEqual(selfPillLabels({ role: "admin", titles: [] }, FOUNDER), ["管理員"]);
  assert.deepEqual(selfPillLabels({ role: "student", titles: ["會長", "審核員"] }, FOUNDER), ["會長", "審核員"]);
  assert.deepEqual(selfPillLabels({ role: "admin", titles: ["超級管理員"] }, FOUNDER), ["超級管理員"]);
});

test("寰宇創辦人不顯示膠囊（杜杜龍 2026-12-15），他的其他職務照常顯示", () => {
  assert.deepEqual(selfPillLabels({ role: "admin", titles: [FOUNDER] }, FOUNDER), []);
  assert.deepEqual(selfPillLabels({ role: "admin", titles: [FOUNDER, "超級管理員"] }, FOUNDER), ["超級管理員"]);
});
