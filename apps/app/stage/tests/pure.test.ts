/** 舞台的純計算：滑動、滾輪、字幕、文字、片段、上一頁接著看。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import { demoReel } from "../demo/data.ts";
import { GUEST_KEY, VIEW_AS_KEY } from "../run/api.ts";
import { cueAt, type Cue } from "../run/captions.ts";
import { near, STALE_MS, usable, type Spot } from "../run/memory.ts";
import { patch } from "../run/patch.ts";
import { newWheelGate, rubber, settleMs, Speed, stepOf, wheelStep } from "../run/snap.ts";
import { countLine, cssUrl, esc, fitClip, kText, lengthOf, likedBy, nText, titleOf, url } from "../view/text.ts";

const H = 780;
test("放開手指：甩就換、慢慢拖超過四分之一也換、一次最多一支", () => {
  assert.equal(stepOf({ dy: -60, v: -0.8, h: H }), 1);
  assert.equal(stepOf({ dy: 60, v: 0.8, h: H }), -1);
  assert.equal(stepOf({ dy: -H * 3, v: -9, h: H }), 1, "再大力也只換一支");
  assert.equal(stepOf({ dy: -250, v: 0, h: H }), 1);
  assert.equal(stepOf({ dy: -150, v: -0.05, h: H }), 0, "拖一點點又停住");
  assert.equal(stepOf({ dy: -300, v: 0.6, h: H }), 0, "往上拖到一半又往回甩＝不換");
  assert.equal(stepOf({ dy: -4, v: -2, h: H }), 0, "手抖");
});
test("舊手機少的功能：補上的和原本的算法一樣；手機本來就有的不動", () => {
  type Any = Record<string, (...a: unknown[]) => unknown>;
  const [list, words, objects] = [{}, {}, {}] as [Any, Any, Any];
  patch(list, words, objects);
  const all = [3, 8, 5, 8];
  for (const n of [0, 2, -1, -4, 4, -5]) assert.equal(list.at!.call(all, n), all.at(n), `第 ${n} 個`);
  assert.equal(words.at!.call("課程", -1), "程");
  const eight = (x: unknown) => x === 8;
  assert.deepEqual([list.findLast!.call(all, eight), list.findLastIndex!.call(all, eight)], [8, 3]);
  assert.deepEqual([list.findLast!.call(all, () => false), list.findLastIndex!.call(all, () => false)], [undefined, -1]);
  assert.deepEqual([objects.hasOwn!({ a: 1 }, "a"), objects.hasOwn!({ a: 1 }, "toString")], [true, false]);
  const [at, own] = [Array.prototype.at, Object.hasOwn];
  patch();
  assert.ok(at === Array.prototype.at && own === Object.hasOwn);
});
test("到定位的時間一定在 0.12～0.2 秒", () => {
  for (const v of [0, 0.01, 0.3, 2, 20]) for (const left of [0, 50, 400, 900]) {
    const ms = settleMs(left, v);
    assert.ok(ms >= 120 && ms <= 200, `${left} ${v} → ${ms}`);
  }
});
test("到頭了還拉：越拉越重、方向對", () => {
  assert.ok(rubber(100, H) > 0 && rubber(-100, H) < 0);
  assert.ok(rubber(600, H) < 300 && rubber(600, H) > rubber(300, H));
  assert.ok(rubber(200, H) - rubber(100, H) < rubber(100, H));
});
test("放開時的速度只看最後一小段；停住才放開＝沒有速度", () => {
  const s = new Speed();
  s.add(0, 600);
  s.add(300, 600);
  s.add(316, 580);
  s.add(332, 550);
  assert.ok(s.get(332) < -1);
  assert.equal(s.get(500), 0);
});
test("滾輪：用力一滾送出幾十個事件也只換一支，停下來才接受下一次", () => {
  const g = newWheelGate();
  const got: number[] = [];
  for (let t = 0; t < 1200; t += 16) got.push(wheelStep(g, 120, t));
  assert.equal(got.filter(Boolean).length, 1);
  assert.equal(wheelStep(g, -120, 1700), -1);
  assert.equal(wheelStep(newWheelGate(), 3, 0), 0, "觸控板輕輕碰到不算");
});
test("字幕：這一秒是哪一句，中間的空檔不顯示", () => {
  const c: Cue[] = [[0, 2, "甲"], [2, 4, "乙"], [6, 8, "丙"]];
  assert.deepEqual([cueAt(c, 0), cueAt(c, 1.99), cueAt(c, 2), cueAt(c, 5), cueAt(c, 7.9), cueAt(c, 8), cueAt([], 1)], ["甲", "甲", "乙", "", "丙", "", ""]);
});
test("數字：超過一千用 K、一百萬用 M，不四捨五入進位", () => {
  assert.deepEqual([0, 999, 1000, 1290, 9999, 15_400, 999_999, 1_250_000, -3, NaN].map(kText), ["0", "999", "1K", "1.2K", "9.9K", "15K", "999K", "1.2M", "0", "0"]);
});
const r = (x: Partial<Reel> = {}): Reel => ({ ...demoReel(3), ...x });
test("標題：課名和這一堂不同才兩個都寫", () => {
  const owner = { ...r().owner, kind: "series" as const, name: "系列" };
  assert.equal(titleOf({ title: "第一堂", courseTitle: "課", owner }), "課 – 第一堂");
  assert.equal(titleOf({ title: "課", courseTitle: "課", owner }), "課");
  assert.equal(titleOf({ title: "第一堂", courseTitle: "課", owner: { ...owner, kind: "course", name: "課" } }), "第一堂");
  assert.equal(titleOf({ title: "第一堂", courseTitle: "系列", owner }), "第一堂");
});
test("標題只有日期：前面加上系列名稱；看得出是什麼的不動", () => {
  const owner = { ...r().owner, kind: "series" as const, name: "示範系列" };
  const t = (title: string, courseTitle: string, o: Partial<Reel["owner"]> = {}) => titleOf({ title, courseTitle, owner: { ...owner, ...o } });
  for (const d of ["2025年5月", "2023年6月19日", "2016/11/27", "2024.09", "2025年1月（主持 某某）", "2017年"]) assert.equal(t(d, "示範系列"), `示範系列 ${d}`);
  assert.equal(t("2017年5月", "2017年"), "示範系列 2017年5月", "課名也只有年份");
  assert.equal(t("2025年5月", "台北場"), "台北場 – 2025年5月", "課名看得出是什麼就寫課名");
  assert.equal(t("2025年5月", "示範課", { kind: "course", name: "示範課" }), "示範課 2025年5月");
  for (const w of ["2017年度表揚大會", "2016 表揚專刊", "1032", "第一堂", "10：一枚獎章"]) assert.equal(t(w, "示範系列"), w);
});
test("誰說讚：一個人、兩個人、很多人、沒有會員按", () => {
  const p = (name: string) => ({ name, avatar: null });
  assert.equal(likedBy({ likers: [], likes: 5 }), "");
  assert.equal(likedBy({ likers: [p("甲")], likes: 1 }), "甲 說讚");
  assert.equal(likedBy({ likers: [p("甲"), p("乙")], likes: 2 }), "甲 和 乙 說讚");
  assert.equal(likedBy({ likers: [p("甲"), p("乙"), p("丙")], likes: 9 }), "甲 和其他人說讚");
  assert.equal(countLine(r({ views: 1500, owner: { ...r().owner, subs: 3 } })), "訂閱 3 · 觀看次數 1.5K");
  assert.deepEqual([[0, 0], [3, 0], [0, 7]].map(([subs, views]) => countLine(r({ views, owner: { ...r().owner, subs: subs! } }))), ["", "訂閱 3", "觀看次數 7"], "0 不寫");
  assert.deepEqual([0, 1, 1500].map(nText), ["", "1", "1.5K"]);
});
test("片段：影片比較短就往前挪，長度不變；不知道多長就照原本", () => {
  assert.deepEqual(fitClip(100, 150, 130), [80, 130]);
  assert.deepEqual(fitClip(0, 50, 30), [0, 30]);
  assert.deepEqual(fitClip(10, 60, 300), [10, 60]);
  assert.deepEqual(fitClip(10, 60, Infinity), [10, 60]);
  assert.equal(lengthOf({ start: 5, end: 5 }), 1);
});
test("人打的字不會變成程式；奇怪的網址一律不用", () => {
  assert.equal(esc(`<img src=x onerror="a('b')">`), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;");
  for (const bad of ["javascript:alert(1)", " JAVASCRIPT:1", "//evil.example", "data:text/html,1", "vbscript:1", "", null, undefined]) assert.equal(url(bad), "", String(bad));
  for (const ok of ["/course/1", "https://a.example/x?y=1", "data:image/webp;base64,AA"]) assert.equal(url(ok), ok);
  assert.ok(!/[()'"\s]/.test(cssUrl(`https://a.example/a ('b').png`).slice(4, -1)));
  assert.equal(cssUrl("javascript:1"), "none");
});
test("上一頁接著看：同一個人、四小時內才算；只留附近幾支", () => {
  const items = Array.from({ length: 40 }, (_, i) => r({ id: `x${i}` }));
  const s: Spot = { who: "m1", at: 1e12, tab: "for", cursor: "c", items, i: 20, sec: 8 };
  const n = near(s);
  assert.equal(n.items.length, 14);
  assert.equal((n.items[n.i] as Reel).id, "x20");
  assert.ok(usable(n, "m1", 1e12 + 1000));
  assert.ok(!usable(n, "m2", 1e12 + 1000), "換人不可以看到上一個人的");
  assert.ok(!usable(n, "m1", 1e12 + STALE_MS), "太久了");
  assert.ok(!usable({ ...n, i: 99 }, "m1", 1e12), "壞掉的不用");
  assert.ok(!usable(null, "m1", 1e12));
});
test("訪客編號、檢視身分的鍵名和 App 用的一樣", () => {
  const kit = readFileSync(new URL("../../../../packages/kit/src/session/session.ts", import.meta.url), "utf8");
  assert.ok(kit.includes(`"${GUEST_KEY}"`) && kit.includes(`"${VIEW_AS_KEY}"`));
});
