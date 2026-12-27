/** 網站健康、上線的版本、預覽版（domains/ops）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { APPS, appState, checkApps } from "../src/domains/ops/apps.ts";
import { loginWatch } from "../src/domains/ops/logins.ts";
import { brokenBy, RETRY, watchRelease } from "../src/domains/ops/release.ts";
import { sweepOps } from "../src/domains/ops/sweep.ts";
import { watches } from "../src/domains/ops/watches.ts";
import { isLate } from "../src/domains/ops/work.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import type { HealthPage, VersionsPage } from "../src/shared.ts";
import { world, type World } from "./world.ts";

RETRY.ms = 1;
/** 打包好的前台（自己試自己時要畫得出第一個畫面）。 */
const files = { "/shell.json": { v: "test", css: "", js: "", frameCss: "", frameJs: "", head: "", guide: "", hashes: [], stage: "/s.js", hls: "/h.js", app: { js: ["/a.js"], css: ["/a.css"] } } };
const real = net.fetch;
/** 換掉對外連線；回做過哪些。 */
function outside(answer: (url: string, init?: RequestInit) => Response): { url: string; body: any }[] {
  const seen: { url: string; body: any }[] = [];
  net.fetch = async (url, init) => {
    seen.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    return answer(url, init);
  };
  return seen;
}
test.afterEach(() => void (net.fetch = real));
const job = (w: World) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
const day = (back = 0) => new Date(Date.now() + 8 * 3600_000 - back * 86_400_000).toISOString().slice(0, 10);
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const err = (w: World, sig: string, n: number, at: string, back = 0) =>
  w.env.DB.raw.prepare("INSERT INTO errors (day, sig, src, message, sample_json, n, first_at, last_at) VALUES (?, ?, '畫面 /find', ?, ?, ?, ?, ?)").run(day(back), sig, `壞了 ${sig}`, JSON.stringify({ who: "partner", ua: "iPhone Safari Line/14" }), n, at, at);

test("量到的速度只記次數；亂寫的不收；健康頁只有超級管理員看得到", async () => {
  const w = await world();
  const list = [{ k: "open", ms: 1200 }, { k: "open", ms: 1300 }, { k: "yt", ms: 9000 }, { k: "saved", ms: 1 }, { k: "nope", ms: 5 }, { k: "open", ms: -3 }, null];
  assert.equal((await w.as("guest").post("/speed", { list })).status, 200);
  await w.drain();
  assert.deepEqual(w.env.EVENTS.raw.prepare("SELECT kind, SUM(n) AS n FROM speed_days GROUP BY kind").all().map((r) => ({ ...r })), [{ kind: "open", n: 2 }, { kind: "saved", n: 1 }, { kind: "yt", n: 1 }]);
  assert.equal((await w.as("partner").get("/admin/health")).status, 403);
  const { body } = await w.as("super").get<HealthPage>("/admin/health");
  const lamp = body.checks.find((c) => c.key === "speed")!;
  assert.equal(lamp.state, "bad");
  assert.match(lamp.text, /^按下去，YouTube 影片開始動 \d+\.\d 秒（目標 2 秒）$/, "只寫比目標慢的");
  assert.deepEqual(["open", "page"].map((k) => body.speed.find((s) => s.kind === k)!.state), ["ok", "unknown"]);
  assert.deepEqual(body.mishaps.map((m) => [m.kind, m.n, m.days.length]), [["offline", 0, 14], ["saved", 1, 14]]);
});

test("登入成不成功：帶回大門算沒成功；按取消、帳號停用不算；沒成功的比成功多就通知", async () => {
  const w = await world();
  const back = (q: string) => w.app.fetch(new Request(`https://learn.hglobal1985.com/api/v3/session/callback?state=x&back=/me&${q}`), w.env, w.exec);
  const lamp = async () => (await w.as("super").get<HealthPage>("/admin/health")).body.checks.find((c) => c.key === "login")!;
  assert.equal((await lamp()).state, "unknown");
  for (const why of ["cancelled", "off", "failed", "expired", "failed", "failed"]) await back(`error=${why}`);
  await w.drain();
  assert.deepEqual([(await lamp()).state, (await lamp()).text], ["ok", "昨天和今天成功 0 次、沒成功 4 次"]);
  assert.deepEqual(await loginWatch.run(job(w)), []);
  await back("error=failed");
  await w.drain();
  assert.equal((await lamp()).state, "bad");
  assert.deepEqual((await loginWatch.run(job(w))).map((x) => x.label), ["成功 0 次，沒成功 5 次"]);
});

