/** 頭像輪播的小計算：洗牌、認照片。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { groupsOf, keyOf, nextOf } from "@/shell/faces-core.ts";

const pub = (k: string, more = "") => `/api/v2/media/pub?k=${encodeURIComponent(k)}&v=1${more}`;

test("洗牌：每一輪每一張都輪到，不會連著兩次同一張", () => {
  for (const n of [2, 3, 7]) {
    const bag: number[] = [];
    let now = 0;
    const seen = [now];
    for (let i = 0; i < n * 40; i++) {
      const x = nextOf(bag, n, now);
      assert.notEqual(x, now);
      seen.push((now = x));
    }
    assert.equal(new Set(seen.slice(0, n)).size, n, "第一輪就把每一張都看過一次");
    // 不管從哪裡看起，兩輪之內每一張都會再出現。
    for (let i = 0; i + 2 * n <= seen.length; i++) assert.equal(new Set(seen.slice(i, i + 2 * n)).size, n);
  }
});
test("同一張照片，縮小版的網址也認得；外面的照片用整個網址認", () => {
  assert.equal(keyOf(pub("lesson/p1/a.jpg", "&w=160&r=3")), keyOf(`https://learn.example${pub("lesson/p1/a.jpg")}`));
  assert.equal(keyOf("https://lh3.example/abc=s96?x=1"), "https://lh3.example/abc=s96");
  const g = groupsOf([[pub("lesson/p1/a.jpg"), pub("lesson/p1/b.jpg")], [pub("lesson/p2/c.jpg")]]);
  assert.equal(g.get(keyOf(pub("lesson/p1/b.jpg", "&w=160&r=3")))?.length, 2);
  assert.equal(g.get("沒有這張"), undefined);
});
