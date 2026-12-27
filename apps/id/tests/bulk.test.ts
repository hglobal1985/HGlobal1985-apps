/** 批次修改會員資料：先看、一段一段存、整批復原、單獨退回；規則和改一位時一樣。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { BULK, type BulkDone, type BulkPick, type BulkPlan, type BulkWhy } from "../../../packages/shared/src/bulk.ts";
import { type Change, IDENTITY_LABEL } from "../../../packages/shared/src/id-api.ts";
import { PEOPLE, type SeedPerson, U1, U2, U3 } from "../dev/seed.ts";
import { as, bigScans, noticesOf, rowsOf, world, type World } from "./world.ts";

type Me = Awaited<ReturnType<typeof as>>;
const plan = (me: Me, ids: string[], fields: object, identity?: string) => me.ok<BulkPlan>("people/bulk/plan", { ids, set: { fields, ...(identity ? { identity } : {}) } });
const save = (me: Me, p: BulkPlan, fields: object, more: object = {}) => me.ok<BulkDone>("people/bulk/save", { batch: p.batch, ids: p.ids, set: { fields, ...more } });
const says = (l: BulkWhy[]) => Object.fromEntries(l.map((x) => [x.why, x.people.map((y) => y.id).sort()]));
const unitOf = (w: World, id: string) => rowsOf<{ unit: string | null }>(w.roster, "SELECT unit FROM persons WHERE id = ?", id)[0]!.unit;
const rankIn = (w: World, dist: string) => rowsOf<{ rank: string | null }>(w.roster, "SELECT rank FROM dists WHERE id = ?", dist)[0]!.rank;
const up = (w: World, id: string, kind: string) => rowsOf<{ target_id: string | null }>(w.roster, "SELECT target_id FROM uplines WHERE member_id = ? AND kind = ?", id, kind)[0]?.target_id ?? null;
const logs = (w: World, batch: string) => rowsOf<{ member_id: string; n: number }>(w.roster, "SELECT member_id, COUNT(*) AS n FROM changes WHERE batch = ? GROUP BY member_id ORDER BY member_id", batch);
/** 會員資料的那幾張表現在的樣子（比對復原前後）。版本和更新時間本來就會往前走。 */
const data = (w: World) =>
  Object.fromEntries(["persons", "dists", "uplines", "requests", "field_values", "person_codes"].map((t) => [t, rowsOf<Record<string, unknown>>(w.roster, `SELECT * FROM ${t}`).map(({ ver: _v, updated_at: _u, ...x }) => JSON.stringify(x)).sort()]));

