/** 打包後再瘦一圈（scripts/slim.mjs、scripts/one-copy.cjs）：短了，但意思要一模一樣。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { all as pack, one } from "../scripts/web-lite/interop.js";
import { HELPERS, slim } from "../scripts/slim.mjs";
import { tidyNames } from "../scripts/build.mjs";

const run = (js: string) => new Function("__d", `${HELPERS}${js}`) as (d: (f: (...a: unknown[]) => void) => void) => void;
const load = (js: string): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  run(js)((f) => f(globalThis, null, null, null, null, out, []));
  return out;
};
const ONE = `__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),Object.defineProperty(e,"now",{enumerable:!0,get:function(){return n}}),Object.defineProperty(e,"deep",{enumerable:!0,get:function(){return u.default}}),e.up=()=>{n++};let n=1;const u={default:"字"}},1,[]);`;

test("匯出的名字換成短寫法：名單一樣、值會跟著變、照樣標記成新式模組", () => {
  const small = slim(ONE);
  assert.ok(small.length < ONE.length * 0.7 && !small.includes("defineProperty"), small);
  const [a, b] = [load(ONE), load(small)];
  assert.deepEqual([Object.keys(a).sort(), a.now, a.deep, a.__esModule], [Object.keys(b).sort(), b.now, b.deep, b.__esModule]);
  (b.up as () => void)();
  assert.equal(b.now, 2, "拿到的是現在的值，不是當時的值");
  assert.equal(Object.keys(b).includes("__esModule"), false);
});
test("自己剛好有同名變數的模組不動；一個檔裡的其他模組照換", () => {
  const taken = ONE.replace("let n=1", "let n=1,$g=2");
  const [first, second] = slim(`${taken}\n${ONE}`).split("\n");
  assert.equal(first, taken);
  assert.equal(second, slim(ONE));
});
test("共用的轉接函式：新式原樣給、舊式包一層、同一個只包一次", () => {
  const all = pack as (x: unknown) => Record<string, unknown>;
  const modern = { __esModule: true, default: 1 };
  const old = { a: 1, get b() { return this.a + 1; } };
  assert.ok(one(modern) === modern && all(modern) === (modern as unknown));
  assert.deepEqual([one(old).default === old, all(old).default === old, all(old).a, all(old).b], [true, true, 1, 2]);
  assert.ok(all(old) === all(old));
  assert.deepEqual(all(5), { default: 5 });
});
test("檔名：瘦身的做法改了，程式檔的名字跟著變，圖片不變", () => {
  const files = ["_expo/static/js/web/a-0123456789abcdef0123456789abcdef.js", "_expo/static/css/a-0123456789abcdef0123456789abcdef.css"];
  const [x, y] = [tidyNames(files, "", "甲"), tidyNames(files, "", "乙")];
  assert.notEqual(x(files[0]!), y(files[0]!));
  assert.equal(x(files[1]!), y(files[1]!));
  assert.match(tidyNames(files, "")(files[0]!), /a-0123456789\.js$/);
});
