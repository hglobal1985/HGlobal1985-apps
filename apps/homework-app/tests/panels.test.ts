// 交誼廳四大基石展板的版面規則（2026-12-04 架構健康檢查）：以前靠截圖才發現的問題（展板被切掉、字超出展板、高度沒層次），改成自動測試擋下。
import assert from "node:assert/strict";
import { test } from "node:test";
import { PANELS, W0, fitSize, portraitPanels, uniformSize, widePanels, type Panel } from "../src/farm/ada-panels.ts";

const inside = (ps: Panel[], x0: number, x1: number, label: string) => {
  for (const p of ps) {
    assert.ok(p.x >= x0 - 0.01, `${label} ${p.word} 左邊超出畫面 x=${p.x}`);
    assert.ok(p.x + p.w <= x1 + 0.01, `${label} ${p.word} 右邊超出畫面 ${p.x + p.w} > ${x1}`);
  }
};
const noOverlap = (ps: Panel[], label: string) => {
  for (let i = 1; i < ps.length; i += 1) assert.ok(ps[i]!.x >= ps[i - 1]!.x + ps[i - 1]!.w, `${label} ${ps[i - 1]!.word} 與 ${ps[i]!.word} 重疊`);
};
const textFits = (ps: Panel[], size: (p: Panel) => number, label: string) => {
  for (const p of ps) assert.ok(size(p) * p.word.length <= p.w - 12 + 0.01, `${label} ${p.word} 的字超出展板`);
};

test("手機直式：展板位置與原本一樣、字放得下", () => {
  assert.deepEqual(portraitPanels(W0), PANELS);
  inside(PANELS, 0, W0, "手機");
  noOverlap(PANELS, "手機");
  textFits(PANELS, fitSize, "手機");
});

test("平板直式：展板不超出畫面、不重疊、字一樣大且放得下、高度由左到右一塊比一塊高", () => {
  for (let vw = 400; vw <= 600; vw += 10) {
    const ps = portraitPanels(vw, 44, [112, 96, 80], -17);
    inside(ps, 0, vw, `寬 ${vw}`);
    noOverlap(ps, `寬 ${vw}`);
    const u = uniformSize(ps);
    textFits(ps, () => u, `寬 ${vw}`);
    for (let i = 1; i < ps.length; i += 1) assert.ok(ps[i]!.h > ps[i - 1]!.h, `寬 ${vw}：${ps[i]!.word} 應該比 ${ps[i - 1]!.word} 高`);
    for (const p of ps) assert.ok(Math.abs(p.y + p.h - 190) < 0.01, `寬 ${vw}：${p.word} 的底座要對齊`);
  }
});

test("橫式：展板在功能鈕右邊的可用寬度內、不重疊、字一樣大且放得下", () => {
  for (let vw = 700; vw <= 1600; vw += 50) {
    for (const x0 of [0, 150, 260]) {
      for (const hk of [0.8, 1, 1.6, 2.1]) {
        const ps = widePanels(vw, x0, hk);
        const label = `寬 ${vw} 左 ${x0} 高 ${hk}`;
        inside(ps, x0, vw, label);
        noOverlap(ps, label);
        const u = uniformSize(ps);
        textFits(ps, () => u, label);
      }
    }
  }
});