test("先看：會改幾位、哪幾位不會改和原因；還沒按發布就什麼都沒寫", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const before = data(w);
  const fields = { education_center: { id: U1 }, upline_diamond: { id: "super" } };
  const p = await plan(boss, ["super", "founder", "partner", "newbie", "outsider", "president", "nobody"], fields);
  assert.deepEqual([p.total, p.ids.sort()], [7, ["newbie", "president"]]);
  assert.deepEqual(p.fields.map((f) => [f.label, f.n]), [["中心", 1], ["上手鑽石", 2]]);
  assert.deepEqual(says(p.skip), { "寰宇系統創辦人的資料不能批次改": ["founder"], "本來就是這樣": ["partner"], "上手鑽石：上手不能選自己或配偶": ["super"], [`中心：${IDENTITY_LABEL.non_amway}沒有這一欄`]: ["outsider"], "找不到，可能剛剛刪除了": [] });
  assert.deepEqual(data(w), before);
  assert.deepEqual(rowsOf(w.roster, "SELECT * FROM changes"), []);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("發布：同一批一個批號、一位一筆紀錄；會員不會收到通知；舊接法的 App 收到「資料變了」", async () => {
  const w = await world();
  w.roster.raw.exec("INSERT INTO app_members (member_id, app, first_at, last_at) SELECT id, 'homework', '2026-01-01', '2026-01-01' FROM persons WHERE registered = 1");
  w.roster.raw.exec(`UPDATE apps SET fields_json = '["rank","education_center","upline_platinum"]' WHERE id = 'homework'`);
  const boss = await as(w, "super");
  const fields = { education_center: { id: U3 }, rank: "Ruby", upline_platinum: { id: "president" } };
  const p = await plan(boss, ["newbie", "sound", "reviewer", "p-guest1"], fields);
  assert.deepEqual(p.ids.sort(), ["newbie", "reviewer", "sound"]);
  const r = await save(boss, p, fields);
  assert.deepEqual([r.batch, r.done.sort(), r.skip], [p.batch, ["newbie", "reviewer", "sound"], []]);
  for (const id of p.ids) assert.deepEqual([unitOf(w, id), rankIn(w, id), up(w, id, "platinum")], [U3, "Ruby", "president"], id);
  assert.deepEqual(logs(w, p.batch).map((x) => x.member_id), ["newbie", "reviewer", "sound"]);
  for (const id of p.ids) assert.deepEqual(noticesOf(w, id), [], `${id} 不應該收到通知`);
  assert.deepEqual(rowsOf<{ member_id: string }>(w.roster, "SELECT member_id FROM hooks ORDER BY member_id").map((x) => x.member_id), ["newbie", "reviewer", "sound"]);
  assert.ok(rowsOf<{ ver: number }>(w.roster, "SELECT ver FROM persons WHERE id = 'newbie'")[0]!.ver > 1);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("重送不重複：同一段再送一次，已經改好的直接算做好，紀錄不會多", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const fields = { rank: "Ruby" };
  const p = await plan(boss, ["newbie", "sound"], fields);
  // 第一段送到一半斷線：只收到其中一位
  await boss.ok("people/bulk/save", { batch: p.batch, ids: ["newbie"], set: { fields } });
  const again = await save(boss, p, fields);
  assert.deepEqual(again.done.sort(), ["newbie", "sound"]);
  const n = logs(w, p.batch);
  await save(boss, p, fields);
  assert.deepEqual(logs(w, p.batch), n);
  // 別人不能接著我的批號改
  await (await as(w, "secretary")).no("people/bulk/save", { batch: p.batch, ids: ["president"], set: { fields } }, "forbidden");
  await boss.no("people/bulk/save", { batch: "1", ids: ["president"], set: { fields } }, "invalid_field");
});

test("夫妻共用獎銜：配偶跟著一起變，沒選到的寫出名字；兩位都選到只改一次", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const one = await plan(boss, ["partner", "newbie"], { rank: "Emerald" });
  assert.deepEqual(says(one.also), { "配偶共用獎銜，會一起變": ["partner2"] });
  const both = await plan(boss, ["partner", "partner2"], { rank: "Emerald" });
  assert.deepEqual([both.ids, says(both.skip), both.also], [["partner"], { "和配偶共用獎銜，會跟著配偶一起變": ["partner2"] }, []]);
  await save(boss, both, { rank: "Emerald" });
  assert.equal(rankIn(w, "couple1"), "Emerald");
  assert.deepEqual(noticesOf(w, "partner2"), []);
  // 配偶是創辦人：不能從這裡連他的獎銜一起改
  w.roster.raw.exec("UPDATE persons SET founder = 1 WHERE id = 'partner2'");
  const beside = await plan(boss, ["partner"], { rank: "Ruby" });
  assert.deepEqual(says(beside.skip), { "獎銜：和寰宇系統創辦人共用獎銜": ["partner"] });
});

test("上手：自己、配偶、互為上手的那一欄不改，其他欄照改；名字有兩位同名要選是哪一位", async () => {
  const w = await world();
  const boss = await as(w, "super");
  // 新人的上手白金是林示範：把林示範的上手白金改成新人，會變成互為上手
  const p = await plan(boss, ["partner", "partner2", "newbie", "sound"], { upline_platinum: { id: "newbie" }, education_center: { id: U2 } });
  assert.deepEqual(p.part.map((x) => [x.label, x.why, x.people.map((y) => y.id).sort()]), [["上手白金", "對方的上手就是他，會變成互為上手", ["partner", "partner2"]]]);
  assert.deepEqual(says(p.skip), { "上手白金：上手不能選自己或配偶": ["newbie"] });
  await save(boss, p, { upline_platinum: { id: "newbie" }, education_center: { id: U2 } });
  assert.deepEqual([unitOf(w, "partner"), up(w, "partner", "platinum"), up(w, "sound", "platinum")], [U2, "president", "newbie"]);
  // 白金、鑽石一起填，選到的人裡面剛好有這兩位：鑽石不會去掛在白金下面
  const two = await plan(boss, ["super", "president", "secretary"], { upline_platinum: { id: "president" }, upline_diamond: { id: "super" } });
  assert.deepEqual(two.part.map((x) => [x.label, x.why, x.people.map((y) => y.id)]), [["上手白金", "上手不能選自己或配偶", ["president"]]]);
  assert.deepEqual([two.ids.sort(), says(two.skip)], [["president", "secretary"], { "上手鑽石：上手不能選自己或配偶": ["super"] }]);
  w.roster.raw.exec("UPDATE persons SET legal_name = '林示範' WHERE id = 'sound'");
  w.roster.raw.exec("INSERT INTO person_names (norm, member_id, name, kind) VALUES ('林示範', 'sound', '林示範', 'legal')");
  const e = await boss.no("people/bulk/plan", { ids: ["reviewer"], set: { fields: { upline_platinum: { id: null, text: "林示範" } } } }, "same_name");
  assert.deepEqual([e.details!.field, (e.details!.choices as unknown[]).length], ["upline_platinum", 2]);
});

test("清空：上手、加入年份可以；中心、獎銜不行；沒有列進來的欄位（電話、名字）一律擋下", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const fields = { upline_diamond: null, join_date: null };
  const p = await plan(boss, ["partner", "newbie"], fields);
  await save(boss, p, fields);
  assert.deepEqual([up(w, "partner", "diamond"), rowsOf(w.roster, "SELECT since FROM persons WHERE id IN ('partner', 'newbie')")], [null, [{ since: null }, { since: null }]]);
  for (const f of [{ education_center: null }, { rank: "" }]) await boss.no("people/bulk/plan", { ids: ["newbie"], set: { fields: f } }, "invalid_field");
  for (const f of [{ phone: "0911" }, { legal_name: "王示範" }, { locale: "en" }]) await boss.no("people/bulk/plan", { ids: ["newbie"], set: { fields: f } }, "not_editable");
  await boss.no("people/bulk/plan", { ids: ["newbie"], set: { fields: {} } }, "nothing");
  await boss.no("people/bulk/plan", { ids: [], set: { fields: { rank: "Ruby" } } }, "nobody");
});

