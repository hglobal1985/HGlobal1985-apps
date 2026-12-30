import assert from "node:assert/strict";
import { test } from "node:test";
import { applySay, cleanSay, parseSay, toTrad, zhNum } from "../src/topic-say.ts";
import { DEFAULT_TOPICS, type TopicDoc, type TopicItem, planOf } from "../src/topics.ts";

const DOC: TopicDoc = { ...DEFAULT_TOPICS, set: { partner: {}, consumer: {}, outsider: {}, guest: {} } };
const TAGS = [{ key: "series:s9", label: "公益系列" }, { key: "kw:夫妻", label: "夫妻" }, { key: "brand:b1", label: "雅芝" }];
const V: TopicItem[] = [
  { id: "t", tags: ["cat:培訓"], w: 40 },
  { id: "b", tags: ["brand:b1"], w: 30 },
  { id: "c", tags: ["cat:公益", "kw:夫妻"], w: 20 },
  { id: "o", tags: [], w: 10 },
];
const say = (text: string) => parseSay(text, DOC, TAGS, "consumer");
const n = (d: TopicDoc, who: "partner" | "consumer" | "outsider", id: string) => planOf(d, who, V).rows.find((r) => r.group.id === id)!.n;

test("讀得懂常見的說法：身分、哪一類、怎麼改；沒說身分就是現在這一種", () => {
  assert.deepEqual(say("公益多一點")!.ops, [{ who: ["consumer"], target: "char", do: { rel: 1.5 } }]);
  assert.deepEqual(say("非安麗會員不要出現培訓，經營者公益 30 支")!.ops, [
    { who: ["outsider"], target: "biz", do: { x: 0 } },
    { who: ["partner"], target: "char", do: { n: 30 } },
  ]);
  assert.deepEqual(say("大家的雅芝兩倍")!.ops, [{ who: ["partner", "consumer", "outsider", "guest"], target: "tag:brand:b1", do: { x: 2 } }]);
  assert.deepEqual(say("全部恢復平常")!.ops, [{ who: ["consumer"], target: "*", do: { normal: true } }]);
  assert.deepEqual(say("夫妻减少五支")!.ops, [{ who: ["consumer"], target: "tag:kw:夫妻", do: { add: -5 } }]);
});
test("無安麗會員和公開免登入是兩種；以前「訪客」兩種都算；不會和「安麗會員消費者」搞混", () => {
  const all = { 訪客: ["outsider", "guest"], 無安麗會員: ["outsider"], 非安麗會員: ["outsider"], 非安麗: ["outsider"], 公開免登入: ["guest"], 還沒登入的人: ["guest"] };
  for (const [who, kinds] of Object.entries(all)) assert.deepEqual(say(`${who}公益多一點`)?.ops, [{ who: kinds, target: "char", do: { rel: 1.5 } }], who);
  assert.deepEqual(say("安麗會員公益多一點")!.ops[0]!.who, ["consumer"]);
});
test("讀不懂或一句講了好幾件事就交給 AI，不亂猜", () => {
  for (const s of ["", "今天天氣很好", "公益多一點少一點", "全部多一點", "把那個什麼的弄好看"]) assert.equal(say(s), null, s);
});
test("套到草稿：比現在多、固定幾支、新分一類；講不存在的會說找不到", () => {
  const items = () => V;
  const a = applySay(DOC, say("公益多一點")!.ops, items, TAGS);
  assert.deepEqual(a.changes, [{ who: "consumer", id: "char", name: "公益", color: "#F2A31B", from: 20, to: 30 }]);
  assert.deepEqual([n(a.doc, "consumer", "char"), n(a.doc, "partner", "char")], [30, 20]);
  const b = applySay(DOC, say("夫妻 40 支")!.ops, items, TAGS);
  assert.deepEqual([b.doc.groups[0]!.name, n(b.doc, "consumer", b.doc.groups[0]!.id)], ["夫妻", 40]);
  assert.deepEqual(applySay(DOC, say("公益系列多一點")!.ops, items, TAGS).miss, ["公益系列"]);
});
test("AI 回的只留認得的；數字和簡體字也讀得懂", () => {
  assert.deepEqual(cleanSay({ reply: " 好 ", ops: [{ who: ["consumer", "x"], target: "char", do: "set", n: 25 }, { who: ["consumer"], target: "nope", do: "off" }, { who: [], target: "biz", do: "off" }, { who: ["partner"], target: "*", do: "off" }] }, DOC, TAGS), {
    reply: "好", ops: [{ who: ["consumer"], target: "char", do: { n: 25 } }],
  });
  assert.deepEqual([zhNum("十五"), zhNum("二十"), zhNum("8")], [15, 20, 8]);
  assert.equal(toTrad("经营者"), "經營者");
});
