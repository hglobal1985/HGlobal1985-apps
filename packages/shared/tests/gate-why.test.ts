import assert from "node:assert/strict";
import { test } from "node:test";
import { type Audience, DEFAULT_AUDIENCE, type GateCourse, type GateFacts, type GateLesson, gate, VIEW_SCOPES } from "../src/gate.ts";
import { explainGate, WHY_KEY, whyAudience } from "../src/gate-why.ts";
import { KINDS, type Viewer, WATCH_KINDS, watchKindOf } from "../src/member.ts";

const names = { band: (k: string) => (k === "series:s1" ? "示範系列" : k === "brand:b9" ? "示範品牌" : ""), topic: (id: string) => (id === "biz" ? "培訓" : id) };

test("攤開來的每一關，和真正的判斷一定一樣（三萬種組合）", () => {
  // 固定的亂數：每次跑都是同一批組合
  let seed = 20261226;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const one = <T>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;
  const maybe = (p: number) => rnd() < p;
  for (let i = 0; i < 30_000; i++) {
    const v = maybe(0.15)
      ? null
      : ({ kind: one(KINDS), rankLevel: one([0, 0, 5, 9]), rankName: null, center: maybe(0.5) ? { id: "u1", name: "示範一中心" } : null, roles: maybe(0.2) ? [{ role: one(["president", "secretary", "sound"] as const), unit: "u1" }] : [], founder: maybe(0.03), unsure: false } as unknown as Viewer);
    const c: GateCourse = { id: "c1", status: one(["published", "published", "published", "draft", "archived"] as const), head: one(["courses", "amway", "brands"] as const), series: maybe(0.8) ? "s1" : null, brands: maybe(0.4) ? ["b9"] : [], topics: maybe(0.3) ? ["biz"] : [], scope: maybe(0.6) ? "all" : one(VIEW_SCOPES), minLevel: one([0, 0, 5]), minRankName: "白金", presidentOk: maybe(0.5), needsEnroll: maybe(0.4), paid: maybe(0.3) };
    const l: GateLesson | null = maybe(0.5) ? { id: "l1", blockId: maybe(0.5) ? "b1" : null, brands: maybe(0.2) ? ["b9"] : [], topics: maybe(0.2) ? ["biz"] : [] } : null;
    const f: GateFacts = { staff: maybe(0.05), mine: maybe(0.03), enrolled: maybe(0.3), pending: maybe(0.1), started: maybe(0.2), byLink: maybe(0.3) };
    const a: Audience = structuredClone(DEFAULT_AUDIENCE);
    for (const k of WATCH_KINDS) {
      if (maybe(0.5)) a[k].bands["series:s1"] = maybe(0.7);
      if (maybe(0.5)) a[k].bands["brand:b9"] = maybe(0.7);
      if (maybe(0.3)) a[k].topics.biz = false;
      if (maybe(0.1)) a[k].heads[c.head] = false;
      if (maybe(0.1)) a[k].extra.push(one(["course:c1", "block:b1", "lesson:l1"]));
      if (maybe(0.1)) a[k].deny.push(one(["course:c1", "block:b1", "lesson:l1"]));
    }
    const inside = new Set(["block:b1", "lesson:l1"]);
    const r = gate(v, c, l, f, a, inside);
    const rows = explainGate(v, c, l, f, a, names, inside);
    const first = rows.find((x) => !x.ok);
    const at = JSON.stringify({ v, c, l, f, r, rows });
    assert.equal(!first, r.open, at);
    // 沒登入的人，gate 一律說「請先登入」，所以只核對登入的人
    if (first && r.why !== "login") assert.equal(first.key, WHY_KEY[r.why!], at);
    assert.equal(whyAudience(watchKindOf(v), c, l, a, names) === "", !(rows.some((x) => x.key === "audience" && !x.ok) || whyAudience(watchKindOf(v), c, l, a, names) !== ""), at);
    for (const x of rows) assert.ok(!/undefined|null|「」/.test(x.say), x.say);
  }
});
test("說的話看得懂：差哪一條、現在是什麼", () => {
  const c: GateCourse = { id: "c1", status: "published", head: "courses", series: "s1", brands: [], topics: ["biz"], scope: "hglobal", minLevel: 5, minRankName: "白金", presidentOk: true, needsEnroll: true, paid: false };
  const v = { kind: "consumer", rankLevel: 0, rankName: null, center: null, roles: [], founder: false } as unknown as Viewer;
  const say = explainGate(v, c, null, {}, DEFAULT_AUDIENCE, names).map((r) => `${r.ok ? "○" : "✕"}${r.title}：${r.say}`);
  assert.deepEqual(say, [
    "○上架：已經上架。",
    "✕他的身分：他是安麗會員消費者，「示範系列」這張卡是新的，還沒有設定要不要開。",
    "✕這一堂給誰看：只給寰宇夥伴看，他現在算「安麗會員消費者」。",
    "✕獎銜：要白金以上（會長也可以），他還沒有獎銜。",
    "✕報名：要先報名，他還沒有報名。",
  ]);
  const off = structuredClone(DEFAULT_AUDIENCE);
  off.consumer.topics.biz = false;
  assert.equal(whyAudience("consumer", c, null, off, names), "內容種類「培訓」沒有開");
});