test("權限：總部可以；協助窗口只能改自己負責的人和可以代改的欄位；其他職務、一般會員不行", async () => {
  const w = await world();
  const reviewer = await as(w, "reviewer");
  const p = await plan(reviewer, ["newbie", "partner", "reviewer"], { upline_diamond: { id: "super" }, upline_platinum: { id: "president" } });
  assert.deepEqual([p.ids, says(p.skip)], [["newbie"], { "不是你負責的會員": ["partner", "reviewer"] }]);
  await save(reviewer, p, { upline_diamond: { id: "super" }, upline_platinum: { id: "president" } });
  assert.equal(up(w, "newbie", "diamond"), "super");
  // 送出去的人被換掉也一樣擋
  const r = await reviewer.ok<BulkDone>("people/bulk/save", { batch: p.batch, ids: ["partner"], set: { fields: { rank: "Ruby" } } });
  assert.deepEqual([r.done, says(r.skip), rankIn(w, "couple1")], [[], { "不是你負責的會員": ["partner"] }, "Platinum"]);
  await reviewer.no("people/bulk/plan", { ids: ["newbie"], set: { fields: { country: "JP" } } }, "not_editable");
  await reviewer.no("people/bulk/plan", { ids: ["newbie"], set: { identity: "non_amway", fields: {} } }, "invalid_field");
  // 協助窗口改完還有必填沒填的：和改一位時一樣，那一位不改，寫出缺什麼
  w.roster.raw.exec("DELETE FROM uplines WHERE member_id = 'newbie' AND kind = 'platinum'");
  assert.deepEqual(says((await plan(reviewer, ["newbie"], { rank: "Ruby" })).skip), { "還有幾欄沒填：上手白金": ["newbie"] });
  for (const id of ["president", "partner"]) await (await as(w, id)).no("people/bulk/plan", { ids: ["newbie"], set: { fields: { rank: "Ruby" } } }, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("身分：換成訪客再換回來，公開代碼跟著換；夫妻兩位一起換也對得起來", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const code = (id: string) => rowsOf<{ code: string; kind: string }>(w.roster, "SELECT code, kind FROM person_codes WHERE member_id = ? AND now = 1", id)[0]!;
  const p = await plan(boss, ["partner", "partner2", "newbie", "outsider"], {}, "non_amway");
  assert.deepEqual([p.ids.sort(), says(p.skip)], [["newbie", "partner", "partner2"], { "本來就是這樣": ["outsider"] }]);
  await save(boss, p, {}, { identity: "non_amway" });
  for (const id of p.ids) assert.equal(code(id).kind, "auto", id);
  const back = await plan(boss, ["partner", "partner2", "newbie"], {}, "business");
  await save(boss, back, {}, { identity: "business" });
  assert.deepEqual([code("partner").code, code("partner2").code, code("newbie").code], ["TW1000007-1", "TW1000007-2", "TW1000009"]);
});

test("整批復原：每一位都回到原本的樣子（在等審核的也回來）；復原過就不能再接著改", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const before = data(w);
  const fields = { education_center: { id: U3 }, rank: "Ruby", upline_platinum: { id: "president" }, upline_diamond: { id: "super" }, job_title: ["講師"], join_date: "2020" };
  const p = await plan(boss, ["partner", "partner2", "newbie", "waiting", "sound", "consumer"], fields);
  assert.deepEqual(says(p.also)["正在等審核的會一起收掉，不用再審"], ["waiting"]);
  await save(boss, p, fields);
  assert.notDeepEqual(data(w), before);
  await boss.ok("me/undo", { batch: p.batch });
  assert.deepEqual(data(w), before);
  await boss.no("me/undo", { batch: p.batch }, "undone");
  await boss.no("people/bulk/save", { batch: p.batch, ids: p.ids, set: { fields } }, "undone");
});

test("復原以前又被別人改過：後來改的留著，其他的照樣退回去", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const fields = { rank: "Ruby", education_center: { id: U3 } };
  const p = await plan(boss, ["newbie", "sound"], fields);
  await save(boss, p, fields);
  await (await as(w, "secretary")).ok("people/save", { id: "newbie", fields: { rank: "Emerald" } });
  const r = await boss.ok<{ kept: number }>("me/undo", { batch: p.batch });
  assert.equal(r.kept, 1);
  assert.deepEqual([rankIn(w, "newbie"), unitOf(w, "newbie"), rankIn(w, "sound"), unitOf(w, "sound")], ["Emerald", U2, "Gold_Producer", U1]);
});

