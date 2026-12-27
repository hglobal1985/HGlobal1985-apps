/** 名冊窗口：十個函式的格式、身分怎麼算、找不到的人不回、不掃整張表、一趟來回。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { bindTo } from "../../../packages/devkit/src/index.ts";
import { RosterDown, rosterCache, rosterClient } from "../../../packages/member-kit/src/index.ts";
import { U1, U2 } from "../dev/seed.ts";
import { FIND_NAMES } from "../src/members/names.ts";
import { forget, rosterFetch } from "../src/roster/handler.ts";
import { ISSUER, rosterDb } from "./helpers.ts";

const open = (people?: Parameters<typeof rosterDb>[0]) => {
  const db = rosterDb(people);
  const binding = bindTo((req) => rosterFetch(req, { DB: db, ISSUER }));
  return { db, binding, roster: rosterClient(binding, { app: "learn", cache: rosterCache() }) };
};
const ask = async (binding: ReturnType<typeof open>["binding"], name: string, body: unknown, app = "learn") => {
  const r = await binding.fetch(`https://roster/${name}`, { method: "POST", headers: { "x-hg-app": app }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

test("viewer：名片、等審核的欄位、還沒填第一次的資料", async () => {
  const { roster, db } = open();
  const v = await roster.viewer("partner");
  assert.ok(v);
  assert.equal(v.card.name, "林示範");
  assert.equal(v.card.kind, "partner");
  assert.equal(v.card.rank, "Platinum");
  assert.equal(v.card.rankName, "白金");
  assert.equal(v.card.spouse, "partner2");
  assert.equal(v.card.code, "TW1000007-1", "夫妻共用編號：每個人各有自己的");
  assert.equal(v.card.system, "寰宇");
  assert.deepEqual(v.card.center, { id: U1, name: "示範一中心" });
  assert.equal(v.needsSetup, false);
  assert.match(v.card.badge!.url, /^https:\/\/id\.hglobal1985\.com\/badges\/2019_A60_PHOTO\/Platinum\.png\?v=1$/);
  assert.equal(v.card.badge!.display, 34);
  assert.equal(v.card.badge!.ref, 608);

  const w = await roster.viewer("waiting");
  assert.equal(w!.card.kind, "outsider", "中心還沒有人按通過，算非安麗會員");
  assert.deepEqual(w!.waiting, ["center"]);
  assert.equal((await roster.viewer("fresh"))!.needsSetup, true);
  assert.equal(await roster.viewer("nobody"), null);
  assert.equal(await roster.viewer("p-guest1"), null, "只在人名簿裡、沒有註冊的人不能登入");
  db.raw.prepare("INSERT INTO signed_out (sid, member_id, at) VALUES ('s1', 'super', ?), ('old', 'super', '2020-01-01T00:00:00.000Z')").run(new Date().toISOString());
  assert.deepEqual((await roster.viewer("super"))!.signedOut, ["s1"], "只給最近 90 天的");
});

test("viewer 只要一趟來回", async () => {
  const { db, binding } = open();
  await ask(binding, "units", {}); // 先把階梯和 App 開關記起來
  db.trips = 0;
  await ask(binding, "viewer", { id: "partner" });
  assert.equal(db.trips, 1);
  await ask(binding, "cards", { ids: ["partner", "super"] });
  assert.equal(db.trips, 2);
});

test("cards：找不到的不在回答裡；有本名的只顯示本名，不會漏出暱稱", async () => {
  const { roster, binding } = open();
  const m = await roster.cards(["super", "沒有這個人", "p-guest1", null, undefined, "super"]);
  assert.deepEqual([...m.keys()].sort(), ["p-guest1", "super"]);
  assert.equal(m.get("p-guest1")!.registered, false);
  assert.deepEqual(m.get("p-guest1")!.titles, ["營養師"]);
  assert.deepEqual(m.get("super")!.roles, [{ role: "super_admin", unit: null }]);
  const raw = JSON.stringify((await ask(binding, "cards", { ids: ["super"] })).body);
  assert.ok(raw.includes("杜示範") && !raw.includes("小暱稱"), "有本名的，名冊窗口不可以回暱稱");
  assert.deepEqual([m.get("super")!.noName, m.get("p-guest1")!.noName], [undefined, undefined]);
  const fresh = (await roster.card("fresh"))!;
  assert.deepEqual([fresh.name, fresh.noName], ["剛來範例", true], "沒填本名的先顯示登入帳號的名稱，另外標出來");
  assert.deepEqual((await roster.people({ text: "小暱稱" })).length, 0, "有本名的，用暱稱找不到人");
  assert.deepEqual((await roster.people({ text: "剛來" })).map((x) => x.id), ["fresh"], "沒填本名的，用顯示的名稱找得到");
});

test("會員消費者的名片不顯示中心和獎銜，也不會出現在那個中心裡；換回事業經營者就回來", async () => {
  const { roster, db } = open();
  db.raw.exec("UPDATE persons SET identity = 'consumer' WHERE id = 'newbie'");
  const c = (await roster.card("newbie"))!;
  assert.deepEqual([c.kind, c.center, c.rank, c.rankLevel], ["consumer", null, null, 0]);
  assert.deepEqual((await roster.filter({ units: [U2] })).cards.map((x) => x.id), ["reviewer"]);
});

test("filter：身分、獎銜高度、中心、職務、名字的一部分、翻頁", async () => {
  const { roster } = open();
  const names = async (f: Parameters<typeof roster.filter>[0]) => (await roster.filter(f)).cards.map((c) => c.id);
  assert.deepEqual(await names({ kinds: ["consumer"] }), ["consumer"]);
  assert.deepEqual(await names({ kinds: ["outsider"] }), ["fresh", "outsider", "waiting"]);
  assert.deepEqual(await names({ units: [U2] }), ["newbie", "reviewer"]);
  assert.deepEqual(await names({ roles: ["super_admin", "secretary"] }), ["secretary", "super"]);
  assert.deepEqual(await names({ text: "示範" }), ["partner", "partner2", "super"], "打後半段也找得到");
  assert.deepEqual(await names({ text: "tw1000009" }), ["newbie"]);
  assert.deepEqual(await names({ text: "1000009" }), ["newbie"], "不打國碼也找得到");
  assert.deepEqual(await names({ minRank: "Emerald" } as never), ["founder", "president", "super"]);
  assert.deepEqual(await names({ minLevel: 120, maxLevel: 120 }), ["partner", "partner2", "reviewer", "secretary"]);
  assert.deepEqual(await names({ text: "講師" }), []);
  assert.deepEqual(await names({ text: "講師", unregistered: true }), ["p-guest1"]);
  assert.deepEqual(await names({ kinds: [] }), [], "給了空的條件＝沒有人符合，不可以變成全部");
  const first = await roster.filter({ limit: 5 });
  assert.equal(first.total, 13);
  assert.equal(first.cards.length, 5);
  const rest = await roster.filter({ limit: 100, after: first.next });
  assert.equal(rest.total, null);
  assert.equal(rest.next, null);
  assert.equal(new Set([...first.cards, ...rest.cards].map((c) => c.id)).size, 13);
});

test("people：含還沒註冊的人", async () => {
  const { roster } = open();
  assert.deepEqual((await roster.people({ text: "範例" })).at(-1)!.id, "p-guest1");
  assert.deepEqual((await roster.people({ ids: ["p-guest1"] })).map((c) => c.name), ["外部講師範例"]);
  assert.deepEqual(await roster.people({ text: "  " }), []);
});

test("team：往上一路找、自己帶的、整個團隊；還沒通過的不算；白金以下看不到", async () => {
  const { roster, db } = open();
  const t = await roster.team("partner");
  assert.deepEqual(t.up, ["president", "super"], "近的在前：同一層照獎銜由低到高");
  assert.deepEqual(t.down, ["newbie"], "等待中的人還不算團隊");
  const s = await roster.team("super");
  assert.deepEqual(s.down, ["partner", "partner2"]);
  assert.deepEqual(s.all, ["newbie", "partner", "partner2"]);
  assert.deepEqual((await roster.team("partner2")).down, ["newbie"], "帶的是先生或太太都一樣");
  db.raw.prepare("INSERT INTO uplines (member_id, kind, target_id, state, updated_at) VALUES ('president', 'platinum', 'sound', 'linked', '2026-12-01')").run();
  assert.deepEqual((await roster.team("sound")).down, [], "金章看不到團隊");
  assert.equal(t.meeting, null, "沒填會後會的上線");
  const meet = db.raw.prepare("INSERT INTO uplines (member_id, kind, target_id, text, norm, state, updated_at) VALUES (?, 'meeting', ?, ?, ?, ?, '2026-12-01')");
  meet.run("newbie", "president", null, null, "linked");
  meet.run("waiting", null, "還沒註冊的人", "還沒註冊的人", "text");
  meet.run("consumer", null, null, null, "varies");
  assert.deepEqual(await Promise.all(["newbie", "waiting", "consumer"].map(async (id) => (await roster.team(id)).meeting)), ["president", null, null], "認得出是誰才給編號");
  db.raw.prepare("INSERT OR REPLACE INTO uplines (member_id, kind, target_id, state, updated_at) VALUES ('super', 'diamond', 'newbie', 'linked', '2026-12-01')").run();
  assert.ok((await roster.team("super")).all.length <= 5, "繞一圈也不會停不下來");
  assert.deepEqual((await roster.team("waiting")).up, [], "自己還沒通過審核，填的上手還不算");
});

test("team 的會後會小組：填同一位上線的人加上那一位；夫妻一起算；認不出是誰的照名字分；還沒通過的不算", async () => {
  const { roster, db } = open();
  const meet = db.raw.prepare("INSERT OR REPLACE INTO uplines (member_id, kind, target_id, text, norm, state, updated_at) VALUES (?, 'meeting', ?, ?, ?, ?, '2026-12-01')");
  const group = async (id: string) => (await roster.team(id)).group;
  assert.deepEqual(await group("newbie"), []);
  meet.run("newbie", "partner", null, null, "linked");
  meet.run("sound", "partner2", null, null, "linked");
  meet.run("waiting", "partner", null, null, "linked");
  assert.deepEqual(await group("newbie"), ["partner", "partner2", "sound"], "帶的是先生或太太都是同一組");
  assert.deepEqual(await group("partner"), ["newbie", "partner2", "sound"], "上線自己也在這一組");
  assert.deepEqual(await group("waiting"), [], "自己還沒通過審核");
  meet.run("president", null, "還沒註冊的人", "還沒註冊的人", "text");
  meet.run("reviewer", null, "還沒註冊的人", "還沒註冊的人", "text");
  meet.run("super", null, null, null, "varies");
  meet.run("secretary", null, null, null, "varies");
  assert.deepEqual(await Promise.all(["president", "super"].map(group)), [["reviewer"], []], "填「不固定」的不會變成同一組");
});

test("lines：一次查很多人的上手，回的是名字；超過 200 位分批；找不到的人不列", async () => {
  const { roster, db } = open();
  const add = db.raw.prepare("INSERT OR REPLACE INTO uplines (member_id, kind, target_id, text, norm, state, updated_at) VALUES (?, ?, ?, ?, ?, ?, '2026-12-01')");
  add.run("sound", "platinum", null, "還沒註冊的人", "還沒註冊的人", "text");
  add.run("sound", "diamond", null, null, null, "unknown");
  add.run("reviewer", "platinum", "super", null, null, "refused");
  const got = await roster.lines([...Array.from({ length: 230 }, (_, i) => `沒有這個人${i}`), "newbie", "sound", "reviewer", "newbie"]);
  assert.deepEqual([...got.keys()].sort(), ["newbie", "reviewer", "sound"]);
  assert.deepEqual([got.get("newbie")!.platinum, got.get("sound"), got.get("reviewer")!.platinum], ["林示範&陳示範", { platinum: "還沒註冊的人", diamond: "不知道" }, null]);
  assert.deepEqual([...(await roster.lines([]))], []);
});

test("units、ranks、roles、events", async () => {
  const { roster, db } = open();
  const units = await roster.units();
  assert.equal(units[0]!.id, "hq");
  assert.equal((await roster.unit(U1))!.name, "示範一中心");
  const ranks = await roster.ranks();
  assert.equal(ranks.find((r) => r.code === "GAR_Executive_Diamond")!.short, "GAR EDC");
  assert.equal(ranks.find((r) => r.code === "none")!.level, 0);
  assert.deepEqual(await roster.roles({ unit: U1 }), [{ member: "president", role: "president", unit: U1 }, { member: "sound", role: "sound", unit: U1 }]);
  assert.deepEqual((await roster.roles({ role: "super_admin" })).map((r) => r.member), ["super"]);
  assert.equal((await roster.roles()).length, 5);
  db.raw.prepare("INSERT INTO events (seq, kind, member_id, other, at) VALUES (100, 'card', 'partner', 'name', '2026-12-01'), (101, 'merged', 'a', 'b', '2026-12-01')").run();
  assert.deepEqual((await roster.events(100)).map((e) => [e.seq, e.kind, e.member, e.other]), [[101, "merged", "a", "b"]]);
});

test("沒登記或停用的 App 一律不回答", async () => {
  const { binding, db } = open();
  assert.equal((await ask(binding, "cards", { ids: ["super"] }, "stranger")).status, 403);
  db.raw.prepare("UPDATE apps SET state = 'off' WHERE id = 'learn'").run();
  forget(db);
  const r = await ask(binding, "cards", { ids: ["super"] });
  assert.equal(r.status, 403);
  assert.equal((r.body.error as { code: string }).code, "app_off");
  assert.equal((await ask(binding, "cards", { ids: ["super"] }, "homework")).status, 200, "只停那一款，其他照常");
  assert.equal((await ask(binding, "drop", {}, "homework")).status, 404);
});

test("壞掉時回 503，套件丟 RosterDown，不會說沒有這個人", async () => {
  const { db, roster } = open();
  db.raw.exec("DROP TABLE person_codes");
  await assert.rejects(roster.cards(["super"]), RosterDown);
});

test("兩萬人也不會掃整張表", async () => {
  const { db, binding } = open();
  for (const [name, body] of [
    ["viewer", { id: "partner" }], ["cards", { ids: ["partner"] }], ["people", { text: "示範" }], ["filter", {}], ["filter", { units: [U1] }], ["filter", { text: "示範", roles: ["president"], minLevel: 10, kinds: ["partner"] }],
    ["units", {}], ["team", { id: "partner" }], ["lines", { members: ["partner", "newbie"] }], ["roles", {}], ["roles", { unit: U1 }], ["events", { after: 0 }],
  ] as const) assert.equal((await ask(binding, name, body)).status, 200, name);
  const small = new Set(["units", "ranks", "badge_sets", "badges", "apps"]);
  const bad = [...db.scans].filter(([, t]) => t.some((x) => !small.has(x) && x.length > 1)).map(([sql, t]) => `${t.join("、")}：${sql.slice(0, 200)}`);
  assert.deepEqual(bad, []);
});
test("找團隊、用名字找人：先找對的那幾列，不可以先看過全部會員（每個人打開聊天、每小時認名字都會問）", async () => {
  const { db } = open();
  const asked: string[] = [];
  const seen = { prepare: (sql: string) => (asked.push(sql), db.prepare(sql)), batch: db.batch.bind(db) } as unknown as typeof db;
  await rosterClient(bindTo((req) => rosterFetch(req, { DB: seen, ISSUER })), { app: "learn", cache: rosterCache() }).team("partner");
  assert.ok(asked.length >= 6);
  for (const sql of [...asked, FIND_NAMES("?, ?")]) {
    const plan = db.raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((x) => (x as { detail: string }).detail);
    assert.ok(!plan.some((x) => /persons_list \((?!.*\bid=)/.test(x)), `${sql.slice(0, 160)}\n${plan.join("\n")}`);
  }
});

test("byCode：個人頁代碼、換過的舊代碼、夫妻共用的編號", async () => {
  const { roster, db } = open();
  assert.deepEqual(await roster.byCode("tw1000009"), { members: ["newbie"], code: null });
  assert.deepEqual(await roster.byCode("TW1000007"), { members: ["partner", "partner2"], code: null }, "夫妻共用的編號：兩位都回，讓人選");
  assert.deepEqual(await roster.byCode("TW1000007-2"), { members: ["partner2"], code: null });
  assert.deepEqual(await roster.byCode("TW9999999"), { members: [], code: null });
  assert.deepEqual(await roster.byCode("亂寫"), { members: [], code: null });
  // 夫妻共用 TW7000001：兩個人各有自己的 -1、-2，不帶尾巴的兩位都回
  const put = db.raw.prepare("INSERT INTO person_codes (code, member_id, kind, now, created_at) VALUES (?, ?, ?, ?, '2026-01-01T00:00:00.000Z')");
  db.raw.exec("UPDATE person_codes SET now = 0, kind = 'old' WHERE member_id IN ('partner', 'partner2')");
  put.run("TW7000001", "partner", "number", 0);
  put.run("TW7000001-1", "partner", "number", 1);
  put.run("TW7000001-2", "partner2", "number", 1);
  assert.deepEqual(await roster.byCode("TW7000001"), { members: ["partner", "partner2"], code: null });
  assert.deepEqual(await roster.byCode("TW7000001-2"), { members: ["partner2"], code: null });
  const solo = open();
  solo.db.raw.exec("DELETE FROM person_codes WHERE code LIKE 'TW1000007-%'; UPDATE person_codes SET now = 1 WHERE code = 'TW1000007'");
  assert.deepEqual(await solo.roster.byCode("TW1000007-1"), { members: ["partner"], code: "TW1000007" }, "沒有登記過 -1 就照順序數，網址改成他現在用的");
  put.run("TW2000007", "partner2", "old", 0);
  assert.deepEqual(await roster.byCode("TW2000007"), { members: ["partner2"], code: "TW7000001-2" }, "自己一個人用過的舊代碼：帶到他自己那一頁");
  // 兩位一起換了新編號：舊的帶到新的
  db.raw.exec("UPDATE person_codes SET now = 0 WHERE member_id IN ('partner', 'partner2')");
  put.run("TW7000002-1", "partner", "number", 1);
  put.run("TW7000002-2", "partner2", "number", 1);
  const later = rosterClient(bindTo((req) => rosterFetch(req, { DB: db, ISSUER })), { app: "learn", cache: rosterCache() });
  assert.deepEqual(await later.byCode("TW7000001"), { members: ["partner", "partner2"], code: "TW7000002" });
  assert.deepEqual(await later.byCode("TW7000001-2"), { members: ["partner2"], code: "TW7000002-2" });
});
