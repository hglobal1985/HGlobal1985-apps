/** 後台「人名簿、詞庫、欄位、設定、認名字、社群平台」。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { U1 } from "../dev/seed.ts";
import type { Undecided } from "../../../packages/shared/src/id-api.ts";
import type { BookResult } from "../src/members/book.ts";
import type { NameAsk } from "../src/members/links.ts";
import type { ListPage } from "../src/members/people-list.ts";
import { as, bigScans, rowsOf, world, type World } from "./world.ts";

type Saved = { batch: string; id: string };
const text = (w: World, member: string, name: string, kind = "platinum") => w.roster.raw.prepare("INSERT OR REPLACE INTO uplines (member_id, kind, text, norm, state, updated_at) VALUES (?, ?, ?, ?, 'text', '2026-12-01')").run(member, kind, name, name);
const upline = (w: World, member: string) => rowsOf<{ target_id: string | null; state: string; text: string | null }>(w.roster, "SELECT target_id, state, text FROM uplines WHERE member_id = ? AND kind = 'platinum'", member)[0]!;

test("人名簿：新增、改名留舊名、名字和別人重複會說是誰；整次一起復原，不留下東西", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  const r = await boss.ok<Saved>("book/save", { name: "新講師", aliases: ["新老師"], fields: { job_title: ["藥師"], rank: "Ruby", education_center: { id: U1 }, upline_platinum: { id: "partner" } } });
  const row = async () => (await boss.ok<ListPage>("people/list", { book: true, names: true })).list.find((x) => x.id === r.id);
  assert.deepEqual([(await row())!.titles, (await row())!.rank, (await row())!.center, (await row())!.aliases, (await row())!.platinum], [["藥師"], "紅寶石", "示範一中心", ["新老師"], "林示範&陳示範"]);
  const no = await boss.no("book/save", { name: "新老師" }, "same_name");
  assert.equal(no.message, "「新老師」已經是「新講師」的名字或其他寫法");
  await boss.ok("book/save", { id: r.id, name: "改名講師" });
  assert.deepEqual((await row())!.aliases!.sort(), ["新老師", "新講師"].sort(), "舊名字留成其他寫法");
  await boss.no("book/save", { id: "partner", name: "林示範" }, "is_member");
  await (await as(w, "president")).no("book/save", { name: "別人" }, "forbidden");

  const x = await boss.ok<Saved>("book/save", { name: "按錯的人", fields: { job_title: ["講師"], upline_platinum: { id: "partner" } } });
  await boss.ok("changes/undo", { batch: x.batch });
  for (const [t, col] of [["persons", "id"], ["person_names", "member_id"], ["person_parts", "member_id"], ["person_codes", "member_id"], ["uplines", "member_id"], ["dists", "id"]]) assert.deepEqual(rowsOf(w.roster, `SELECT * FROM ${t} WHERE ${col} = ?`, x.id), [], `${t} 還留著東西`);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("匯入人名簿：新增、只改有填的、沒有變、會員跳過、同名只處理第一筆、寫錯的說原因", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const rows = [
    { name: "匯入甲", titles: "營養師、講師", rank: "白金", since: "2015" },
    { name: "外部講師範例", center: "示範一中心" },
    { name: "林示範", titles: "講師" },
    { name: "匯入甲", titles: "別的" },
    { name: "匯入乙", center: "沒有這個中心" },
    { name: "" },
  ];
  const go = async () => (await boss.ok<{ results: BookResult[] }>("book/import", { rows })).results.map((x) => x.result);
  assert.deepEqual(await go(), ["added", "changed", "skipped", "skipped", "failed", "skipped"]);
  const list = (await boss.ok<ListPage>("people/list", { book: true })).list;
  assert.deepEqual(list.find((x) => x.name === "匯入甲")!.titles, ["營養師", "講師"]);
  assert.deepEqual([list.find((x) => x.id === "p-guest1")!.titles, list.find((x) => x.id === "p-guest1")!.center], [["營養師"], "示範一中心"], "沒填的不動");
  assert.deepEqual((await go()).slice(0, 2), ["same", "same"]);
  await boss.no("book/drop", { id: "partner", ok: "ok" }, "is_member");
  await boss.ok("book/drop", { id: list.find((x) => x.name === "匯入甲")!.id, ok: "ok" });
  assert.ok(!(await boss.ok<ListPage>("people/list", { book: true })).list.some((x) => x.name === "匯入甲"));
});

test("認名字：一個都不自動連；按了才接上，同樣寫法的一起；可以新增到人名簿；AI 只能寫建議", async () => {
  const w = await world();
  const boss = await as(w, "super");
  text(w, "waiting", "審合範例");
  text(w, "reviewer", "陌生人");
  text(w, "sound", "陌生人", "diamond");
  assert.equal((await boss.ok<{ names: number }>("today/count")).names, 2);
  assert.deepEqual((await w.call<Undecided>("today/undecided", {})).data.names.map((x) => x.label), ["陌生人", "審合範例"], "App 的主動提醒看得到還沒決定的");
  // 差一個字的才問 AI；完全沒有像的人不用問
  const open = (await w.call<{ list: { norm: string; options: { id: string }[] }[] }>("names/open", {})).data.list;
  assert.deepEqual(open.map((x) => [x.norm, x.options.some((o) => o.id === "reviewer")]), [["審合範例", true]]);
  await w.call("names/suggest", { list: [{ norm: "審合範例", id: "reviewer", reason: "差一個字，中心一樣" }] });
  assert.deepEqual((await w.call<{ list: unknown[] }>("names/open", {})).data.list, [], "問過的不再問");
  const { list, total } = await boss.ok<{ list: NameAsk[]; total: number }>("names/list");
  const [ask, none] = [list.find((x) => x.norm === "審合範例")!, list.find((x) => x.norm === "陌生人")!];
  assert.deepEqual([total, ask.suggest?.id, ask.reason, none.n, none.suggest], [2, "reviewer", "差一個字，中心一樣", 2, null]);
  assert.equal(upline(w, "waiting").target_id, null, "建議不會自己生效");
  const done = await boss.ok<{ batch: string; done: number }>("names/decide", { list: [{ norm: "審合範例", to: "reviewer" }, { norm: "陌生人", to: "new" }] });
  assert.equal(done.done, 2);
  assert.deepEqual(upline(w, "waiting"), { target_id: "reviewer", state: "linked", text: upline(w, "waiting").text });
  const made = upline(w, "reviewer").target_id!;
  assert.equal((await boss.ok<ListPage>("people/list", { book: true })).list.find((x) => x.id === made)!.name, "陌生人");
  assert.equal(rowsOf<{ target_id: string }>(w.roster, "SELECT target_id FROM uplines WHERE member_id = 'sound'")[0]!.target_id, made, "另一個人填的同一個名字也接上");
  assert.equal((await boss.ok<{ total: number }>("names/list")).total, 0);
  await boss.ok("changes/undo", { batch: done.batch });
  assert.deepEqual([upline(w, "waiting").state, upline(w, "reviewer").target_id], ["text", null]);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("詞庫：改名、合併時會員已經填的一起改；刪掉只是不再提示；順序", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  const me = await as(w, "partner");
  await me.ok("me/save", { fields: { job_title: ["講師", "營養師"], organization: ["示範公司"] } });
  type Terms = { list: { term: string; uses: number }[]; pools: { key: string }[] };
  const terms = async (pool: string) => (await boss.ok<Terms>("terms/list", { pool })).list.map((x) => x.term);
  assert.ok((await terms("job_title")).includes("營養師"));
  const r = await boss.ok<Saved>("terms/save", { pool: "job_title", from: "營養師", to: "健康管理師" });
  const titles = (id: string) => JSON.parse(rowsOf<{ titles_json: string }>(w.roster, "SELECT titles_json FROM persons WHERE id = ?", id)[0]!.titles_json) as string[];
  assert.deepEqual([titles("partner"), titles("p-guest1")], [["講師", "健康管理師"], ["健康管理師"]]);
  assert.ok(!(await terms("job_title")).includes("營養師"));
  await boss.ok("terms/drop", { pool: "job_title", terms: ["講師"] });
  assert.ok(!(await terms("job_title")).includes("講師"));
  assert.deepEqual(titles("partner"), ["講師", "健康管理師"], "已經填的不動");
  await boss.ok("changes/undo", { batch: r.batch });
  assert.deepEqual(titles("partner"), ["講師", "營養師"]);
  await boss.no("terms/save", { pool: "沒有這個", to: "字" }, "not_found");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("欄位：改名稱、排順序、收起來、自己加一個；回到原本的順序", async () => {
  const w = await world();
  const boss = await as(w, "super");
  type Fields = { fields: { key: string; label: string; grp?: string; group?: string; active: boolean }[] };
  const all = async () => (await boss.ok<Fields>("fields/all")).fields;
  const order = async () => (await all()).filter((x) => (x.group ?? x.grp) === "basic").map((x) => x.key);
  const before = await order();
  await boss.ok("fields/order", { group: "basic", keys: [...before].reverse() });
  assert.deepEqual(await order(), [...before].reverse());
  await boss.ok("fields/order", { group: "basic", keys: null });
  assert.deepEqual(await order(), before);
  const made = await boss.ok<{ key: string }>("fields/save", { label: "慣用手", type: "choice", options: ["左手", "右手"], group: "custom" });
  const me = await as(w, "partner");
  await me.ok("me/save", { fields: { [made.key]: "左手" } });
  await me.no("me/save", { fields: { [made.key]: "中間" } }, "invalid_field");
  await boss.ok("fields/save", { key: made.key, active: false });
  await me.no("me/save", { fields: { [made.key]: "右手" } }, "unknown_field");
  await boss.ok("fields/save", { key: "motto", label: "我的座右銘" });
  assert.equal((await all()).find((x) => x.key === "motto")!.label, "我的座右銘");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("社群平台：新增、改名、排順序；有人在用的收起來不刪", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  type Platforms = { list: { key: string; name: string; active: boolean }[] };
  const list = async () => (await boss.ok<Platforms>("platforms/list")).list;
  const n = (await list()).length;
  const r = await boss.ok<{ key: string }>("platforms/save", { name: "新平台" });
  assert.equal((await list()).length, n + 1);
  await boss.ok("platforms/save", { key: r.key, name: "新平台二" });
  await boss.ok("platforms/order", { keys: [r.key] });
  assert.equal((await list())[0]!.name, "新平台二");
  await (await as(w, "partner")).ok("me/links/save", { links: [{ platform: r.key, url: "https://example.com/me" }] });
  await boss.no("platforms/drop", { key: r.key }, "in_use");
  await boss.ok("platforms/save", { key: r.key, active: false });
  assert.equal((await list()).find((x) => x.key === r.key)!.active, false);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("設定：會員消費者要不要先審核；特殊關聯詞打一個、其他的也找得到", async () => {
  const w = await world();
  const boss = await as(w, "super");
  assert.deepEqual(await (await as(w, "secretary")).ok("settings/list"), { consumer_review: false, name_rules: [], keep_days: -1, chief_max: 2 });
  await boss.ok("settings/save", { key: "consumer_review", value: true });
  const me = await as(w, "outsider");
  await me.ok("me/save", { identity: "consumer", fields: {}, numbers: [{ country: "TW", number: "1000099" }] });
  assert.equal(rowsOf(w.roster, "SELECT 1 FROM requests WHERE member_id = 'outsider' AND state = 'waiting'").length, 1);
  const off = await boss.ok<{ released: number }>("settings/save", { key: "consumer_review", value: false });
  assert.equal(off.released, 1);
  assert.equal(rowsOf<{ kind: string }>(w.roster, "SELECT kind FROM persons WHERE id = 'outsider'")[0]!.kind, "consumer");
  await boss.ok("settings/save", { key: "name_rules", value: [["創辦範例", "大老師"]] });
  const found = await (await as(w, "partner")).ok<{ list: { name: string }[] }>("people/suggest", { text: "大老師" });
  assert.ok(JSON.stringify(found).includes("創辦範例"), JSON.stringify(found).slice(0, 300));
  await boss.no("settings/save", { key: "別的", value: 1 }, "not_found");
});

test("學校、科系、是誰介紹：用過的寫法下次會提示；介紹人的名字要打兩個字才提示", async () => {
  const w = await world();
  const me = await as(w, "partner");
  await me.ok("me/save", { fields: { university: "示範大學", university_dept: "資訊系", app_referral: "friend", app_referral_detail: "王範例" } });
  const other = await as(w, "newbie");
  const hint = async (pool: string, text = "") => (await other.ok<{ list: string[] }>("terms/suggest", { pool, text })).list;
  assert.ok((await hint("school")).includes("示範大學"));
  assert.deepEqual(await hint("school", "範大"), ["示範大學"]);
  assert.ok((await hint("dept", "資訊")).includes("資訊系"));
  assert.deepEqual([await hint("app_referral_friend"), await hint("app_referral_friend", "王")], [[], []], "不把別人的名字整排列出來");
  assert.deepEqual(await hint("app_referral_friend", "王範"), ["王範例"]);
  // 換成別的來源，剛剛寫的是誰就清掉
  await me.ok("me/save", { fields: { app_referral: "hglobal_site" } });
  const { profile } = await me.ok<{ profile: { fields: Record<string, { value?: unknown }> } }>("me/profile", {});
  assert.equal(profile.fields.app_referral_detail?.value ?? null, null);
});
