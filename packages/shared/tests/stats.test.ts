/** 全站統計的算法。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { barsOf, busiest, changeOf, deviceOf, fillDays, fpText, headline, hourText, isFp, type MetricLine, numText, partText, sourceOf } from "../src/stats.ts";

test("裝置特徵認得出是哪一種裝置", () => {
  assert.ok(isFp("820x1180@2:ios:tablet") && isFp("390x844@2.63:android:mobile"));
  assert.ok(!isFp("820x1180:ios:tablet") && !isFp("x") && !isFp(5));
  assert.deepEqual(["390x844@3:ios:mobile", "820x1180@2:ios:tablet", "412x915@2.63:android:mobile", "800x1280@2:android:tablet", "900x1440@2:other:desktop"].map(deviceOf), ["iphone", "ipad", "android", "tablet", "computer"]);
  assert.equal(fpText("820x1180@2:ios:tablet"), "iPad・820×1180");
});
test("從哪裡來：LINE 分享的連結、搜尋、主畫面圖示、自己的網站", () => {
  const of = (x: Partial<Parameters<typeof sourceOf>[0]>) => sourceOf({ referrer: "", url: "https://learn.hglobal1985.com/013", ua: "Mozilla/5.0 Safari", icon: false, ...x });
  assert.equal(of({}), "");
  assert.equal(of({ url: "https://learn.hglobal1985.com/013?5&openExternalBrowser=1" }), "line");
  assert.equal(of({ ua: "Mozilla/5.0 (iPhone) Safari Line/14.1.0" }), "line");
  assert.equal(of({ ua: "… [FBAN/FBIOS;FBAV/450.0]" }), "facebook");
  assert.equal(of({ referrer: "https://www.google.com.tw/" }), "google");
  assert.equal(of({ referrer: "https://tw.search.yahoo.com/" }), "search");
  assert.equal(of({ referrer: "https://id.hglobal1985.com/login" }), "");
  assert.equal(of({ referrer: "https://example.org/a" }), "web");
  assert.equal(of({ icon: true }), "icon");
});
test("長條：30 天以內一天一根，90 天一週一根；人數用平均每天", () => {
  const days = fillDays(new Map([["2026-12-25", 7], ["2026-12-24", 7]]), "2026-12-25", 90);
  assert.equal(days.length, 90);
  assert.equal(barsOf(days.slice(-30)).length, 30);
  const weeks = barsOf(days);
  assert.equal(weeks.length, 13);
  assert.deepEqual(weeks.at(-1), { from: "2026-12-19", to: "2026-12-25", n: 14 });
  assert.equal(barsOf(days, true).at(-1)!.n, 2);
});
test("比較的說法", () => {
  assert.equal(changeOf(5, null), null);
  assert.deepEqual(changeOf(12, 5), { up: true, text: "多 7" });
  assert.deepEqual(changeOf(1.2, 3.5), { up: false, text: "少 2.3" });
  assert.deepEqual(changeOf(5, 5), { up: null, text: "一樣多" });
  const page = (days: 1 | 7, was: number | null) => ({ days, members: 40, guests: 13, lines: [{ key: "people", n: 53, was, all: null, days: [] } as MetricLine] });
  assert.deepEqual(headline(page(7, 41)), { lead: "最近 7 天來了", n: 53, tail: "比前 7 天多 12 人" });
  assert.deepEqual(headline(page(1, 99)), { lead: "今天到現在來了", n: 53, tail: "昨天一整天 99 人" });
  assert.equal(headline(page(7, null)).tail, "");
  assert.equal(numText(1234.4), "1,234");
  assert.equal(numText(12.34), "12.3");
  assert.equal(partText(1, 300), "不到 1%");
});
test("最多人的那三個小時", () => {
  assert.equal(busiest(Array(24).fill(0)), null);
  const h = Array<number>(24).fill(1);
  h[20] = 9;
  h[21] = 9;
  h[22] = 8;
  assert.equal(busiest(h)!.text, "晚上 8 點到 11 點");
  assert.equal(hourText(0), "凌晨 12 點");
  assert.equal(hourText(12), "中午 12 點");
  const late = Array<number>(24).fill(0);
  late[23] = 5;
  late[0] = 5;
  late[1] = 5;
  assert.equal(busiest(late)!.text, "晚上 11 點到凌晨 2 點");
});