test("錯誤：七天內同一種合成一筆；標示處理過就排到後面，之後又發生會再出現", async () => {
  const w = await world();
  err(w, "a", 3, ago(60));
  err(w, "a", 5, ago(26 * 60), 1);
  err(w, "b", 1, ago(5));
  const read = async () => (await w.as("super").get<HealthPage>("/admin/health")).body;
  let p = await read();
  assert.deepEqual(p.errors.map((e) => [e.sig, e.n, e.today, e.device, e.done]), [["b", 1, 1, "iPhone・LINE", false], ["a", 8, 3, "iPhone・LINE", false]]);
  assert.equal(p.errors[0]!.who, w.cards.find((c) => c.id === "partner")!.name);
  await w.as("super").post("/admin/health/errors/a", { done: true });
  p = await read();
  assert.deepEqual(p.errors.map((e) => [e.sig, e.done]), [["b", false], ["a", true]]);
  w.env.DB.raw.exec(`UPDATE errors SET last_at = '${new Date(Date.now() + 5000).toISOString()}' WHERE sig = 'a' AND day = '${day()}'`);
  assert.equal((await read()).errors.find((e) => e.sig === "a")!.done, false);
  await w.as("super").post("/admin/health/errors/all", { done: true });
  assert.equal((await read()).errors.find((e) => e.sig === "b")!.done, true);
  assert.equal((await w.as("super").post("/admin/health/errors/nope", { done: true })).status, 404);
});

test("背景工作：失敗的一鍵重試；不做了可以復原", async () => {
  const w = await world();
  const add = (id: string) => w.env.DB.raw.prepare("INSERT INTO jobs (id, kind, key, lane, payload_json, status, run_at, tries, note, created_at) VALUES (?, 'notices.push', ?, 'fast', 'null', 'fail', ?, 5, '連不上', ?)").run(id, id, ago(30), ago(40));
  add("j1"), add("j2");
  const jobs = async () => (await w.as("super").get<HealthPage>("/admin/health")).body.jobs;
  assert.deepEqual((await jobs()).map((j) => [j.kind, j.fail, j.note]), [["notices.push", 2, "連不上"]]);
  const { body } = await w.as("super").post("/admin/health/jobs/notices.push", { do: "drop" });
  assert.equal((await jobs()).length, 0);
  await w.as("super").post(`/undo/${body.undo.id}`);
  assert.equal((await jobs())[0]!.fail, 2);
  await w.as("super").post("/admin/health/jobs/notices.push", { do: "again" });
  assert.deepEqual((await jobs()).map((j) => [j.wait, j.fail]), [[2, 0]]);
  assert.equal((await w.as("super").post("/admin/health/jobs/notices.push", { do: "again" })).status, 404);
});

test("自動做的事：過了時間沒做完算遲到；剛登記的不算；可以現在就做一次", async () => {
  const now = Date.parse("2026-12-25T06:00:00Z"); // 台灣下午兩點
  assert.equal(isLate({ every: "daily@04:10" }, "2026-12-24T20:11:00Z", now), false);
  assert.equal(isLate({ every: "daily@04:10" }, "2026-12-23T20:11:00Z", now), true);
  assert.equal(isLate({ every: "daily@13:30" }, "2026-12-24T05:31:00Z", now), false); // 才過半小時
  assert.equal(isLate({ every: "1m" }, "2026-12-25T05:50:00Z", now), false);
  assert.equal(isLate({ every: "1m" }, "2026-12-25T05:40:00Z", now), true);
  assert.equal(isLate({ every: "daily@04:10" }, null, now), false);
  const w = await world({ files });
  outside(() => Response.json({ sha: "abcdef1234" }));
  w.env.DB.raw.exec("INSERT INTO crons (name, last_run_at, last_ok_at, last_error, note) VALUES ('ops.sweep', '2026-12-01T00:00:00Z', NULL, '壞了', '')");
  const crons = async () => (await w.as("super").get<HealthPage>("/admin/health")).body.crons;
  assert.deepEqual((await crons()).slice(0, 1).map((c) => [c.name, c.state]), [["ops.sweep", "bad"]]);
  assert.equal((await w.as("super").post("/admin/health/crons/ops.sweep")).status, 200);
  assert.equal((await w.as("super").post("/admin/health/crons/ops.sweep")).status, 409);
  await w.drain(true);
  assert.equal((await crons()).find((c) => c.name === "ops.sweep")!.state, "ok");
  assert.equal((await w.as("super").post("/admin/health/crons/nope")).status, 404);
});

