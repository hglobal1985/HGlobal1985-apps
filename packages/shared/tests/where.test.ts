/** 一門課算在哪裡、選系列怎麼排。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { seriesInOrder, type SeriesPick } from "../src/series-order.ts";
import { type CourseHead, HEAD_LABEL } from "../src/gate.ts";
import { byHq, centerBelong, centersIn, HEAD_WHO, pathsOf } from "../src/where.ts";

const hq = { unit: "hq", name: "寰宇總部" };
const c = (n: string) => ({ unit: `u${n}`, name: `示範${n}中心 00${n}` });
test("中心辦的才算教育中心：總部、安麗公司、名冊上沒有的都不算", () => {
  assert.equal(centerBelong([c("1")]), "教育中心・示範1中心");
  assert.equal(centerBelong([hq, c("1"), c("2")]), "教育中心・示範1中心、示範2中心");
  assert.equal(centerBelong([c("1"), c("2"), c("3")]), "教育中心・示範1中心等 3 個中心");
  assert.deepEqual([centerBelong([]), centerBelong([hq]), centerBelong([{ unit: "ux", name: "安麗公司" }]), centerBelong([{ unit: null, name: "外面的單位" }])], ["", "", "", ""]);
  assert.equal(centersIn([hq, c("1")]).length, 1);
  assert.deepEqual([byHq([hq], ""), byHq([], "寰宇總部"), byHq([c("1")], "寰宇總部"), byHq([], "")], [true, true, false, false]);
});
test("選系列：目前選的最上面、常用的、其他的、還沒有課的最下面；「未分類」不列", () => {
  const s = (id: string, count: number, last: string | null, name = id) => ({ id, name, title: name, count, last, head: "courses", lists: false, pic: null }) as SeriesPick;
  const many = Array.from({ length: 9 }, (_, i) => s(`m${i}`, 20 - i, "2024-01-01"));
  const out = seriesInOrder([s("empty", 0, null), ...many, s("new", 2, "2026-12-01"), s("now", 1, null), s("none", 27, "2026-12-01", "未分類")], "now", "2026-12-27");
  assert.deepEqual(out.map((x) => x.s.id), ["now", "new", "m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "empty"]);
  assert.deepEqual([...new Set(out.map((x) => x.group))], ["目前選的", "常用的", "其他的", "還沒有課的"]);
  assert.equal(out.filter((x) => x.group === "常用的").length, 8);
});
test("發布後會在哪裡：系列、中心、品牌、檔案下載各一條；看不到的說原因", () => {
  const x = { title: "白金下載", head: "amway" as const, series: "示範系列", hosts: [], brands: [], inDepot: false, on: true, link: false, hidden: false };
  assert.deepEqual(pathsOf(x), { paths: [["找課", "安麗官方資源", "示範系列", "白金下載"]], note: "" });
  assert.deepEqual(pathsOf({ ...x, series: "", hosts: [c("1")], brands: ["示範品牌"], inDepot: true }).paths.map((p) => p.slice(1, -1)), [["寰宇教育中心", "示範1中心"], ["安麗品牌館", "示範品牌"], ["課程檔案下載"]]);
  assert.match(pathsOf({ ...x, series: "" }).note, /還沒選系列/);
  assert.deepEqual([pathsOf({ ...x, link: true }).paths, pathsOf({ ...x, on: false }).paths], [[], []]);
});
test("這是誰辦的？選了哪一個，說明寫的那一區就是發布後真的在的那一區", () => {
  for (const head of Object.keys(HEAD_WHO) as CourseHead[]) {
    const { paths } = pathsOf({ title: "示範", head, hosts: [], series: head === "brands" ? "" : "示範系列", brands: head === "brands" ? ["示範品牌"] : [], inDepot: false, on: true, link: false, hidden: false });
    assert.equal(paths[0]![1], HEAD_LABEL[head]);
    assert.ok(HEAD_WHO[head].sub.includes(`放在${HEAD_LABEL[head]}`));
  }
});
