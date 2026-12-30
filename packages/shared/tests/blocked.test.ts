import assert from "node:assert/strict";
import { test } from "node:test";
import { wayOut } from "../src/blocked.ts";

test("被擋下來的，都有解決方法和按鈕；步驟三步以內、一眼看得完", () => {
  for (const code of ["needs_setup", "forbidden", "not_editable", "view_only", "changed", "no_rank", "need_code"]) {
    const way = wayOut(code)!;
    assert.ok(way.steps.length >= 2 && way.steps.length <= 3 && way.steps.every((s) => [...s].length <= 20), code);
    assert.ok(way.act.label && (way.act.do || way.act.href?.startsWith("/")), code);
  }
  assert.equal(wayOut("needs_setup")!.act.back, true, "填好要回到剛剛那一頁");
  assert.equal(wayOut("same_name"), null, "一句話就說完的，不用再跳一個視窗");
  assert.equal(wayOut("toString"), null);
});
