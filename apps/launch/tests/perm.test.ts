// 功能權限模組（杜杜龍 2026-12-10）：頁面總表、計算規則、伺服器把關。
// 最重要的三件事：①沒有設定＝和以前一模一樣；②沒登記的網址永遠不會被放行；③超級管理員不受影響、別人改不了權限設定。
import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { PERM_PAGES, emptyPermRules, filterConfigBody, matchPermApi, normalizePermRules, permForMember, permIdsOf, permKey, permLevelChoices, permPageOf, permPointId, resolvePermLevel, type Member, type PermAdminView, type PermRules, type UiConfig } from "../src/contract.ts";
import { forgetPermRules } from "../src/core/perm.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

function setup() {
  forgetPermRules();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
      env,
    );
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  return { call, login, env };
}
const page = (route: string) => permPageOf(route)!;
const rules = (r: Partial<PermRules>): PermRules => ({ ...emptyPermRules(), ...r });

test("頁面總表：每個登記的網址都對得到那一頁；不可分配的網址永遠對不到任何一頁", () => {
  const own = (m: string, p: string) => (matchPermApi(m, p)?.own ?? []).map((x) => x.route);
  const shared = (m: string, p: string) => (matchPermApi(m, p)?.shared ?? []).map((x) => x.route);
  // 專用網址（關閉時會擋、開放時會放行）
  const samples: [string, string, string][] = [
    ["GET", "/admin/orders", "admin/orders/index"],
    ["GET", "/admin/orders.csv", "admin/orders/index"],
    ["POST", "/admin/orders/abc/review", "admin/orders/index"],
    ["POST", "/admin/reconcile", "admin/reconcile"],
    ["GET", "/admin/reconcile.csv", "admin/reconcile"],
    ["GET", "/admin/reports/registrations.csv", "admin/report"],
    ["GET", "/admin/stats/mux", "admin/stats"],
    ["GET", "/admin/usage", "admin/usage"],
    ["GET", "/admin/storage", "admin/storage"],
    ["POST", "/admin/recompress/start", "admin/storage"],
    ["PUT", "/admin/files/settings", "admin/storage"],
    ["GET", "/admin/schedule-progress", "admin/schedule-progress"],
    ["POST", "/admin/schedule-reminder/send", "admin/schedule-progress"],
    ["PATCH", "/admin/editors/e1", "admin/editors"],
    ["GET", "/admin/editors/candidates", "admin/editors"],
    ["POST", "/admin/review-groups/g1/members", "admin/review-groups"],
    ["POST", "/admin/sharers/rename", "admin/sharers"],
    ["GET", "/admin/sharers/suggestions", "admin/sharers"],
    ["GET", "/admin/search-settings/test", "admin/search-settings"],
    ["PUT", "/admin/search-synonyms", "admin/search-settings"],
    ["POST", "/admin/ai-models/test", "admin/ai-models"],
    ["POST", "/admin/ai/run-now", "admin/ai-text"],
    ["POST", "/admin/edm-fields/run", "admin/ai-text"],
    ["POST", "/admin/youtube-syncs/s1/sync", "admin/youtube-syncs"],
    ["POST", "/admin/drive-syncs/s1/delete-with-materials", "admin/drive-syncs"],
    ["DELETE", "/admin/page-syncs/s1", "admin/page-syncs"],
    ["PUT", "/admin/brand-logos/b1/logo", "admin/brand-logos"],
    ["GET", "/admin/thumb-badges", "admin/thumb-badges"],
    ["GET", "/admin/cover-rules", "admin/cover-rules"],
    ["PATCH", "/admin/list-cover-bgs/gabcd", "admin/list-cover-bgs"],
    ["DELETE", "/admin/thumb/status", "admin/thumbnails"],
    ["POST", "/admin/keywords/remove", "admin/keywords"],
    ["POST", "/admin/short-links/remove", "admin/short-links"],
    ["GET", "/admin/list-urls", "admin/short-links"],
    ["POST", "/admin/short-rule/apply", "admin/short-rules"],
    ["POST", "/admin/achievements/draw-videos", "admin/achievements"],
    ["GET", "/admin/achievement-targets", "admin/achievements"],
    ["POST", "/admin/library-invites", "admin/libraries"],
    ["DELETE", "/admin/libraries/lib1", "admin/libraries"],
    ["PATCH", "/admin/quotes/q1", "admin/quotes"],
    ["PATCH", "/admin/comments/c1", "admin/comments"],
  ];
  for (const [m, p, route] of samples) assert.deepEqual(own(m, p), [route], `${m} ${p}`);
  // 共用網址（只會放行，不會擋）
  assert.deepEqual(own("GET", "/admin/review-groups"), [], "課程的審核窗口面板也會讀，不能擋");
  assert.deepEqual(shared("GET", "/admin/review-groups"), ["admin/review-groups"]);
  assert.deepEqual(own("PUT", "/admin/thumb-badges"), [], "課程、中心的編輯面板也會改縮圖符號，不能擋");
  assert.deepEqual(shared("GET", "/admin/courses").sort(), ["admin/drive-syncs", "admin/keywords", "admin/page-syncs", "admin/youtube-syncs"]);
  assert.deepEqual(shared("POST", "/admin/courses"), [], "新增課程不跟著任何設定頁開放");
  assert.deepEqual(shared("PUT", "/admin/sharers/photo"), ["admin/sharers"]);
  // 永遠不能被開放的網址：權限設定本身、備份還原、畫面設定（另有欄位歸屬的檢查）、本人裝置、職務指派、協助窗口、Mux、課程管理
  for (const [m, p] of [["GET", "/admin/perms"], ["PUT", "/admin/perms"], ["GET", "/admin/backups"], ["POST", "/admin/backups/2026-12-01/restore"], ["PUT", "/admin/ui-config"], ["POST", "/admin/usage/devices"], ["GET", "/admin/usage/devices"], ["GET", "/staff-roles"], ["PUT", "/assist/helpers/x"], ["GET", "/admin/mux/assets"], ["PATCH", "/admin/courses/c1"], ["DELETE", "/admin/lessons/l1"], ["PUT", "/admin/albums/permission"], ["POST", "/admin/zone-move"]] as const) {
    assert.equal(matchPermApi(m, p), null, `${m} ${p} 不可以對到任何設定頁`);
  }
  // 同一個網址不會被兩頁同時當成專用
  for (const [m, p] of samples) assert.equal(own(m, p).length, 1);
  // 鎖住的頁面沒有任何網址、也不能設定
  for (const pg of PERM_PAGES.filter((x) => x.kind === "locked")) {
    assert.equal(pg.api.length + (pg.shared?.length ?? 0) + (pg.config?.length ?? 0), 0, pg.route);
    assert.ok(pg.why, `${pg.route} 要寫為什麼不開放`);
    assert.deepEqual(permLevelChoices(pg, "president", []), []);
  }
});

