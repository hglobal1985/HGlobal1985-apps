/** 打包出來的程式檔，離線程式一定要認得，不然沒網路時整個 App 打不開（以前檔名縮短過一次，沒有一起改）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { tidyNames } from "../scripts/build.mjs";
import { HASHED, markKept } from "../sw/names.ts";

test("每一種打包出來的檔名都認得", () => {
  const h = (c: string) => c.repeat(32);
  const files = ["_expo/static/js/web/entry-" + h("a") + ".js", "_expo/static/js/web/__shared-3-" + h("b") + ".js", "_expo/static/js/web/[...path]-" + h("c") + ".js", "_expo/static/css/kit-" + h("d") + ".css"];
  const tidy = tidyNames(files, files[0]!);
  for (const f of files) assert.match(`/${tidy(f)}`, HASHED);
  for (const f of ["/_hg/stage-0123456789abcdef.js", "/assets/node_modules/x/icons.0123456789abcdef0123456789abcdef.ttf"]) assert.match(f, HASHED);
  for (const f of ["/", "/course/12", "/sw.js", "/manifest.webmanifest", "/api/v3/home", "/icon-192.png"]) assert.doesNotMatch(f, HASHED);
});
test("存起來的整頁做得上記號，而且只做一次", () => {
  assert.equal(markKept('<!doctype html><html lang="zh-Hant"><head></head></html>'), '<!doctype html><html data-kept lang="zh-Hant"><head></head></html>');
});
