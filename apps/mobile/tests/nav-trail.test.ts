import assert from "node:assert/strict";
import { test } from "node:test";
import { trailPrev, trailPush } from "../../../packages/ui/src/lib/nav-trail-core.ts";

test("走過的頁面：重新載入後按返回，回到實際點進來的那一頁（含「我」頁開著哪一格）", () => {
  let t: string[] = [];
  for (const u of ["/", "/learning", "/learning?tab=locker", "/learning?tab=locker&lf=abc", "/f/x1"]) t = trailPush(t, u);
  assert.deepEqual(t, ["/", "/learning?tab=locker&lf=abc", "/f/x1"], "同一頁只換參數＝更新那一筆");
  assert.equal(trailPrev(t, "/f/x1?focus=1").prev, "/learning?tab=locker&lf=abc");
  // 使用者自己回上一頁：最後一筆拿掉，不會越記越長
  t = trailPush(t, "/learning?tab=locker&lf=abc");
  assert.deepEqual(t, ["/", "/learning?tab=locker&lf=abc"]);
  // 直接從分享網址進來：沒有上一頁
  assert.equal(trailPrev(["/f/x1"], "/f/x1").prev, null);
});