test("計算規則：個別會員最優先；多重身分取最寬；內建身分沒被設定就照內建；限制型頁面不能開放", () => {
  const quotes = page("admin/quotes");
  const orders = page("admin/orders/index");
  // 開放型：沒設定＝undefined（照內建）
  assert.equal(resolvePermLevel(rules({}), quotes, ["president"], "u1", []), undefined);
  const r1 = rules({ pages: { "admin/quotes": { president: "view", sound: "edit", "m:u9": "none" } } });
  assert.equal(resolvePermLevel(r1, quotes, ["president"], "u1", []), "view");
  assert.equal(resolvePermLevel(r1, quotes, ["president", "sound"], "u1", []), "edit", "兩個身分取最寬");
  assert.equal(resolvePermLevel(r1, quotes, ["president", "sound"], "u9", []), "none", "個別會員的設定最優先");
  assert.equal(resolvePermLevel(r1, quotes, ["course"], "u1", []), undefined, "沒被設定的身分照內建（＝不能用）");
  // 限制型：會長被關閉，但同時是審核員（內建可用、沒被設定）→ 照內建
  const r2 = rules({ pages: { "admin/orders/index": { president: "none" } } });
  assert.equal(resolvePermLevel(r2, orders, ["president"], "u1", orders.base), "none");
  assert.equal(resolvePermLevel(r2, orders, ["president", "reviewer"], "u1", orders.base), undefined);
  // 可選的等級
  assert.deepEqual(permLevelChoices(quotes, "president", []), ["view", "edit"]);
  assert.deepEqual(permLevelChoices(page("admin/comments"), "secretary", ["secretary"]), ["view", "none"]);
  assert.deepEqual(permLevelChoices(orders, "sound", orders.base), [], "限制型頁面：本來沒有的身分不能開放");
  assert.deepEqual(permLevelChoices(orders, "reviewer", orders.base), ["view", "none"]);
  assert.deepEqual(permLevelChoices(orders, "m:u1", orders.base), ["view", "none"]);
  // 整理：不合法的一律丟掉
  const n = normalizePermRules({
    pages: { "admin/quotes": { president: "edit", hacker: "edit", secretary: "bogus" }, "admin/backups": { president: "edit" }, "admin/orders/index": { sound: "edit", reviewer: "edit", president: "view" }, "admin/orders/[id]": { president: "none" }, "no/such": { president: "edit" } },
    hide: { "admin/quotes#btn:新增": { label: "新增", who: ["president", "x", "m:u1"] }, "admin/backups#btn:還原": { label: "", who: ["president"] }, "admin/quotes#btn:空的": { label: "", who: [] }, "bad-id": { label: "", who: ["president"] } },
    members: { u1: "王小明", u2: "沒用到" },
  });
  assert.deepEqual(n.pages, { "admin/quotes": { president: "edit" }, "admin/orders/index": { president: "view" } });
  assert.deepEqual(Object.keys(n.hide), ["admin/quotes#btn:新增"]);
  assert.deepEqual(n.hide["admin/quotes#btn:新增"]!.who, ["president", "m:u1"]);
  assert.deepEqual(n.members, { u1: "王小明" }, "只留有用到的會員姓名");
  // 元素代碼：括號裡的數字不算
  assert.equal(permKey(" 待審核（12） "), "待審核");
  assert.equal(permKey("第 1 步"), "第 1 步");
  assert.equal(permKey("中心卡 3/10"), "中心卡");
  assert.equal(permPointId("admin/quotes", "btn", "新增"), "admin/quotes#btn:新增");
});