test("會員頁「最近改過什麼」看得到自己那幾項，可以單獨退回；整批那一筆寫出每一項是誰的", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const p = await plan(boss, ["newbie", "sound", "reviewer"], { rank: "Ruby" });
  await save(boss, p, { rank: "Ruby" });
  const mine = async (member?: string) => (await boss.ok<{ list: Change[] }>("changes/list", { by: "all", ...(member ? { member } : {}) })).list.find((x) => x.batch === p.batch)!;
  const x = await mine("newbie");
  assert.deepEqual([x.label, x.people, x.members.map((m) => m.id), x.steps, x.more, x.canUndo], ["批次修改會員資料", 3, ["newbie"], [{ field: "獎銜", from: "3%", to: "紅寶石" }], 0, true]);
  assert.deepEqual((await mine()).steps.map((s) => s.who).sort(), ["審核範例", "新人範例", "音控範例"]);
  await boss.ok("changes/undo", { batch: p.batch, member: "newbie" });
  assert.deepEqual([rankIn(w, "newbie"), rankIn(w, "sound")], ["Percent_3", "Ruby"]);
  assert.deepEqual([!!(await mine("newbie")).undone, !!(await mine("sound")).undone, !!(await mine()).undone], [true, false, false]);
  await boss.no("changes/undo", { batch: p.batch, member: "newbie" }, "undone");
  // 剩下的兩位一起退
  await boss.ok("changes/undo", { batch: p.batch });
  assert.deepEqual([rankIn(w, "sound"), !!(await mine()).undone, (await mine()).canUndo], ["Gold_Producer", true, false]);
  // 別的動作不能只退其中一位：帶了也一樣整批退
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

const many = (n: number): SeedPerson[] => [...PEOPLE, ...Array.from({ length: n }, (_, i): SeedPerson => ({ id: `m${String(i).padStart(4, "0")}`, name: `會員${i}號`, rank: "Percent_3", unit: U2, up: { platinum: "partner", diamond: "super" } }))];
test("人很多：全選照篩選條件拿（不是只有第一頁）；超過上限說清楚；一段一段存、整批復原都不漏", async () => {
  const w = await world(many(BULK.most + 5));
  const boss = await as(w, "super");
  assert.match((await boss.no("people/bulk/pick", { where: { units: [U2] } }, "too_many")).message, /一次最多改 500 位/);
  await boss.no("people/bulk/plan", { ids: Array.from({ length: BULK.most + 1 }, (_, i) => `m${i}`), set: { fields: { rank: "Ruby" } } }, "too_many");
  await boss.no("people/bulk/save", { batch: "0195f000-0000-7000-8000-000000000001", ids: Array.from({ length: BULK.at + 1 }, (_, i) => `m${i}`), set: { fields: { rank: "Ruby" } } }, "too_many");
  w.roster.raw.prepare("UPDATE persons SET unit = ? WHERE id >= 'm0400' AND id < 'n'").run(U3);
  const { ids } = await boss.ok<BulkPick>("people/bulk/pick", { where: { units: [U2], maxLevel: 10 } });
  assert.equal(ids.length, 401);
  const before = data(w);
  const fields = { rank: "Ruby", education_center: { id: U1 }, upline_platinum: { id: "president" } };
  const p = await plan(boss, ids, fields);
  assert.equal(p.ids.length, 401);
  for (let i = 0; i < p.ids.length; i += BULK.at) await boss.ok("people/bulk/save", { batch: p.batch, ids: p.ids.slice(i, i + BULK.at), set: { fields } });
  assert.equal(rowsOf<{ n: number }>(w.roster, "SELECT COUNT(*) AS n FROM persons WHERE unit = ? AND id LIKE 'm%'", U1)[0]!.n, 400);
  // 復原分好幾段：第二段斷線，再按一次會接著退完
  const real = w.roster.batch.bind(w.roster);
  let calls = 0;
  w.roster.batch = ((l: never) => (++calls === 2 ? Promise.reject(new Error("斷線")) : real(l))) as typeof w.roster.batch;
  await boss.ask("me/undo", { batch: p.batch });
  w.roster.batch = real;
  assert.notDeepEqual(data(w), before);
  await boss.ok("me/undo", { batch: p.batch });
  assert.deepEqual(data(w), before);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("後台自己加的欄位也可以批次填；全選也收協助窗口的清單", async () => {
  const w = await world();
  w.roster.raw.exec("INSERT INTO fields (key, grp, pos, label, type, custom, active, shown, updated_at) VALUES ('team', 'custom', 10, '組別', 'text', 1, 1, 1, '2026-01-01')");
  const boss = await as(w, "super");
  const p = await plan(boss, ["newbie", "consumer"], { team: "第一組" });
  assert.deepEqual([p.fields[0]!.label, p.ids.length], ["組別", 2]);
  await save(boss, p, { team: "第一組" });
  assert.equal(rowsOf(w.roster, "SELECT * FROM field_values WHERE key = 'team'").length, 2);
  const reviewer = await as(w, "reviewer");
  assert.deepEqual((await reviewer.ok<BulkPick>("people/bulk/pick", { from: "assist", where: {} })).ids, ["newbie"]);
  assert.deepEqual((await reviewer.ok<BulkPick>("people/bulk/pick", { where: {} })).ids.sort(), ["newbie", "reviewer"]);
  await (await as(w, "president")).no("people/bulk/pick", { where: {} }, "forbidden");
});
