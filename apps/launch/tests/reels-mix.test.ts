import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_REELS_SETTINGS } from "../src/contract.ts";
import { diversify, type ReelMeta } from "../src/core/reels.ts";
import { seeded } from "../src/core/space.ts";

// 模擬正式站的情況（杜杜龍 2026-12-22 回報益之源、鍋具約佔九成）：安麗品牌館兩門課各有上百支教材，其他專區只有零星幾門課。
function pool() {
  const meta = new Map<string, ReelMeta>();
  const ranked: string[] = [];
  const add = (course: string, series: string, zone: string, n: number) => {
    for (let i = 0; i < n; i++) {
      const id = `${course}-${i}`;
      meta.set(id, { course, series, zone });
      ranked.push(id);
    }
  };
  add("pot", "", "amway_brand", 200);
  add("nutri", "", "amway_brand", 200);
  for (let c = 0; c < 6; c++) add(`hg${c}`, c < 3 ? "U40" : `S${c}`, "hglobal", 8);
  for (let c = 0; c < 6; c++) add(`ct${c}`, "銅章會議", "centers", 3);
  for (let c = 0; c < 4; c++) add(`am${c}`, "創辦人", "amway_material", 10);
  return { meta, ranked };
}

test("短影音打散：同一門課 10 支內最多 1 支、同系列最多 2 支、四大專區輪流", () => {
  const { meta, ranked } = pool();
  const out = diversify(ranked, meta, new Set(), DEFAULT_REELS_SETTINGS, seeded(42), 40);
  assert.equal(out.length, 40);
  assert.equal(new Set(out).size, 40, "不可重複");
  for (let i = 0; i + 10 <= out.length; i++) {
    const win = out.slice(i, i + 10).map((id) => meta.get(id)!);
    const byCourse = new Map<string, number>();
    const bySeries = new Map<string, number>();
    for (const m of win) {
      byCourse.set(m.course, (byCourse.get(m.course) ?? 0) + 1);
      if (m.series) bySeries.set(m.series, (bySeries.get(m.series) ?? 0) + 1);
    }
    assert.ok(Math.max(...byCourse.values()) <= 1, `第 ${i} 支起的 10 支內同一門課超過 1 支`);
    assert.ok(Math.max(0, ...bySeries.values()) <= 2, `第 ${i} 支起的 10 支內同一系列超過 2 支`);
  }
  const brand = out.filter((id) => meta.get(id)!.zone === "amway_brand").length;
  assert.ok(brand <= 12, `安麗品牌館佔太多：${brand}/40`);
});

test("短影音打散：同一個種子＝同一個順序（翻頁一致），不同種子＝不同順序", () => {
  const { meta, ranked } = pool();
  const a = diversify(ranked, meta, new Set(), DEFAULT_REELS_SETTINGS, seeded(7), 30);
  const b = diversify(ranked, meta, new Set(), DEFAULT_REELS_SETTINGS, seeded(7), 30);
  const c = diversify(ranked, meta, new Set(), DEFAULT_REELS_SETTINGS, seeded(8), 30);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("短影音打散：只剩一門課時放寬，不會卡住；最近看過的排最後", () => {
  const meta = new Map<string, ReelMeta>([["x1", { course: "x", series: "", zone: "hglobal" }], ["x2", { course: "x", series: "", zone: "hglobal" }], ["x3", { course: "x", series: "", zone: "hglobal" }]]);
  const out = diversify(["x1", "x2", "x3"], meta, new Set(["x1"]), DEFAULT_REELS_SETTINGS, seeded(1), 10);
  assert.equal(out.length, 3);
  assert.equal(out[2], "x1");
});

test("短影音：系列機會平均（杜杜龍 2026-12-22 美力之星滑很久都沒出現）", () => {
  // 模擬寰宇課程（不限同系列支數，只看機會）：一個系列 209 支、四個系列 24～85 支、美力之星只有 12 支；推薦分數的順序是亂的。
  const meta = new Map<string, ReelMeta>();
  const ids: string[] = [];
  const sizes: [string, number][] = [["王老師", 209], ["U40", 85], ["文化", 36], ["會長", 24], ["美力之星", 12]];
  for (const [ser, n] of sizes) for (let i = 0; i < n; i++) {
    const id = `${ser}-${i}`;
    meta.set(id, { course: `${ser}-c${i % 6}`, series: ser, zone: "hglobal" });
    ids.push(id);
  }
  const count = (bal: number) => {
    let hit = 0;
    for (let k = 0; k < 40; k++) {
      const r = seeded(1000 + k);
      const ranked = [...ids].sort(() => r() - 0.5);
      hit += diversify(ranked, meta, new Set(), { ...DEFAULT_REELS_SETTINGS, maxSameSeries: 10, seriesBalance: bal }, seeded(k), 30).filter((id) => id.startsWith("美力之星")).length;
    }
    return hit / 40;
  };
  const off = count(0);
  const on = count(100);
  assert.ok(on >= 3.5, `平均後 30 支裡美力之星應該至少 3.5 支（完全平均是 6 支，推薦分數會拉回一些），實際 ${on}`);
  assert.ok(on > off * 2, `平均後要明顯變多：${off} → ${on}`);
});
