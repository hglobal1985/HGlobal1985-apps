import assert from "node:assert/strict";
import { test } from "node:test";
import { type AudienceBook, type AudienceDoc, audienceDiff, bandOn, copyKind, countKinds, impactCount, impactOf, isNewBand, reelPlan, seenBy, topicVideos, trySlide, whyHidden, whyNone } from "../src/audience.ts";
import { DEFAULT_AUDIENCE, cleanAudience } from "../src/gate.ts";
import { DEFAULT_TOPICS, setWant } from "../src/topics.ts";

const course = (id: string, x: Partial<AudienceBook["courses"][number]> = {}) => ({ id, title: `課${id}`, head: "courses" as const, series: "s1", brands: [], tags: ["series:s1"], scope: "all" as const, n: 1, pic: null, ...x });
/** 0 新人（系列 s1）、1 公益（s2）、2 品牌館（b1）、3 培訓（s1）、4 只給夥伴看的（s2） */
const BOOK: AudienceBook = {
  courses: [
    course("0"),
    course("1", { series: "s2", tags: ["series:s2", "cat:公益"] }),
    course("2", { head: "brands", series: null, brands: ["b1"], tags: ["brand:b1"] }),
    course("3", { tags: ["series:s1", "cat:培訓"] }),
    course("4", { series: "s2", tags: ["series:s2"], scope: "hglobal" }),
  ],
  lessons: [0, 1, 2, 3, 4].flatMap((c) => [0, 1].map((k) => ({ id: `L${c}${k}`, c, title: `教材${c}${k}`, block: c === 0 ? "B0" : null, brands: [], tags: [], w: c === 4 ? 0 : 12.5 }))),
  blocks: [{ id: "B0", c: 0, title: "第一章" }],
  bands: [{ key: "series:s1", title: "013", head: "courses", n: 2 }, { key: "series:s2", title: "公益系列", head: "courses", n: 2 }, { key: "brand:b1", title: "紐崔萊", head: "brands", n: 1 }],
  tags: [],
};
const doc = (audience: unknown = {}): AudienceDoc => ({ audience: cleanAudience(audience), topics: DEFAULT_TOPICS });
const ids = (s: Set<number>) => [...s].sort();

