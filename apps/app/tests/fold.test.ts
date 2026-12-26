/** 小程式檔併包：一個模組都不能少，清單要跟著換，包換了檔名就要換。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fold } from "../scripts/fold.mjs";

const W = "_expo/static/js/web/";
const h = (x: string) => x.repeat(32).slice(0, 32);
const done = '\n(function(){var s=typeof document;var k="__expo_chunk_completion__";})();';
const list = (...names: string[]) => `[${names.map((n) => `"/${W}${n}"`).join(",")}]`;
const [a, b, big, far] = [`__shared-1-${h("a")}.js`, `__shared-2-${h("b")}.js`, `__shared-3-${h("c")}.js`, `__shared-4-${h("d")}.js`];
const [home, find, entry] = [`home-${h("1")}.js`, `find-${h("2")}.js`, `index-${h("3")}.js`];
/** 壓不小的一大段，讓它超過一包的上限。 */
const noise = Array.from({ length: 24000 }, (_, i) => ((i * 7919 * 7919) % 99991).toString(36)).join("");
const world = (ab = "__d(1,11,[]);") =>
  new Map([
    [W + a, `${ab}${done}`],
    [W + b, `__d(2,12,[]);${done}`],
    [W + big, `__d("${noise}",13,[]);${done}`],
    [W + far, `__d(4,14,[]);${done}`],
    [W + home, `__d(5,15,{paths:{"9":${list(far)}}});${done}`],
    [W + find, `__d(6,16,[]);${done}`],
    [W + entry, `__d(0,1,{paths:{"15":${list(a, b, big, home)},"16":${list(a, b, big, find)}}});`],
  ]);
const text = (r: ReturnType<typeof fold>) => [...r.files.values()].join("\n");

test("常一起用的小檔併成一包，模組一個都不少，清單換成那一包", () => {
  const r = fold(world(), W + entry);
  assert.deepEqual(r.groups, [[W + a, W + b]]);
  for (const id of [1, 11, 12, 13, 14, 15, 16]) assert.match(text(r), new RegExp(`[(,"]${id},[[{]`), `少了第 ${id} 個模組`);
  const pack = [...r.files.keys()].find((n) => n.includes("__shared-0-"))!;
  assert.equal(r.files.get(pack)!.split("__expo_chunk_completion__").length, 2, "載完那一句只留一句");
  assert.ok(r.files.get(W + entry)!.includes(`"15":["/${pack}","/${W}${big}","/${W}${home}"]`));
  assert.ok(!r.files.has(W + a) && !text(r).includes(a));
});
test("只有一頁裡面才用到的、太大的，不併", () => {
  const r = fold(world(), W + entry);
  assert.ok(r.files.has(W + big) && r.files.has(W + far));
});
test("寫著那一包名字的檔要跟著換檔名，沒用到的不用", () => {
  const r = fold(world(), W + entry);
  assert.match(r.reach(W + entry), /__shared-0-/);
  assert.equal(r.reach(W + home), "");
});
