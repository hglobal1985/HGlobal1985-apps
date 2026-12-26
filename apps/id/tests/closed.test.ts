/** 停機開關、幫行動大學看門、排程的「同一格只做一次」。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeCtx } from "../../../packages/devkit/src/index.ts";
import type { D1Database } from "../../../packages/shared/src/cloud.ts";
import { publicFetch } from "../src/app.ts";
import { forgetApps } from "../src/apps.ts";
import { INTERNAL, internalFetch } from "../src/internal.ts";
import { runJob, runJobs, taiwanClock } from "../src/jobs/index.ts";
import { watchSite } from "../src/jobs/watch.ts";
import { forget, rosterFetch } from "../src/roster/handler.ts";
import { smoke } from "../scripts/smoke.mjs";
import { ISSUER } from "./helpers.ts";
import { as, oldLogin, rowsOf, U, world } from "./world.ts";

const LEARN = "https://learn.hglobal1985.com";
/** 停機時資料庫正在搬：碰一下就算錯。 */
const untouched = { prepare: () => assert.fail("停機時不可以碰資料庫"), batch: () => assert.fail("停機時不可以碰資料庫") } as unknown as D1Database;

test("停機：版本網址照常，其他公開網址一律 503、從來不會是 401，也不碰資料庫", async () => {
  const w = await world();
  const env = { ...w.env, ROSTER: untouched, VAULT: untouched, CLOSED: "1", SHA: "abc123" };
  const open = (path: string, init: RequestInit = {}) => publicFetch(new Request(ISSUER + path, init), env, fakeCtx(), w.deps);
  assert.deepEqual(await (await open("/version")).json(), { service: "hglobal-id", sha: "abc123", closed: true });
  const paths = ["/", "/login", "/go/line?app=learn", "/go/ask", "/keys", "/avatar/partner", "/badges/ruby.png", "/v1/me/profile", "/v1/auth/refresh", "/v1/auth/google", "/v1/eligibility/context", "/v1/health", "/oauth/jwks", "/oauth/token", "/.well-known/openid-configuration", "/auth/sso/check", "/TW1234567", "/沒有這一頁"];
  for (const path of paths)
    for (const method of ["GET", "POST", "PUT", "DELETE", "HEAD"]) {
      const res = await open(path, { method, headers: { authorization: "Bearer expired", cookie: "__Host-hgid_session=abc" } });
      assert.equal(res.status, 503, `${method} ${path}`);
      assert.equal(res.headers.get("retry-after"), "180");
      assert.deepEqual(res.headers.getSetCookie(), [], "不可以動到 Cookie");
      if (method === "GET") assert.deepEqual(await res.json(), { error: { code: "closed", message: "網站正在升級中，請3分鐘後再試" } });
    }
  const html = await open("/login", { headers: { accept: "text/html,application/xhtml+xml" } });
  assert.equal(html.status, 503);
  assert.match(await html.text(), /<h1>網站正在升級中<\/h1><p>請3分鐘後再試<\/p>/);
});

test("停機：別的子網域的網頁讀得到「升級中」，外面的網站讀不到", async () => {
  const w = await world();
  const env = { ...w.env, ROSTER: untouched, VAULT: untouched, CLOSED: "1" };
  const ask = (method: string, origin: string) => publicFetch(new Request(`${ISSUER}/v1/auth/refresh`, { method, headers: { origin, "access-control-request-headers": "authorization" } }), env, fakeCtx(), w.deps);
  const pre = await ask("OPTIONS", LEARN);
  assert.deepEqual([pre.status, pre.headers.get("access-control-allow-origin"), pre.headers.get("access-control-allow-credentials")], [204, LEARN, "true"]);
  const res = await ask("POST", LEARN);
  assert.deepEqual([res.status, res.headers.get("access-control-allow-origin")], [503, LEARN]);
  const other = await ask("OPTIONS", "https://evil.example");
  assert.deepEqual([other.status, other.headers.get("access-control-allow-origin")], [503, null]);
});

test("部署後的自動檢查：停機的那一版每一條都對；沒停機就說得出哪裡不對", async () => {
  const w = await world();
  const env = { ...w.env, ROSTER: untouched, VAULT: untouched, CLOSED: "1", SHA: "abc123" };
  const go = (async (url: string, init: RequestInit) => publicFetch(new Request(url, init), env, fakeCtx(), w.deps)) as typeof fetch;
  assert.deepEqual(await smoke({ url: ISSUER, name: "hglobal-id", sha: "abc123", closed: true, fetch: go }), []);
  const bad = await smoke({ url: ISSUER, name: "hglobal-id", sha: "abc123", closed: false, fetch: go });
  assert.ok(bad.includes("版本：還在停機") && bad.includes("沒登入查會員：回 503，應該是 401"), bad.join("；"));
});