test("看得到幾堂：沒設定過的卡片只有事業經營者看得到；只給夥伴的課其他身分永遠看不到", () => {
  const d = doc();
  assert.deepEqual([ids(seenBy(BOOK, d, "partner")), ids(seenBy(BOOK, d, "consumer")), ids(seenBy(BOOK, d, "outsider"))], [[0, 1, 2, 3, 4], [], []]);
  const open = doc({ consumer: { bands: { "series:s2": true, "brand:b1": true } } });
  assert.deepEqual(ids(seenBy(BOOK, open, "consumer")), [1, 2]);
  assert.deepEqual(countKinds(BOOK, open).consumer, { courses: 2, videos: 4 });
  assert.equal(isNewBand(DEFAULT_AUDIENCE.consumer, "series:s2"), true);
  assert.deepEqual([bandOn("partner", DEFAULT_AUDIENCE.partner, "series:s2"), bandOn("consumer", DEFAULT_AUDIENCE.consumer, "series:s2")], [true, false]);
});
test("額外可看只開一章，那一堂也會出現；排除比額外優先", () => {
  assert.deepEqual(ids(seenBy(BOOK, doc({ consumer: { extra: ["block:B0"] } }), "consumer")), [0]);
  assert.deepEqual(ids(seenBy(BOOK, doc({ consumer: { extra: ["block:B0"], deny: ["course:0"] } }), "consumer")), []);
});
test("說得出為什麼看不到；每一類有幾支影片", () => {
  const d = doc({ consumer: { bands: { "series:s1": true, "series:s2": true }, topics: { char: false }, deny: ["course:0"], heads: { brands: false } } });
  const why = [0, 1, 2, 3, 4].map((i) => whyHidden(BOOK, d, "consumer", i));
  assert.deepEqual(why, ["這一堂放在「排除」裡", "內容種類「公益」沒有開", "找課的「安麗品牌」那一區沒有開", "", "這一堂自己設定只給「寰宇夥伴」看"]);
  assert.equal(whyHidden(BOOK, doc(), "outsider", 1), "「公益系列」這張卡是新的，還沒有設定要不要開");
  assert.deepEqual([...topicVideos(BOOK, DEFAULT_TOPICS)], [["char", 2], ["brand", 2], ["biz", 2]]);
});
test("影響幾堂：多了哪幾堂、少了哪幾堂；同一堂只算一次；說得出改了什麼", () => {
  const a = doc({ consumer: { bands: { "series:s2": true } }, outsider: { bands: { "series:s2": true } } });
  const b = doc({ consumer: { bands: { "series:s2": false, "brand:b1": true } }, outsider: { bands: { "series:s2": false }, topics: { char: false } } });
  const x = impactOf(BOOK, a, b);
  assert.deepEqual([x.consumer, x.outsider, x.partner], [{ more: [2], less: [1] }, { more: [], less: [1] }, { more: [], less: [] }]);
  assert.equal(impactCount(x), 2);
  assert.equal(audienceDiff(BOOK, a, b), "安麗會員消費者：看不到「公益系列」、安麗會員消費者：看得到「紐崔萊」、無安麗會員：看不到「公益系列」…等 6 項");
  assert.equal(audienceDiff(BOOK, a, a), "");
  // 短影音的支數用「他自己看得到的影片」算：消費者只看得到公益系列，所以固定 10 支也還是只有公益。
  const reel = { ...a, topics: setWant(a.topics, "partner", "char", { n: 40 }) };
  assert.equal(audienceDiff(BOOK, a, reel), "安麗事業經營者短影音「公益」25 支 → 40 支");
  assert.equal(audienceDiff(BOOK, a, { ...a, topics: { ...a.topics, groups: a.topics.groups.slice(1) } }), "刪掉內容種類「培訓・事業」");
});
test("短影音只從看得到的課裡抽；0 支的說得出原因", () => {
  const d = doc({ consumer: { bands: { "series:s2": true } } });
  assert.equal(reelPlan(BOOK, d, "consumer").rows.find((r) => r.group.id === "char")!.n, 100);
  assert.equal(whyNone(BOOK, d, "consumer", "char"), "");
  assert.equal(whyNone(BOOK, d, "consumer", "brand"), "有 2 支影片，但是所屬的課這種身分都看不到");
  assert.equal(whyNone(BOOK, d, "consumer", "found"), "目前沒有影片屬於這一類");
  assert.equal(whyNone(BOOK, doc({ outsider: { bands: { "series:s1": true } } }), "outsider", "biz"), "已經設成不出現");
  assert.equal(whyNone(BOOK, doc({ partner: { topics: { char: false } } }), "partner", "char"), "上面「內容種類」把這一類關掉了");
});
test("試滑：只出現看得到的、照比例、不重複、同一堂不連著", () => {
  let k = 0;
  const rnd = () => ((k = (k * 16807 + 11) % 2147483647) / 2147483647) || 0.3;
  const got = trySlide(BOOK, doc(), "partner", 6, rnd);
  assert.equal(new Set(got.map((x) => x.i)).size, 6);
  got.slice(1).forEach((x, i) => assert.notEqual(BOOK.lessons[x.i]!.c, BOOK.lessons[got[i]!.i]!.c));
  assert.deepEqual(trySlide(BOOK, doc(), "consumer", 6, rnd), [], "什麼都看不到就一支也沒有");
});
test("照抄別種身分：兩邊都一樣，而且改一邊不會動到另一邊", () => {
  const d = copyKind(doc({ consumer: { bands: { "series:s2": true } } }), "consumer", "outsider");
  assert.deepEqual(ids(seenBy(BOOK, d, "outsider")), [1]);
  d.audience.outsider.bands["series:s2"] = false;
  assert.equal(d.audience.consumer.bands["series:s2"], true);
});
