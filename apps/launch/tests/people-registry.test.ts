import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetPeople, lookupPeople, peopleError, setCentralFetch, toPerson } from "../src/central.ts";
import { changedFields, cleanAliases, personBody } from "../src/core/people-registry.ts";
import { emptySharerDefaults, sharerDefaultsOf } from "../src/core/sharers.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 串接指令 2026-12-11.7（三、22、檢查清單 74）：非會員上台者的基本資料改存中央「非會員人名簿」。
const ISS = "https://id.hglobal1985.com";
const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const person = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ person_id: id, display_name: name, aliases: [], merged_into: null, ...extra });

test("搬家欄位對照：顯示的名字當 display_name、上台者名字放其他寫法、空的欄位不送", () => {
  const d = { ...emptySharerDefaults(), legal: "余鴻", title: "主講、講師", rank: "Percent_3", center: "新竹", plat: "王大明", join: "2015", nonAmway: false };
  const b = personBody("Matte", d);
  assert.deepEqual(b, { display_name: "余鴻", aliases: ["Matte"], legal_name: "余鴻", rank: "Percent_3", education_center: "新竹", upline_platinum: "王大明", join_date: "2015", job_title: ["主講", "講師"] });
  // 沒有真實姓名＝用上台者名字；非 Amway 會員送 true；名字一樣不重複放進其他寫法
  assert.deepEqual(personBody("林小美", { ...emptySharerDefaults(), nonAmway: true }), { display_name: "林小美", non_amway: true });
});

test("其他寫法：一行一個、去空白去重複、不含正式名字、最多 20 個", () => {
  assert.deepEqual(cleanAliases("Matte\n  matte \n\n余 鴻\n小余", "余鴻"), ["Matte", "小余"]);
  assert.equal(cleanAliases(Array.from({ length: 30 }, (_, i) => `n${i}`), "x").length, 20);
});

test("修改只送改了的欄位（空白＝清空送 null）", () => {
  const cur = { ...emptySharerDefaults(), legal: "余鴻", title: "主講", rank: "Percent_3", aliases: ["Matte"] };
  const next = { ...emptySharerDefaults(), legal: "余鴻", title: "主講、講師", rank: "" };
  assert.deepEqual(changedFields(cur, next, ["Matte"]), { job_title: ["主講", "講師"], rank: null });
  assert.deepEqual(changedFields(cur, { ...next, title: "主講", rank: "Percent_3" }, ["Matte", "小余"]), { aliases: ["Matte", "小余"] });
  assert.deepEqual(changedFields(cur, { ...next, title: "主講", rank: "Percent_3" }, undefined), {});
});

test("查人名簿：名字也比對其他寫法、快取 10 分鐘（查不到的也快取）、同時查同一個名字只問一次", async () => {
  forgetPeople();
  let calls = 0;
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") return ok({ access_token: "tp1", expires_in: 600 });
    assert.equal(path, "/v1/people/lookup");
    calls++;
    const b = JSON.parse(String(init?.body)) as { display_names: string[] };
    const hit = b.display_names.filter((n) => n === "Matte");
    return ok({ people: [person("p1", "余鴻", { aliases: ["Matte"], legal_name: "余鴻", job_title: ["主講"], rank: "Percent_3", rank_label: "3%" })], matched_names: hit.map((n) => ({ name: n, person_id: "p1" })), not_found: { display_names: b.display_names.filter((n) => n !== "Matte") } });
  });
  const [a, b] = await Promise.all([lookupPeople("sp1", ["Matte", "路人"]), lookupPeople("sp1", ["Matte"])]);
  assert.equal(a.get("matte")?.personId, "p1");
  assert.equal(a.get("matte")?.title, "主講");
  assert.equal(a.has("路人"), false);
  assert.equal(b.get("matte")?.rankLabel, "3%");
  assert.equal(calls, 1, "同時查同一個名字只問中央一次");
  await lookupPeople("sp1", ["Matte", "路人"]);
  assert.equal(calls, 1, "查得到與查不到的都有快取");
  await lookupPeople("sp1", ["Matte"], true);
  assert.equal(calls, 2, "編輯面板要最新的：不用快取");
});

test("讀上台者資料：人名簿為準；人名簿沒有、也還沒搬家的才用本地舊資料", async () => {
  forgetPeople();
  const db = createTestDb();
  await db.prepare("INSERT INTO sharer_defaults (name_key, data) VALUES ('舊甲', ?), ('舊乙', ?), ('matte', ?)").bind(JSON.stringify({ legal: "舊甲本名" }), JSON.stringify({ legal: "舊乙本名" }), JSON.stringify({ legal: "舊的" })).run();
  await db.prepare("INSERT INTO sharer_people (name_key, person_id, sharer_name) VALUES ('舊乙', 'p9', '舊乙')").run();
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") return ok({ access_token: "tp2", expires_in: 600 });
    const b = JSON.parse(String(init?.body)) as { display_names: string[] };
    return ok({ people: [person("p1", "余鴻", { aliases: ["Matte"], legal_name: "余鴻" })], matched_names: b.display_names.filter((n) => n === "Matte").map((n) => ({ name: n, person_id: "p1" })) });
  });
  const got = await sharerDefaultsOf(db, { CENTRAL_SERVICE_SECRET: "sp2" } as never, ["Matte", "舊甲", "舊乙"]);
  assert.equal(got.get("matte")?.legal, "余鴻", "人名簿優先於本地舊資料");
  assert.equal(got.get("matte")?.personId, "p1");
  assert.equal(got.get("舊甲")?.legal, "舊甲本名", "過渡期：人名簿沒有、也沒搬過的用本地");
  assert.equal(got.get("舊甲")?.personId, null);
  assert.equal(got.has("舊乙"), false, "已經搬過（有對照）但人名簿查不到的不再用本地舊資料");
});

test("錯誤：名字重複說是誰、欄位不合標出欄位；明確 403 才是沒有權限，5xx、429、斷線是「暫時不知道」", async () => {
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") return ok({ access_token: "tp3", expires_in: 600 });
    if (path === "/v1/people/p7") return ok(person("p7", "王大明"));
    return ok({}, 404);
  });
  const dup = await peopleError("sp3", { status: 409, body: { error: { code: "duplicate_name", details: { person_id: "p7", name: "大明" } } } });
  assert.equal(dup.message, "「大明」已經是「王大明」的名字或其他寫法");
  const bad = await peopleError("sp3", { status: 422, body: { error: { code: "invalid_field", details: { field_key: "education_center", reason: "not_in_vocabulary" } } } });
  assert.equal(bad.code, "invalid_field:center");
  assert.equal(bad.message, "中心不在會員中心的清單裡");
  assert.equal((await peopleError("sp3", { status: 403, body: null })).status, 403);
  assert.equal((await peopleError("sp3", { status: 401, body: null })).status, 401, "憑證要換新，不是沒有權限");
  for (const status of [500, 503, 429, 0]) {
    const e = await peopleError("sp3", { status, body: null });
    assert.equal(e.code, "central_unavailable");
    assert.doesNotMatch(e.message, /權限/);
  }
});

test("中央回的一筆換成畫面欄位：職稱陣列用「、」接起來、已綁定會員的照樣讀得出 merged_into", () => {
  const p = toPerson(person("p5", "林小美", { job_title: ["講師", "主持"], upline_diamond: "陳大華", merged_into: "m1" }));
  assert.equal(p?.title, "講師、主持");
  assert.equal(p?.diam, "陳大華");
  assert.equal(p?.mergedInto, "m1");
});
