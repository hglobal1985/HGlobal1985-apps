// 交誼廳版面（hall-layout.ts）的自動測試（2026-12-04 架構健康檢查）：各種手機、平板、電腦尺寸下，按鈕不出畫面、國旗走廊不被按鈕蓋住。
import assert from "node:assert/strict";
import { test } from "node:test";
import { hallScale, portraitButton, portraitLayout, wideButton, wideLayout } from "../src/farm/hall-layout.ts";

const PORTRAIT: [number, number][] = [[360, 640], [390, 844], [412, 915], [430, 932], [695, 876], [744, 1000], [820, 1100], [834, 1194], [1024, 1366]];
const WIDE: [number, number][] = [[844, 390], [915, 412], [1180, 820], [1280, 800], [1366, 1024], [1440, 900], [1920, 1080], [2560, 1440]];

test("直式：按鈕都在畫面內、國旗走廊（含國名）在最上面那顆按鈕之上、大圓鈕不出底", () => {
  for (const [w, h] of PORTRAIT) {
    const S = hallScale(w, h);
    assert.equal(S.wide, false, `${w}×${h} 應該是直式`);
    const L = portraitLayout(S.dw, S.dh, S.u);
    const at = (v: number, c: number) => c + L.BK * (v - c); // 套用整組按鈕以大圓鈕為中心的縮放
    let topMost = Infinity;
    for (let i = 0; i < 6; i += 1) {
      const b = portraitButton(L, i, 6);
      const x = at(b.x, L.hubC.x);
      assert.ok(x - 32 * L.BK >= 0 && x + 32 * L.BK <= S.dw, `${w}×${h} 第 ${i + 1} 顆按鈕超出左右`);
      topMost = Math.min(topMost, at(b.y - 30, L.hubC.y));
    }
    assert.ok(L.flagTop + L.flagH <= topMost + 0.5, `${w}×${h} 國旗走廊底 ${L.flagTop + L.flagH} 被按鈕（上緣 ${topMost}）蓋住`);
    assert.ok(at(L.hubC.y + 62, L.hubC.y) <= S.dh, `${w}×${h} 我要交作業超出底部`);
    assert.equal(L.tab, S.dw > 420, `${w}×${h} 平板判斷`);
  }
});

test("橫式：六顆按鈕在左側功能區內、國名在畫面內", () => {
  for (const [w, h] of WIDE) {
    const S = hallScale(w, h);
    assert.equal(S.wide, true, `${w}×${h} 應該是橫式`);
    const L = wideLayout(w, h, S.u);
    for (let i = 0; i < 6; i += 1) {
      const b = wideButton(L, i, 6);
      assert.ok(b.y - 36 * L.kc >= L.areaTop - 1, `${w}×${h} 第 ${i + 1} 顆按鈕蓋到左上資訊卡`);
      assert.ok(b.y + 46 * L.kc <= S.dh, `${w}×${h} 第 ${i + 1} 顆按鈕超出底部`);
      assert.ok(b.x - 32 * L.kc >= 0 && b.x + 32 * L.kc <= L.leftW, `${w}×${h} 第 ${i + 1} 顆按鈕超出左側功能區`);
    }
    assert.ok(L.leftW < S.dw * 0.5, `${w}×${h} 左側功能區太寬`);
    assert.ok(L.labelCx - L.labelW / 2 >= 0 && L.labelCx + L.labelW / 2 <= S.dw, `${w}×${h} 國名超出畫面`);
  }
});

test("橫式：加了「花園」變 7 顆時，相鄰按鈕不重疊、都在左側功能區內（2026-12-10）", () => {
  for (const n of [6, 7]) {
    for (const [w, h] of WIDE) {
      const S = hallScale(w, h);
      const L = wideLayout(w, h, S.u, 0, 0, n);
      const pts = Array.from({ length: n }, (_, i) => wideButton(L, i, n));
      for (let i = 1; i < n; i += 1) assert.ok(Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y) >= 72 * L.kc * 0.98, `${n} 顆 ${w}×${h} 第 ${i} 與 ${i + 1} 顆太近`);
      for (const b of pts) {
        assert.ok(b.y - 36 * L.kc >= L.areaTop - 1 && b.y + 46 * L.kc <= S.dh, `${n} 顆 ${w}×${h} 按鈕超出上下`);
        assert.ok(b.x - 32 * L.kc >= 0 && b.x + 32 * L.kc <= L.leftW, `${n} 顆 ${w}×${h} 按鈕超出左側功能區`);
      }
    }
  }
});
