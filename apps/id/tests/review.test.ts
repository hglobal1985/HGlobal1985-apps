/** 審核：誰看得到、按了怎麼變、通知、復原、從來沒人按過的。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProfileView } from "../src/members/view.ts";
import type { Review } from "../src/members/reviews.ts";
import { SYSTEM, U1, U2 } from "../dev/seed.ts";
import { as, bigScans, noticesOf, rowsOf, world } from "./world.ts";

type Got = { profile: ProfileView; batch: string | null };
type Listed = { list: Review[] };
const person = (w: Awaited<ReturnType<typeof world>>, id: string) => rowsOf<{ unit: string | null; kind: string; passed_by: string | null }>(w.roster, "SELECT unit, kind, passed_by FROM persons WHERE id = ?", id)[0]!;

test("看得到哪些：總部看全部、會長只看自己中心、沒有職務的人看不到", async () => {
  const w = await world();
  const sup = await as(w, "super");
  const list = (await sup.ok<Listed>("review/list")).list;
  assert.deepEqual(list.map((x) => [x.member.id, x.field, x.from, x.to]), [["waiting", "center", null, "示範一中心"]]);
  assert.equal(list[0]!.hints.platinum, "林示範&陳示範");
  assert.equal((await (await as(w, "president")).ok<Listed>("review/list")).list.length, 1);
  assert.equal((await (await as(w, "reviewer")).ok<Listed>("review/list")).list.length, 0);
  assert.equal((await (await as(w, "reviewer")).ok<{ waiting: number }>("review/count")).waiting, 0);
  await (await as(w, "partner")).no("review/list", {}, "forbidden");
  await (await as(w, "reviewer")).no("review/decide", { ids: ["req1"], ok: true }, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("同時是總部又是某中心審核員的人：審核清單和數字照樣打得開", async () => {
  const w = await world();
  w.roster.raw.prepare("INSERT INTO roles (member_id, role, unit, at) VALUES ('super', 'reviewer', ?, '2026-12-01T00:00:00.000Z')").run(U1);
  const boss = await as(w, "super");
  assert.equal((await boss.ok<Listed>("review/list")).list.length, 1);
  assert.equal((await boss.ok<{ reviews: number }>("today/count")).reviews, 1);
});

test("按通過：馬上變成寰宇夥伴、通知本人一則；同一件不能再按；按錯可以復原", async () => {
  const w = await world();
  const boss = await as(w, "president");
  const r = await boss.ok<{ batch: string; done: number }>("review/decide", { ids: ["req1"], ok: true });
  assert.equal(r.done, 1);
  assert.deepEqual(person(w, "waiting"), { unit: U1, kind: "partner", passed_by: "review" });
  assert.deepEqual(noticesOf(w, "waiting"), [["review.done", "資料審核通過了"]]);
  await boss.no("review/decide", { ids: ["req1"], ok: false }, "done");
  assert.deepEqual((await boss.ok<{ list: { by: string; to: string }[] }>("review/history")).list.map((x) => [x.by, x.to]), [["會長範例", "中心：示範一中心"]]);
  await boss.ok("me/undo", { batch: r.batch });
  assert.deepEqual(person(w, "waiting"), { unit: null, kind: "outsider", passed_by: null });
  assert.equal((await boss.ok<Listed>("review/list")).list.length, 1, "復原以後又回到等審核");
  assert.deepEqual(noticesOf(w, "waiting"), [], "還沒拿走的通知收回");
});

test("退回：維持原本的，理由寫給本人", async () => {
  const w = await world();
  await (await as(w, "super")).ok("review/decide", { ids: ["req1"], ok: false, why: "中心選錯了" });
  assert.equal(person(w, "waiting").kind, "outsider");
  const body = rowsOf<{ p: string }>(w.roster, "SELECT payload_json AS p FROM notices WHERE member_id = 'waiting'")[0]!.p;
  assert.match(body, /中心選錯了/);
});

test("已經通過的人改中心、獎銜：按之前照舊；重送一樣的不會多一件；改回原本的就取消", async () => {
  const w = await world();
  const me = await as(w, "newbie"); // 示範二中心、3%
  const v = (await me.ok<Got>("me/save", { fields: { education_center: { id: U1 }, rank: "Percent_6" } })).profile;
  assert.deepEqual([v.kind, v.fields.education_center!.text, v.fields.rank!.text, [...v.waiting].sort()], ["partner", "示範二中心", "3%", ["center", "rank"]]);
  await me.ok("me/save", { fields: { education_center: { id: U1 } } });
  const open = () => rowsOf<{ field: string; unit: string }>(w.roster, "SELECT field, unit FROM requests WHERE member_id = 'newbie' AND state = 'waiting' ORDER BY field");
  assert.deepEqual(open(), [{ field: "center", unit: U1 }, { field: "rank", unit: U1 }], "獎銜改由新中心的人看");
  assert.deepEqual((await me.ok<Got>("me/save", { fields: { education_center: { id: U2 } } })).profile.waiting, ["rank"]);
  assert.deepEqual(open(), [{ field: "rank", unit: U2 }], "中心改回來，獎銜又回到原本中心的人看");
});

test("一次按好幾件：中心和獎銜一起過；不能審自己", async () => {
  const w = await world();
  await (await as(w, "newbie")).ok("me/save", { fields: { education_center: { id: U1 }, rank: "Percent_6" } });
  await (await as(w, "president")).ok("me/save", { fields: { rank: "Diamond" } });
  const boss = await as(w, "president");
  const mine = rowsOf<{ id: string }>(w.roster, "SELECT id FROM requests WHERE member_id = 'president'")[0]!.id;
  const list = (await boss.ok<Listed>("review/list")).list;
  assert.deepEqual(list.map((x) => x.member.id).sort(), ["newbie", "newbie", "waiting"], "自己的申請不會列出來");
  await boss.no("review/decide", { ids: [mine], ok: true }, "self");
  const r = await boss.ok<{ done: number; members: string[] }>("review/decide", { ids: list.map((x) => x.id), ok: true });
  assert.deepEqual([r.done, [...r.members].sort()], [3, ["newbie", "waiting"]]);
  assert.equal(rowsOf(w.roster, "SELECT 1 FROM notices WHERE member_id = 'newbie' AND type = 'review.done'").length, 2);
});

test("夫妻共用獎銜：一個人的過了，兩個人一起變，配偶收到通知", async () => {
  const w = await world();
  await (await as(w, "partner")).ok("me/save", { fields: { rank: "Diamond" } });
  const boss = await as(w, "super");
  await boss.ok("review/decide", { ids: (await boss.ok<Listed>("review/list")).list.filter((x) => x.field === "rank").map((x) => x.id), ok: true });
  assert.equal((await (await as(w, "partner2")).ok<Got>("me/profile")).profile.fields.rank!.text, "鑽石");
  assert.deepEqual(noticesOf(w, "partner2"), [["couple.rank", "你的獎銜跟著林示範更新了"]]);
});

test("沒有人負責的中心、中心填「無」：總部每個人收到一則；有人處理了，其他人的標成看過", async () => {
  const w = await world();
  await (await as(w, "fresh")).ok("me/setup", { identity: "business", fields: { legal_name: "王範例", education_system: { id: SYSTEM }, education_center: "無", rank: "無", upline_platinum: "無", upline_diamond: "無" } });
  for (const id of ["super", "secretary"]) assert.deepEqual(noticesOf(w, id), [["review.ask", "王範例等你審核"]], id);
  assert.equal(person(w, "fresh").kind, "outsider", "中心「無」也要有人按過");
  const boss = await as(w, "secretary");
  w.clock.tick(60);
  await boss.ok("review/decide", { ids: (await boss.ok<Listed>("review/list")).list.filter((x) => x.member.id === "fresh").map((x) => x.id), ok: true });
  assert.equal(person(w, "fresh").kind, "partner");
  assert.deepEqual(rowsOf(w.roster, "SELECT payload_json FROM notices WHERE type = 'done'"), [{ payload_json: '{"group":"review:fresh"}' }]);
});

test("從來沒人按過的：總部按「對」就算審過，按「不對」請他重選；沒按之前照舊", async () => {
  const w = await world();
  w.roster.raw.exec("UPDATE persons SET passed_by = 'legacy' WHERE id IN ('partner', 'newbie')");
  const boss = await as(w, "super");
  const a = await boss.ok<{ list: { id: string }[]; total: number }>("review/legacy");
  assert.deepEqual([a.list.map((x) => x.id), a.total], [["newbie", "partner"], 2]);
  await boss.ok("review/legacy/decide", { members: ["partner"], ok: true });
  await boss.ok("review/legacy/decide", { members: ["newbie"], ok: false });
  assert.deepEqual([person(w, "partner").passed_by, person(w, "newbie").kind], ["review", "outsider"]);
  await (await as(w, "president")).no("review/legacy", {}, "forbidden");
});

test("寰宇總部也可以當中心選：通過以後系統算寰宇；總部不能停用、不能併掉、名字不能和中心一樣", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  await me.ok("me/save", { fields: { education_center: "寰宇總部" } });
  const boss = await as(w, "super");
  await boss.ok("review/decide", { ids: (await boss.ok<Listed>("review/list")).list.filter((x) => x.member.id === "newbie").map((x) => x.id), ok: true });
  assert.deepEqual(rowsOf(w.roster, "SELECT unit, system, kind FROM persons WHERE id = 'newbie'"), [{ unit: "hq", system: SYSTEM, kind: "partner" }]);
  await boss.ok("units/save", { id: "hq", active: false });
  assert.deepEqual(rowsOf(w.roster, "SELECT active, parent FROM units WHERE id = 'hq'"), [{ active: 1, parent: null }]);
  await boss.no("units/merge", { from: "hq", to: U1, ok: "ok" }, "invalid_field");
  await boss.no("units/save", { kind: "center", name: "寰宇總部" }, "same_name");
});

test("搬家前照舊看得到的人：後來送的中心被退回，就不能再照舊；自己換身分又換回來，算審過的", async () => {
  const w = await world();
  w.roster.raw.exec("UPDATE persons SET passed_by = 'legacy', unit = NULL WHERE id = 'newbie'");
  await (await as(w, "newbie")).ok("me/save", { fields: { education_center: { id: U1 } } });
  assert.equal(person(w, "newbie").kind, "partner", "還沒有人按之前照舊");
  const boss = await as(w, "super");
  await boss.ok("review/decide", { ids: (await boss.ok<Listed>("review/list")).list.filter((x) => x.member.id === "newbie").map((x) => x.id), ok: false });
  assert.deepEqual([person(w, "newbie").kind, person(w, "newbie").passed_by], ["outsider", null]);
  const me = await as(w, "partner");
  await me.ok("me/save", { identity: "consumer" });
  await me.ok("me/save", { identity: "business" });
  assert.deepEqual([person(w, "partner").kind, person(w, "partner").passed_by], ["partner", "review"]);
});
