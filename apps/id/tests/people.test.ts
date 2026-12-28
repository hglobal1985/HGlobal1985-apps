/** 後台「人」：清單、詳情、聯絡資料、停用、刪除、合併拆回、重複的人、接回帳號、夫妻名單。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { NameMatch } from "../../../packages/shared/src/id-api.ts";
import type { ListPage } from "../src/members/people-list.ts";
import type { MergePlan } from "../src/members/merge.ts";
import type { ProfileView } from "../src/members/view.ts";
import { U1, U2 } from "../dev/seed.ts";
import { appLogin, as, bigScans, LINE, noticesOf, oldLogin, partner, rowsOf, U, world, type World } from "./world.ts";

type One = { profile: ProfileView; logins: unknown[]; off: { why: string } | null };
const one = <T>(w: World, sql: string, ...v: string[]) => rowsOf<T>(w.roster, sql, ...v)[0]!;
const p = (w: World, id: string) => one<Record<string, unknown>>(w, "SELECT * FROM persons WHERE id = ?", id);
/** 整個資料庫現在的樣子（比對拆回前後用）。 */
const dump = (w: World, skip: string[] = []) => Object.fromEntries((["roster", "vault"] as const).flatMap((db) => rowsOf<{ name: string }>(w[db], "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations'").filter((t) => !skip.includes(t.name)).map((t) => [t.name, rowsOf(w[db], `SELECT * FROM ${t.name}`).map((x) => JSON.stringify(x)).sort()])));

test("清單：總部看全部、自己中心的只看自己中心；篩選、搜尋、下一頁", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const all = await boss.ok<ListPage>("people/list");
  assert.equal(all.total, 13);
  const x = all.list.find((r) => r.id === "partner")!;
  assert.deepEqual([x.name, x.center, x.rank, x.diamond, x.spouse, x.code], ["林示範", "示範一中心", "白金", "杜示範", "陳示範", "TW1000007-1"]);
  const names = async (q: object) => (await boss.ok<ListPage>("people/list", q)).list.map((r) => r.id).sort();
  assert.deepEqual(await names({ text: "示範", minLevel: 200 }), ["super"]);
  assert.deepEqual(await names({ roles: ["reviewer", "sound"] }), ["reviewer", "sound"]);
  assert.deepEqual(await names({ kinds: ["consumer"] }), ["consumer"]);
  assert.deepEqual(await names({ book: true }), ["p-guest1"]);
  assert.deepEqual(await names({ lack: "name" }), ["fresh"]);
  assert.deepEqual(await names({ waiting: true }), ["waiting"]);
  assert.deepEqual(await names({ coupled: true }), ["partner", "partner2"]);
  const page = await boss.ok<ListPage>("people/list", { limit: 5 });
  const next = await boss.ok<ListPage>("people/list", { limit: 5, after: page.next });
  assert.deepEqual([page.list.length, next.total, next.list[0]!.id > page.list[4]!.id], [5, null, true]);
  // 音控：只看得到自己中心的；沒有職務的看不到
  assert.ok((await (await as(w, "sound")).ok<ListPage>("people/list")).list.every((r) => r.unit === U1));
  await (await as(w, "partner")).no("people/list", {}, "forbidden");
  await (await as(w, "sound")).no("people/one", { id: "newbie" }, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("打英文、數字也比對登入信箱和聯絡信箱；清單不帶信箱，看得到的範圍不變", async () => {
  const w = await world();
  await (await as(w, "partner")).ok("me/save", { fields: { contact_email: "Sample.Mail88@example.com" } });
  const boss = await as(w, "secretary");
  const find = async (text: string, by = boss) => (await by.ok<ListPage>("people/list", { text })).list.map((r) => r.id);
  // 中間的字、大寫、整串都找得到
  assert.deepEqual(await find("mail88"), ["partner"]);
  assert.deepEqual(await find("SAMPLE.MAIL88@EXAMPLE.COM"), ["partner"]);
  assert.ok(!JSON.stringify(await boss.ok("people/list", { text: "mail88" })).includes("example.com"));
  // 登入信箱
  w.vault.raw.prepare("INSERT INTO identities (provider, subject, member_id, email, linked_at) VALUES ('apple', 'sub-mail', 'newbie', 'Login77@example.org', '2026-01-01')").run();
  assert.deepEqual(await find("login77"), ["newbie"]);
  // 只看得到自己中心的職務，用信箱也找不到別中心的人
  const mine = await as(w, "sound");
  assert.deepEqual(await find("mail88", mine), p(w, "partner").unit === U1 ? ["partner"] : []);
  await (await as(w, "partner")).no("people/list", { text: "mail88" }, "forbidden");
});

test("詳情沒有電話生日；按「看聯絡資料」才給，而且留下紀錄", async () => {
  const w = await world();
  await (await as(w, "partner")).ok("me/save", { fields: { phone: "0912345678" } });
  const boss = await as(w, "secretary");
  const x = await boss.ok<One>("people/one", { id: "partner" });
  assert.ok(!JSON.stringify(x).includes("0912345678"));
  assert.equal((await boss.ok<{ phone: string }>("people/private", { id: "partner", why: "對帳" })).phone, "0912345678");
  assert.deepEqual(rowsOf(w.vault, "SELECT member_id, by_id, what, why FROM access_log"), [{ member_id: "partner", by_id: "secretary", what: "contact", why: "對帳" }]);
  await (await as(w, "president")).no("people/private", { id: "partner" }, "forbidden");
});

test("後台直接改：馬上生效、不用審；本人收到一則通知；電話不能代改", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const r = await boss.ok<One & { batch: string }>("people/save", { id: "newbie", fields: { rank: "Platinum", education_center: { id: U1 } } });
  assert.deepEqual([r.profile.fields.rank!.text, r.profile.fields.education_center!.text, r.profile.waiting], ["白金", "示範一中心", []]);
  assert.deepEqual(noticesOf(w, "newbie"), [["me.changed", "杜示範幫你更新了資料"]]);
  await boss.no("people/save", { id: "newbie", fields: { phone: "0911" } }, "forbidden");
  await (await as(w, "president")).no("people/save", { id: "newbie", fields: { rank: "Ruby" } }, "forbidden");
});

test("停用：馬上登不進來；恢復以後要重新登入；不能停用自己、祕書不能停用超級管理員", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  const boss = await as(w, "secretary");
  await boss.ok("people/off", { id: "newbie", why: "測試" });
  assert.equal((await me.ask("me/profile")).status, 401);
  assert.equal((await boss.ok<One>("people/one", { id: "newbie" })).off?.why, "測試");
  assert.deepEqual((await boss.ok<ListPage>("people/list", { state: "off" })).list.map((x) => x.id), ["newbie"]);
  await boss.ok("people/on", { id: "newbie" });
  assert.equal((await me.ask("me/profile")).status, 401, "以前的登入已經作廢");
  await (await as(w, "newbie")).ok("me/profile");
  await boss.no("people/off", { id: "secretary" }, "self");
  await boss.no("people/off", { id: "super" }, "forbidden");
});

