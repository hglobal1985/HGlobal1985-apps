import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 會員資料協助窗口（杜杜龍 2026-12-08；中央串接指令 2026-12-09.1，三、17、第 56 項）。
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
const ISS = "https://id.hglobal1985.com";
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const token = (sub: string) => {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: "RS256", typ: "at+jwt", kid: "k1" });
  const p = b64({ iss: ISS, aud: ISS, app_id: "learn", sub, exp: now + 3600 });
  return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url")}`;
};

test("協助窗口：用本人 Token 轉給中央；非 200 當沒有權限；八個欄位代改與格式檢查；職務查人 scope=all 分頁", async () => {
  const seen: { path: string; method: string; auth: string; body: string }[] = [];
  let helper = true;
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_me", roles: [{ role: "super_admin" }], hglobal_verified: true, center: null });
    if (path.startsWith("/v1/eligibility/")) seen.push({ path, method: init?.method ?? "GET", auth: String((init?.headers as Record<string, string>)?.authorization ?? ""), body: String(init?.body ?? "") });
    if (path === "/v1/eligibility/assist/me") return helper ? ok({ is_helper: true, all: false, scopes: [{ type: "center", value: "新竹中心", source: "auto" }, { type: "upline_platinum", value: "王白金", source: "assigned" }] }) : ok({ is_helper: false, all: false, scopes: [] });
    if (path.startsWith("/v1/eligibility/assist/members")) return helper ? ok({ members: [{ member_id: "m_a", display_name: "小安", legal_name: "陳小安", avatar_url: null, joined_at: "2026-12-01T10:00:00+08:00", education_center: "新竹中心", rank: "platinum", rank_label: "白金", job_title: ["講師"], upline_platinum: "王白金" }], next_cursor: "c2" }) : ok({ error: { code: "forbidden", message: "您不是會員資料協助窗口" } }, 403);
    if (path === "/v1/eligibility/members/m_a/profile") return (init?.method ?? "GET") === "PUT" ? ok({ member_id: "m_a", fields: {}, changed: ["upline_platinum"] }) : ok({ member_id: "m_a", display_name: "小安", job_title: null });
    if (path === "/v1/eligibility/members/m_me/profile") return ok({ error: { code: "forbidden", message: "不能修改自己" } }, 403);
    if (path.startsWith("/v1/eligibility/staff")) return ok({ assignable_roles: [], members: [{ member_id: "m_new", display_name: "新會員", joined_at: "2026-12-09T09:00:00+08:00", education_center: null, roles: [] }], next_cursor: "n2" });
    if (path.startsWith("/v1/eligibility/assist/groups")) return ok({ error: { code: "forbidden" } }, 403);
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const t = token("m_me");
  const call = (method: string, path: string, body?: unknown) => handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { authorization: `Bearer ${t}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);

  const me = (await (await call("GET", "/assist/me")).json()) as { isHelper: boolean; scopes: { type: string; source: string; label: string }[] };
  assert.equal(me.isHelper, true);
  assert.deepEqual(me.scopes.map((x) => [x.type, x.source, x.label]), [["center", "auto", "新竹中心"], ["upline_platinum", "assigned", "王白金"]]);

  const list = await call("GET", `/assist/members?order=oldest&q=${encodeURIComponent("安")}&scope_type=upline_platinum&scope_value=${encodeURIComponent("王白金")}`);
  assert.equal(list.status, 200);
  const page = (await list.json()) as { members: { memberId: string; legalName: string; rankLabel: string; jobTitle: string[] }[]; next: string };
  assert.deepEqual([page.members[0]!.memberId, page.members[0]!.legalName, page.members[0]!.rankLabel, page.members[0]!.jobTitle, page.next], ["m_a", "陳小安", "白金", ["講師"], "c2"]);
  const sent = seen.find((x) => x.path.startsWith("/v1/eligibility/assist/members"))!;
  assert.match(sent.path, /order=oldest/);
  assert.match(sent.path, /scope_type=upline_platinum/);
  assert.ok(seen.every((x) => x.auth === `Bearer ${t}`), "一律用呼叫者本人的 Token");

  // 代改：只送有改的欄位，格式先檢查
  assert.equal((await call("PUT", "/assist/member/m_a", { join_date: "2999-01-01" })).status, 422, "加入日期不能是未來");
  assert.equal((await call("PUT", "/assist/member/m_a", {})).status, 422);
  const put = await call("PUT", "/assist/member/m_a", { upline_platinum: " 王白金 ", job_title: ["講師", "講師", ""], join_date: "2020-05-01" });
  assert.equal(put.status, 200);
  assert.deepEqual(JSON.parse(seen.filter((x) => x.method === "PUT").at(-1)!.body), { upline_platinum: "王白金", job_title: ["講師"], join_date: "2020-05-01" });
  assert.equal((await call("PUT", "/assist/member/m_me", { rank: "platinum" })).status, 403, "不能改自己（中央擋下）");
  // 本名和其他欄位一起送（串接指令 2026-12-09.4）
  const n0 = seen.filter((x) => x.method === "PUT").length;
  await call("PUT", "/assist/member/m_a", { upline_platinum: "王白金", legal_name: " 王小安 " });
  const puts = seen.filter((x) => x.method === "PUT").slice(n0).map((x) => JSON.parse(x.body));
  assert.deepEqual(puts, [{ upline_platinum: "王白金", legal_name: "王小安" }]);

  // 非 200 一律當沒有權限
  helper = false;
  assert.deepEqual(await (await call("GET", "/assist/me")).json(), { isHelper: false, all: false, scopes: [] });
  assert.equal((await call("GET", "/assist/members")).status, 403);
  assert.equal((await call("GET", "/assist/groups?type=center")).status, 403, "群組只有超級管理員");
  assert.equal((await call("GET", "/assist/groups?type=bad")).status, 400);

  // 職務指派：搜尋姓名預設列出全部會員（scope=all、依加入時間、可分頁）
  const all = await call("GET", "/staff-roles?scope=all&order=newest");
  assert.equal(all.status, 200);
  const ab = (await all.json()) as { members: { memberId: string; joinedAt: string }[]; next: string };
  assert.deepEqual([ab.members[0]!.memberId, ab.members[0]!.joinedAt, ab.next], ["m_new", "2026-12-09T09:00:00+08:00", "n2"]);
  assert.match(seen.filter((x) => x.path.startsWith("/v1/eligibility/staff")).at(-1)!.path, /scope=all.*order=newest.*limit=30/);
  setCentralFetch(fetch);
});

test("協助窗口表格版：一次讀完全部分頁、帶職務名稱", async () => {
  const paths: string[] = [];
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_me", roles: [], hglobal_verified: true, center: null });
    if (path.startsWith("/v1/eligibility/assist/members")) {
      paths.push(path);
      return path.includes("cursor=c2")
        ? ok({ members: [{ member_id: "m_b", display_name: "小白", roles: [{ role: "reviewer", label: "審核員", assignable: true }] }], next_cursor: null })
        : ok({ members: [{ member_id: "m_a", display_name: "小安", roles: ["會長"] }], next_cursor: "c2" });
    }
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const t = token("m_me");
  const res = await handleApi(new Request("https://learn.test/api/v2/assist/members/all?scope_type=center&scope_value=%E6%96%B0%E7%AB%B9", { headers: { authorization: `Bearer ${t}` } }), env);
  assert.equal(res.status, 200);
  const b = (await res.json()) as { members: { memberId: string; roles: string[] }[]; next: string | null };
  assert.deepEqual(b.members.map((m) => [m.memberId, m.roles]), [["m_a", ["會長"]], ["m_b", ["審核員"]]]);
  assert.equal(b.next, null);
  assert.equal(paths.length, 2);
  assert.ok(paths.every((p) => /limit=50/.test(p) && /scope_type=center/.test(p)));
});

test("協助窗口表格版不設上限：每次讀 20 頁（1000 位）先回傳 next，帶 cursor 接著讀到讀完", async () => {
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_me", roles: [], hglobal_verified: true, center: null });
    if (path.startsWith("/v1/eligibility/assist/members")) {
      const n = Number(/cursor=p(\d+)/.exec(path)?.[1] ?? "1");
      return ok({ members: [{ member_id: `m_${n}`, display_name: `會員${n}`, roles: [] }], next_cursor: n < 25 ? `p${n + 1}` : null });
    }
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const t = token("m_me");
  const get = async (q: string) => (await (await handleApi(new Request(`https://learn.test/api/v2/assist/members/all${q}`, { headers: { authorization: `Bearer ${t}` } }), env)).json()) as { members: { memberId: string }[]; next: string | null };
  const a = await get("");
  assert.equal(a.members.length, 20);
  assert.equal(a.next, "p21");
  const b = await get(`?cursor=${a.next}`);
  assert.deepEqual(b.members.map((m) => m.memberId), ["m_21", "m_22", "m_23", "m_24", "m_25"]);
  assert.equal(b.next, null);
});

test("團隊學習看板：名單由中央決定，學習狀況用行動大學的紀錄；沒有權限照樣被擋", async () => {
  let allow = true;
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_me", roles: [], hglobal_verified: true, center: null });
    if (path.startsWith("/v1/eligibility/assist/members")) return allow ? ok({ members: [{ member_id: "m_a", display_name: "阿明", legal_name: "王小明", rank_label: "白金", education_center: "新竹中心" }, { member_id: "m_b", display_name: "阿華" }, { member_id: "m_c", display_name: "阿美" }], next_cursor: null }) : ok({ error: { code: "forbidden", message: "不是窗口" } }, 403);
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const db = env.DB;
  const lesson = (await db.prepare("SELECT id, course_id AS c FROM lessons LIMIT 3").all<{ id: string; c: string }>()).results;
  const add = (sub: string, i: number, at: string) => db.prepare("INSERT INTO lesson_progress (member_sub, course_id, lesson_id, completed_at) VALUES (?, ?, ?, ?)").bind(sub, lesson[i]!.c, lesson[i]!.id, at).run();
  const now = Date.now();
  await add("m_a", 0, new Date(now - 2 * 86400_000).toISOString());
  await add("m_a", 1, new Date(now - 90 * 86400_000).toISOString());
  await add("m_b", 0, new Date(now - 60 * 86400_000).toISOString());
  await add("m_outsider", 0, new Date(now).toISOString()); // 不在名單裡的人不會出現
  const t = token("m_me");
  const res = await handleApi(new Request("https://learn.test/api/v2/assist/team-learning", { headers: { authorization: `Bearer ${t}` } }), env);
  assert.equal(res.status, 200);
  const data = (await res.json()) as { members: { memberId: string; name: string; rankLabel: string; lessons: number; recent: number; last: string | null }[]; recentDays: number };
  assert.equal(data.recentDays, 30);
  assert.deepEqual(data.members.map((m) => [m.memberId, m.lessons, m.recent, !!m.last]), [["m_a", 2, 1, true], ["m_b", 1, 0, true], ["m_c", 0, 0, false]]);
  assert.equal(data.members[0]!.name, "王小明", "有本名用本名");
  assert.equal(data.members[0]!.rankLabel, "白金");
  allow = false;
  assert.equal((await handleApi(new Request("https://learn.test/api/v2/assist/team-learning", { headers: { authorization: `Bearer ${t}` } }), env)).status, 403, "中央說不是窗口就看不到");
  assert.equal((await handleApi(new Request("https://learn.test/api/v2/assist/team-learning"), env)).status, 401);
});

test("白金以上自動看到自己的團隊（串接指令 2026-12-12.1）：資格由中央 team/me 判斷，名單走 team/members；不是白金就 403", async () => {
  let leader = true;
  const paths: string[] = [];
  setCentralFetch(async (url) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_me", roles: [], hglobal_verified: true, center: null });
    paths.push(path);
    if (path === "/v1/eligibility/assist/me") return ok({ is_helper: false, all: false, scopes: [] });
    if (path === "/v1/eligibility/team/me") return ok(leader ? { is_leader: true, groups: [{ type: "upline_platinum", value: "王小明", count: 2 }], member_count: 2 } : { is_leader: false, groups: [], member_count: 0 });
    if (path.startsWith("/v1/eligibility/team/members")) return leader ? ok({ members: [{ member_id: "m_x", display_name: "夥伴甲", relation: "upline_platinum" }, { member_id: "m_y", display_name: "夥伴乙", relation: "upline_diamond" }], next_cursor: null }) : ok({ error: { code: "forbidden" } }, 403);
    if (path.startsWith("/v1/eligibility/assist/members")) return ok({ error: { code: "forbidden" } }, 403);
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const t = token("m_me");
  const get = (p: string) => handleApi(new Request(`https://learn.test/api/v2${p}`, { headers: { authorization: `Bearer ${t}` } }), env);
  const me = (await (await get("/assist/me")).json()) as { isHelper: boolean; isLeader?: boolean; teamCount?: number };
  assert.deepEqual([me.isHelper, me.isLeader, me.teamCount], [false, true, 2]);
  const lesson = (await env.DB.prepare("SELECT id, course_id AS c FROM lessons LIMIT 1").first<{ id: string; c: string }>())!;
  await env.DB.prepare("INSERT INTO lesson_progress (member_sub, course_id, lesson_id) VALUES ('m_x', ?, ?)").bind(lesson.c, lesson.id).run();
  const res = await get("/assist/team-learning?src=team");
  assert.equal(res.status, 200);
  const data = (await res.json()) as { members: { memberId: string; lessons: number }[] };
  assert.deepEqual(data.members.map((m) => [m.memberId, m.lessons]), [["m_x", 1], ["m_y", 0]]);
  assert.ok(paths.some((p) => p.startsWith("/v1/eligibility/team/members")), "名單讀的是中央的 team/members");
  assert.equal((await get("/assist/team-learning")).status, 403, "不是協助窗口：窗口那一份名單照舊被擋");
  leader = false;
  assert.equal(((await (await get("/assist/me")).json()) as { isLeader?: boolean }).isLeader, undefined);
  assert.equal((await get("/assist/team-learning?src=team")).status, 403);
});

test("Line儲存櫃：自己團隊的上線／下線看得到整個儲存櫃（串接指令 2026-12-12.2），沒有關係的只看得到公開的", async () => {
  const { clearTeamRelated } = await import("../src/central-team.ts");
  clearTeamRelated();
  let asked = 0;
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (path === "/oauth/jwks") return ok({ keys: [jwk] });
    if (path === "/v1/eligibility/context") return ok({ member_id: "m_me", roles: [], hglobal_verified: true, center: null });
    if (path === "/v1/eligibility/team/related") {
      asked++;
      const ids = (JSON.parse(String(init?.body)) as { member_ids: string[] }).member_ids;
      return ok({ related: ids.map((id) => ({ member_id: id, relation: id === "m_up" ? "upline" : id === "m_down" ? "downline" : "none" })) });
    }
    return new Response("{}", { status: 404 });
  });
  const env: Env = { DB: createTestDb() };
  const db = env.DB;
  for (const o of ["m_up", "m_down", "m_other"]) {
    await db.prepare("INSERT INTO lockers (owner_sub, owner_name) VALUES (?, ?)").bind(o, o).run();
    await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, url) VALUES (?, ?, 'link', '連結', 'https://example.com')").bind(`i_${o}`, o).run();
  }
  const t = token("m_me");
  const view = async (o: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2/locker/view?owner=${o}`, { headers: { authorization: `Bearer ${t}` } }), env);
    return { status: res.status, data: (await res.json()) as { items: unknown[]; locker: { publicOnly?: boolean } } };
  };
  const up = await view("m_up");
  assert.deepEqual([up.status, up.data.items.length, up.data.locker.publicOnly], [200, 1, undefined], "上線的儲存櫃看得到全部");
  const down = await view("m_down");
  assert.deepEqual([down.data.items.length, down.data.locker.publicOnly], [1, undefined], "下線的也看得到全部");
  const other = await view("m_other");
  assert.deepEqual([other.data.items.length, other.data.locker.publicOnly], [0, true], "沒有關係：只看得到公開的");
  const before = asked;
  await view("m_up");
  assert.equal(asked, before, "10 分鐘內不重複問中央");
});
