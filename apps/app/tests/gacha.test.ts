/** 扭蛋：抽題不重複、問過的拿掉、蛋上的字、清單分組、蛋不會跑出去也停得下來。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AskBag, AskBoard } from "@shared/asks.ts";
import { Balls } from "../src/features/ask/gacha/balls.ts";
import { createShake } from "../src/features/ask/gacha/motion-core.ts";
import { LOOP, tuneAt } from "../src/features/ask/gacha/tune.ts";
import { ballsOf, drawOne, labelOf, leftOf, sections } from "../src/features/ask/gacha/core.ts";

const bag: AskBag = {
  groups: [{ id: "a", title: "從一個決定開始", sub: "成功之夜" }, { id: "b", title: "名單怎麼排", sub: "新人課" }],
  list: [{ q: "怎麼開口約朋友？", g: 0 }, { q: "被拒絕怎麼辦？", g: 0 }, { q: "名單要寫幾個？", g: 1 }],
};
const rolls = (seed: number) => () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;

test("抽題：抽過的先不出現，全部抽過才重來，不會連續兩次一樣；只剩一題也抽得到", () => {
  const roll = rolls(5);
  const seen = new Set<string>();
  let last = "";
  for (let i = 0; i < 3; i++) {
    const x = drawOne(bag.list, seen, last, roll())!;
    assert.ok(!seen.has(x.q));
    seen.add((last = x.q));
  }
  for (let i = 0; i < 40; i++) {
    const x = drawOne(bag.list, seen, last, roll())!;
    assert.notEqual(x.q, last);
    last = x.q;
  }
  assert.equal(drawOne([bag.list[0]!], new Set([bag.list[0]!.q]), bag.list[0]!.q, 0.99)!.q, bag.list[0]!.q);
  assert.equal(drawOne([], seen, "", 0.5), null);
});

test("剩下幾題：問過的、剛送出去的拿掉；沒回答成功的還在；關掉的、還沒有內容的沒有", () => {
  const board = { off: false, reads: 2, bag, items: [{ mine: true, state: "done", question: "被拒絕怎麼辦" }, { mine: true, state: "failed", question: "名單要寫幾個？" }] } as unknown as AskBoard;
  assert.deepEqual(leftOf(board, null).list.map((x) => x.q), ["怎麼開口約朋友？", "名單要寫幾個？"]);
  assert.equal(leftOf(board, { question: "怎麼開口約朋友？" }).list.length, 1);
  assert.equal(leftOf({ ...board, off: true }, null).list.length, 0);
  assert.equal(leftOf({ ...board, bag: undefined }, null).list.length, 0);
});

test("蛋上的字最多兩行；每一堂都有蛋；清單照課名、題目找得到", () => {
  assert.deepEqual(labelOf("從一個決定開始"), ["從一個決", "定開始"]);
  assert.deepEqual(labelOf("【成功之夜】第 12 場：帶人的藝術"), ["成功之夜", "第12場"]);
  assert.deepEqual([labelOf("帶線"), labelOf("！？"), labelOf("Success Night")], [["帶線"], [], ["Success", "Night"]]);
  assert.deepEqual(ballsOf(bag, 14), [0, 1, 0]);
  assert.deepEqual(sections(bag, null, "").map((x) => x.items.length), [2, 1]);
  assert.deepEqual(sections(bag, 1, "").map((x) => x.g), [1]);
  assert.deepEqual(sections(bag, null, "新人").map((x) => x.g), [1], "用課名找，整堂都列");
  assert.deepEqual(sections(bag, null, "拒 絕").flatMap((x) => x.items.map((y) => y.q)), ["被拒絕怎麼辦？"]);
  assert.deepEqual(sections(bag, null, "沒有的字"), []);
});

test("蛋：再怎麼搖都不會跑出去、不會疊在一起，幾秒內停下來；歪著會滾到那一邊", () => {
  const b = new Balls();
  const roll = rolls(9);
  let hits = 0;
  b.onHit = () => hits++;
  b.box = { w: 390, top: 0, floor: 480 };
  b.fill(14, 42, roll);
  const run = (sec: number) => {
    for (let i = 0; i < sec * 60; i++) b.move(1 / 60);
  };
  run(3);
  const inside = () => b.list.every((x) => x.x >= x.r - 1 && x.x <= 390 - x.r + 1 && x.y <= 480 - x.r + 1 && x.y > -20 && Number.isFinite(x.a));
  assert.ok(inside());
  for (let i = 0; i < 30; i++) b.kick(1.4, roll), run(0.08), assert.ok(inside(), `第 ${i} 下`);
  assert.ok(hits > 50);
  run(8);
  assert.ok(b.still, "停不下來會一直耗電");
  for (const x of b.list) for (const y of b.list) if (x !== y) assert.ok(Math.hypot(x.x - y.x, x.y - y.y) > 42 * 2 * 0.86, "疊在一起了");
  b.lean(1, 0.2);
  run(3);
  assert.ok(b.list.reduce((n, x) => n + x.x, 0) / 14 > 230);
});

test("搖一搖：來回甩三下才抽，剛抽過的不會馬上又抽；走路、放到桌上不會", () => {
  const wave = (size: number, sec: number, from: number, feel: ReturnType<typeof createShake>) => {
    let n = 0;
    for (let t = 0; t < sec * 1000; t += 16) n += Number(feel(from + t, Math.sin(t / 55) * size, 2, 1).shake);
    return n;
  };
  assert.equal(wave(22, 1, 10_000, createShake()), 1);
  assert.equal(wave(6, 20, 10_000, createShake()), 0, "拿著走路");
  const desk = createShake();
  assert.equal([30, 24, 18, 0, 0].filter((z, i) => desk(10_000 + i * 16, 0, 0, z).shake).length, 0, "放到桌上只有一下");
  assert.ok(createShake()(1, 8, 0, 0).nudge!.power > 0.2, "晃一下，蛋會動");
});

test("扭蛋的音樂：每一小節八格都寫滿，重拍的主旋律都在和弦裡", () => {
  assert.equal(LOOP % 8, 0);
  for (let bar = 0; bar < LOOP / 8; bar++) {
    const all = Array.from({ length: 8 }, (_, i) => tuneAt(bar * 8 + i));
    const chord = new Set(all.flat().filter((x) => x.by === "pluck").map((x) => x.m % 12));
    assert.equal(chord.size, 3);
    for (const x of all[0]!) if (x.by === "lead") assert.ok(chord.has(x.m % 12), `第 ${bar + 1} 小節`);
  }
});
