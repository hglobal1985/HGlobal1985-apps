/** 新增清單：網址即時預覽、還沒建立的新系列、Google 雲端的網址。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { googleExport, googleFile, lookAt, newSeries, readNewSeries, slugWhy, type UrlInfo } from "../src/index.ts";

const info = (more: Partial<UrlInfo> = {}): UrlInfo => ({ center: null, series: { slug: "night", auto: "3", used: ["2026", "new-001"] }, plain: null, slugWhy: "", ...more });

test("網址打一個字就看得到完整的；用過的、不能用的馬上說", () => {
  assert.deepEqual([lookAt("", info()).main, lookAt("", info()).tone], ["/night/3", "auto"]);
  assert.deepEqual([lookAt("gold", info()).main, lookAt("gold", info()).tone], ["/night/gold", "ok"]);
  assert.match(lookAt("2026", info()).say, /另一張卡/);
  assert.equal(lookAt("new-1", info()).tone, "bad", "補零和沒補零是同一個網址");
  assert.equal(lookAt("黃金", info()).tone, "bad");
  assert.deepEqual([lookAt("gold", info({ center: { name: "示範一中心", path: "/013/5" } })).main, lookAt("gold", info({ center: { name: "示範一中心", path: "/013/5" } })).also], ["/013/5", "/night/gold"]);
  assert.deepEqual([lookAt("gold", info({ series: null, plain: "/course/88" })).main, lookAt("gold", info({ series: null })).tone], ["/course/88", "off"]);
  assert.equal(lookAt("", info({ series: null })).main, null);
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