test("個人的結果：頁面等級＋看不到的元素（要「所有能用這一頁的身分」都被隱藏才算）", () => {
  const r = rules({
    pages: { "admin/quotes": { president: "edit", sound: "view" }, "admin/orders/index": { register: "none" } },
    hide: {
      "admin/quotes#btn:刪除": { label: "刪除", who: ["president"] },
      "admin/quotes#sec:進階": { label: "進階", who: ["president", "sound"] },
      "admin/orders/[id]#btn:退回": { label: "退回", who: ["collect"] },
      "admin/orders/index#chip:狀態/all": { label: "全部", who: ["m:u7"] },
    },
  });
  assert.equal(permForMember(emptyPermRules(), ["president"], "u1"), undefined, "沒有任何設定＝沒有這一欄");
  assert.deepEqual(permForMember(r, ["president"], "u1"), { pages: { "admin/quotes": "edit" }, hidden: ["admin/quotes#btn:刪除", "admin/quotes#sec:進階"] });
  assert.deepEqual(permForMember(r, ["president", "sound"], "u1")!.hidden, ["admin/quotes#sec:進階"], "音控沒被隱藏「刪除」，所以看得到");
  assert.deepEqual(permForMember(r, ["collect"], "u1"), { pages: {}, hidden: ["admin/orders/[id]#btn:退回"] }, "明細頁的元素跟著報名審核的身分算");
  assert.deepEqual(permForMember(r, ["collect", "reviewer"], "u1"), undefined, "還有審核員身分（沒被隱藏）就看得到");
  assert.deepEqual(permForMember(r, ["register"], "u1"), { pages: { "admin/orders/index": "none" }, hidden: [] });
  assert.deepEqual(permForMember(r, ["reviewer"], "u7")!.hidden, ["admin/orders/index#chip:狀態/all"], "針對個人的隱藏");
  assert.equal(permForMember(r, ["course"], "u1"), undefined, "不相干的身分完全不受影響");
  // 身分代碼
  assert.deepEqual(permIdsOf({ role: "student", roles: ["president", "x"] }, ["review", "collect"], true).sort(), ["collect", "editor", "president", "reviewer"]);
  assert.deepEqual(permIdsOf({ role: "admin", roles: [] }, [], false), ["secretary"], "管理員帳號視同總部秘書");
  // 畫面設定欄位歸屬：只留下可以改的那幾頁負責的欄位
  const can = (routes: string[]) => (p: { route: string }) => routes.includes(p.route);
  const body = { share: { a: 1 }, statsRoles: ["president"], seriesOrder: [], app: { thumb: { w: 1 }, homeLeftSec: 3, listBaseQuota: 9 } };
  assert.deepEqual(filterConfigBody(body, can(["admin/share-defaults"])), { share: { a: 1 } });
  assert.deepEqual(filterConfigBody(body, can(["admin/thumbnails", "admin/list-rules"])), { seriesOrder: [], app: { thumb: { w: 1 } } });
  assert.deepEqual(filterConfigBody(body, can(["admin/app-settings"])), { app: { homeLeftSec: 3 } }, "APP 數值設定只管別頁沒認領的 app 欄位");
  assert.equal(filterConfigBody({ statsRoles: [], centerTabs: {} }, () => true), null, "沒有任何一頁認領的欄位＝只有超級管理員能改");
});

