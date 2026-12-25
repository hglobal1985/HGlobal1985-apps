import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TOPICS, type TopicDoc, type TopicItem, blockedBy, cleanKw, cleanTopics, giveWay, maxOf, planOf, roundTo, setWant, topicDiff, topicsOf } from "../src/topics.ts";

const DOC: TopicDoc = { ...DEFAULT_TOPICS, groups: DEFAULT_TOPICS.groups.map((g) => (g.id === "char" ? { ...g, tags: ["brand:good"] } : g.id === "cult" ? { ...g, tags: ["series:cult"] } : g)) };
const V: TopicItem[] = [
  { id: "t", tags: ["cat:培訓"], w: 40 },
  { id: "b", tags: ["brand:x"], w: 30 },
  { id: "c", tags: ["brand:good"], w: 10 },
  { id: "u", tags: ["series:cult"], w: 10 },
  { id: "o", tags: [], w: 10 },
];
const n = (d: TopicDoc, who: "outsider" | "consumer" | "partner") => Object.fromEntries(planOf(d, who, V).rows.map((r) => [r.group.id, r.n]));

test("推薦計算：指定支數的先拿走，其他照「平常 × 倍數」分，總和一定 100", () => {
  assert.deepEqual(n(DOC, "partner"), { biz: 40, char: 10, cult: 10, brand: 30, found: 0, oth: 10 });
  const non = n(DOC, "outsider");
  assert.equal(non.biz, 0);
  assert.deepEqual([non.char, non.cult, non.brand, non.oth], [22, 21, 43, 14]);
  assert.equal(Object.values(non).reduce((a, b) => a + b, 0), 100);
  assert.equal(n(DOC, "consumer").biz, 9);
  const oth25 = setWant(DOC, "partner", "oth", { n: 25 });
  assert.equal(n(oth25, "partner").oth, 25);
  assert.equal(maxOf(oth25, "partner", V, "brand"), 75);
  assert.deepEqual(giveWay(setWant(DOC, "partner", "cult", { n: 30 }), "partner", V, "cult"), { dir: "from", names: ["培訓・事業", "品牌產品"] });
  assert.equal(topicDiff(DOC, setWant(DOC, "partner", "cult", { n: 30 }), V), "事業經營者：寰宇文化 10 → 30");
  assert.deepEqual(roundTo(100, [1, 1, 1]), [34, 33, 33]);
});
test("排除優先：同時有公益和培訓標籤的，對不看培訓的身分就不出現", () => {
  assert.equal(blockedBy(DOC, "outsider", ["brand:good", "cat:培訓"])?.id, "biz");
  assert.equal(blockedBy(DOC, "partner", ["brand:good", "cat:培訓"]), null);
  assert.deepEqual(topicsOf(DOC, ["brand:good", "cat:培訓"]), ["biz", "char", "brand"]);
});
test("設定整理：格式不對的丟掉、固定支數加起來最多 100", () => {
  const d = cleanTopics({ groups: [{ id: "a", name: "甲", color: "red", tags: ["kw:淨水", "亂寫"] }, { id: "a", name: "重複", tags: ["kw:x1"] }, { id: "b", name: "", tags: ["kw:x1"] }], set: { outsider: { a: { n: 80 }, oth: { n: 50 }, zz: { n: 3 } }, consumer: { a: { x: 1 } } } });
  assert.deepEqual(d.groups.map((g) => [g.id, g.tags.join()]), [["a", "kw:淨水"]]);
  assert.deepEqual(d.set.outsider, { oth: { n: 50 }, a: { n: 50 } });
  assert.deepEqual(d.set.consumer, {});
  assert.equal(cleanKw("「睡眠」"), "睡眠");
  assert.equal(cleanKw("2026"), "");
});
