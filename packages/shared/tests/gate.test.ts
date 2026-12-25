import assert from "node:assert/strict";
import { test } from "node:test";
import { type Audience, DEFAULT_AUDIENCE, type GateCourse, type GateFacts, type GateLesson, cleanAudience, gate, openRule } from "../src/gate.ts";
import { UPGRADING_MSG } from "../src/errors.ts";
import type { Viewer } from "../src/member.ts";

const who = (o: Partial<Viewer> = {}): Viewer => ({ id: "m1", code: null, name: "林示範", avatar: null, kind: "partner", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null, registered: true, state: "ok", ver: 1, sid: "s", unsure: false, needsSetup: false, waiting: [], ...o });
const course = (o: Partial<GateCourse> = {}): GateCourse => ({ id: "c1", status: "published", head: "courses", series: "s1", brands: [], scope: "all", units: ["u1"], minLevel: 0, minRankName: null, presidentOk: false, needsEnroll: false, ...o });
const lesson = (o: Partial<GateLesson> = {}): GateLesson => ({ id: "l1", blockId: "b1", kind: "video", scope: null, ...o });
const aud = (o: Partial<Audience> = {}): Audience => ({ ...structuredClone(DEFAULT_AUDIENCE), ...o });
const s1on = aud({ consumer: { ...openRule(), bands: { "series:s1": true } }, outsider: { ...openRule(), bands: { "series:s1": true } } });
const guest = null;
const consumer = who({ kind: "consumer" });
const outsider = who({ kind: "outsider" });
const partner = who();
const none: GateFacts = {};

// 誰 × 哪一種課 → 會不會出現、打不打得開、原因
const table: [string, Viewer | null, GateCourse, GateLesson | null, GateFacts, Audience, boolean, boolean, string | null][] = [
  ["新的系列：事業經營者看得到", partner, course(), null, none, aud(), true, true, null],
  ["新的系列：會員消費者看不到", consumer, course(), null, none, aud(), false, false, "audience"],
  ["新的系列：訪客看不到，說請先登入", guest, course(), null, none, aud(), false, false, "login"],
  ["開給會員消費者的系列", consumer, course(), null, none, s1on, true, true, null],
  ["開給非安麗會員的系列，訪客也看得到", guest, course(), null, none, s1on, true, true, null],
  ["整列關掉就看不到", outsider, course({ head: "centers" }), null, none, aud(), false, false, "audience"],
  ["沒有系列也沒有品牌：看那一列有沒有開", consumer, course({ series: null }), null, none, aud(), true, true, null],
  ["品牌館看品牌", consumer, course({ head: "brands", brands: ["b9"], series: "s1" }), null, none, aud({ consumer: { ...openRule(), bands: { "brand:b9": true } } }), true, true, null],
  ["排除最優先", partner, course(), null, none, aud({ partner: { ...openRule(), extra: ["course:c1"], deny: ["course:c1"] } }), false, false, "audience"],
  ["額外可看贏過系列沒開", consumer, course(), null, none, aud({ consumer: { ...openRule(), extra: ["course:c1"] } }), true, true, null],
  ["內容種類關掉：影片看不到", partner, course(), lesson(), none, aud({ partner: { ...openRule(), kinds: { ...openRule().kinds, video: false } } }), false, false, "audience"],
  ["只開一支教材", consumer, course(), lesson(), none, aud({ consumer: { ...openRule(), extra: ["lesson:l1"] } }), true, true, null],
  ["總部什麼都看得到", who({ roles: [{ role: "secretary", unit: null }] }), course({ status: "draft" }), null, none, aud(), true, true, null],
  ["沒上架的看不到", partner, course({ status: "draft" }), null, none, aud(), false, false, "draft"],
  ["沒上架但可以編", partner, course({ status: "draft" }), null, { staff: true }, aud(), true, true, null],
  ["自己上台的一定看得到", outsider, course({ minLevel: 9, needsEnroll: true }), null, { mine: true }, aud(), true, true, null],
  ["繳費報名過的，改嚴以後照樣看", consumer, course({ scope: "center" }), null, { enrolled: true, paid: true }, aud(), true, true, null],
  ["所有會員：訪客看得到標題", guest, course({ scope: "members" }), null, none, s1on, true, false, "login"],
  ["寰宇夥伴：消費者看得到標題", consumer, course({ scope: "hglobal" }), null, none, s1on, true, false, "partner"],
  ["同中心：別的中心看不到", who({ center: { id: "u2", name: "示範二中心" } }), course({ scope: "center" }), null, none, aud(), false, false, "center"],
  ["同中心：自己中心看得到", who({ center: { id: "u1", name: "示範一中心" } }), course({ scope: "center" }), null, none, aud(), true, true, null],
  ["私密連結：不在清單裡", partner, course({ scope: "link_login" }), null, none, aud(), false, false, "link"],
  ["私密連結：有連結就打得開，但不出現在清單", partner, course({ scope: "link_login" }), null, { byLink: true }, aud(), false, true, null],
  ["私密連結要登入", guest, course({ scope: "link_login" }), null, { byLink: true }, s1on, false, false, "login"],
  ["獎銜不夠", partner, course({ minLevel: 5, minRankName: "白金" }), null, none, aud(), true, false, "rank"],
  ["會長不受獎銜限制", who({ roles: [{ role: "president", unit: "u1" }] }), course({ minLevel: 5, presidentOk: true }), null, none, aud(), true, true, null],
  ["要報名", partner, course({ needsEnroll: true }), null, none, aud(), true, false, "enroll"],
  ["報名通過", partner, course({ needsEnroll: true }), null, { enrolled: true }, aud(), true, true, null],
  ["教材自己設同中心", partner, course(), lesson({ scope: "center" }), none, aud(), false, false, "center"],
  ["教材開給所有人，課程限會員：照課程", guest, course({ scope: "members" }), lesson({ scope: "all" }), none, s1on, true, false, "login"],
];
for (const [name, v, c, l, f, a, see, open, why] of table) {
  test(name, () => {
    const r = gate(v, c, l, f, a);
    assert.deepEqual([r.see, r.open, r.why], [see, open, why]);
    if (!open) assert.ok(r.text.length > 3);
  });
}

test("會員中心沒回答：不可以說他沒有權限", () => {
  const r = gate(who({ kind: "outsider", unsure: true }), course(), null, none, aud());
  assert.equal(r.why, "busy");
  assert.equal(r.text, UPGRADING_MSG);
});
test("只開了裡面一個區塊時，課程本身也要出現", () => {
  const a = aud({ consumer: { ...openRule(), extra: ["block:b1"] } });
  assert.equal(gate(consumer, course(), null, none, a, new Set(["block:b1"])).see, true);
  assert.equal(gate(consumer, course(), lesson({ id: "l2", blockId: "b2" }), none, a).open, false);
});
test("後台送來的設定會整理乾淨", () => {
  const a = cleanAudience({ consumer: { heads: { courses: false, 亂: true }, bands: { "series:x": true, 壞的: true }, extra: ["course:1", 3, "course:1"], deny: "不是清單" } });
  assert.equal(a.consumer.heads.courses, false);
  assert.deepEqual(a.consumer.bands, { "series:x": true });
  assert.deepEqual(a.consumer.extra, ["course:1"]);
  assert.deepEqual(a.consumer.deny, []);
  assert.equal(a.partner.heads.courses, true);
});
