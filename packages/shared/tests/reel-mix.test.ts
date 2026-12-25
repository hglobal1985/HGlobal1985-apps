/** 短影音怎麼挑、怎麼排：杜杜龍一條一條定的規則。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { REEL_ZONES, SETTINGS, interestOf, naturalOf, rankOf, seeded, spread, type MixItem } from "../src/index.ts";

const S = SETTINGS.reels.def;
const NOW = Date.parse("2026-12-25T04:00:00Z");
const one = (id: string, o: Partial<MixItem> = {}): MixItem => ({ id, course: `c-${id}`, series: "", zone: "courses", w: 1, on: NOW, brands: [], ...o });
/** 四大專區各五個系列、每系列四門課、每課五支。 */
const many: MixItem[] = REEL_ZONES.flatMap((zone) => [0, 1, 2, 3, 4].flatMap((s) => [0, 1, 2, 3].flatMap((c) => [0, 1, 2, 3, 4].map((n) => one(`${zone}-${s}-${c}-${n}`, { zone, series: `${zone}-${s}`, course: `${zone}-${s}-${c}` })))));
const run = (list: MixItem[], seed: number, o: Partial<typeof S> = {}, limit = 60, more = {}) => spread(list, { ...S, ...o }, { rand: seeded(seed), limit, ...more });

test("十支之內同一門課最多一支、同一個系列最多兩支，四大專區輪流", () => {
  const out = run(many, 3);
  for (let i = 0; i + 10 <= out.length; i++) {
    const part = out.slice(i, i + 10);
    const most = (f: (x: MixItem) => string) => Math.max(...[...part.reduce((m, x) => m.set(f(x), (m.get(f(x)) ?? 0) + 1), new Map<string, number>()).values()]);
    assert.ok(most((x) => x.course) <= 1, `第 ${i} 支起同一門課重複了`);
    assert.ok(most((x) => x.series) <= 2, `第 ${i} 支起同一個系列太多`);
  }
  for (let i = 0; i + 4 <= out.length; i += 4) assert.equal(new Set(out.slice(i, i + 4).map((x) => x.zone)).size, 4, "每四支四個專區各一支");
});

test("同一個種子排出同一個順序，換種子就不一樣；只剩一門課也不會卡住；看過的排最後", () => {
  const ids = (s: number) => run(many, s).map((x) => x.id).join();
  assert.equal(ids(7), ids(7));
  assert.notEqual(ids(7), ids(8));
  const same = [1, 2, 3, 4].map((n) => one(`x${n}`, { course: "c1" }));
  assert.equal(run(same, 1).length, 4);
  const seen = new Set(["x1", "x2"]);
  assert.deepEqual(new Set(run(same, 5, {}, 4, { seen }).slice(0, 2).map((x) => x.id)), new Set(["x3", "x4"]));
});

test("影片少的系列也常出現（杜杜龍 2026-12-22：美力之星滑很久都沒出現）", () => {
  // 一個系列 209 支、三個系列 24～85 支、最少的只有 12 支；推薦分數的順序是亂的。
  const sizes: [string, number][] = [["甲", 209], ["乙", 85], ["丙", 36], ["丁", 24], ["少", 12]];
  const list = sizes.flatMap(([s, n]) => Array.from({ length: n }, (_, i) => one(`${s}-${i}`, { series: s, course: `${s}-c${i % 6}` })));
  const count = (seriesBalance: number) => Array.from({ length: 40 }, (_, k) => {
    const r = seeded(1000 + k);
    const ranked = list.map((x) => ({ x, r: r() })).sort((a, b) => a.r - b.r).map((y) => y.x);
    return run(ranked, k, { maxSameSeries: 10, seriesBalance }, 30).filter((x) => x.series === "少").length;
  }).reduce((a, b) => a + b, 0) / 40;
  const [off, on] = [count(0), count(100)];
  assert.ok(on >= 4 && on > off * 2, `三十支裡平均至少四支，實際 ${off} → ${on}`);
});

test("播放頻率：專區兩倍＝輪到兩次；嚴格照比例時，每 100 支剛好那麼多", () => {
  const twice = run(many, 2, {}, 50, { zones: new Map([["courses", 2]]) });
  assert.equal(twice.filter((x) => x.zone === "courses").length, 20, "2:1:1:1 → 五支裡兩支");
  const zones = new Map([["courses", 10], ["centers", 60], ["amway", 25], ["brands", 5]]);
  const n = new Map<string, number>();
  for (const x of run(many, 4, {}, 100, { zones, exact: true })) n.set(x.zone, (n.get(x.zone) ?? 0) + 1);
  assert.deepEqual([...zones.keys()].map((z) => n.get(z)), [10, 60, 25, 5]);
  const firsts = new Set(Array.from({ length: 30 }, (_, k) => run(many, k, {}, 1, { zones, exact: true })[0]!.zone));
  assert.ok(firsts.size >= 3, "每次打開的第一支不會都是最多的那一種");
});

test("喜歡什麼：按讚和看得久加分、滑掉扣分、越久以前影響越小；排序照興趣、新舊", () => {
  const at = new Map([one("a", { series: "好看" }), one("b", { series: "滑掉" }), one("c", { series: "好看" }), one("d")].map((x) => [x.id, x]));
  const day = 86_400_000;
  const got = interestOf(S, [{ id: "a", at: NOW, liked: true, sec: 45 }, { id: "b", at: NOW, sec: 1 }, { id: "不見了", at: NOW, liked: true }], at, NOW);
  assert.equal(got.get("s:好看"), 3 + 2);
  assert.equal(got.get("s:滑掉"), -0.5);
  assert.equal(interestOf(S, [{ id: "a", at: NOW - 30 * day, liked: true }], at, NOW).get("s:好看"), 1.5, "三十天減半");
  const list = [...at.values()];
  const ranked = rankOf({ ...S, explorePct: 0, maxInARow: 9 }, list, { interest: got, pop: new Map(), seen: new Set(), now: NOW, rand: seeded(1) }).map((x) => x.id);
  assert.deepEqual([ranked.slice(0, 2).sort().join(), ranked.at(-1)], ["a,c", "b"]);
});

test("平常每 100 支幾支：加起來 100，四大專區差不多，沒抽到的也給一點點", () => {
  const n = naturalOf(many, S, new Map());
  const sum = (z?: string) => many.filter((x) => !z || x.zone === z).reduce((t, x) => t + n.get(x.id)!, 0);
  assert.ok(Math.abs(sum() - 100) < 1.5);
  for (const z of REEL_ZONES) assert.ok(Math.abs(sum(z) - 25) < 1.5, z);
  assert.ok([...n.values()].every((x) => x >= 0.002));
});

test("設定：填超過範圍會收回來、是非和整數不會亂掉；播放頻率只留有改的", () => {
  const r = SETTINGS.reels.clean({ clipSec: 5, edmEvery: 8.6, edmUndated: false, randomPct: "70", loops: 99, 不認得: 1 });
  assert.deepEqual([r.clipSec, r.edmEvery, r.edmUndated, r.loops, r.picksEvery], [10, 9, false, 10, 16]);
  assert.deepEqual(SETTINGS.reel_tune.clean({ zone: { courses: 2, amway: 1 }, lesson: { a: 9, b: -1, c: "x" }, 亂寫: {} }), { zone: { courses: 2 }, series: {}, course: {}, block: {}, lesson: { a: 5, b: 0 } });
});