test("沒停機：上線後的自動檢查，每一項都過", async () => {
  const w = await world();
  const env = { ...w.env, SHA: "abc123", CLOSED: "0" };
  const go = (async (url: string, init: RequestInit) => publicFetch(new Request(url, init), env, fakeCtx(), w.deps)) as typeof fetch;
  assert.deepEqual(await smoke({ url: ISSUER, name: "hglobal-id", sha: "abc123", closed: false, fetch: go }), []);
});

test("停機：內部連線每一條都 503；排程不跑", async () => {
  const w = await world();
  const env = { ...w.env, ROSTER: untouched, VAULT: untouched, CLOSED: "1" };
  for (const path of [...Object.keys(INTERNAL), "沒有這條"]) {
    const res = await internalFetch(new Request(`https://id/${path}`, { method: "POST", headers: { "x-hg-app": "learn", authorization: "Bearer x" }, body: "{}" }), env, fakeCtx(), w.deps);
    assert.deepEqual([res.status, ((await res.json()) as { error: { code: string } }).error.code], [503, "closed"], path);
  }
  await runJobs({ ...env, ENVIRONMENT: "production" }, fakeCtx(), { ...w.deps, fetch: () => assert.fail("停機時不可以連到外面") });
  // 沒有停機（部署時明確帶 0）就照常
  assert.equal((await publicFetch(new Request(`${ISSUER}/login`), { ...w.env, CLOSED: "0" }, fakeCtx(), w.deps)).status, 200);
});

test("資料庫不通（保險箱、名冊、兩個都不通）：認人的每一條都說忙線，絕對不說沒登入；紀錄裡沒有憑證和個資", async (t) => {
  const w = await world();
  const me = await as(w, "partner");
  const shared = await oldLogin(w, U(1), "shared", "partner");
  w.vault.raw.exec("UPDATE logins SET hash2 = hash WHERE kind = 'shared'"); // App 拿的和瀏覽器 Cookie 用同一把，測試比較短
  const phone = await oldLogin(w, U(2), "app", "partner", { app: "homework", shared: U(1) });
  const send = (path: string, body: object, more: Record<string, string> = {}) => w.open(path, { method: "POST", headers: { "content-type": "application/json", ...more }, body: JSON.stringify(body) });
  const { access_token } = (await (await send("/v1/auth/refresh", { app_id: "homework", refresh_token: phone })).json()) as { access_token: string };
  const bearer = { authorization: `Bearer ${access_token}` };
  const asks: Record<string, () => Promise<{ status: number }>> = {
    ...Object.fromEntries(["session/check", "session/list", "me/profile"].map((path) => [path, () => w.call(path, {}, me.token)])),
    "session/upgrade": () => w.call("session/upgrade", { refreshToken: phone }, undefined, "homework"),
    "/v1/auth/refresh": () => send("/v1/auth/refresh", { app_id: "homework", refresh_token: phone }),
    "/v1/auth/sso/exchange": () => send("/v1/auth/sso/exchange", { app_id: "homework", sso_token: shared }),
    "/v1/me/profile": () => w.open("/v1/me/profile", { headers: bearer }),
    "/go/ask": () => send("/go/ask", { state: "app-state-1" }, { origin: LEARN, cookie: `__Host-hgid_sso=${shared}` }),
  };
  const roster = (fn: string, body: object) => rosterFetch(new Request(`https://roster/${fn}`, { method: "POST", headers: { "x-hg-app": "learn" }, body: JSON.stringify(body) }), { DB: w.roster, ISSUER });
  const [said, secrets] = [[] as string[], [me.token, shared, phone, access_token, "partner@example.com", "0912345678", "林示範"]];
  t.mock.method(console, "error", (...x: unknown[]) => void said.push(x.map(String).join(" ")));
  const broken = () => { throw new Error(`D1_ERROR: ${secrets.slice(0, -1).join(" ")} 讀不懂 "林示範"`); };
  for (const [name, dbs] of [["保險箱", [w.vault]], ["名冊", [w.roster]], ["兩個都", [w.vault, w.roster]]] as const) {
    const real = dbs.map((d) => ({ prepare: d.prepare, batch: d.batch }));
    dbs.forEach((d) => Object.assign(d, { prepare: broken, batch: broken }));
    for (const warm of [true, false]) {
      if (!warm) (forgetApps(w.roster), forget(w.roster));
      for (const [path, ask] of Object.entries(asks)) assert.equal((await ask()).status, 503, `${name}不通：${path}`);
      if (name !== "保險箱") for (const fn of ["viewer", "cards", "events"]) assert.equal((await roster(fn, { id: "partner", ids: ["partner"], after: 0 })).status, 503, `${name}不通：名冊 ${fn}`);
    }
    dbs.forEach((d, i) => Object.assign(d, real[i]));
    for (const [path, ask] of Object.entries(asks)) assert.equal((await ask()).status, 200, `好了以後照常：${path}`);
  }
  await w.exec.drain();
  assert.ok(said.length > 0);
  for (const x of secrets) assert.ok(!said.join("\n").includes(x), `紀錄裡有 ${x.slice(0, 12)}…`);
});

