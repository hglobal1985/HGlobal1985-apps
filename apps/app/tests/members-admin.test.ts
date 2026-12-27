/** 後台「人」的純計算：審核怎麼排、旁邊寫什麼；會員清單的篩選和排序；夫妻合起來怎麼寫。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PersonRow, ProfileView, Review } from "@shared/id-api.ts";
import { type BookLine, decode, lineOfRow, readBook, toCsv } from "../src/features/admin/members/book/csv.ts";
import { pairOfCouple, pairOfProfile, together } from "../src/features/admin/members/couples/pair.ts";
import { backSay, whoSay } from "../src/features/admin/members/changes/say.ts";
import { bodyOf, countOf, lineOf, marksOf, NONE, sorted } from "../src/features/admin/members/people/filters.ts";
import { suggested, usedBy } from "../src/features/admin/members/names/say.ts";
import { byMember, hintsOf } from "../src/features/admin/members/reviews/asks.ts";

const NO = { book: null, sameNumber: [], invitedBy: null, platinum: null, diamond: null, spouse: null };
const ask = (id: string, member: string, field: Review["field"], since: string, hints: Partial<Review["hints"]> = {}): Review => ({
  id, field, member: { id: member, name: member, avatar: null, code: null, numbers: [], center: null, rank: null, joined: since }, from: null, to: "x", since, unit: null, hints: { ...NO, ...hints },
});
test("審核：同一個人的兩件排在一起，等最久的在最前面", () => {
  const list = byMember([ask("3", "乙", "rank", "2026-12-03"), ask("2", "甲", "rank", "2026-12-02"), ask("1", "甲", "center", "2026-12-04")]);
  assert.deepEqual(list.map((a) => [a.member.id, a.since, a.items.map((x) => x.id)]), [["甲", "2026-12-02", ["2", "1"]], ["乙", "2026-12-03", ["3"]]]);
});
test("審核：旁邊的對照，編號一樣要提醒；沒有的就不寫", () => {
  assert.deepEqual(hintsOf({ hints: NO }), [{ tone: "plain", text: "人名簿沒有他" }]);
  const all = hintsOf({
    hints: { book: { id: "b", name: "甲", rank: "鑽石", center: null }, sameNumber: [{ id: "c", name: "丙" }], invitedBy: { id: "d", name: "丁", sameCenter: true }, platinum: "戊", diamond: null, spouse: "己" },
  });
  assert.deepEqual(all.map((x) => x.text), ["人名簿有他：鑽石", "編號和 丙 一樣", "丁邀請（同一個中心）", "上手白金 戊", "配偶 己"]);
  assert.deepEqual(all.map((x) => x.tone), ["good", "warn", "good", "plain", "plain"]);
});

const person = (v: Partial<PersonRow>): PersonRow => ({
  id: "x", name: "王範例", avatar: null, code: null, registered: true, state: "ok", identity: "business", kind: "partner", passed: true, legacy: false, center: null, unit: null, system: null, rank: null, rankCode: null, rankLevel: 0,
  titles: [], since: null, platinum: null, diamond: null, meeting: null, spouse: null, roles: [], joined: "2026-01-01", seen: null, setup: true, founder: false, ...v,
});
test("會員清單：沒選的不送；停用的另外看；獎銜換成第幾級", () => {
  const level = (r: string) => ({ Diamond: 60 })[r];
  assert.deepEqual(bodyOf(NONE, level), {});
  assert.deepEqual(bodyOf({ ...NONE, text: " 王 ", kind: "partner", unit: "u1", min: "Diamond", only: "off" }, level), { text: "王", kinds: ["partner"], units: ["u1"], minLevel: 60, state: "off" });
  assert.deepEqual(bodyOf({ ...NONE, only: "legacy", lack: "avatar", min: "沒有這個" }, level), { lack: "avatar", legacy: true });
  assert.equal(countOf({ ...NONE, text: "王", kind: "partner", unit: "u1", only: "off" }), 2, "打的字和身分看得到，不算");
});
test("會員清單：排序時沒填的排最後，一樣的照名字", () => {
  const list = [person({ id: "a", name: "甲", center: null, rankLevel: 5 }), person({ id: "b", name: "乙", center: "二中心", rankLevel: 9 }), person({ id: "c", name: "丙", center: "一中心", since: "2010" })];
  assert.equal(sorted(list, "center").at(-1)!.id, "a");
  assert.equal(sorted(list, "rank")[0]!.id, "b");
  assert.equal(sorted(list, "since")[0]!.id, "c");
});
test("會員清單：名字下面那一行、右邊的膠囊", () => {
  assert.equal(lineOf(person({ center: "示範一中心", rank: "鑽石" })), "示範一中心・鑽石");
  assert.equal(lineOf(person({ kind: "outsider" })), "訪客（無安麗會員）");
  assert.equal(lineOf(person({})), "還沒填資料");
  assert.deepEqual(marksOf(person({ state: "off", setup: false, roles: [{ role: "reviewer", unit: "u1" }, { role: "reviewer", unit: "u2" }] })).map((m) => m.label), ["已停用", "審核員", "資料沒填完"]);
});
test("夫妻：誰寫前面、短名、自己取的稱呼", () => {
  const pair = pairOfCouple({ id: "d", people: [{ id: "a", name: "王範例", display: "王範例", short: "範例", avatar: null, registered: true, rank: null, center: null }, { id: "b", name: "林示範", display: "林示範", short: null, avatar: null, registered: true, rank: null, center: null }], label: null, custom: null, first: "b", mode: "shared", rank: null, at: "2026-12-01", by: "member" })!;
  assert.equal(together(pair), "林示範&範例");
  assert.equal(together({ ...pair, first: "a" }), "範例&林示範");
  assert.equal(together({ ...pair, label: "示範夫婦" }), "示範夫婦");
  assert.equal(pairOfProfile({ id: "a", name: "王範例", couple: null } as unknown as ProfileView), null);
});
test("紀錄：改到很多人時只寫前兩位；退回時後來又改過的留著", () => {
  const m = (name: string) => ({ id: name, name });
  assert.equal(whoSay({ members: [m("甲")], people: 1 }), "甲");
  assert.equal(whoSay({ members: [m("甲"), m("乙"), m("丙")], people: 40 }), "甲、乙等 40 位");
  assert.equal(backSay({ back: 3, kept: 0 }), "退回了");
  assert.match(backSay({ back: 3, kept: 2 }), /2 項後來又改過/);
  assert.match(backSay({ back: 0, kept: 0 }), /沒有東西要退回/);
});
test("人名簿試算表：匯出的檔直接匯入回來一模一樣（逗號、引號、換行）", () => {
  const lines: BookLine[] = [{ name: '王"範例', aliases: "王老師、Wang", titles: "講師, 主任", center: "示範一中心" }, { name: "林示範", since: "2015", non_amway: "是" }];
  assert.deepEqual(readBook(toCsv(lines)), { lines, unknown: [] });
  assert.ok(toCsv(lines).startsWith("\uFEFF名字,其他寫法,真實姓名"));
  assert.equal(lineOfRow(person({ aliases: ["甲", "乙"], titles: ["講師"], identity: "non_amway" })).aliases, "甲、乙");
});
test("人名簿試算表：欄名順序不拘、舊檔的欄名也認得、從 Excel 貼上用 Tab；認不得的欄告訴他", () => {
  assert.deepEqual(readBook("獎銜\t名字\t電話\t加入日期\r\n鑽石\t王範例\t09\t2015\r\n\t\t\t\n"), { lines: [{ rank: "鑽石", name: "王範例", since: "2015" }], unknown: ["電話"] });
  assert.equal(readBook("獎銜,中心\n鑽石,一中心"), null, "沒有名字這一欄");
  for (const head of ["傳統職業", "職稱", "職業/職稱"]) assert.deepEqual(readBook(`名字,${head}\n王範例,老師`), { lines: [{ name: "王範例", titles: "老師" }], unknown: [] }, `欄名「${head}」要認得`);
  assert.ok(toCsv([]).split("\r\n", 1)[0]!.includes("傳統職業"), "匯出寫新的名字");
  assert.equal(decode(new Uint8Array([0xa6, 0x57, 0xa6, 0x72]).buffer), "名字", "Excel 存成 Big5 的也讀得出來");
});
test("認名字：全部照建議只送有建議的；誰這樣填", () => {
  const x = { norm: "a", text: "王範例", n: 1, kinds: ["上手白金"], by: ["甲"], suggest: null, reason: null, options: [] };
  assert.deepEqual(suggested([x, { ...x, norm: "b", suggest: { id: "m", name: "王範例", sub: "", registered: true } }]), [{ norm: "b", to: "m" }]);
  assert.equal(usedBy(x), "上手白金・甲這樣填");
  assert.equal(usedBy({ ...x, n: 9, by: ["甲", "乙", "丙"], kinds: ["上手白金", "上手鑽石"] }), "上手白金、上手鑽石・甲、乙等 9 位這樣填");
});