test("伺服器：沒有設定＝和以前一樣；開放後只放行那一頁的網址；只能看不能改；別人改不了權限設定", async () => {
  const { call, login } = setup();
  const [admin, pres, student] = await Promise.all(["demo-admin", "demo-president", "demo-student"].map(login));
  const put = (body: unknown) => call<PermAdminView>("PUT", "/admin/perms", { token: admin, body });
  // 沒有設定：會長不能用金句、不能讀寫權限
  assert.equal((await call("GET", "/admin/quotes", { token: pres })).status, 403);
  assert.equal((await call("GET", "/admin/perms", { token: pres })).status, 403);
  assert.equal((await call("PUT", "/admin/perms", { token: pres, body: { page: "admin/quotes", set: { president: "edit" } } })).status, 403);
  assert.deepEqual((await call<PermAdminView>("GET", "/admin/perms", { token: admin })).data.rules, emptyPermRules());
  assert.equal((await call<{ member: Member }>("GET", "/me", { token: pres })).data.member.perm, undefined);
  // 開放「只能看」：讀得到、寫不了
  assert.deepEqual((await put({ page: "admin/quotes", set: { president: "view" } })).data.rules.pages, { "admin/quotes": { president: "view" } });
  assert.equal((await call("GET", "/admin/quotes", { token: pres })).status, 200);
  const w = await call<{ error: { code: string } }>("POST", "/admin/quotes", { token: pres, body: { text: "學習使人進步", author: "" } });
  assert.deepEqual([w.status, w.data.error.code], [403, "perm_view_only"]);
  assert.equal((await call("GET", "/admin/quotes", { token: student })).status, 403, "沒被開放的人照舊不能用");
  assert.equal((await call("GET", "/admin/keywords", { token: pres })).status, 403, "只開放金句，別頁照舊");
  assert.equal((await call("GET", "/admin/perms", { token: pres })).status, 403, "被開放別頁的人一樣讀不到權限設定");
  assert.equal((await call("GET", "/admin/backups", { token: pres })).status, 403);
  assert.deepEqual((await call<{ member: Member }>("GET", "/me", { token: pres })).data.member.perm, { pages: { "admin/quotes": "view" }, hidden: [] });
  assert.equal((await call<{ member: Member }>("GET", "/me", { token: admin })).data.member.perm, undefined, "超級管理員沒有這一欄（永遠全部可用）");
  // 改成「可以用」：能新增
  await put({ page: "admin/quotes", set: { president: "edit" } });
  assert.equal((await call("POST", "/admin/quotes", { token: pres, body: { text: "學習使人進步", author: "" } })).status, 200);
  // 恢復預設：又不能用了
  assert.deepEqual((await put({ page: "admin/quotes", set: { president: null } })).data.rules.pages, {});
  assert.equal((await call("GET", "/admin/quotes", { token: pres })).status, 403);
  // 個別會員
  const one = await put({ page: "admin/quotes", set: { "m:demo-student": "edit" }, names: { "demo-student": "測試學員", other: "沒用到" } });
  assert.deepEqual(one.data.rules.members, { "demo-student": "測試學員" });
  assert.equal((await call("GET", "/admin/quotes", { token: student })).status, 200);
  assert.equal((await call("GET", "/admin/quotes", { token: pres })).status, 403);
  // 鎖住的頁面、不存在的頁面
  assert.equal((await put({ page: "admin/backups", set: { president: "edit" } })).status, 400);
  assert.equal((await put({ page: "admin/perms", set: { president: "edit" } })).status, 400);
  assert.equal((await put({ page: "admin/nope", set: { president: "edit" } })).status, 400);
  // 元素隱藏＋全部清除
  const h = await put({ hide: "admin/quotes#btn:刪除", label: "刪除", who: ["m:demo-student"] });
  assert.deepEqual(h.data.rules.hide, { "admin/quotes#btn:刪除": { label: "刪除", who: ["m:demo-student"] } });
  assert.deepEqual((await call<{ member: Member }>("GET", "/me", { token: student })).data.member.perm, { pages: { "admin/quotes": "edit" }, hidden: ["admin/quotes#btn:刪除"] });
  assert.deepEqual((await put({ hide: "admin/quotes#btn:刪除", label: "刪除", who: [] })).data.rules.hide, {});
  assert.deepEqual((await put({ reset: true })).data.rules, emptyPermRules());
  assert.equal((await call("GET", "/admin/quotes", { token: student })).status, 403);
});

