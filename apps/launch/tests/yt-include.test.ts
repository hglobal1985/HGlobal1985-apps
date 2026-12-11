import { test } from "node:test";
import assert from "node:assert/strict";
import { filterInclude } from "../src/imports.ts";

test("只匯入標題包含的文字：空白＝全部；多段任一符合就算（杜杜龍 2026-12-11）", () => {
  const items = [{ title: "創辦人價值理念｜誠信" }, { title: "安麗創辦人價值｜誠信" }, { title: "安麗價值系列｜一：安麗之美" }, { title: "總裁開講｜安麗生活" }];
  assert.equal(filterInclude(items, "").length, 4);
  assert.deepEqual(filterInclude(items, "創辦人價值理念｜").map((x) => x.title), ["創辦人價值理念｜誠信"]);
  assert.deepEqual(filterInclude(items, "安麗價值系列｜, 總裁開講｜").map((x) => x.title), ["安麗價值系列｜一：安麗之美", "總裁開講｜安麗生活"]);
});
