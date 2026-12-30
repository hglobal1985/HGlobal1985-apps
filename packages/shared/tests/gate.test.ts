import assert from "node:assert/strict";
import { test } from "node:test";
import { type Audience, DEFAULT_AUDIENCE, type GateCourse, type GateFacts, type GateLesson, cleanAudience, codeOpen, fits, gate, gateCenterFile, type KindState, kindSwitch, mustEnroll, openRule, reelAllows, scopeNoLogin } from "../src/gate.ts";
import { UPGRADING_MSG } from "../src/errors.ts";
import { type Viewer, WATCH_KINDS, type WatchKind } from "../src/member.ts";

const who = (o: Partial<Viewer> = {}): Viewer => ({ id: "m1", code: null, name: "林示範", avatar: null, kind: "partner", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null, registered: true, state: "ok", ver: 1, sid: "s", unsure: false, needsSetup: false, waiting: [], badgeSet: null, ...o });
const course = (o: Partial<GateCourse> = {}): GateCourse => ({ id: "c1", status: "published", head: "courses", series: "s1", brands: [], topics: [], scope: "all", minLevel: 0, minRankName: null, presidentOk: false, needsEnroll: false, paid: false, ...o });
const lesson = (o: Partial<GateLesson> = {}): GateLesson => ({ id: "l1", blockId: "b1", brands: [], topics: [], ...o });
const aud = (o: Partial<Audience> = {}): Audience => ({ ...structuredClone(DEFAULT_AUDIENCE), ...o });
const s1on = aud({ consumer: { ...openRule(), bands: { "series:s1": true } }, outsider: { ...openRule(), bands: { "series:s1": true } }, guest: { ...openRule(), bands: { "series:s1": true } } });
/** 會員三種都開，沒有打開「公開免登入」。 */
const members: Audience = { ...s1on, guest: openRule() };
const guest = null;
const consumer = who({ kind: "consumer" });
const outsider = who({ kind: "outsider" });
const partner = who();
const none: GateFacts = {};

