/** 聽課清單怎麼排：現在就聽、排後面、太長、上一筆下一筆、換成新的資料。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Tile } from "../src/walk/tile.ts";
import { freshHeard, type Heard, hearLater, hearNow, lastHeard, MOST_HEARD, nextHeard, ownHeard } from "../src/watch/listen.ts";

const x = (id: string, title = id): Heard => ({ tile: { kind: "lesson", id, title, path: "", sub: "", pic: null, tint: "", on: null, seconds: 60, gate: null } satisfies Tile, course: "c", dark: true, pct: 0 });
const list = (s: string) => [...s].map((id) => x(id));
const ids = (l: readonly Heard[]) => l.map((h) => h.tile.id).join("");

test("現在就聽這一批：排最前面，還沒聽到的接在後面，聽過的收掉，同一筆只留一次", () => {
  assert.equal(ids(hearNow(list("abcd"), "b", list("xy"))), "xycd");
  assert.equal(ids(hearNow(list("abcd"), "b", list("dx"))), "dxc");
  assert.equal(ids(hearNow([], null, list("ab"))), "ab");
  assert.equal(ids(hearNow(list("ab"), "b", list("z"))), "z", "已經聽到最後一筆");
});
test("排到後面：已經在清單裡的不動位置", () => {
  assert.equal(ids(hearLater(list("abc"), "a", list("bz"))), "abcz");
});
test("太長：先丟聽過的，再丟最後面的；現在這一筆一定留著", () => {
  const many = Array.from({ length: MOST_HEARD }, (_, i) => x(`n${i}`));
  const more = hearLater(many, "n3", [x("p"), x("q")]);
  assert.deepEqual([more.length, more[0]!.tile.id, more.at(-1)!.tile.id], [MOST_HEARD, "n2", "q"]);
  const first = hearLater(many, "n0", [x("p")]);
  assert.deepEqual([first.length, first[0]!.tile.id, first.at(-1)!.tile.id], [MOST_HEARD, "n0", `n${MOST_HEARD - 1}`], "沒有聽過的可以丟");
});
test("上一筆、下一筆；現在這一筆已經拿掉，下一筆就是第一筆", () => {
  const l = list("abc");
  assert.deepEqual([nextHeard(l, "a")?.tile.id, nextHeard(l, "c"), lastHeard(l, "b")?.tile.id, lastHeard(l, "a"), nextHeard(l, "zz")?.tile.id], ["b", null, "a", null, "a"]);
});
test("換成新的資料：順序照手機裡排的，現在不能聽的拿掉", () => {
  const items = [x("a", "新名字"), x("c")];
  assert.deepEqual(freshHeard(list("cab"), { items, sure: true }).map((h) => h.tile.title), ["c", "新名字"]);
  assert.deepEqual(freshHeard(list("cab"), { items, sure: false }).map((h) => h.tile.title), ["c", "新名字", "b"], "會員中心沒回答：不可以拿掉");
});
test("換了人用這支手機：上一個人的清單不留；還沒登入時加的，登入以後照樣在", () => {
  const mine = { items: list("ab"), at: "a", who: "m1" };
  assert.equal(ownHeard(mine, "m1"), mine);
  assert.deepEqual(ownHeard(mine, "m2"), { items: [], at: null, who: "m2" });
  assert.deepEqual(ownHeard(mine, ""), { items: [], at: null, who: "" }, "登出");
  assert.deepEqual(ownHeard({ ...mine, who: "" }, "m2"), { ...mine, who: "m2" });
});
