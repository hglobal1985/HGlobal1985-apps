/** 左右滑換分類也先準備好：借哪一格、什麼時候還。播放器用假的。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import { lanes, type Next } from "../run/lanes.ts";
import type { Pool } from "../run/player/pool.ts";

const reel = (id: string) => ({ id, target: id, source: { type: "yt", id }, start: 30, end: 60, quick: { start: 0, end: 30 } }) as unknown as Reel;
function setup() {
  const s = { at: 0, list: ["a0", "a1", "a2", "a3"].map(reel), fore: null as Next, back: null as Next, held: [] as string[], log: [] as string[], see: (_: number) => null as Reel | null, slot: (_: number) => 0, next: 0 };
  const fake = { show: (r: Reel | null, i: number) => (s.log.push(`放 ${i} ${r?.id ?? "-"}`), null), ahead: () => s.log.push("準備"), roll: (d: number) => s.log.push(`動 ${d}`), sooner: () => s.next, traded: () => undefined, each: (f: (p: { reel: Reel }) => void) => s.held.forEach((id) => f({ reel: reel(id) })) } as unknown as Pool;
  const pl = lanes((slot, see) => (Object.assign(s, { slot, see }), fake), { at: () => s.at, slot: (i) => i, reel: (i) => s.list[i] ?? null, beside: (d) => (d > 0 ? s.fore : s.back) });
  const ids = (from: number) => [-1, 0, 1, 2].map((d) => s.see(from + d)?.id ?? "-").join();
  return { s, pl, ids };
}
test("平常上下滑：播放器看到的和清單一模一樣", () => {
  const { s, pl, ids } = setup();
  s.fore = { reel: reel("b0"), seen: false };
  pl.show(s.list[0]!, 0, true);
  assert.equal(ids(0), "-,a0,a1,a2");
  assert.equal(s.slot(2), 2);
});
test("換到隔壁那一類＝播放器往下一頁；兩邊的分類各借一格，上下滑以後還回去", () => {
  const { s, pl, ids } = setup();
  s.at = 3;
  pl.show(s.list[3]!, 3, true);
  pl.leave(1, s.list[3]!);
  const left = s.list[3]!;
  s.list = ["b0", "b1", "b2"].map(reel);
  s.fore = { reel: reel("c0"), seen: false };
  s.back = { reel: left, seen: true };
  s.held = ["a3"];
  pl.hop(0, false);
  s.at = 0;
  pl.show(s.list[0]!, 0, true);
  assert.deepEqual(s.log, ["放 3 a3", "放 4 b0"]);
  assert.equal(ids(4), "a3,b0,b1,c0");
  assert.equal(s.slot(4), 0, "位置還是照真的頁碼");
  // 借出去的那一格不可以拿來對調。
  s.next = 6;
  assert.equal(pl.sooner(0), 0);
  s.next = 5;
  assert.equal(pl.sooner(0), 1);
  s.at = 1;
  pl.show(s.list[1]!, 1, true);
  assert.equal(ids(5), "b0,b1,b2,-");
  s.at = 0;
  pl.show(s.list[0]!, 0, true);
  assert.equal(ids(4), "-,b0,b1,b2", "滑回第一支，不再借");
});
test("還沒抓到清單、先空著的那一頁不算一步", () => {
  const { s, pl, ids } = setup();
  pl.show(s.list[0]!, 0, true);
  pl.leave(-1, s.list[0]!);
  s.list = [];
  pl.hop(0, false);
  pl.show(null, 0, true);
  s.list = ["b0", "b1"].map(reel);
  s.held = ["a0"];
  pl.hop(0, false);
  pl.show(s.list[0]!, 0, true);
  assert.deepEqual(s.log, ["放 0 a0", "放 1 -", "放 1 b0"]);
  assert.equal(ids(1), "a0,b0,b1,-");
});
test("手指正往旁邊拉：先載那一類的第一支（從開頭），放回來就還；看過又收掉的、壞掉的不借", () => {
  const { s, pl, ids } = setup();
  pl.show(s.list[0]!, 0, true);
  s.log.length = 0;
  const b = reel("b0");
  pl.aim({ reel: b, seen: false });
  pl.aim({ reel: b, seen: false });
  assert.deepEqual(s.log, ["準備", "動 2"]);
  assert.equal(b.start, 0);
  assert.equal(ids(0), "-,a0,a1,b0");
  pl.aim(null);
  assert.equal(ids(0), "-,a0,a1,a2");
  pl.aim({ reel: reel("c0"), seen: true });
  assert.equal(ids(0), "-,a0,a1,a2");
  pl.bad("b0");
  pl.aim({ reel: b, seen: false });
  assert.equal(ids(0), "-,a0,a1,a2");
});
test("同一支還在播、整批換新：播放器的頁碼不變", () => {
  const { s, pl } = setup();
  s.at = 2;
  pl.show(s.list[2]!, 2, true);
  pl.hop(0, true);
  s.at = 0;
  pl.show(s.list[2]!, 0, true);
  assert.deepEqual(s.log, ["放 2 a2", "放 2 a2"]);
});
