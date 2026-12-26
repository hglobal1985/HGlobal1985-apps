/** 後台「人」的純計算（續）：人名關聯規則一行一行怎麼讀、獎章怎麼量、檔名是哪個獎銜、獎銜排在誰上面。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { UnitView } from "@shared/id-api.ts";
import { readRules, writeRules } from "../src/features/admin/members/name-rules/rules.ts";
import { between, measure, rankOfFile, under } from "../src/features/admin/members/ranks/measure.ts";
import { lineOf } from "../src/features/admin/members/units/say.ts";

test("人名關聯規則：全形半形的等號都可以，重複的只留一個，只有一個名字的提醒他", () => {
  const r = readRules("王範例＝Wang = 王老師\n\n林示範\n謝範例=謝範例\n");
  assert.deepEqual(r.groups, [["王範例", "Wang", "王老師"]]);
  assert.deepEqual(r.alone, ["林示範", "謝範例"]);
  assert.equal(writeRules(r.groups), "王範例＝Wang＝王老師");
});

/** 畫一張圖：每一點的透明度由 f 決定。 */
const paint = (w: number, h: number, f: (x: number, y: number) => number): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = f(x, y);
  return d;
};
test("獎章：淡淡的陰影不算本身；正正擺的寬度就是寬度", () => {
  const m = measure(20, 20, paint(20, 20, (x, y) => (x >= 4 && x < 14 && y >= 5 && y < 9 ? 255 : x >= 2 && x < 18 && y >= 3 && y < 12 ? 30 : 0)))!;
  assert.deepEqual(m.art, [4, 5, 14, 9]);
  assert.deepEqual(m.full, [2, 3, 18, 12]);
  assert.equal(m.plate, 10);
  assert.equal(measure(5, 5, paint(5, 5, () => 0)), null, "整張透明");
});
test("獎章：斜著拍的，量到的是沿著斜邊的真實寬度", () => {
  const [wide, tall, tilt] = [60, 10, Math.PI / 6];
  const m = measure(100, 100, paint(100, 100, (x, y) => {
    const [dx, dy] = [x - 50, y - 50];
    return Math.abs(dx * Math.cos(tilt) + dy * Math.sin(tilt)) <= wide / 2 && Math.abs(dy * Math.cos(tilt) - dx * Math.sin(tilt)) <= tall / 2 ? 255 : 0;
  }))!;
  assert.ok(Math.abs(m.plate - wide) <= 2, `量到 ${m.plate}`);
  assert.notEqual(m.art[2] - m.art[0], m.plate, "外框的寬不等於真實的寬");
});
const ranks = [{ code: "Diamond", name: "鑽石", english: "Diamond", level: 60 }, { code: "Founders_Diamond", name: "創辦人鑽石", english: "Founders Diamond", level: 70 }, { code: "Crown", name: "皇冠", english: "Crown", level: 80 }];
test("獎章的檔名：代碼、英文、中文都認得，認不出來就說不知道", () => {
  assert.equal(rankOfFile("Founders_Diamond.png", ranks)?.code, "Founders_Diamond");
  assert.equal(rankOfFile("founders diamond.PNG", ranks)?.code, "Founders_Diamond");
  assert.equal(rankOfFile("鑽石.png", ranks)?.code, "Diamond");
  assert.equal(rankOfFile("IMG_001.png", ranks), null);
});
test("獎銜的高低：放在誰上面一階", () => {
  assert.equal(under(ranks[1]!, ranks), "Diamond");
  assert.equal(under(ranks[0]!, ranks), "");
  assert.equal(under(null, ranks), "Crown", "新的預設最高");
  assert.equal(between("Diamond", ranks), 65);
  assert.equal(between("Crown", ranks), 90);
  assert.equal(between("", ranks), 30);
});
test("中心那一行：別的系統的才寫系統名字", () => {
  const u = (v: Partial<UnitView>): UnitView => ({ id: "x", name: "示範一中心", kind: "center", parent: "s1", active: true, hglobal: false, names: [], members: 3, staff: 0, ...v });
  const all = [u({ id: "s1", kind: "system", name: "寰宇", hglobal: true }), u({ id: "s2", kind: "system", name: "別的系統" })];
  assert.equal(lineOf(u({ staff: 2, names: ["一中心"] }), all), "3 位會員・2 位有職務・也寫成 一中心");
  assert.equal(lineOf(u({ parent: "s2" }), all), "別的系統・3 位會員");
});
