/** 大門：認人、擋權限、忙的時候怎麼說、冒用別人的登入、停機、一打開就要的資料。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Domain } from "../src/kernel/domain.ts";
import { fail, passing } from "../src/kernel/http.ts";
import { del, get, post } from "../src/kernel/router.ts";
import { cookieName } from "../src/kernel/session.ts";
import { saveSetting } from "../src/kernel/setting.ts";
import { ORIGIN, world } from "./world.ts";

const who = (c: { viewer: { id: string } | null }) => ({ who: c.viewer?.id ?? null });
const probe: Domain = {
  name: "probe",
  tables: {},
  routes: [
    get("/t/open", "open", who), get("/t/guest", "guest", who), get("/t/member", "member", who), post("/t/member", "member", who), get("/t/ready", "ready", who), get("/t/super", "super", who), get("/t/editor", "editor", who), post("/t/calm", "member", who, { calm: true }),
    get("/t/inside", "internal", () => ({ ok: true })), del("/t/member/:id", "member", (c) => ({ id: c.params.id })),
    get("/t/boom", "guest", () => { throw new Error("壞掉了 a@b.com 0912345678"); }),
    get("/t/no", "guest", () => fail(409, "taken", "已經有人用了", { by: "x" })),
    post("/t/save", "super", async (c) => {
      const done = () => c.settings("learn").then((x) => x.donePct);
      const both = () => Promise.all([done(), c.snapshot("probe", ["settings"], done)]);
      const was = await both();
      await saveSetting(c, "learn", { donePct: c.qn("n", 90, 1, 100) });
      return { was, now: await both() };
    }),
  ],
};

test("誰可以用：沒登入 401、不夠格 403、夠格就過", async () => {
  const w = await world({ more: [probe] });
  const code = async (as: string, path: string) => (await w.as(as).get(path)).status;
  assert.deepEqual([await code("guest", "/t/open"), await code("guest", "/t/guest"), await code("guest", "/t/member")], [200, 200, 401]);
  assert.deepEqual([await code("partner", "/t/member"), await code("partner", "/t/super"), await code("partner", "/t/editor")], [200, 403, 403]);
  assert.deepEqual([await code("super", "/t/super"), await code("super", "/t/editor"), await code("president", "/t/editor"), await code("president", "/t/super")], [200, 200, 200, 403]);
  assert.equal((await w.as("partner").get("/t/member")).body.who, "partner");
});
test("內部用的網址，外面叫不到", async () => {
  const w = await world({ more: [probe] });
  assert.equal((await w.as("super").get("/t/inside")).status, 404);
  const r = await w.app.fetch(new Request("https://learn/api/v3/t/inside"), w.env, w.exec, { internal: true });
  assert.equal(r.status, 200);
});
test("會員中心沒回答：讀的照給，寫入和後台請他等一下再送，不可以說沒有權限", async () => {
  const w = await world({ more: [probe] });
  await w.as("partner").get("/t/member");
  await w.as("super").get("/t/member");
  w.env.MEMORY!.notes.clear();
  w.down();
  const read = await w.as("partner").get("/t/member");
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("x-identity-unsure"), "1");
  const write = await w.as("partner").post("/t/member");
  assert.deepEqual([write.status, write.body.error.code, write.headers.get("retry-after")], [503, "identity_busy", "2"]);
  assert.equal((await w.as("partner").post("/t/calm")).status, 200);
  assert.equal((await w.as("super").get("/t/super")).status, 503);
  w.down(false);
  assert.equal((await w.as("partner").post("/t/member")).status, 200);
});
test("有登入憑證但查不到是誰：說網站忙，不可以叫他登入", async () => {
  const w = await world({ more: [probe], id: { "session/check": () => { throw new Error("會員中心沒回答"); } } });
  const cookie = `${cookieName(w.env)}=partner.${"y".repeat(30)}`;
  const r = await w.as("guest").get("/t/member", { cookie });
  assert.deepEqual([r.status, r.body.error.code], [503, "identity_busy"]);
  assert.equal(r.headers.get("x-hg-who"), "?");
  assert.equal(r.headers.getSetCookie().length, 0, "登入憑證不可以被清掉");
  const boot = await w.as("guest").get("/boot?path=/", { cookie });
  assert.deepEqual([boot.body.viewer, boot.body.unknown], [null, true]);
});
test("別的網站不能冒用他的登入", async () => {
  const w = await world({ more: [probe] });
  assert.equal((await w.as("partner").post("/t/member", {}, { origin: "https://evil.example" })).status, 403);
  assert.equal((await w.as("partner").post("/t/member", {}, { origin: ORIGIN })).status, 200);
  assert.equal((await w.as("partner").del("/t/member/x1", undefined, { origin: "null" })).status, 403);
});
test("超級管理員用別人的身分看：只能看不能改；其他人沒有這個功能", async () => {
  const w = await world({ more: [probe] });
  const as = { "x-view-as": "member:partner" };
  assert.equal((await w.as("super").get("/t/member", as)).body.who, "partner");
  assert.equal((await w.as("super").get("/t/super", as)).status, 403);
  assert.equal((await w.as("super").post("/t/member", {}, as)).body.error.code, "view_only");
  assert.equal((await w.as("super").get("/t/guest", { "x-view-as": "kind:guest" })).body.who, null);
  // 用某個獎銜看：不是真的那一位，但一般會員的頁面都要打得開（「我的」、陪伴夥伴…）。
  const ruby = { "x-view-as": "rank:Ruby" };
  assert.equal((await w.as("super").get("/t/member", ruby)).body.who, "view-Ruby");
  for (const path of ["/me", "/me/history", "/me/likes", "/me/stage", "/me/team", "/orders", "/home"]) assert.equal((await w.as("super").get(path, ruby)).status, 200, path);
  assert.equal((await w.as("super").get("/t/member", { "x-view-as": "rank:Nothing" })).status, 404);
  assert.equal((await w.as("president").get("/t/member", as)).body.who, "president");
});
test("錯誤：照自己寫的回；沒料到的老實說程式出錯，並記下來（不留信箱、電話）", async (t) => {
  const said = t.mock.method(console, "error", () => undefined);
  const w = await world({ more: [probe] });
  const no = await w.as("guest").get("/t/no");
  assert.deepEqual([no.status, no.body.error], [409, { code: "taken", message: "已經有人用了", by: "x" }]);
  const boom = await w.as("guest").get("/t/boom");
  assert.equal(boom.status, 500);
  assert.match(boom.body.error.message, /程式出了一點問題/);
  // 資料庫那一刻斷線、太忙：等一下就好，才說升級中。
  assert.ok(passing(new Error("D1_ERROR: Network connection lost.")) && passing(new Error("D1 DB is overloaded. Requests queued for too long.")));
  assert.ok(!passing(new TypeError("x is not a function")) && !passing(new Error("D1_ERROR: no such column: state")));
  await w.drain();
  const e = w.one("SELECT src, message, n FROM errors");
  assert.equal(e.message, "壞掉了 （信箱） （電話）");
  // 印在雲端紀錄裡的那一份也一樣
  const printed = said.mock.calls.map((x) => x.arguments.join(" ")).join("\n");
  assert.match(printed, /壞掉了 （信箱） （電話）/);
  assert.doesNotMatch(printed, /@\w|09\d{8}/);
});
test("舊版畫面叫舊網址：說網站升級中；沒有這個網址是 404、方法不對是 405", async () => {
  const w = await world({ more: [probe] });
  assert.deepEqual([(await w.as("guest").get("/api/v2/courses")).body.error.code, (await w.as("guest").get("/t/none")).status, (await w.as("guest").post("/t/open")).status], ["old_app", 404, 405]);
  assert.equal((await w.as("guest").get("/api/v2/version")).body.sha, "test");
});
test("改完設定，同一次請求接下來讀到的就是新的", async () => {
  const w = await world({ more: [probe] });
  assert.deepEqual((await w.as("super").post("/t/save?n=80")).body, { was: [95, 95], now: [80, 80] });
  assert.deepEqual((await w.as("super").post("/t/save?n=70")).body, { was: [80, 80], now: [70, 70] });
});
test("停機搬家中：只有版本看得到，排程不跑", async () => {
  const w = await world({ more: [probe], env: { CLOSED: "1" } });
  assert.equal((await w.as("guest").get("/t/open")).status, 503);
  assert.equal((await w.as("guest").get("/version")).body.closed, true);
  await w.app.scheduled(w.env, w.exec);
  assert.equal(w.all("SELECT * FROM crons").length, 0);
});
test("停機時外面送來的通知：原封不動先收下來，重新開放後再送一次就處理得到", async () => {
  const seen: string[] = [];
  const hook: Domain = { name: "hook", tables: {}, compat: [post("/test/hook", "open", async (c) => (seen.push(`${c.req.headers.get("x-line-signature")} ${await c.req.text()}`), { ok: true }), { hold: true })] };
  const w = await world({ more: [hook], env: { CLOSED: "1" } });
  const send = () => w.as("guest").raw("/api/v2/test/hook", { method: "POST", body: '{"events":[]}', headers: { "x-line-signature": "abc", "x-real-ip": "1.2.3.4", cookie: "a=1" } });
  assert.equal((await send()).status, 200);
  assert.deepEqual(seen, []);
  const { objects } = await w.env.MEDIA.list({ prefix: "closed-hooks/" });
  assert.equal(objects.length, 1);
  const kept = JSON.parse(await (await w.env.MEDIA.get(objects[0]!.key))!.text()) as { path: string; headers: Record<string, string>; body: string };
  assert.deepEqual([kept.path, kept.headers["x-line-signature"], kept.body], ["/api/v2/test/hook", "abc", '{"events":[]}']);
  assert.ok(!("cookie" in kept.headers) && !("x-real-ip" in kept.headers), "登入資料、連線位址不留");
  w.env.CLOSED = "0";
  await send();
  assert.deepEqual(seen, ['abc {"events":[]}']);
});
test("一打開就要的資料：網址是短網址時，先查出是哪一門課；停用的人不算登入", async () => {
  const w = await world();
  const b = (await w.as("partner").get("/boot?path=/night/2026")).body;
  assert.equal(b.viewer.id, "partner");
  assert.equal(b.data["/at?path=%2Fnight%2F2026"]?.id ?? Object.values(b.data as Record<string, { id?: string }>)[0]?.id, "c-night");
  w.card("partner", { state: "blocked" as never });
  assert.equal((await w.as("partner").get("/boot?path=/")).body.viewer, null);
});
