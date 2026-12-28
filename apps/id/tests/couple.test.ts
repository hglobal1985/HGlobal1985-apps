/** 會員編號、夫妻、公開代碼。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProfileView } from "../src/members/view.ts";
import { as, bigScans, noticesOf, rowsOf, world, type World } from "./world.ts";

type Got = { profile: ProfileView; batch: string | null };
const codes = (w: World, id: string) => rowsOf<{ code: string; kind: string; now: number }>(w.roster, "SELECT code, kind, now FROM person_codes WHERE member_id = ? ORDER BY code", id).map((x) => `${x.code}:${x.kind}:${x.now}`);

test("會員編號和別人一樣：先問是不是夫妻；說是就馬上綁定，獎銜共用高的、對方收到一則通知", async () => {
  const w = await world();
  const me = await as(w, "newbie"); // 3%，自己的編號 1000009
  const e = await me.no("me/numbers", { numbers: ["1000006"] }, "maybe_couple");
  assert.deepEqual(e.details, { field: "member_number", member: "founder", name: "創辦範例" });
  const { profile: v } = await me.ok<Got>("me/numbers", { numbers: ["1000006", "1000009"], couple: true });
  assert.deepEqual([v.couple?.name, v.couple?.mode, v.fields.rank!.text], ["創辦範例", "shared", "皇冠大使"]);
  assert.deepEqual(v.numbers.map((n) => n.number), ["1000006", "1000009"]);
  assert.deepEqual(noticesOf(w, "founder"), [["couple.bound", "新人範例和你綁定為夫妻了"]]);
  assert.deepEqual([codes(w, "founder"), codes(w, "newbie")], [["TW1000006:old:0", "TW1000006-1:number:1"], ["TW1000006-2:number:1", "TW1000009:old:0"]]);
  // 名片：兩個人都看得到對方
  const cards = await w.call<{ couple: { name: string } }>("card/page", { id: "founder" });
  assert.equal(cards.data.couple.name, "新人範例");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("說不是夫妻：不存，請他再看一次；後台的重複名單會列出來", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  await me.no("me/numbers", { numbers: ["1000006"], couple: false }, "number_taken");
  assert.deepEqual(rowsOf(w.roster, "SELECT a, b, why FROM dup_pairs"), [{ a: "founder", b: "newbie", why: "number" }]);
  assert.deepEqual((await me.ok<Got>("me/profile")).profile.numbers.map((n) => n.number), ["1000009"]);
});

test("任何一方可以解除：獎銜、編號回到自己原本的；分享出去的舊網址永遠指到同一個人", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  await me.ok("me/numbers", { numbers: ["1000006", "1000009"], couple: true });
  const other = await as(w, "founder");
  const { profile: v } = await other.ok<Got>("me/couple", { end: true });
  assert.deepEqual([v.couple, v.fields.rank!.text, v.numbers.map((n) => n.number), v.code], [null, "皇冠大使", ["1000006"], "TW1000006"]);
  const mine = (await me.ok<Got>("me/profile")).profile;
  assert.deepEqual([mine.couple, mine.fields.rank!.text, mine.numbers.map((n) => n.number), mine.code], [null, "3%", ["1000009"], "TW1000009"]);
  assert.deepEqual(noticesOf(w, "newbie").at(-1), ["couple.unbound", "你和創辦範例的夫妻綁定解除了"]);
  const owner = (code: string) => rowsOf<{ m: string }>(w.roster, "SELECT member_id AS m FROM person_codes WHERE code = ?", code)[0]?.m;
  assert.deepEqual([owner("TW1000006-1"), owner("TW1000006-2"), owner("TW1000006"), owner("TW1000009")], ["founder", "newbie", "founder", "newbie"]);
});

test("只填了對方的編號就綁定：解除以後回到自己原本的編號，不會變成沒填", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  const { profile: v } = await me.ok<Got>("me/numbers", { numbers: ["1000006"], couple: true });
  assert.deepEqual(v.numbers.map((n) => n.number), ["1000006"]);
  const { profile: back } = await me.ok<Got>("me/couple", { end: true });
  assert.deepEqual([back.numbers.map((n) => n.number), back.code, back.fields.rank!.text], [["1000009"], "TW1000009", "3%"]);
});

test("各自維持獎銜：顯示自己的；改回共用用高的；寫在一起的名字、順序可以改", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  await me.ok("me/numbers", { numbers: ["1000006"], couple: true });
  assert.equal((await me.ok<Got>("me/couple", { mode: "separate" })).profile.fields.rank!.text, "3%");
  assert.equal((await (await as(w, "founder")).ok<Got>("me/profile")).profile.fields.rank!.text, "皇冠大使");
  assert.equal((await me.ok<Got>("me/couple", { mode: "shared" })).profile.fields.rank!.text, "皇冠大使");
  await me.ok("me/couple", { first: "newbie" });
  const label = () => rowsOf<{ name: string }>(w.roster, "SELECT name FROM person_names WHERE member_id = 'founder' AND kind = 'couple'")[0]?.name;
  assert.equal(label(), "新人範例&創辦範例");
  await me.ok("me/save", { short: "小新" });
  assert.equal(label(), "小新&創辦範例");
  await me.ok("me/couple", { label: "創辦夫妻" });
  assert.equal(label(), "創辦夫妻");
});

test("已經有配偶的人，編號再撞到別人：說清楚，不會綁成三個人", async () => {
  const w = await world();
  const e = await (await as(w, "partner")).no("me/numbers", { numbers: ["1000006"], couple: true }, "number_taken");
  assert.match(e.message, /創辦範例.*陳示範/);
  const e2 = await (await as(w, "newbie")).no("me/numbers", { numbers: ["1000007"], couple: true }, "number_taken");
  assert.match(e2.message, /兩位/);
});

test("會員編號一天最多自己改 3 次；格式不對說清楚；非安麗會員不用填", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  for (const n of ["2000001", "2000002", "2000003"]) await me.ok("me/numbers", { numbers: [n] });
  await me.no("me/numbers", { numbers: ["2000004"] }, "number_edit_limit");
  w.clock.tick(86_401);
  await me.ok("me/numbers", { numbers: ["2000004", { country: "HK", number: "55555" }] });
  assert.deepEqual(codes(w, "newbie"), ["TW1000009:old:0", "TW2000001:old:0", "TW2000002:old:0", "TW2000003:old:0", "TW2000004:number:1"]);
  assert.match((await me.no("me/numbers", { numbers: ["012"] }, "invalid_field")).message, /0 開頭/);
  assert.match((await me.no("me/numbers", { numbers: ["8"] }, "invalid_field")).message, /至少有三個數字/);
  await (await as(w, "outsider")).no("me/numbers", { numbers: ["123"] }, "not_editable");
});

test("消費者可以勾「我不知道我的會員編號」：網址改用系統配的，但不顯示那串數字", async () => {
  const w = await world();
  const v = (await (await as(w, "consumer")).ok<Got>("me/numbers", { unknown: true })).profile;
  assert.deepEqual([v.numbers, v.numberUnknown, v.codeShown], [[], true, false]);
  assert.match(v.code!, /^TW0\d+$/);
});

test("復原綁定夫妻：整批退回去，拆字和代碼重算", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  const { batch } = await me.ok<Got>("me/numbers", { numbers: ["1000006", "1000009"], couple: true });
  const r = await me.ok<{ profile: ProfileView }>("me/undo", { batch });
  assert.deepEqual([r.profile.couple, r.profile.code, r.profile.fields.rank!.text, r.profile.numbers.map((n) => n.number)], [null, "TW1000009", "3%", ["1000009"]]);
  assert.deepEqual(noticesOf(w, "founder"), [], "五秒內復原，對方不會收到通知");
  assert.equal(rowsOf(w.roster, "SELECT 1 FROM person_names WHERE kind = 'couple' AND member_id = 'founder'").length, 0);
  await me.no("me/undo", { batch }, "undone");
});

test("夫妻自己換誰是 -1：單方改就生效，另一位自動變 -2；可以復原；以前分享的網址兩位都找得到", async () => {
  const w = await world();
  const now = (id: string) => codes(w, id).filter((x) => x.endsWith(":1")).map((x) => x.split(":")[0]);
  const me = await as(w, "partner2");
  assert.deepEqual([now("partner"), now("partner2")], [["TW1000007-1"], ["TW1000007-2"]]);
  assert.deepEqual((await me.ok<Got>("me/profile")).profile.couple!.codes, { me: "TW1000007-2", mate: "TW1000007-1" });
  const { batch, profile } = await me.ok<Got>("me/couple", { one: "partner2" });
  assert.deepEqual([profile.code, profile.couple!.codes], ["TW1000007-1", { me: "TW1000007-1", mate: "TW1000007-2" }]);
  assert.deepEqual([now("partner"), now("partner2")], [["TW1000007-2"], ["TW1000007-1"]]);
  assert.deepEqual(noticesOf(w, "partner"), [], "不用對方同意，也不另外發通知");
  // 改別的設定不會又換回去
  await me.ok("me/couple", { label: "示範夫婦" });
  assert.deepEqual(now("partner2"), ["TW1000007-1"]);
  await me.ok("me/undo", { batch });
  assert.deepEqual([now("partner"), now("partner2")], [["TW1000007-1"], ["TW1000007-2"]], "復原：各自回到原本的");
});

test("沒有配偶、或還沒分成 -1 和 -2 的，說清楚不能換", async () => {
  const w = await world();
  await (await as(w, "newbie")).no("me/couple", { one: "newbie" }, "not_coupled");
  const me = await as(w, "partner");
  await me.ok("me/numbers", { numbers: [] });
  assert.equal((await me.ok<Got>("me/profile")).profile.couple!.codes, null);
  await me.no("me/couple", { one: "partner2" }, "one_code");
});

test("編號一樣的兩位：名單先寫好綁定以後誰是 -1、誰是 -2", async () => {
  const w = await world();
  await (await as(w, "newbie")).no("me/numbers", { numbers: ["1000006"], couple: false }, "number_taken");
  w.roster.raw.exec("UPDATE dist_numbers SET number = '1000006' WHERE dist = 'newbie'");
  const boss = await as(w, "super");
  const { list } = await boss.ok<{ list: { why: string; codes?: unknown }[] }>("dups/list");
  assert.deepEqual([list[0]!.why, list[0]!.codes], ["會員編號一樣", { a: "TW1000006-1", b: "TW1000006-2" }]);
  const plan = await boss.ok<{ blocked: string | null }>("merge/plan", { a: "founder", b: "newbie" });
  assert.match(plan.blocked ?? "", /兩位會員，不能合併/, "本名不一樣的兩位，不可以合併");
  await boss.no("merge/do", { kept: "founder", dropped: "newbie", picks: {}, ok: "ok" }, "cannot_merge");
  await boss.ok("couples/bind", { a: "founder", b: "newbie" });
  assert.deepEqual([codes(w, "founder").at(-1), codes(w, "newbie").find((x) => x.endsWith(":1"))], ["TW1000006-1:number:1", "TW1000006-2:number:1"]);
  assert.deepEqual((await boss.ok<{ list: unknown[] }>("dups/list")).list, []);
});

test("人名簿的人有夫妻綁定：併進剛註冊的帳號，綁定、獎銜、編號跟著過去；拆回來恢復原狀", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const a = (await boss.ok<{ id: string }>("book/save", { name: "簿子甲", fields: { rank: "Ruby" } })).id;
  const b = (await boss.ok<{ id: string }>("book/save", { name: "簿子乙" })).id;
  w.roster.raw.exec(`INSERT INTO dist_numbers (dist, pos, country, number, updated_at) VALUES ('${a}', 0, 'TW', '1000077', '2026-12-28')`);
  await boss.ok("couples/bind", { a, b });
  const state = () => rowsOf<{ id: string; dist: string; state: string }>(w.roster, "SELECT id, dist, state FROM persons WHERE id IN ('newbie', ?, ?) ORDER BY id", a, b);
  const before = state();
  const shared = before.find((x) => x.id === b)!.dist;
  const plan = await boss.ok<{ blocked: string | null; fields: { key: string }[] }>("merge/plan", { a: "newbie", b: a, keep: "newbie" });
  assert.deepEqual([plan.blocked, plan.fields.some((f) => f.key === "rank")], [null, false]);
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: a, picks: {}, ok: "ok" });
  assert.deepEqual(state().map((x) => [x.id, x.dist === shared, x.state]).sort(), [[a, false, "gone"], [b, true, "ok"], ["newbie", true, "ok"]].sort());
  const { profile: v } = await (await as(w, "newbie")).ok<Got>("me/profile");
  assert.deepEqual([v.couple?.name, v.fields.rank!.text, v.numbers.map((n) => n.number).sort()], ["簿子乙", "紅寶石", ["1000009", "1000077"]]);
  await boss.ok("merge/undo", { id: merge, ok: "ok" });
  assert.deepEqual(state(), before);
  assert.deepEqual((await (await as(w, "newbie")).ok<Got>("me/profile")).profile.numbers.map((n) => n.number), ["1000009"]);
});
