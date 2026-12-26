import assert from "node:assert/strict";
import { test } from "node:test";
import { placeInTitle, placeInUrl } from "../src/walk/center.ts";

test("貼上地圖網址，自動寫停車場的名稱", () => {
  assert.equal(placeInUrl("https://www.google.com/maps/place/%E7%A4%BA%E7%AF%84%E5%81%9C%E8%BB%8A%E5%A0%B4/@25.06,121.5,17z"), "示範停車場");
  assert.equal(placeInUrl("https://www.google.com/maps/place/A+%26+B+Parking/data=1"), "A & B Parking");
  assert.equal(placeInUrl("https://maps.app.goo.gl/abc"), "");
  assert.equal(placeInUrl("https://www.google.com/maps/place/%E0%A4%A/"), "", "寫壞的網址不可以出錯");
  assert.equal(placeInTitle("示範停車場 - Google 地圖"), "示範停車場");
  assert.equal(placeInTitle("示範停車場 · 某市某路 1 號"), "示範停車場");
  assert.deepEqual([placeInTitle("Google Maps"), placeInTitle("Google 地圖"), placeInTitle("")], ["", "", ""]);
});