// 誰 × 哪一種課 → 會不會出現、打不打得開、原因
const table: [string, Viewer | null, GateCourse, GateLesson | null, GateFacts, Audience, boolean, boolean, string | null][] = [
  ["新的系列：事業經營者看得到", partner, course(), null, none, aud(), true, true, null],
  ["新的系列：會員消費者看得到標題，打不開", consumer, course(), null, none, aud(), true, false, "audience"],
  ["新的系列：訪客看得到標題，說請先登入", guest, course(), null, none, aud(), true, false, "login"],
  ["開給會員消費者的系列", consumer, course(), null, none, s1on, true, true, null],
  ["打開公開免登入的系列，沒登入也看得到", guest, course(), null, none, s1on, true, true, null],
  ["只開給無安麗會員的系列：登入了看得到", outsider, course(), null, none, members, true, true, null],
  ["只開給無安麗會員的系列：沒登入的要先登入", guest, course(), null, none, members, true, false, "login"],
  ["整列關掉：看得到標題，打不開", outsider, course(), null, none, aud({ outsider: { ...openRule(), heads: { ...openRule().heads, courses: false }, bands: { "series:s1": true } } }), true, false, "audience"],
  ["沒有系列也沒有品牌：看那一列有沒有開", consumer, course({ series: null }), null, none, aud(), true, true, null],
  ["品牌館看品牌", consumer, course({ head: "brands", brands: ["b9"], series: "s1" }), null, none, aud({ consumer: { ...openRule(), bands: { "brand:b9": true } } }), true, true, null],
  ["排除最優先", partner, course(), null, none, aud({ partner: { ...openRule(), extra: ["course:c1"], deny: ["course:c1"] } }), true, false, "audience"],
  ["額外可看贏過系列沒開", consumer, course(), null, none, aud({ consumer: { ...openRule(), extra: ["course:c1"] } }), true, true, null],
  ["內容種類關掉：整門課都打不開", partner, course({ topics: ["biz"] }), null, none, aud({ partner: { ...openRule(), topics: { biz: false } } }), true, false, "audience"],
  ["內容種類關掉：只有那一支打不開", partner, course(), lesson({ topics: ["char", "biz"] }), none, aud({ partner: { ...openRule(), topics: { biz: false } } }), true, false, "audience"],
  ["只開一支教材", consumer, course(), lesson(), none, aud({ consumer: { ...openRule(), extra: ["lesson:l1"] } }), true, true, null],
  ["總部什麼都看得到", who({ roles: [{ role: "secretary", unit: null }] }), course({ status: "draft" }), null, none, aud(), true, true, null],
  ["總部不用報名", who({ roles: [{ role: "secretary", unit: null }] }), course({ needsEnroll: true, minLevel: 9 }), null, none, aud(), true, true, null],
  ["可以編這一堂的人不用報名", partner, course({ needsEnroll: true, minLevel: 9 }), null, { staff: true }, aud(), true, true, null],
  ["改成收費以前就加入的，不用報名", who({ joined: "2026-12-01" }), course({ paid: true, needsEnroll: true, freeTo: "2026-12-01" }), null, none, aud(), true, true, null],
  ["改成收費以前就加入的，獎銜還是要合", who({ joined: "2026-12-01" }), course({ paid: true, needsEnroll: true, freeTo: "2026-12-05", minLevel: 5 }), null, none, aud(), true, false, "rank"],
  ["改成收費以後才加入的要報名", who({ joined: "2026-12-06" }), course({ paid: true, needsEnroll: true, freeTo: "2026-12-05" }), null, none, aud(), true, false, "enroll"],
  ["還不知道哪天加入的，先當作以前就在", who(), course({ paid: true, needsEnroll: true, freeTo: "2026-12-05" }), null, none, aud(), true, true, null],
  ["沒登入的一樣要先登入報名", guest, course({ paid: true, needsEnroll: true, freeTo: "2026-12-05" }), null, none, s1on, true, false, "enroll"],
  ["寰宇系統創辦人不用報名直接看", who({ founder: true }), course({ needsEnroll: true, minLevel: 9, scope: "link_login" }), null, none, aud(), true, true, null],
  ["下架封存：沒學過的看不到", partner, course({ status: "archived" }), null, none, aud(), false, false, "draft"],
  ["下架封存：學過的照常看，但不出現在清單", partner, course({ status: "archived" }), null, { started: true }, aud(), false, true, null],
  ["沒上架的看不到", partner, course({ status: "draft" }), null, none, aud(), false, false, "draft"],
  ["沒上架但可以編", partner, course({ status: "draft" }), null, { staff: true }, aud(), true, true, null],
  ["自己上台的一定看得到", outsider, course({ minLevel: 9, needsEnroll: true }), null, { mine: true }, aud(), true, true, null],
  ["繳費報名過的，改嚴以後照樣看", consumer, course({ scope: "center", paid: true, needsEnroll: true, minLevel: 9 }), null, { enrolled: true }, aud(), true, true, null],
  ["免費報名過的，改嚴以後照現在的規則", partner, course({ minLevel: 9, needsEnroll: true }), null, { enrolled: true }, aud(), true, false, "rank"],
  ["所有會員：訪客看得到標題，先登入", guest, course({ scope: "members" }), null, none, s1on, true, false, "login"],
  ["寰宇夥伴：消費者看得到標題，打不開", consumer, course({ scope: "hglobal" }), null, none, s1on, true, false, "partner"],
  ["中心會員：沒有中心的看得到標題，打不開", partner, course({ scope: "center" }), null, none, aud(), true, false, "center"],
  ["中心會員：有中心就看得到", who({ center: { id: "u1", name: "示範一中心" } }), course({ scope: "center" }), null, none, aud(), true, true, null],
  ["私密連結：不在清單裡", partner, course({ scope: "link_login" }), null, none, aud(), false, false, "link"],
  ["私密連結：有連結就打得開，但不出現在清單", partner, course({ scope: "link_login" }), null, { byLink: true }, aud(), false, true, null],
  ["私密連結要登入", guest, course({ scope: "link_login" }), null, { byLink: true }, s1on, false, false, "login"],
  ["獎銜不夠", partner, course({ minLevel: 5, minRankName: "白金" }), null, none, aud(), true, false, "rank"],
  ["會長不受獎銜限制", who({ roles: [{ role: "president", unit: "u1" }] }), course({ minLevel: 5, presidentOk: true }), null, none, aud(), true, true, null],
  ["要報名", partner, course({ needsEnroll: true }), null, none, aud(), true, false, "enroll"],
  ["報名審核中", partner, course({ needsEnroll: true }), null, { pending: true }, aud(), true, false, "pending"],
  ["報名通過", partner, course({ needsEnroll: true }), null, { enrolled: true }, aud(), true, true, null],
  ["獎銜不夠的訪客：說要登入和獎銜", guest, course({ minLevel: 5, minRankName: "白金" }), null, none, s1on, true, false, "login"],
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
  // 還沒上架、已經下架的不一樣：照平常當作沒有這一堂，不可以因為查不到身分就露出標題。
  for (const status of ["draft", "archived"] as const) assert.equal(gate(who({ unsure: true }), course({ status }), null, none, aud()).why, "draft", status);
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
test("以前存的三種身分，換成四種以後看到的不變：沒登入的照抄「無安麗會員」", () => {
  const old = cleanAudience({ outsider: { bands: { "series:s1": true }, deny: ["course:c9"] } });
  assert.deepEqual(old.guest, old.outsider);
  assert.equal(gate(guest, course(), null, none, old).open, true);
  const split = cleanAudience({ ...old, guest: openRule() });
  assert.deepEqual([gate(guest, course(), null, none, split).open, gate(outsider, course(), null, none, split).open], [false, true], "分開設過的，各照各的");
});
test("公開免登入和其他三種連動：打開就全部打開；關掉任何一種就不算公開", () => {
  const at = (on: string[], own: string[] = []) => Object.fromEntries(WATCH_KINDS.map((k) => [k, { on: on.includes(k), own: own.includes(k), plain: k === "partner" }])) as Record<WatchKind, KindState>;
  assert.deepEqual(kindSwitch(at(["partner"]), "guest", true), { consumer: "show", outsider: "show", guest: "show" });
  assert.deepEqual(kindSwitch(at([...WATCH_KINDS]), "consumer", false), { consumer: "plain", guest: "plain" });
  assert.deepEqual(kindSwitch(at([...WATCH_KINDS]), "guest", false), { guest: "plain" });
  assert.deepEqual(kindSwitch(at(["partner"]), "consumer", true), { consumer: "show" });
  assert.deepEqual(kindSwitch(at(["partner"]), "partner", false), { partner: "hide" });
  assert.deepEqual([scopeNoLogin("all"), scopeNoLogin("link_guest"), scopeNoLogin("members")], [true, true, false]);
});
test("短影音只看身分和上架，不看獎銜和報名", () => {
  assert.equal(reelAllows("consumer", course({ minLevel: 9, needsEnroll: true }), lesson(), s1on), true);
  assert.equal(reelAllows("consumer", course({ scope: "link_guest" }), lesson(), s1on), false);
  assert.equal(reelAllows("consumer", course(), lesson(), aud()), false);
});
test("要不要報名：有定價、指定邀請、開了邀請碼、手動設的；教材清單只有指定邀請的才要", () => {
  const x = { kind: "course", paid: false, inviteOnly: false, codeOn: false, enrollOn: false };
  assert.equal(mustEnroll(x), false);
  for (const k of ["paid", "inviteOnly", "codeOn", "enrollOn"] as const) {
    assert.equal(mustEnroll({ ...x, [k]: true }), true, k);
    assert.equal(mustEnroll({ ...x, kind: "list", [k]: true }), k === "inviteOnly", k);
  }
});
test("邀請碼：沒設過的，指定邀請而且有碼才算開著；設過的照設的", () => {
  assert.deepEqual([codeOpen({ on: null, inviteOnly: true, code: "A1" }), codeOpen({ on: null, inviteOnly: true, code: " " }), codeOpen({ on: null, inviteOnly: false, code: "A1" })], [true, false, false]);
  assert.deepEqual([codeOpen({ on: false, inviteOnly: true, code: "A1" }), codeOpen({ on: true, inviteOnly: false, code: "A1" })], [false, true]);
});
test("適不適合他：身分和範圍都合才推薦、通知；獎銜和報名不管", () => {
  assert.deepEqual([fits(partner, course({ minLevel: 9, needsEnroll: true }), none, aud()), fits(consumer, course(), none, aud()), fits(guest, course({ scope: "members" }), none, s1on), fits(partner, course({ scope: "link_login" }), none, aud())], [true, false, false, false]);
  assert.equal(gate(consumer, course(), null, none, aud()).text, "限安麗事業經營者觀看");
});
test("中心自己的附件：只看放上去時選的那一格；管這個中心的人直接打開", () => {
  const why = (v: Viewer | null, scope: "hglobal" | "center" | "members", staff = false) => gateCenterFile(v, scope, staff).why;
  assert.deepEqual([why(guest, "members"), why(consumer, "members"), why(consumer, "hglobal"), why(partner, "hglobal")], ["login", null, "partner", null]);
  assert.deepEqual([why(partner, "center"), why(consumer, "center", true), why(who({ founder: true, center: null }), "center")], ["center", null, null]);
  assert.equal(why(who({ kind: "consumer", unsure: true }), "hglobal"), "busy");
});
