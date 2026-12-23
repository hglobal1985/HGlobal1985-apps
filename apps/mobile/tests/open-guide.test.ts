import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { artOf } from "../src/features/open-guide/art.ts";
import { BRAND_FONT } from "../src/features/open-guide/brand-assets.ts";
import { GARDENS, pickGarden } from "../src/features/open-guide/gardens.ts";
import { ARCH_TOP, layoutOf, TITLE_H, TITLE_W } from "../src/features/open-guide/layout.ts";
import { GARDEN_NAMES } from "../src/features/open-guide/names.ts";
import { T, WALK_MS } from "../src/features/open-guide/style.ts";

const SIZES = [[320, 480], [360, 560], [390, 680], [430, 860], [820, 1180], [1180, 820], [844, 390], [667, 320]] as const;

test("引導頁排版：標題、拱門、按鈕、花排由上往下不重疊，下方不留白", () => {
  for (const [w, h] of SIZES) {
    const l = layoutOf({ w, h, top: 0, bottom: 0 });
    const half = (TITLE_W * l.title.scale) / 2;
    const at = `${w}×${h}`;
    assert.ok(l.title.x - half >= 0 && l.title.x + half <= w, `${at} 標題超出畫面`);
    assert.ok(l.title.y - (TITLE_H * l.title.scale) / 2 >= 0, `${at} 標題被切到`);
    assert.ok(l.button.x >= 0 && l.button.x + l.button.w <= w, `${at} 按鈕超出畫面`);
    assert.ok(h - (l.button.y + l.button.h) <= (w > h && h < 560 ? h * 0.4 : 110), `${at} 按鈕下方留太多空白`);
    if (!(w > h && h < 560)) {
      const arch = l.oy + ARCH_TOP * l.u;
      assert.ok(l.title.y + (TITLE_H * l.title.scale) / 2 <= arch, `${at} 標題壓到拱門`);
    }
  }
  // 標題往下移（杜杜龍 2026-12-23）：一般手機的標題中心至少在畫面高度的 12% 以下
  assert.ok(layoutOf({ w: 390, h: 680, top: 0, bottom: 0 }).title.y / 680 > 0.12);
});

test("引導頁動畫：慢慢來、看得完整（門要開 3 秒以上，門開完樹苗才長好，按鈕最後才招手）", () => {
  assert.ok(T.doorFor >= 3);
  assert.ok(T.sprout + T.sproutFor >= T.door + T.doorFor);
  assert.ok(T.hint >= T.door + T.doorFor);
  assert.ok(T.sprout + T.sproutFor <= 7, "整段不要超過 7 秒");
  assert.ok(WALK_MS >= 1200);
});

test("引導頁花園：三種主題各自獨立，元素不混合", () => {
  const l = layoutOf({ w: 390, h: 680, top: 0, bottom: 0 });
  const mark: Record<string, string> = { a: "#8CC63A", b: "#B4501F", c: "#F2B91F" }; // 綠櫻桃的果子、紫錐花的花心、白杭菊的花心
  for (const g of GARDENS) {
    const all = artOf(g, false, l, 390);
    const svg = [...all.layers, ...all.strip].map((x) => x.svg).join("");
    for (const [key, color] of Object.entries(mark)) assert.equal(svg.includes(color), key === g.key, `${g.name} 裡${key === g.key ? "沒有" : "混進了"}${GARDEN_NAMES.find((n) => n.key === key)!.label}的元素`);
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
  assert.deepEqual(GARDENS.map((g) => g.name), ["綠櫻桃園", "紫錐花園", "白杭菊花海"]);
});

test("引導頁花園：每次隨機、不跟上一次一樣，三種都抽得到", () => {
  const keys = GARDENS.map((g) => g.key);
  const dice = Array.from({ length: 100 }, (_, i) => i / 100);
  assert.deepEqual([...new Set(dice.map((d) => pickGarden(null, d)))].sort(), keys);
  for (const last of keys) {
    const got = new Set(dice.map((d) => pickGarden(last, d)));
    assert.equal(got.size, 2);
    assert.ok(!got.has(last));
  }
});

test("引導頁標題：自己帶的字型和 App 的標題字型是同一份", () => {
  const file = readFileSync(new URL("../assets/fonts/NotoSansTC-Thin-brand.ttf", import.meta.url)).toString("base64");
  assert.equal(BRAND_FONT.split(",")[1], file);
});