test("立刻永久刪除帳號：名字留著，電話、登入方式、其他資料都不見；配偶自動解除；沒有留下記號的 LINE 再來照新會員問；最後一位超級管理員不能刪", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  const ask = (path: string, body: object) => w.call<{ error?: { code: string } }>(path, body, s.token);
  await ask("me/save", { fields: { phone: "0912345678", motto: "再見" } });
  assert.equal((await ask("me/delete", {})).data.error?.code, "not_sure");
  assert.equal((await ask("me/delete", { ok: "ok", now: true })).status, 200);
  assert.equal((await ask("me/profile", {})).status, 401);
  const all = JSON.stringify(dump(w, ["events"]));
  for (const x of ["0912345678", "再見", '"member_id":"partner","kind"']) assert.ok(!all.includes(x), x);
  assert.deepEqual([p(w, "partner").state, p(w, "partner").name, p(w, "partner").legal_name], ["gone", "林示範", "林示範"]);
  assert.deepEqual([p(w, "partner").avatar, p(w, "partner").unit, p(w, "partner").identity, p(w, "partner").setup_at], [null, null, null, null]);
  assert.equal(p(w, "partner2").dist, "partner2");
  assert.deepEqual(noticesOf(w, "partner2"), [["couple.unbound", "你和林示範的夫妻綁定解除了"]]);
  assert.equal(one<{ s: string }>(w, "SELECT state AS s FROM uplines WHERE member_id = 'newbie' AND kind = 'platinum'").s, "text");
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM deletions WHERE member_id = 'partner'").length, 1);
  assert.equal((await w.call("card/page", { id: "partner" })).status, 404);
  // 這次以前就刪除的人沒有登入記號：同一個 LINE 再來沒有人認得，照樣問他以前來過嗎（留下記號以後的見 come-back.test.ts）
  w.vault.raw.exec("DELETE FROM login_marks");
  const to = await w.browser().signIn("line", LINE);
  assert.equal(to.pathname, "/go/new");
  await (await as(w, "super")).no("me/delete", { ok: "ok" }, "last_super_admin");
});

