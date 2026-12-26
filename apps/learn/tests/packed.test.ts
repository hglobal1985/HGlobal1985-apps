/** 只有打包、放上正式站以後才看得到的毛病（2026-12-27 上線那天抓到的）：本機照原始碼跑，一切正常。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { transform } from "esbuild";

test("在雲端瀏覽器裡面跑的函式，打包以後不會用到外面的東西", async () => {
  const text = readFileSync(new URL("../src/domains/media/shots.ts", import.meta.url), "utf8");
  const { code } = await transform(text.slice(text.indexOf("export async function firstReady")), { loader: "ts", keepNames: true });
  // 部署工具打包時會替有名字的函式多加一個小工具（__name）；它只在伺服器裡有，瀏覽器裡沒有
  const made = new Function(`${code.replace(/^export /gm, "")}; return [firstReady, inPage].map(String);`)() as string[];
  assert.equal(made.length, 2);
  for (const x of made) assert.doesNotMatch(x, /__name/);
});
test("排程、佇列、內部連線也帶著包在程式裡的檔（排程會自己打開網站試一次）", () => {
  const text = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  for (const way of ["app.fetch(req, full(env)", "app.scheduled(full(env)", "app.queue(batch, full(env)", "app.fetch(req, full(this.env)"]) assert.ok(text.includes(way), way);
});
