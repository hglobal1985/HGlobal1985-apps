import assert from "node:assert/strict";
import { test } from "node:test";
import { findCouple } from "../src/features/couples/couple-match.ts";

const p = (name: string, memberId: string | null = null) => ({ name, memberId, short: null, rank: null, rankLabel: null });
const c = (a: ReturnType<typeof p>, b: ReturnType<typeof p>) => ({ id: "c1", a, b, first: "a" as const, shortName: null, display: "", source: "manual" as const, updatedAt: null, rank: null, rankLabel: null, rankMode: "shared" as const, label: "" });

test("會員用編號比對，配偶顯示另一位", () => {
  assert.equal(findCouple([c(p("李宜錚"), p("馬文修", "m9"))], { name: "Matte", legalName: "馬文修", memberId: "m9" })?.partner, "李宜錚");
});
test("夫妻名單那一側沒有會員編號時，暱稱或真實姓名相同也算", () => {
  assert.equal(findCouple([c(p("洪美華"), p("張啟亮"))], { name: "亮哥", legalName: "張啟亮", memberId: "m1" })?.partner, "洪美華");
});
test("上台者用名字比對；編號不同的會員不算", () => {
  assert.equal(findCouple([c(p("陳維德"), p("Ruby", "x1"))], { name: "陳維德" })?.partner, "Ruby");
  assert.equal(findCouple([c(p("馬文修", "m2"), p("李宜錚"))], { name: "馬文修", memberId: "m9" }), null);
});
