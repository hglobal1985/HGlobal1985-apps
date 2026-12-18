// 文件檢視器「放大縮小」的規則（杜杜龍 2026-12-18：最小＝手機直放一排 3 頁；兩指開合不要輕輕一動就跳 2～3 級）。
import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-expect-error 這支是給瀏覽器小框用的 .mjs，沒有型別檔
import { STEP, STEP_NEXT, colsFor, maxCols, minZoom, pinchStep } from "../scripts/office-frame/zoom-logic.mjs";

type P = { z: number; live: boolean; stepped: boolean };
type R = { z: number; rebase: boolean; live: boolean; stepped: boolean } | null;
const step = pinchStep as (p: P, r: number, o: { vw: number; wall: boolean; zmin: number }) => R;
const phone = { vw: 390, wall: true, zmin: 0.3 };

test("手機直放（360～440 寬）最小就是一排 3 頁、拉桿最左邊 30%", () => {
  for (const vw of [360, 375, 390, 412, 430, 440]) {
    assert.equal(maxCols(vw), 3, `寬 ${vw}`);
    assert.equal(minZoom(vw), 0.3, `寬 ${vw}`);
    assert.equal(colsFor(minZoom(vw), vw), 3);
    assert.equal(colsFor(0.1, vw), 3, "就算收到更小的倍數也不會超過 3 頁");
  }
});

test("螢幕越寬一排放越多（縮圖大小跟手機差不多），最多 10 頁", () => {
  assert.equal(maxCols(820), 6); // iPad 直放
  assert.equal(maxCols(1180), 9); // iPad 橫放
  assert.equal(maxCols(2400), 10);
  for (const vw of [820, 1180, 2400]) assert.equal(colsFor(minZoom(vw), vw), maxCols(vw), `寬 ${vw} 拉桿最左邊＝一排最多頁`);
  // 兩指換級用的倍數（1÷頁數）一定不小於拉桿最小值
  for (let vw = 300; vw <= 2600; vw += 10) assert.ok(1 / maxCols(vw) >= minZoom(vw), `寬 ${vw}`);
});

test("拉桿倍數對應的頁數：95% 以上是一頁一頁看，以下是縮圖牆", () => {
  assert.equal(colsFor(1, 390), 1);
  assert.equal(colsFor(0.95, 390), 1);
  assert.equal(colsFor(0.9, 390), 2);
  assert.equal(colsFor(0.5, 390), 2);
  assert.equal(colsFor(0.3, 390), 3);
  assert.equal(colsFor(0.25, 820), 4);
});

test("縮圖牆：輕輕開合（不到 1.3 倍）不換級", () => {
  const p = { z: 0.5, live: false, stepped: false };
  for (const r of [0.8, 0.9, 1, 1.1, 1.29]) assert.equal(step(p, r, phone), null, `比例 ${r}`);
});

test("縮圖牆：明確開合一次只換一級，換完從目前指距重新起算", () => {
  const out = step({ z: 0.5, live: false, stepped: false }, STEP, phone);
  assert.deepEqual(out, { z: 1, rebase: true, live: false, stepped: true });
  const inn = step({ z: 0.5, live: false, stepped: false }, 1 / STEP, phone);
  assert.deepEqual(inn, { z: 1 / 3, rebase: true, live: false, stepped: true });
  // 舊做法：同樣捏到 0.4 倍會從 100% 直接跳到 3 頁；現在一次手勢從 100% 捏到 0.4 倍只到 2 頁
  let p: P = { z: 1, live: false, stepped: false };
  let d = 1; // 起算指距
  for (const cur of [0.95, 0.9, 0.8, 0.76, 0.7, 0.6, 0.55, 0.52]) {
    const r = step(p, cur / d, phone);
    if (!r) continue;
    if (r.rebase) d = cur;
    p = { z: r.rebase ? r.z : p.z, live: r.live, stepped: r.stepped };
  }
  assert.equal(colsFor(p.z, 390), 2);
});

test("縮圖牆：同一次手勢要再換一級，得再開合 1.5 倍", () => {
  const p = { z: 0.5, live: false, stepped: true };
  assert.equal(step(p, 1 / 1.4, phone), null);
  assert.deepEqual(step(p, 1 / STEP_NEXT, phone), { z: 1 / 3, rebase: true, live: false, stepped: true });
});

test("縮圖牆：已經是這個螢幕的最多頁數，再捏也不會更小", () => {
  assert.equal(step({ z: 1 / 3, live: false, stepped: false }, 0.3, phone), null);
  assert.equal(step({ z: 0.3, live: false, stepped: false }, 0.3, phone), null);
});

test("100% 以上：小抖動不動，超過 8% 才開始跟著手指連續縮放", () => {
  const p = { z: 1, live: false, stepped: false };
  assert.equal(step(p, 1.05, phone), null);
  assert.deepEqual(step(p, 1.09, phone), { z: 1, rebase: true, live: true, stepped: false });
  assert.deepEqual(step({ z: 1, live: true, stepped: false }, 1.5, phone), { z: 1.5, rebase: false, live: true, stepped: false });
  assert.equal(step({ z: 2, live: true, stepped: false }, 5, phone)?.z, 4, "最大 400%");
});

test("從放大狀態捏小：先停在 100%，要再捏一整級才進縮圖牆", () => {
  assert.deepEqual(step({ z: 2, live: true, stepped: false }, 0.4, phone), { z: 1, rebase: true, live: false, stepped: false });
  assert.equal(step({ z: 1, live: false, stepped: false }, 0.85, phone), null);
  assert.deepEqual(step({ z: 1, live: false, stepped: false }, 0.76, phone), { z: 0.5, rebase: true, live: false, stepped: true });
});

test("從縮圖牆拉回 100% 的同一次手勢：不會順勢衝過頭變成放大", () => {
  const p = { z: 1, live: false, stepped: true };
  assert.equal(step(p, 1.2, phone), null);
  assert.equal(step(p, 1.4, phone), null);
  assert.equal(step(p, 1.5, phone)?.live, true);
});

test("Word 沒有縮圖牆：過了起始緩衝就連續縮放，最小 10%", () => {
  const o = { vw: 390, wall: false, zmin: 0.1 };
  assert.equal(step({ z: 1, live: false, stepped: false }, 0.95, o), null);
  assert.equal(step({ z: 1, live: false, stepped: false }, 0.9, o)?.live, true);
  assert.equal(step({ z: 1, live: true, stepped: false }, 0.5, o)?.z, 0.5);
  assert.equal(step({ z: 0.2, live: true, stepped: false }, 0.1, o)?.z, 0.1);
});

test("奇怪的輸入（指距是 0 或不是數字）不動作", () => {
  for (const r of [0, -1, NaN, Infinity]) assert.equal(step({ z: 1, live: true, stepped: false }, r, phone), null);
});
