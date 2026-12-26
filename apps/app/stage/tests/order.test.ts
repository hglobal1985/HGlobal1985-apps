/** 先準備好的先播：只換還沒看到的、手指在動不換、分享連結的第一支不換。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { order } from "../run/order.ts";

(globalThis as { setInterval: unknown }).setInterval = () => 0;

function make(o: { at?: number; good?: number[]; busy?: boolean; opening?: boolean; asked?: boolean; waited?: number } = {}) {
  const good = new Set(o.good ?? []);
  const items = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
  const s = { at: o.at ?? 0, busy: !!o.busy, opening: !!o.opening, again: 0, redo: -1 };
  const any = (x: unknown) => x as never;
  const ord = order({
    fd: any({ items, swap: (i: number, j: number) => ([items[i], items[j]] = [items[j]!, items[i]!]) }),
    dk: any({ at: () => s.at, reset: () => undefined, redo: (i: number) => (s.redo = i), fill: () => undefined }),
    pl: any({
      place: () => undefined,
      sooner: (i: number) => (good.has(i) ? 0 : ([i + 1, i + 2, i + 3].find((j) => j <= s.at + 3 && good.has(j)) ?? 0)),
      traded: (i: number, j: number) => [i, j].map((x) => good.has(x)).forEach((g, n) => (g ? good.add(n ? i : j) : good.delete(n ? i : j))),
    }),
    tr: any({ waited: () => o.waited ?? 100, trade: () => undefined }),
    nt: any({}),
    step: () => undefined,
    touching: () => false,
    reel: (i) => any(items[i] ?? null),
    busy: () => s.busy,
    opening: () => s.opening,
    asked: () => !!o.asked,
    again: () => s.again++,
  });
  return { ord, s, good, seen: () => items.map((x) => x.id).join("") };
}

test("下一支還沒好、再下一支好了：對調，那之後的頁重畫", () => {
  const x = make({ good: [0, 2] });
  x.ord.check();
  assert.equal(x.seen(), "acbde");
  assert.equal(x.s.redo, 1);
});
test("下一支好了、第三支比第二支先好：後面兩支對調", () => {
  const x = make({ good: [0, 1, 3] });
  x.ord.check();
  assert.equal(x.seen(), "abdce");
});
test("手指在動、都還沒好：不換", () => {
  for (const o of [{ good: [0, 2], busy: true }, { good: [0] }]) {
    const x = make(o);
    x.ord.check();
    assert.equal(x.seen(), "abcde");
  }
});
test("播過的不換", () => {
  const x = make({ at: 1, good: [1] });
  x.ord.fine();
  x.s.at = 0;
  x.good.add(2);
  x.good.delete(1);
  x.ord.check();
  assert.equal(x.seen(), "abcde");
});
test("滑過去等太久：先播後面好的那一支，重新進場一次；指定要看的、往回滑的不換", () => {
  const x = make({ at: 1, good: [2], waited: 800 });
  x.ord.check();
  assert.equal(x.seen(), "acbde");
  assert.equal(x.s.again, 1);
  const y = make({ at: 1, good: [2], waited: 800, asked: true });
  y.ord.check();
  assert.equal(y.s.again, 0);
  const z = make({ at: 3, good: [2, 3, 4], waited: 800 });
  z.ord.check();
  z.s.at = 1;
  z.ord.check();
  assert.equal(z.s.again, 0);
});
test("剛打開的第一支等太久：先播好的那一支，重新進場一次", () => {
  const x = make({ good: [1], opening: true, waited: 1600 });
  x.ord.check();
  assert.equal(x.seen(), "bacde");
  assert.equal(x.s.again, 1);
});
test("剛打開還沒等多久：先不換", () => {
  const x = make({ good: [1], opening: true, waited: 1200 });
  x.ord.check();
  assert.equal(x.seen(), "abcde");
});
