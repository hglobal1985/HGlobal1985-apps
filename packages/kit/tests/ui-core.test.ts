import assert from "node:assert/strict";
import { test } from "node:test";
import { columnsFor, layoutOf } from "../src/theme/layout-core.ts";
import { fitOf, scaled } from "../src/theme/fit.ts";
import { addMonths, dateLabel, daysIn, monthCells, today } from "../src/ui/date-core.ts";
import { badgeBox } from "../src/ui/badge-box.ts";
import { sized, widthFor, ytThumb } from "../src/ui/media-url.ts";
import { readPrefs } from "../src/store/prefs-core.ts";

test("月曆：前面空幾格、有幾天、換年", () => {
  const c = monthCells(2026, 12);
  assert.equal(c.indexOf("2026-12-01"), 2); // 2026/12/1 是星期二
  assert.equal(c[c.length - 1], "2026-12-31");
  assert.equal(daysIn(2028, 2), 29);
  assert.deepEqual(addMonths(2026, 12, 1), [2027, 1]);
  assert.deepEqual(addMonths(2026, 1, -1), [2025, 12]);
  assert.equal(dateLabel("2026-12-25"), "2026/12/25（五）");
});
test("今天是台灣的今天（半夜不會差一天）", () => {
  assert.equal(today(Date.parse("2026-12-24T16:30:00Z")), "2026-12-25");
  assert.equal(today(Date.parse("2026-12-24T15:30:00Z")), "2026-12-24");
});
test("圖片：拿剛好夠大的那一張，外面的圖不動", () => {
  assert.equal(widthFor(160, 3), 320);
  assert.equal(widthFor(195, 3), 320); // 430 寬的手機兩欄：差兩成看不出來
  assert.equal(widthFor(390, 3), 960);
  assert.equal(widthFor(44, 2, true), 160);
  assert.equal(widthFor(44, 2), 320);
  assert.equal(widthFor(2000, 2), 1600);
  assert.equal(sized("/api/v2/media/pub?k=cover/a/b.jpg&v=1", 320), "/api/v2/media/pub?k=cover/a/b.jpg&v=1&w=320&r=3");
  assert.equal(sized("https://i.ytimg.com/vi/abc/hqdefault.jpg", 320), "https://i.ytimg.com/vi/abc/hqdefault.jpg");
  assert.equal(ytThumb("https://i.ytimg.com/vi/abcDEF12345/maxresdefault.jpg", 160), "https://i.ytimg.com/vi/abcDEF12345/mqdefault.jpg");
});
test("獎章：每一張本身一樣寬；太高的整個縮小、不變形", () => {
  const b = { url: "", width: 380, height: 720, top: 100, bottom: 620, left: 60, right: 320, plate: 240, ref: 520 };
  const box = badgeBox(b, 48);
  assert.ok(Math.abs((240 * box.img.w) / 380 - 34) < 0.01);
  assert.ok(Math.abs(box.img.w / box.img.h - 380 / 720) < 0.001);
  const tall = badgeBox({ ...b, plate: 60 }, 48);
  assert.ok(tall.h <= 80);
});
test("字體：簡單畫面最大 220%，平板比手機大", () => {
  const phone = fitOf({ tablet: false, simple: false, size: 1, follow: false, system: 1 });
  assert.equal(phone.text, 1);
  assert.ok(fitOf({ tablet: true, simple: false, size: 1, follow: false, system: 1 }).text > 1.3);
  assert.equal(fitOf({ tablet: false, simple: true, size: 9, follow: false, system: 1 }).text, 2.2);
  assert.equal(scaled(16, 1), 16);
});
test("版面：手機一欄、平板兩欄、電腦有側欄", () => {
  assert.equal(layoutOf(390, 844, false, false).side, false);
  assert.equal(layoutOf(820, 1180, false, false).large, true);
  assert.equal(layoutOf(1180, 820, true, false).side, true);
  assert.equal(layoutOf(1440, 900, true, true).side, true);
  assert.equal(columnsFor(358, 150, 12, 8), 2);
});
test("舊版的「至尊模式」帶過來變成簡單畫面，壞掉的內容用預設", () => {
  const old = readPrefs(null, JSON.stringify({ on: true, size: 1.8, followSystem: false }));
  assert.deepEqual([old.simple, old.size, old.follow], [true, 1.8, false]);
  assert.equal(readPrefs(null, null).sound, true);
  assert.equal(readPrefs("{壞掉", null).buzz, true);
});