test("合併：先看兩邊差在哪、預設保留先註冊的；擋下的情況說清楚", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const plan = await boss.ok<MergePlan>("merge/plan", { a: "newbie", b: "partner" });
  assert.deepEqual([plan.kept.id, plan.dropped.id, plan.blocked], ["partner", "newbie", null], "有夫妻綁定的那個自動當保留的");
  assert.equal(plan.fields.find((x) => x.key === "rank")?.locked, "保留的帳號和配偶共用獎銜，不能用另一邊的");
  assert.match((await boss.ok<MergePlan>("merge/plan", { a: "partner", b: "newbie", keep: "newbie" })).blocked!, /有夫妻綁定/);
  assert.match((await boss.ok<MergePlan>("merge/plan", { a: "super", b: "newbie", keep: "newbie" })).blocked!, /正在操作的管理員/);
  assert.match((await boss.ok<MergePlan>("merge/plan", { a: "p-guest1", b: "newbie", keep: "p-guest1" })).blocked!, /人名簿的人不能當主帳號/);
  assert.equal((await boss.ok<MergePlan>("merge/plan", { a: "p-guest1", b: "newbie" })).kept.id, "newbie");
  await (await as(w, "secretary")).no("merge/plan", { a: "newbie", b: "waiting" }, "forbidden");
});

