import assert from "node:assert/strict";
import { test } from "node:test";
import { createScrollGuard, GUARD_MS } from "../../../packages/ui/src/ui/scroll-click-core.ts";

const page = { nodeType: 9 }; // document 沒有 tagName
const list = { tagName: "DIV" };

test("頁面或清單剛捲動完，0.35 秒內的點擊忽略，之後照常", () => {
  for (const target of [page, list]) {
    const g = createScrollGuard();
    assert.equal(g.blocks(1000), false, "還沒捲動過不攔");
    g.scrolled(target, 1000);
    assert.equal(g.blocks(1000 + GUARD_MS - 1), true);
    assert.equal(g.blocks(1000 + GUARD_MS), false);
  }
});

test("輸入框裡的文字自己捲動（打字、失去焦點）不算捲動：打完字按一次按鈕就要有反應", () => {
  for (const tagName of ["INPUT", "TEXTAREA"]) {
    const g = createScrollGuard();
    g.scrolled({ tagName }, 1000);
    assert.equal(g.blocks(1090), false, tagName);
  }
});

test("頁面捲動後輸入框又捲了一下，仍以頁面那次為準", () => {
  const g = createScrollGuard();
  g.scrolled(list, 1000);
  g.scrolled({ tagName: "INPUT" }, 1300);
  assert.equal(g.blocks(1200), true);
  assert.equal(g.blocks(1400), false);
});
