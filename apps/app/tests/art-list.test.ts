/** 封面和海報的增減、順序。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { addPoster, type Art, dropPosters, leadPoster, postersIn, setPosters, shiftPosters } from "@/features/studio/art-list.ts";
import { LIMITS } from "@shared/studio.ts";

const art = (list: string, more: Partial<Art> = {}): Art => {
  const [edm = null, ...posters] = list.split(" ").filter(Boolean);
  return { edm, posters, cover: "wide", rect: { x: 0, y: 0.2, w: 1 }, viewY: 0.2, ...more };
};
const s = (a: Art) => postersIn(a).join(" ");

test("加一張接在最後面；重複的、超過上限的不放；第一張就是直式封面", () => {
  assert.equal(s(addPoster(art("a b"), "c")), "a b c");
  const same = art("a b");
  assert.equal(addPoster(same, "b"), same);
  const full = art(Array.from({ length: LIMITS.posters }, (_, i) => `p${i}`).join(" "));
  assert.equal(addPoster(full, "x"), full);
  assert.deepEqual([addPoster(art(""), "a").edm, addPoster(art(""), "a").posters], ["a", []]);
});
test("換了第一張，從原本那張框出來的位置就清掉；沒換的留著", () => {
  assert.deepEqual([leadPoster(art("a b c"), "c").rect, s(leadPoster(art("a b c"), "c"))], [null, "c a b"]);
  assert.equal(s(leadPoster(art("a"), "z", true)), "z", "區塊只有一張");
  assert.ok(setPosters(art("a b c"), ["a", "c", "b"]).rect);
  assert.deepEqual([s(dropPosters(art("a b c"), new Set(["a", "c"]))), dropPosters(art("a"), new Set(["a"])).edm], ["b", null]);
  assert.equal(dropPosters(art("a b"), new Set(["b"])).cover, "wide", "橫式封面是另外一張圖，不跟著拿掉");
});
test("選的幾張一起往前、往後；到頭的不動，也不會互相換來換去", () => {
  const on = (x: string) => new Set(x.split(" "));
  assert.equal(s(shiftPosters(art("a b c d"), on("c d"), -1)), "a c d b");
  assert.equal(s(shiftPosters(art("a b c d"), on("a b"), 1)), "c a b d");
  assert.equal(s(shiftPosters(art("a b c d"), on("a c"), -1)), "a c b d");
  assert.equal(s(shiftPosters(art("a b c d"), on("d"), 1)), "a b c d");
});
