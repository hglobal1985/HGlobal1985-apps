import assert from "node:assert/strict";
import { fitLine, lineWidth } from "../src/ui/fit-line.ts";
import { test } from "node:test";
import { columnsFor, fillRows, layoutOf } from "../src/theme/layout-core.ts";
import { DESK_TEXT, fitOf, isBig, scaled } from "../src/theme/fit.ts";
import { fade, mix } from "../src/theme/mix.ts";
import { addMonths, dateLabel, daysIn, monthCells, today } from "../src/ui/date-core.ts";
import { badgeBox } from "../src/ui/badge-box.ts";
import { boxTall, firstBox, fitBox, maxWide, pullCorner, zoomBox } from "../src/ui/crop-core.ts";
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
  // 沒開簡單畫面最多 150%；手機的字和自己調的取大的那個，不相乘；平板只再加一半。
  assert.equal(fitOf({ tablet: false, simple: false, size: 2, follow: false, system: 1 }).text, 1.5);
  assert.equal(fitOf({ tablet: false, simple: true, size: 1.4, follow: true, system: 1.3 }).text, 1.4);
  assert.equal(fitOf({ tablet: true, simple: true, size: 2.2, follow: false, system: 1 }).text, 2.56);
  assert.equal(fitOf({ tablet: false, simple: false, size: Number.NaN, follow: true, system: Number.NaN }).text, 1);
  // 縮小：字變小，按鈕和間距不跟著縮；手機自己有放大時照手機的。
  const small = fitOf({ tablet: false, simple: false, size: 0.7, follow: true, system: 1 });
  assert.deepEqual([small.text, small.ui, small.space], [0.7, 1, 1]);
  assert.equal(fitOf({ tablet: false, simple: false, size: 0.7, follow: true, system: 1.2 }).text, 1.2);
  assert.equal(scaled(16, 1), 16);
  // 電腦：字三成、按鈕和間距少一點；自己再放大只加一半；手機那一份一點都不變。
  const desk = fitOf({ tablet: false, desk: DESK_TEXT / 100, simple: false, size: 1, follow: false, system: 1 });
  assert.deepEqual(desk, { text: 1.3, ui: 1.15, space: 1.12 });
  assert.equal(isBig(desk, false, 1.3), false);
  assert.equal(fitOf({ tablet: false, desk: 1.3, simple: false, size: 1.5, follow: false, system: 1 }).text, 1.63);
  assert.deepEqual(fitOf({ tablet: false, desk: 1, simple: false, size: 1, follow: false, system: 1 }), phone);
});
test("版面：手機一欄、平板兩欄、電腦有側欄", () => {
  assert.equal(layoutOf(390, 844, false, false).side, false);
  assert.equal(layoutOf(820, 1180, false, false).large, true);
  assert.equal(layoutOf(1180, 820, true, false).side, true);
  assert.equal(layoutOf(1440, 900, true, true).side, true);
  assert.equal(columnsFor(358, 150, 12, 8), 2);
});
test("找課的大卡：每一排都填滿，右邊不會空一塊", () => {
  const rows = (n: number, cols: number) => fillRows(Array.from({ length: n }, (_, i) => i), cols).map((r) => r.length);
  assert.deepEqual([rows(0, 3), rows(1, 3), rows(2, 3), rows(4, 3), rows(5, 3), rows(3, 2)], [[], [1], [2], [2, 2], [3, 2], [2, 1]]);
  assert.deepEqual(rows(13, 5), [5, 4, 4]);
  assert.deepEqual(fillRows([1, 2, 3, 4, 5, 6, 7], 5).flat(), [1, 2, 3, 4, 5, 6, 7], "順序不變、一張不少");
});
test("兩個顏色調在一起：頭尾不變、中間照比例、看不懂的顏色照原本的", () => {
  assert.equal(mix("#ffffff", "#000000", 0), "rgb(255,255,255)");
  assert.equal(mix("#fff", "#000", 1), "rgb(0,0,0)");
  assert.equal(mix("#102030", "#304050", 0.5), "rgb(32,48,64)");
  assert.equal(mix("transparent", "#000000", 0.5), "transparent");
  assert.equal(mix("#ffffff", "var(--x)", 0.5), "#ffffff");
  assert.equal(fade("#0a141e", 0.4), "rgba(10,20,30,0.4)");
  assert.equal(fade("currentColor", 0.4), "currentColor");
});
test("舊版的「至尊模式」帶過來變成簡單畫面，壞掉的內容用預設", () => {
  const old = readPrefs(null, JSON.stringify({ on: true, size: 1.8, followSystem: false }));
  assert.deepEqual([old.simple, old.size, old.follow], [true, 1.8, false]);
  assert.deepEqual([readPrefs(null, JSON.stringify({ on: false, size: 1.8 })).size, readPrefs(null, null).size], [1, 1]);
  assert.equal(readPrefs(null, null).sound, true);
  assert.equal(readPrefs("{壞掉", null).buzz, true);
});

test("固定格子裡的短字：放不下就縮小，不切掉", () => {
  assert.equal(lineWidth("短影音"), 3);
  assert.equal(fitLine("短影音", null, 26, 10), 26);
  assert.equal(fitLine("短影音", 56, 26, 10), 18.5);
  assert.equal(fitLine("首頁", 200, 26, 10), 26);
  assert.equal(fitLine("很長很長很長很長的字", 40, 26, 12), 12);
});
test("剪圖的框：海報從最上面開始、很扁的圖不會超出去、拉角時對面不動", () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0005, `${a} 應該是 ${b}`);
  const poster = { width: 1080, height: 1920, ratio: 16 / 9 };
  assert.deepEqual(firstBox(poster), { x: 0, y: 0, w: 1 });
  const flat = { width: 3000, height: 1000, ratio: 16 / 9 };
  near(maxWide(flat), 0.5926);
  near(boxTall(flat, maxWide(flat)), 1);
  near(firstBox(flat).x, (1 - 0.5926) / 2);
  // 移出去會被拉回來。
  assert.deepEqual(fitBox(poster, { x: 0.8, y: 5, w: 0.5 }), { x: 0.5, y: 1 - boxTall(poster, 0.5), w: 0.5 });
  // 縮小時中心不動。
  const small = zoomBox(poster, { x: 0.2, y: 0.4, w: 0.6 }, 0.3);
  near(small.x + 0.15, 0.5);
  near(small.y + boxTall(poster, 0.3) / 2, 0.4 + boxTall(poster, 0.6) / 2);
  // 拉左上角：右下角不動，而且不會拉到圖外面。
  const from = { x: 0.4, y: 0.4, w: 0.5 };
  const pulled = pullCorner(poster, from, false, false, 2);
  near(pulled.x + pulled.w, 0.9);
  near(pulled.y + boxTall(poster, pulled.w), 0.4 + boxTall(poster, 0.5));
  assert.ok(pulled.x >= 0 && pulled.y >= 0);
});