test("伺服器：限制型頁面只能關閉或只能看；統計可以開放也可以收回；存畫面設定只收自己那一頁的欄位", async () => {
  const { call, login } = setup();
  const [admin, pres, student] = await Promise.all(["demo-admin", "demo-president", "demo-student"].map(login));
  const put = (body: unknown) => call<PermAdminView>("PUT", "/admin/perms", { token: admin, body });
  // 報名審核（限制型）：會長內建可用
  assert.equal((await call("GET", "/admin/orders", { token: pres })).status, 200);
  assert.deepEqual((await put({ page: "admin/orders/index", set: { president: "edit", sound: "view" } })).data.rules.pages, {}, "不能開放給本來沒有的身分，也沒有「可以用」這個選項");
  await put({ page: "admin/orders/index", set: { president: "view" } });
  assert.equal((await call("GET", "/admin/orders", { token: pres })).status, 200);
  const rv = await call<{ error: { code: string } }>("POST", "/admin/orders/nope/review", { token: pres, body: { action: "approve" } });
  assert.deepEqual([rv.status, rv.data.error.code], [403, "perm_view_only"]);
  await put({ page: "admin/orders/index", set: { president: "none" } });
  const closed = await call<{ error: { code: string } }>("GET", "/admin/orders", { token: pres });
  assert.deepEqual([closed.status, closed.data.error.code], [403, "perm_closed"]);
  assert.equal((await call("GET", "/admin/orders", { token: student })).status, 403, "一般會員照舊沒有（不是被這個模組放行）");
  assert.equal((await call("GET", "/admin/orders", { token: admin })).status, 200, "超級管理員不受影響");
  // 統計：會長預設不能看 → 開放 → /me 也跟著變
  assert.equal((await call("GET", "/admin/stats/app", { token: pres })).status, 403);
  await put({ page: "admin/stats", set: { president: "view" } });
  assert.equal((await call("GET", "/admin/stats/app", { token: pres })).status, 200);
  assert.equal((await call("GET", "/admin/usage", { token: pres })).status, 403, "只開放統計分析，使用統計照舊");
  const meStats = (await call<{ member: Member }>("GET", "/me", { token: pres })).data.member;
  assert.deepEqual([meStats.perm?.pages["admin/stats"], meStats.perm?.pages["admin/usage"], !!meStats.canViewStats], ["view", undefined, false], "只多了統計分析這一頁；內建的「可以看統計」不跟著變，另一頁的入口才不會也跑出來");
  assert.equal((await call("GET", "/admin/usage/devices", { token: pres })).status, 403, "本人裝置不跟著開放");
  // 舊的「可查看統計的職務」把會長加進去之後，再用新模組關閉統計分析
  await call("PUT", "/admin/ui-config", { token: admin, body: { statsRoles: ["president"] } });
  await put({ page: "admin/stats", set: { president: null } });
  assert.equal((await call("GET", "/admin/usage", { token: pres })).status, 200, "內建：被指定可看統計");
  await put({ page: "admin/stats", set: { president: "none" } });
  assert.equal((await call("GET", "/admin/stats/app", { token: pres })).status, 403);
  assert.equal((await call("GET", "/admin/usage", { token: pres })).status, 200);
  // 畫面設定：沒被開放 → 403；開放「分享預設值」→ 只能改 share，其他欄位被忽略
  assert.equal((await call("PUT", "/admin/ui-config", { token: pres, body: { share: { lineNote: "x" } } })).status, 403);
  await put({ page: "admin/share-defaults", set: { president: "view" } });
  assert.equal((await call("PUT", "/admin/ui-config", { token: pres, body: { share: { lineNote: "x" } } })).status, 403, "只能看不能存");
  await put({ page: "admin/share-defaults", set: { president: "edit" } });
  const before = (await call<UiConfig>("GET", "/ui-config")).data;
  const saved = await call<UiConfig>("PUT", "/admin/ui-config", { token: pres, body: { share: { ...before.share, recipePrefix: "cook" }, statsRoles: [], app: { ...before.app, homeLeftSec: before.app.homeLeftSec + 1 } } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.share.recipePrefix, "cook");
  assert.deepEqual(saved.data.statsRoles, ["president"], "不是他那一頁的欄位：忽略");
  assert.equal(saved.data.app.homeLeftSec, before.app.homeLeftSec, "不是他那一頁的欄位：忽略");
  assert.equal((await call("PUT", "/admin/ui-config", { token: pres, body: { statsRoles: [] } })).status, 403, "一個能改的欄位都沒有");
});