test("每一款 App：連續兩次沒回答才算壞了，主動提醒只認壞了的；好了就歸零", async () => {
  const w = await world({ files });
  const seen = outside((url) => (url.includes("join") ? new Response("壞", { status: 500 }) : Response.json({ sha: "abcdef1234" })));
  await checkApps(job(w));
  assert.ok(seen.some((s) => s.url.includes("id.hglobal1985.com")));
  const states = async () => Object.fromEntries((await w.as("super").get<HealthPage>("/admin/health")).body.apps.map((a) => [a.app, a.state]));
  assert.equal((await states()).join, "warn");
  assert.equal((await states()).homework, "ok");
  assert.equal((await states()).roster, "ok");
  const watch = watches.find((x) => x.kind === "app-down")!;
  assert.deepEqual((await watch.run(job(w))).filter((x) => x.k.startsWith("join")), []);
  await checkApps(job(w));
  assert.equal((await states()).join, "bad");
  assert.equal((await watch.run(job(w))).filter((x) => x.k.startsWith("join")).length, 1);
  outside(() => Response.json({ sha: "abcdef1234" }));
  await checkApps(job(w));
  assert.equal((await states()).join, "ok");
  const old = { app: "join", ok: 1, ms: 10, ver: "", note: "", bad: 0, since: ago(99), at: ago(60) };
  assert.equal(appState(APPS[2]!, old, Date.now()).state, "unknown");
});