test("合併再拆回：登入不作廢、代碼都打得開、上手跟著換；拆回以後兩個資料庫和合併前一模一樣", async () => {
  const w = await world();
  w.logins([{ member: "newbie", provider: "line" }, { member: "waiting", provider: "google", email: "a@example.com" }]);
  const [a, b] = [await as(w, "newbie"), await as(w, "waiting")];
  await a.ok("me/save", { fields: { motto: "甲的" } });
  await b.ok("me/save", { fields: { motto: "乙的", phone: "0922345678", university: "示範大學" } });
  await oldLogin(w, U(1), "app", "waiting", { app: "homework" });
  w.roster.raw.exec("INSERT INTO uplines (member_id, kind, target_id, text, norm, state, updated_at) VALUES ('consumer', 'platinum', 'waiting', '等待範例', '等待範例', 'linked', '')");
  w.clock.tick(60);
  const boss = await as(w, "super");
  await w.exec.drain();
  const skip = ["changes", "events", "hooks", "notices", "merges", "merge_rows", "outbox", "applied", "codes", "dup_pairs", "terms", "name_links"];
  const before = dump(w, skip);
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "waiting", picks: { motto: "dropped" }, ok: "ok" });
  const mine = (await b.ok<{ profile: ProfileView }>("me/profile")).profile;
  assert.deepEqual([mine.id, mine.fields.motto!.text, mine.fields.phone!.text, mine.fields.university!.text], ["newbie", "乙的", "0922345678", "示範大學"], "原本的登入直接變成保留的帳號");
  assert.deepEqual(mine.numbers.map((n) => n.number), ["1000009", "1000012"]);
  assert.equal(rowsOf(w.vault, "SELECT provider FROM identities WHERE member_id = 'newbie'").length, 2);
  assert.equal(one<{ m: string }>(w, "SELECT member_id AS m FROM person_codes WHERE code = 'TW1000012'").m, "newbie");
  assert.equal(one<{ t: string }>(w, "SELECT target_id AS t FROM uplines WHERE member_id = 'consumer'").t, "newbie");
  assert.deepEqual([p(w, "waiting").state, p(w, "waiting").merged_into], ["gone", "newbie"]);
  assert.deepEqual(rowsOf(w.roster, "SELECT 1 FROM requests WHERE state = 'waiting'"), []);
  assert.deepEqual((await boss.ok<{ list: { id: string }[] }>("people/suggest", { text: "等待範例" })).list.map((x) => x.id), ["newbie"], "用以前的名字還找得到人");
  assert.equal(rowsOf<{ k: string }>(w.roster, "SELECT kind AS k FROM events WHERE kind = 'merged' AND member_id = 'waiting' AND other = 'newbie'").length, 1);
  await boss.ok("merge/undo", { id: merge });
  const after = dump(w, skip);
  const strip = (rows: string[]) => rows.map((x) => x.replace(/"(ver|updated_at|seen_at|last_at)":("[^"]*"|\d+|null)/g, ""));
  for (const t of Object.keys(before)) assert.deepEqual(strip(after[t]!), strip(before[t]!), t);
  assert.equal((await b.ok<{ profile: ProfileView }>("me/profile")).profile.id, "waiting");
  await boss.no("merge/undo", { id: merge }, "undone");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("拆回：合併以後又改過的欄位不動；超過七天不能拆", async () => {
  const w = await world();
  const boss = await as(w, "super");
  await (await as(w, "waiting")).ok("me/save", { fields: { motto: "乙的" } });
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  await (await as(w, "newbie")).ok("me/save", { fields: { motto: "後來改的", rank: "Percent_6" } });
  await boss.ok("merge/undo", { id: merge });
  assert.equal((await (await as(w, "newbie")).ok<{ profile: ProfileView }>("me/profile")).profile.fields.motto!.text, "後來改的");
  assert.equal((await (await as(w, "waiting")).ok<{ profile: ProfileView }>("me/profile")).profile.fields.motto!.text, "乙的");
  const again = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  w.clock.tick(8 * 86_400);
  await (await as(w, "super")).no("merge/undo", { id: again.merge }, "too_late");
  // 搬家前在舊系統合併的，沒有留底：清單上看得到，但是不能拆
  w.vault.raw.exec(`INSERT INTO merges (id, kept, dropped, at) VALUES ('old-merge', 'partner', 'fresh', '${w.clock.now.toISOString()}')`);
  const boss2 = await as(w, "super");
  assert.equal((await boss2.ok<{ list: { id: string; canUndo: boolean }[] }>("merge/list")).list.find((x) => x.id === "old-merge")?.canUndo, false);
  await boss2.no("merge/undo", { id: "old-merge" }, "no_copy");
});

test("合併：有一邊按過「登出全部」，另一邊正在用的登入不會被登出", async () => {
  const w = await world();
  const old = await as(w, "newbie");
  w.clock.tick(5);
  const b = await as(w, "waiting");
  w.clock.tick(5);
  await old.ok("session/end", { which: "all" });
  w.clock.tick(5);
  const boss = await as(w, "super");
  await boss.ok("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  const check = await w.call<{ ok: boolean; answer: { signedOutBefore: string | null; signedOut: string[] } }>("session/check", {}, b.token);
  assert.deepEqual([check.data.ok, check.data.answer.signedOutBefore, check.data.answer.signedOut.length], [true, null, 1]);
});

test("人名簿併進會員：其他寫法跟著過去，職務不會多出來", async () => {
  const w = await world();
  const boss = await as(w, "super");
  w.roster.raw.exec("INSERT INTO person_names (norm, member_id, name, kind) VALUES ('外部老師', 'p-guest1', '外部老師', 'alias'); INSERT INTO roles (member_id, role, unit, at) VALUES ('p-guest1', 'reviewer', '" + U2 + "', '')");
  const r = await boss.ok<{ merge: string }>("merge/do", { kept: "outsider", dropped: "p-guest1", picks: { job_title: "dropped" }, ok: "ok" });
  assert.deepEqual((await boss.ok<{ list: { id: string }[] }>("people/suggest", { text: "外部老師" })).list.map((x) => x.id), ["outsider"]);
  const x = (await boss.ok<One>("people/one", { id: "outsider" })).profile;
  assert.deepEqual([x.roles, x.fields.job_title!.text, x.name], [[], "營養師", "朋友範例"]);
  await boss.ok("merge/undo", { id: r.merge });
  assert.deepEqual(rowsOf(w.roster, "SELECT member_id FROM roles WHERE role = 'reviewer' ORDER BY member_id"), [{ member_id: "p-guest1" }, { member_id: "reviewer" }]);
});

test("重複的人：改名字以後自動找；說過不是同一個人就不再列", async () => {
  const w = await world();
  await (await as(w, "newbie")).ok("me/save", { fields: { legal_name: "外部講師範例" } });
  const boss = await as(w, "super");
  const list = (await boss.ok<{ list: { a: { id: string }; b: { id: string }; why: string }[] }>("dups/list")).list;
  assert.deepEqual(list.map((x) => [x.a.id, x.b.id, x.why]), [["newbie", "p-guest1", "名字一樣"]]);
  await boss.ok("dups/different", { a: "p-guest1", b: "newbie" });
  assert.deepEqual((await boss.ok<{ list: unknown[] }>("dups/list")).list, []);
  await (await as(w, "newbie")).ok("me/save", { fields: { legal_name: "新人範例" } });
  await (await as(w, "newbie")).ok("me/save", { fields: { legal_name: "外部講師範例" } });
  assert.deepEqual((await boss.ok<{ list: unknown[] }>("dups/list")).list, []);
});

test("請人幫我接回來：杜杜龍接上以後，他再按一次就進到原本的帳號", async () => {
  const w = await world();
  w.vault.raw.exec("INSERT INTO claims (id, provider, subject, name, note, at) VALUES ('c1', 'line', 'line-new', '新人範例', '示範二中心', '2026-12-25')");
  const boss = await as(w, "super");
  const { list } = await boss.ok<{ list: { id: string; guess: { id: string }[]; opened: unknown }[] }>("claims/list");
  assert.deepEqual([list[0]!.guess.map((x) => x.id), list[0]!.opened], [["newbie"], null]);
  await boss.ok("claims/decide", { id: "c1", member: "newbie" });
  const s = await appLogin(w, w.browser(), "line", { sub: "line-new", name: "x" });
  assert.equal(s.answer.card.id, "newbie");
  assert.deepEqual(noticesOf(w, "newbie"), [["login.linked", "你的帳號加上了LINE登入"]]);
  await boss.no("claims/decide", { id: "c1", member: null }, "done");
});

test("後台綁定夫妻、名單、一鍵解除", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  await boss.ok("couples/bind", { a: "founder", b: "newbie" });
  assert.deepEqual([noticesOf(w, "founder")[0]?.[0], noticesOf(w, "newbie")[0]?.[0]], ["couple.bound", "couple.bound"]);
  type C = { list: { label: string; by: string; people: { id: string }[] }[] };
  const list = (await boss.ok<C>("couples/list")).list;
  assert.deepEqual(list.map((x) => [x.label, x.by]), [["創辦範例&新人範例", "staff"], ["林示範&陳示範", "staff"]]);
  assert.equal((await boss.ok<C>("couples/list", { recent: true, text: "陳" })).list.length, 1);
  await boss.ok("couples/end", { id: "newbie" });
  assert.equal((await boss.ok<C>("couples/list")).list.length, 1);
});

test("綁夫妻可以直接給名字：名冊上有的就是他，沒有的加進人名簿；App 拿一批名字來問各是誰", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const ask = async (...names: string[]) => (await w.call<{ list: NameMatch[] }>("names/match", { names })).data.list;
  const guest = one<{ display: string }>(w, "SELECT display FROM persons WHERE id = 'p-guest1'").display;
  assert.deepEqual(await ask("林示範", guest, "查無此人"), [{ name: "林示範", id: "partner", registered: true, coupled: true }, { name: guest, id: "p-guest1", registered: false, coupled: false }]);
  assert.deepEqual((await w.call<{ list: NameMatch[] }>("names/match", { names: ["林示範", guest], members: true })).data.list.map((x) => x.id), ["partner"], "只看已經註冊的");
  const made = await boss.ok<{ undo: { label: string } }>("couples/bind", { a: { name: guest }, b: { name: "新配偶" } });
  assert.equal(made.undo.label, "已綁定為夫妻");
  const [x, y] = await ask(guest, "新配偶");
  assert.deepEqual([x!.id, x!.coupled, y!.coupled, y!.registered], ["p-guest1", true, true, false]);
  assert.equal(p(w, y!.id!).dist, p(w, "p-guest1").dist);
  w.roster.raw.exec("INSERT INTO person_names (norm, member_id, name, kind) VALUES ('新配偶', 'newbie', '新配偶', 'alias')");
  assert.deepEqual((await ask("新配偶"))[0], { name: "新配偶", id: null, registered: true, coupled: true }, "不只一位這樣叫：不猜是哪一位");
  await boss.no("couples/bind", { a: "consumer", b: { name: "新配偶" } }, "same_name");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});
