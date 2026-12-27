/** 新增清單：網址即時預覽、還沒建立的新系列、Google 雲端的網址。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { googleExport, googleFile, lessonAt, lookAt, newSeries, readNewSeries, slugWhy, typing, type UrlInfo } from "../src/index.ts";

const info = (more: Partial<UrlInfo> = {}): UrlInfo => ({ center: null, series: { slug: "night", auto: "3", used: ["2026", "new-001"] }, plain: "/course/88", fresh: false, asked: "s-night", slugWhy: "", nos: {}, last: 0, ...more });

test("網址打一個字就看得到完整的；用過的、不能用的馬上說", () => {
  assert.deepEqual([lookAt("", info()).main, lookAt("", info()).tone], ["/night/3", "auto"]);
  assert.deepEqual([lookAt("gold", info()).main, lookAt("gold", info()).tone], ["/night/gold", "ok"]);
  assert.match(lookAt("2026", info()).say, /另一張卡/);
  assert.equal(lookAt("new-1", info()).tone, "bad", "補零和沒補零是同一個網址");
  assert.equal(lookAt("黃金", info()).tone, "bad");
  assert.deepEqual([lookAt("gold", info({ center: { name: "示範一中心", path: "/013/5" } })).main, lookAt("gold", info({ center: { name: "示範一中心", path: "/013/5" } })).also], ["/013/5", "/night/gold"]);
  assert.deepEqual([lookAt("gold", info({ series: null })).main, lookAt("gold", info({ series: null })).tone], ["/course/88", "off"]);
  assert.deepEqual([lookAt("", info({ series: null })).main, /確定/.test(lookAt("", info({ fresh: true })).say)], ["/course/88", true]);
  assert.equal(lookAt("gold", info({ slugWhy: "已經有人用了，請換一個" })).tone, "bad");
});
test("號碼還是預估的不給複製；每一筆教材的網址是課程網址加號碼，新的接著往下編", () => {
  const sure = (own: string, more: Partial<UrlInfo>) => lookAt(own, info(more)).sure;
  assert.deepEqual([sure("", {}), sure("", { fresh: true }), sure("gold", { fresh: true }), sure("gold", { fresh: true, center: { name: "示範一中心", path: "/013/5" } })], [true, false, true, false]);
  const i = info({ nos: { a: 3, c: 7 }, last: 9 });
  const at = (id: string) => lessonAt("/night/3", i, id, ["a", "b", "c", "d"]);
  assert.deepEqual([at("a"), at("b"), at("d")], [{ path: "/night/3?3", given: true }, { path: "/night/3?10", given: false }, { path: "/night/3?11", given: false }]);
});
test("新系列的前段一邊打、網址一邊變，不等伺服器", () => {
  const none = info({ series: null, fresh: true });
  const see = (slug: string, own = "") => lookAt(own, typing(none, newSeries("檔案下載", slug)));
  assert.deepEqual([see("").main, see("f").tone, see("handout").main, see("handout", "gold").main], ["/course/88", "bad", "/handout/1", "/handout/gold"]);
  assert.match(see("", "gold").say, /前段/);
  const taken = info({ series: null, asked: newSeries("新", "night"), slugWhy: "已經有人用了，請換一個" });
  assert.equal(lookAt("", typing(taken, newSeries("新", "night"))).tone, "bad", "伺服器說有人用了，要留著");
  assert.equal(typing(info(), "s-night").series?.slug, "night", "現有的系列照伺服器給的");
  assert.equal(lookAt("", typing(taken, newSeries("新", "night2"))).tone, "auto", "改掉以後先當成可以用，伺服器再確認");
});
test("還沒建立的新系列：寫得進去也讀得回來；一般編號不會被當成新的", () => {
  assert.deepEqual(readNewSeries(newSeries("  白金 / 下載 專區 ", "Gold")), { name: "白金 / 下載 專區", slug: "gold" });
  assert.deepEqual(readNewSeries(newSeries("沒有網址")), { name: "沒有網址", slug: "" });
  assert.deepEqual([readNewSeries("s-night"), readNewSeries(""), readNewSeries("new:a/")], [null, null, null]);
  assert.deepEqual([slugWhy(""), slugWhy("gold")], ["", ""]);
  assert.ok(slugWhy("x") && slugWhy("find") && slugWhy("黃金"));
});
test("Google 雲端：認得哪一種；簡報、文件可以變成 PDF 或原本的格式", () => {
  const slides = "https://docs.google.com/presentation/d/demoSlides0001/edit?usp=sharing";
  assert.deepEqual(googleFile(slides), { kind: "presentation", id: "demoSlides0001" });
  assert.equal(googleExport(slides), "https://docs.google.com/presentation/d/demoSlides0001/export/pdf");
  assert.equal(googleExport("https://docs.google.com/document/u/0/d/demoDoc000001/edit", "office"), "https://docs.google.com/document/d/demoDoc000001/export?format=docx");
  assert.equal(googleFile("https://docs.google.com/forms/d/demoForm00001/edit"), null);
  assert.equal(googleExport("https://drive.google.com/file/d/demoFile00001/view"), "https://drive.google.com/uc?export=download&id=demoFile00001");
});
