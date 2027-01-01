/** 扭蛋：抽題不重複、問過的拿掉、顏色隨機、清單照字找、蛋不會跑出去也停得下來。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { askRules } from "@shared/ask-rules.ts";
import type { AskBag, AskBoard } from "@shared/asks.ts";
import { Balls } from "../src/features/ask/gacha/balls.ts";
import { createShake, pullOf } from "../src/features/ask/gacha/motion-core.ts";
import { LOOP, tuneAt } from "../src/features/ask/gacha/tune.ts";
import { ballsOf, comboTip, drawOne, eggSize, findIn, leftOf } from "../src/features/ask/gacha/core.ts";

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

test("蛋的顏色全部隨機、不管幾題都是後台設的那麼多顆、沒有題目才是空的；清單不分課程，照題目的字找", () => {
  const balls = ballsOf(400, 10, rolls(3), 25);
  assert.equal(balls.length, 25);
  assert.ok(balls.every((x) => Number.isInteger(x) && x >= 0 && x < 10) && new Set(balls).size > 4);
  assert.equal(ballsOf(3, 10, Math.random, 12).length, 12);
  assert.equal(ballsOf(0, 10, Math.random, 25).length, 0);
  assert.equal(findIn(bag.list, "").length, 3);
  assert.deepEqual(findIn(bag.list, "拒 絕").map((x) => x.q), ["被拒絕怎麼辦？"]);
  assert.deepEqual(findIn(bag.list, "新人課"), [], "課名不拿來分，也不拿來找");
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

test("搖一搖：要用力、連續搖到後台設的秒數才抽，剛抽過的不會馬上又抽；走路、不小心晃一下、放到桌上不會", () => {
  const wave = (size: number, sec: number, from: number, feel: ReturnType<typeof createShake>) => {
    let n = 0;
    for (let t = 0; t < sec * 1000; t += 16) n += Number(feel(from + t, Math.sin(t / 55) * size, 2, 1).shake);
    return n;
  };
  const rule = { hard: 3, sec: 1.5 };
  assert.equal(wave(24, 2, 10_000, createShake(rule)), 1);
  assert.equal(wave(24, 1, 10_000, createShake(rule)), 0, "搖不夠久");
  assert.equal(wave(16, 10, 10_000, createShake(rule)), 0, "不夠用力");
  assert.equal(wave(16, 2, 10_000, createShake({ hard: 1, sec: 0.5 })) > 0, true, "後台調輕、調短就抽得到");
  // 搖一下、停一下、再搖一下：不會累積。
  const stop = createShake(rule);
  assert.equal([0, 1, 2, 3].reduce((n, i) => n + wave(24, 0.8, 10_000 + i * 2000, stop), 0), 0, "中間停下來要重新算");
  assert.equal(wave(6, 20, 10_000, createShake(rule)), 0, "拿著走路");
  const desk = createShake(rule);
  assert.equal([30, 24, 18, 0, 0].filter((z, i) => desk(10_000 + i * 16, 0, 0, z).shake).length, 0, "放到桌上只有一下");
  assert.ok(createShake(rule)(1, 8, 0, 0).nudge!.power > 0.2, "晃一下，蛋會動");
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

test("手指：敲一下會彈開，抓起來丟會飛，空手推得動；放開以後停得下來", () => {
  const b = new Balls();
  b.box = { w: 390, top: 0, floor: 480 };
  b.fill(8, 42, rolls(3));
  const run = (sec: number) => {
    for (let i = 0; i < sec * 60; i++) b.move(1 / 60);
  };
  run(6);
  const x = b.list[0]!;
  const was = { x: x.x, y: x.y };
  assert.ok(b.knock(x.x + 10, x.y + 10) > 0.5, "敲到了");
  run(0.1);
  assert.ok(Math.hypot(x.x - was.x, x.y - was.y) > 8);
  run(6);
  b.touch(x.x, x.y);
  assert.equal(b.finger!.ball, x);
  for (let i = 0; i < 30; i++) b.drag(200, 120, 1 / 60), run(1 / 60);
  assert.ok(Math.hypot(x.x - 200, x.y - 120) < 40, "跟著手指走");
  for (let i = 0; i < 5; i++) b.drag(200 + i * 20, 120, 1 / 60), run(1 / 60);
  b.letGo();
  assert.ok(x.vx > 200, "往手的方向飛出去");
  run(9);
  assert.ok(b.still && b.list.every((q) => q.x >= q.r - 1 && q.x <= 390 - q.r + 1 && q.y <= 480 - q.r + 1));
});
test("手機怎麼拿，蛋就往真的下面滾：直拿、右邊朝下、倒過來、畫面轉橫、平放", () => {
  const near = (a: { x: number; y: number }, x: number, y: number) => assert.ok(Math.abs(a.x - x) < 0.02 && Math.abs(a.y - y) < 0.02, JSON.stringify(a));
  near(pullOf(0, -9.8), 0, 1);
  near(pullOf(9.8, 0), 1, 0);
  near(pullOf(0, 9.8), 0, -1);
  assert.ok(pullOf(0, 0).y > 0.2, "平放在桌上也慢慢沉下去");
});
test("蛋的大小：最大是畫面寬的一成、題目越多越小；縮小以後照樣敲得到、抓得到、丟得出去、停得下來", () => {
  assert.equal(eggSize(390, 480, 8), 39);
  assert.equal(eggSize(500, 700, 5), 46, "寬的畫面也不會變很大顆");
  assert.ok(eggSize(390, 480, 20) < eggSize(390, 480, 12) && eggSize(390, 480, 20) >= 26);
  assert.ok(eggSize(390, 80, 8) >= 18, "鍵盤打開也還在");
  const b = new Balls();
  const r = eggSize(390, 480, 20);
  b.box = { w: 390, top: 0, floor: 480 };
  b.fill(20, r, rolls(11));
  const run = (sec: number) => {
    for (let i = 0; i < sec * 60; i++) b.move(1 / 60);
  };
  run(8);
  assert.ok(b.still, "停得下來");
  for (const x of b.list) for (const y of b.list) if (x !== y) assert.ok(Math.hypot(x.x - y.x, x.y - y.y) > r * 2 * 0.86, "疊在一起了");
  const top = [...b.list].sort((x, y) => x.y - y.y)[0]!;
  assert.equal(b.at(top.x, top.y - r - 5), top, "手指有寬度，差一點點也抓得到");
  assert.ok(b.knock(top.x, top.y) > 0.5);
  run(0.1);
  b.touch(top.x, top.y);
  for (let i = 0; i < 6; i++) b.drag(top.x + 30, top.y - 30, 1 / 60), run(1 / 60);
  b.letGo();
  for (let i = 0; i < 20; i++) b.kick(1.4, rolls(i + 1)), run(0.08);
  assert.ok(b.list.every((q) => q.x >= q.r - 1 && q.x <= 390 - q.r + 1 && q.y <= 480 - q.r + 1), "再怎麼搖都不會跑出去");
});
test("扭蛋的音量：音樂預設小聲、音效照舊；存的怪數字會回到範圍裡，舊的設定沒有這兩個也可以", () => {
  assert.deepEqual([askRules({}).songVol, askRules({}).sfxVol], [25, 100]);
  assert.deepEqual([askRules({ songVol: 0 }).songVol, askRules({ songVol: 999 }).songVol, askRules({ sfxVol: -3 }).sfxVol, askRules({ sfxVol: "大聲" }).sfxVol], [0, 150, 0, 100]);
});

test("連點：快到了才寫還差幾下；今天送完、剛好滿的時候不寫；後台的數字超出範圍會拉回來", () => {
  const how = { per: 20, give: 1, rest: 3 };
  assert.deepEqual([5, 9, 10, 19, 20, 21, 39].map((n) => comboTip(n, how)), ["", "", "再 10 下，送 1 次", "再 1 下，送 1 次", "", "", "再 1 下，送 1 次"]);
  assert.equal(comboTip(19, { ...how, rest: 0 }), "");
  const r = askRules({ eggs: 999, tapPer: 1, tapDay: "x", tapGap: 1.26, tapGift: false });
  assert.deepEqual([r.eggs, r.tapPer, r.tapDay, r.tapGap, r.tapGift, askRules({}).eggs, askRules({}).tapPer], [40, 5, 3, 1.3, false, 25, 20]);
});
