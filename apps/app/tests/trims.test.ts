/** 切頭尾的前台算法（features/admin/trims/cut.ts）：點一句切在哪裡、哪幾句是灰的、一次看幾分鐘的字。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cutAtSay, cutOf, cutText, lineAt, moreWin, setCut, stays, winAt } from "@/features/admin/trims/cut.ts";

const LONG = 3600;
test("點一句：開頭往前、結尾往後多留三秒，和 AI 同一種算法", () => {
  assert.equal(cutAtSay("start", { from: 120.6, to: 125 }, 3), 117);
  assert.equal(cutAtSay("start", { from: 2, to: 5 }, 3), 0);
  assert.equal(cutAtSay("end", { from: 3400, to: 3410.2 }, 3), 3414);
});
test("切在哪裡：0 和整支的長度＝那一邊不切", () => {
  assert.equal(cutOf("start", { from: 0, to: LONG }, LONG), null);
  assert.equal(cutOf("end", { from: 0, to: LONG }, LONG), null);
  assert.equal(cutOf("end", { from: 0, to: 3500 }, LONG), 3500);
  assert.deepEqual(setCut("start", { from: 117, to: LONG }, null, LONG), { from: 0, to: LONG });
  assert.deepEqual(setCut("end", { from: 117, to: LONG }, 9999, LONG), { from: 117, to: LONG });
  assert.equal(cutText("start", 297), "從 4:57 開始");
  assert.equal(cutText("end", null), "結尾不切");
});
test("開頭不會切到結尾後面，結尾也不會切到開頭前面", () => {
  assert.deepEqual(setCut("start", { from: 0, to: 600 }, 700, LONG), { from: 599, to: 600 });
  assert.deepEqual(setCut("end", { from: 500, to: LONG }, 100, LONG), { from: 500, to: 501 });
});
test("切點剛好在一句話中間：那一句還聽得到，不可以畫成灰的", () => {
  assert.equal(stays("start", { from: 110, to: 120 }, 117), true);
  assert.equal(stays("start", { from: 110, to: 116 }, 117), false);
  assert.equal(stays("end", { from: 3409, to: 3420 }, 3410), true);
  assert.equal(stays("end", { from: 3411, to: 3420 }, 3410), false);
  assert.equal(stays("end", { from: 3411, to: 3420 }, null), true);
});
test("切點那條線一定畫得出來：後面都沒有人講話就畫在最後一句下面", () => {
  const says = [{ from: 10, to: 20 }, { from: 21, to: 30 }, { from: 31, to: 40 }];
  assert.equal(lineAt("start", says, 25), 1); // 切在一句話中間，那一句留著
  assert.equal(lineAt("end", says, 25), 2);
  assert.equal(lineAt("end", says, 43), 3);
  assert.equal(lineAt("start", says, 50), 3);
  assert.equal(lineAt("start", says, 0), 0);
  assert.equal(lineAt("end", [], 43), 0);
});
test("一次看幾分鐘：包得住切點，往前往後加，最多十五分鐘（伺服器一次只給這麼多）", () => {
  assert.deepEqual(winAt(0, LONG), [0, 420]);
  assert.deepEqual(winAt(1715, LONG), [1500, 1920]);
  assert.deepEqual(winAt(LONG, LONG), [3420, 3600]);
  assert.deepEqual(moreWin([1500, 1920], "before", LONG), [1320, 1920]);
  assert.deepEqual(moreWin([1500, 1920], "after", LONG), [1500, 2100]);
  let w = winAt(1715, LONG);
  for (let i = 0; i < 12; i++) w = moreWin(w, "after", LONG);
  assert.deepEqual(w, [2700, 3600]);
  for (let i = 0; i < 9; i++) w = moreWin(w, "before", LONG);
  assert.equal(w[1] - w[0] <= 900 && w[0] < 1715, true);
});
