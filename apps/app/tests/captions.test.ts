/** 字幕的樣子：舊資料讀得進來、縮放、框線不吃字。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CC_DEFAULT, CC_PRESETS, ccClean, ccCss, ccScale, sameStyle } from "@/features/play/captions/style.ts";

test("讀進來的樣式：舊網站存的照用，壞的、舊級距的用預設", () => {
  assert.deepEqual(ccClean(null), CC_DEFAULT);
  assert.deepEqual(ccClean({ size: 3, color: "red", font: "宋體", bg: 999, outline: 7, spacing: 2, pos: "中間" }), { ...CC_DEFAULT, bg: 100 });
  for (const p of CC_PRESETS) assert.ok(sameStyle(ccClean(JSON.parse(JSON.stringify(p.style))), p.style), p.label);
  assert.equal(ccClean({ font: "toString" }).font, "hei");
});
test("大小：手機直拿的矮畫面縮成四分之三，全螢幕、電腦照設定；平板放大但不蓋掉整個畫面", () => {
  assert.equal(ccScale(390, 219, 36, false), 0.75);
  assert.equal(ccScale(390, 523, 36, false), 1);
  assert.equal(ccScale(844, 390, 36, false), 1);
  assert.equal(ccScale(1200, 675, 36, false), 1);
  assert.equal(ccScale(0, 0, 36, true), 1);
  const s = ccScale(1180, 820, 36, true);
  assert.ok(s > 2.5 && s <= 3);
  assert.ok(ccScale(700, 394, 48, true) * 48 * 1.15 * 2 <= 394 * 0.34 + 1 || ccScale(700, 394, 48, true) === 1);
});
test("黑字的框線和陰影用白的；沒有底就不寫底色", () => {
  const css = ccCss({ ...CC_DEFAULT, color: "#111111" }, 36);
  assert.match(String(css.WebkitTextStroke), /rgb\(255,255,255\)/);
  assert.match(String(css.textShadow), /255,255,255/);
  assert.equal(css.backgroundColor, undefined);
  assert.equal(ccCss({ ...CC_DEFAULT, outline: 0, shadow: false }, 36).WebkitTextStroke, undefined);
});
