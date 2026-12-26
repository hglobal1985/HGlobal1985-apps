/** 把檔案交給手機（分享選單）：手機只准手指剛按下去的那一刻跳，準備太久被擋時要請他再按一次，不可以改成直接開下載。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

// 詢問的那一份（confirm.tsx）裡面沒有畫面，只是副檔名叫 .tsx，node 不肯直接讀。
registerHooks({ load: (url, context, next) => (url.endsWith("/ui/confirm.tsx") ? { format: "module", shortCircuit: true, source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), "utf8")) } : next(url, context)) });

const opened: string[] = [];
let answers: (string | null)[] = [];
let shared = 0;
const nav = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1",
  standalone: true,
  canShare: () => true,
  share: async () => {
    shared++;
    const no = answers.shift();
    if (no) throw Object.assign(new Error(no), { name: no });
  },
};
Object.defineProperty(globalThis, "navigator", { configurable: true, value: nav });
Object.assign(globalThis, { window: globalThis, location: { origin: "https://learn.test" }, matchMedia: () => ({ matches: true }), document: { createElement: () => ({ click: () => opened.push("下載") }) } });
const { handOver } = await import("@kit/ui/save-file.web.ts");
const { asks } = await import("@kit/ui/confirm.tsx");
const { flashNow } = await import("@kit/ui/flash.ts");
const file = new File(["甲,乙"], "名單.csv", { type: "text/csv" });
const soon = () => new Promise((ok) => setTimeout(ok, 5));

beforeEach(() => {
  opened.length = shared = 0;
  flashNow.set(null);
});
test("iPhone：準備太久被擋，請他再按一次就交得出去", async () => {
  answers = ["NotAllowedError", null];
  const done = handOver(file);
  await soon();
  assert.equal(asks.get()[0]?.title, "檔案準備好了");
  asks.get()[0]!.done("go");
  assert.equal(await done, true);
  assert.deepEqual([shared, opened], [2, []]);
});
test("iPhone：自己按取消不算失敗，也不再問", async () => {
  answers = ["AbortError"];
  assert.equal(await handOver(file), false);
  assert.deepEqual([shared, opened, asks.get().length, flashNow.get()], [1, [], 0, null]);
});
test("iPhone 主畫面的 App：真的交不出去也不可以直接開下載（會回不來），要說清楚", async () => {
  answers = ["NotSupportedError"];
  assert.equal(await handOver(file), false);
  assert.deepEqual(opened, []);
  assert.match(flashNow.get()?.title ?? "", /Safari/);
});