const VER = (id: string, min = 0) => ({ id, tag: "", timestamp: ago(min) });
test("最前面那一層：錯誤多才算壞；沒有權杖就不列出來", async () => {
  const w = await world({ files, env: { CF_API_TOKEN: "t", CF_ACCOUNT_ID: "acc" } });
  const said = (requests: number, errors: number) => outside((url) => (url.includes("graphql") ? Response.json({ data: { viewer: { accounts: [{ w: [{ sum: { requests, errors } }] }] } } }) : Response.json({ sha: "abc" })));
  const edge = async () => (await checkApps(job(w)), w.one("SELECT ok, note FROM app_checks WHERE app = 'edge'"));
  said(1000, 3);
  assert.deepEqual(await edge(), { ok: 1, note: "" });
  said(1000, 40);
  assert.deepEqual(await edge(), { ok: 0, note: "最近半小時 1000 次裡有 40 次沒做成" });
  const none = await world({ files });
  await checkApps(job(none));
  assert.equal(none.all("SELECT 1 FROM app_checks WHERE app = 'edge'").length, 0);
});
test("停機那一版本來就打不開：不會自己換回上一版", async () => {
  const w = await world({ env: { VERSION: VER("v2"), CLOSED: "1", CF_DEPLOY_TOKEN: "t", CF_ACCOUNT_ID: "acc" } });
  w.env.DB.raw.exec(`INSERT INTO releases (id, sha, at, live, prev_id) VALUES ('v1', 'a', '${ago(900)}', 0, ''), ('v2', 'b', '${ago(5)}', 1, 'v1')`);
  const seen = outside(() => Response.json({}));
  await watchRelease(job(w));
  assert.equal(seen.length, 0);
});
test("新版壞了：自己換回上一版、只換一次、只通知一次；以前就有的錯誤不算", async () => {
  const w = await world({ files, env: { VERSION: VER("v1"), GIT_SHA: "aaaaaaa1", CF_DEPLOY_TOKEN: "t", CF_ACCOUNT_ID: "acc" } });
  const seen = outside(() => Response.json({ success: true }));
  await watchRelease(job(w));
  w.env.DB.raw.exec(`UPDATE releases SET at = '${ago(600)}'`);
  Object.assign(w.env, { VERSION: VER("v2"), GIT_SHA: "bbbbbbb2", RELEASE_NOTE: "換了新的首頁" });
  await watchRelease(job(w));
  assert.deepEqual(w.all("SELECT id, live, prev_id FROM releases ORDER BY at DESC"), [{ id: "v2", live: 1, prev_id: "v1" }, { id: "v1", live: 0, prev_id: "" }]);
  // 以前就有的錯誤（昨天也發生過）再多也不算新版的錯。
  err(w, "old", 9, ago(26 * 60), 1);
  err(w, "old", 500, new Date(Date.now() + 1000).toISOString());
  assert.equal((await watchRelease(job(w))).note, "新版上線不久，正在看著");
  err(w, "new", 60, new Date(Date.now() + 1000).toISOString());
  assert.match((await watchRelease(job(w))).note, /已經換回上一版/);
  assert.equal(seen.length, 1);
  assert.match(seen[0]!.url, /accounts\/acc\/workers\/scripts\/learn\/deployments$/);
  assert.deepEqual(seen[0]!.body.versions, [{ version_id: "v1", percentage: 100 }]);
  await watchRelease(job(w));
  assert.equal(seen.length, 1);
  const got = w.all("SELECT title FROM notices WHERE type = 'watch'");
  assert.deepEqual(got.map((x) => x.title), ["新版有問題，已經自動換回上一版"]);
  // 上一版接手：不會再換來換去。
  Object.assign(w.env, { VERSION: VER("v1", 600) });
  await watchRelease(job(w));
  const page = async () => (await w.as("super").get<VersionsPage>("/admin/versions")).body;
  assert.deepEqual((await page()).list.map((x) => [x.id, x.live, !!x.bad]), [["v2", false, true], ["v1", true, false]]);
});
test("新版的首頁打不開：連續試三次都不行就換回去；資料庫自己不通時不換", async () => {
  const w = await world({ env: { VERSION: VER("v2"), CF_DEPLOY_TOKEN: "t", CF_ACCOUNT_ID: "acc" } });
  w.env.DB.raw.exec(`INSERT INTO releases (id, sha, at, live, prev_id) VALUES ('v1', 'a', '${ago(900)}', 0, ''), ('v2', 'b', '${ago(5)}', 1, 'v1')`);
  const seen = outside(() => Response.json({}));
  assert.match((await watchRelease(job(w))).note, /已經換回上一版：打不開/);
  assert.equal(seen.length, 1);
  // 同樣打不開，但是資料庫自己不通：不是新版的錯，不換。
  const down = { ...w.env, DB: { prepare: () => { throw new Error("資料庫不通"); }, batch: () => Promise.reject(new Error("資料庫不通")) } } as never;
  assert.equal(await brokenBy(new Job(down, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5), { at: ago(5) }), "");
  assert.match(await brokenBy(job(w), { at: ago(5) }), /打不開/);
});
test("沒有設定權杖：只通知，不會假裝換好了", async () => {
  const w = await world({ files, env: { VERSION: VER("v2") } });
  w.env.DB.raw.exec(`INSERT INTO releases (id, sha, at, live, prev_id) VALUES ('v1', 'a', '${ago(900)}', 0, ''), ('v2', 'b', '${ago(5)}', 1, 'v1')`);
  const seen = outside(() => Response.json({}));
  err(w, "new", 60, ago(2));
  await watchRelease(job(w));
  assert.equal(seen.length, 0);
  assert.deepEqual(w.all("SELECT title FROM notices WHERE type = 'watch'").map((x) => x.title), ["新版可能有問題，要請你看一下"]);
  assert.equal(w.one("SELECT live FROM releases WHERE id = 'v2'").live, 1);
  assert.equal((await w.as("super").post("/admin/versions/v1/back")).status, 409);
});
test("自己按換回上一版：可以復原；預覽版照樣留著", async () => {
  const w = await world({ env: { VERSION: VER("v2"), CF_DEPLOY_TOKEN: "t", CF_ACCOUNT_ID: "acc" } });
  w.env.DB.raw.exec(`INSERT INTO releases (id, sha, at, live, prev_id) VALUES ('v1', 'a', '${ago(900)}', 0, ''), ('v2', 'b', '${ago(500)}', 1, 'v1')`);
  await w.env.SHARED.put("learn:preview", JSON.stringify({ id: "p9", sha: "c", branch: "試", note: "新的", at: ago(9) }));
  const seen = outside(() => Response.json({}));
  const { body } = await w.as("super").post("/admin/versions/v1/back");
  assert.deepEqual(seen[0]!.body.versions, [{ version_id: "v1", percentage: 100 }, { version_id: "p9", percentage: 0 }]);
  assert.equal(w.one("SELECT id FROM releases WHERE live = 1").id, "v1");
  await w.as("super").post(`/undo/${body.undo.id}`);
  assert.deepEqual(w.one("SELECT id, bad FROM releases WHERE live = 1"), { id: "v2", bad: "" });
  assert.equal((await w.as("super").post("/admin/versions/v2/back")).status, 409);
  assert.equal((await w.as("secretary").get("/admin/versions")).status, 403);
});