test("看門：連續三次不通才寄一封，不會一直寄；好了再寄一封；信寄不出去下次再寄", async () => {
  const w = await world();
  await (await as(w, "super")).ok("me/save", { fields: { contact_email: "boss@example.com" } });
  const mails: { to: string; subject: string; text: string }[] = [];
  let mailbox = true;
  const c = () => ({ ...w.ctx(), env: { ...w.env, EMAIL_FROM: "noreply@example.com", EMAIL: { send: async (m: unknown) => (mailbox ? void mails.push(m as (typeof mails)[0]) : Promise.reject(new Error("壞了"))) } }, fetch: site });
  let answer: () => Response | Promise<Response> = () => Response.json({ sha: "abc", closed: false });
  const site = (async () => answer()) as typeof fetch;
  const look = async () => (w.clock.tick(300), await watchSite(c()), await w.exec.drain(), mails.length);
  assert.deepEqual([await look(), await look()], [0, 0]);
  answer = () => Promise.reject(new Error("連不上"));
  assert.deepEqual([await look(), await look()], [0, 0], "一兩次可能只是網路抖一下");
  mailbox = false;
  assert.equal(await look(), 0);
  mailbox = true;
  assert.equal(await look(), 1, "上次沒寄出去，這次補寄");
  assert.deepEqual([mails[0]!.to, mails[0]!.subject], ["boss@example.com", "寰宇行動大學打不開"]);
  assert.match(mails[0]!.text, /從 2026\/12\/25 12:15 開始打不開（連不上）/);
  answer = () => Response.json({ sha: "abc", closed: true });
  assert.deepEqual([await look(), await look(), await look()], [1, 1, 1], "同一件事只說一次");
  answer = () => Response.json({ sha: "abc", closed: false });
  assert.deepEqual([await look(), await look()], [2, 2]);
  assert.equal(mails[1]!.subject, "寰宇行動大學好了");
  assert.match(mails[1]!.text, /這次從 2026\/12\/25 12:15 開始打不開/);
  // 停機和伺服器出錯都算不通
  for (const bad of [() => Response.json({ sha: "abc", closed: true }), () => new Response("x", { status: 500 }), () => new Response("不是 JSON")]) {
    answer = bad;
    await look();
  }
  assert.equal(mails.length, 3);
});

test("排程：同一格只做一次；失敗最多再試兩次；做到一半斷掉的十分鐘後重來", async () => {
  const w = await world();
  let n = 0;
  let broken = true;
  const job = { name: "試試看", slot: () => "2026-12-25", run: async () => (n++, broken ? Promise.reject(new Error("壞了")) : { rows: 3 }) };
  const go = () => runJob(w.ctx(), job, "2026-12-25");
  assert.deepEqual([await go(), await go(), await go(), await go()], ["failed", "failed", "failed", "skipped"]);
  assert.equal(n, 3);
  broken = false;
  assert.deepEqual([await runJob(w.ctx(), job, "2026-12-26"), await runJob(w.ctx(), job, "2026-12-26")], ["ok", "skipped"]);
  assert.deepEqual(rowsOf(w.vault, "SELECT state, note_json FROM job_runs WHERE slot = '2026-12-26'"), [{ state: "ok", note_json: '{"tries":1,"rows":3}' }]);
  w.vault.raw.prepare("INSERT INTO job_runs (name, slot, state, at, note_json) VALUES ('試試看', '2026-12-27', 'doing', ?, '{\"tries\":1}')").run(w.ctx().at);
  assert.equal(await runJob(w.ctx(), job, "2026-12-27"), "skipped", "別人正在做");
  w.clock.tick(601);
  assert.equal(await runJob(w.ctx(), job, "2026-12-27"), "ok");
  assert.deepEqual(taiwanClock(new Date("2026-12-31T19:05:00Z")), { date: "2027-01-01", hour: 3, minute: 5, day: 1, weekday: 5 });
});