test("預覽版：進去、出來；只有帶記號的人看得到橫幅；換版的空檔不讓他存", async () => {
  const w = await world();
  const none = await w.as("guest").raw("/preview");
  assert.equal(none.status, 200);
  assert.match(none.headers.get("set-cookie") ?? "", /hg_preview=1/);
  await w.env.SHARED.put("learn:preview", JSON.stringify({ id: "p1", sha: "c", branch: "試", note: "新的", at: ago(9) }));
  assert.equal((await w.as("guest").raw("/preview")).status, 302);
  assert.match((await w.as("guest").raw("/preview/off")).headers.get("set-cookie") ?? "", /Max-Age=0/);
  // 有新的預覽版：只提醒超級管理員；用別人的身分看畫面時不提。
  const told = async (who: string) => (await w.as(who).get("/boot?path=/")).body.fresh;
  assert.deepEqual(await told("super"), { id: "p1", note: "新的" });
  for (const who of ["secretary", "partner", "guest"]) assert.equal(await told(who), undefined, who);
  const cookie = `${w.as("partner").token ? `__Host-learn=${w.as("partner").token}; ` : ""}hg_preview=1`;
  const on = { cookie };
  const stop = await w.as("partner").post("/speed", { list: [] }, on);
  assert.equal(stop.status, 503);
  assert.equal(stop.body.error.code, "preview_switching");
  Object.assign(w.env, { PREVIEW: "1", PREVIEW_NOTE: "新的首頁", PREVIEW_CHANGES: "換了圖｜-｜字變大" });
  assert.equal((await w.as("partner").post("/speed", { list: [] }, on)).status, 200);
  assert.deepEqual((await w.as("guest").get("/boot?path=/", { cookie: "hg_preview=1" })).body.preview, { branch: "", note: "新的首頁", changes: ["換了圖", "字變大"] });
  assert.equal((await w.as("guest").get("/boot?path=/")).body.preview, undefined);
});

test("每天清理：設定的修改留 200 次、操作紀錄和速度留 90 天", async () => {
  const w = await world();
  const put = w.env.DB.raw.prepare("INSERT INTO setting_log (key, at, id, by_id, text, value_json) VALUES ('share', ?, ?, '', '', '{}')");
  for (let i = 0; i < 230; i++) put.run(ago(230 - i), `s${i}`);
  w.env.DB.raw.exec(`INSERT INTO audit (at, by_id, action, kind, target_id) VALUES ('2020-01-01T00:00:00Z', '', 'x', 'x', 'x'), ('${ago(1)}', '', 'x', 'x', 'y')`);
  w.env.EVENTS.raw.exec(`INSERT INTO speed_days (day, kind, b, n) VALUES ('2020-01-01', 'open', 3, 1), ('${day()}', 'open', 3, 1)`);
  await sweepOps(job(w));
  assert.equal(w.one("SELECT COUNT(*) AS n FROM setting_log WHERE key = 'share'").n, 200);
  assert.equal(w.one("SELECT MIN(id) AS id FROM setting_log WHERE key = 'share' AND id = 's229'").id, "s229");
  assert.deepEqual(w.all("SELECT target_id FROM audit WHERE action = 'x'"), [{ target_id: "y" }]);
  assert.equal(w.env.EVENTS.raw.prepare("SELECT COUNT(*) AS n FROM speed_days").get()!.n, 1);
});
