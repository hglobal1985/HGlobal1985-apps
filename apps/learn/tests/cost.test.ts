/** 雲端花費（domains/ops/cost.ts）：用量保全是假的，不會真的連出去。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { costCheck, costToday, costWatches, noteCost, noteMux } from "../src/domains/ops/cost.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { spendStop } from "../src/kernel/spend.ts";
import { NoBrowser, Shooter } from "../src/domains/media/shots.ts";
import { mailOpen } from "../src/domains/notices/mail.ts";
import { cloudDay, type CostPage, type TodayPage } from "../src/shared.ts";
import { world, type World } from "./world.ts";

const DAY = 86_400_000;
const real = net.fetch;
test.afterEach(() => void (net.fetch = real));
const job = (w: World) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
const usage = (id: string, name: string, more: object = {}) => ({ id, name, share: 0.1, extra_usd: 0, extra_twd: 0, used: 1, included: 10, unit: "GB", period: "這期", now: null, unknown: false, ...more });
/** 假的用量保全。 */
function guard(o: object = {}) {
  const now = Date.now();
  const did: unknown[] = [];
  const state = {
    ready: true, problem: "", checked_at: now, ok_at: now, cycle_day: 12, cycle_start: now - 5 * DAY, cycle_end: now + 25 * DAY, account_name: "帳號@example.com", notify_email: "owner@example.com", plan_usd: 5, extra_usd: 0.5,
    items: [usage("r2Size", "檔案空間", { now: 14, share: 1.4, extra_usd: 0.1 }), usage("d1Read", "資料庫讀取", { extra_usd: 0.4, share: 1.1, unit: "億列" }), usage("email", "寄出的信", { used: 0, share: 0 })],
    apps: [{ id: "learn", name: "行動大學", connected: true, paused: null as { at: number; reason: string } | null }], ...o,
  };
  const api = {
    overview: async () => structuredClone(state),
    resume: async (app: string) => (did.push(["resume", app]), (state.apps[0]!.paused = null), app === "learn"),
    setCycleDay: async (day: number) => void (did.push(["day", day]), (state.cycle_day = day)),
    saveKey: async (x: { key: string; email: string }) => (did.push(["key", x.email]), x.key.length > 30 ? "" : "這不像是 Cloudflare 的金鑰"),
  };
  return { api, did, state };
}
const start = async (o: object = {}) => {
  const g = guard(o);
  const w = await world({ env: { GUARD_ADMIN: g.api } });
  return { w, ...g };
};

test("會多花錢的功能：預設全部關著；只有杜杜龍能開，按了就生效、可以復原、有紀錄", async () => {
  const { w } = await start();
  const s = w.as("super");
  const at = "/admin/settings/spend";
  assert.deepEqual((await s.get(at)).body.value, { box: false, ai: false, browser: false, mail: false });
  assert.match(await spendStop(job(w), "box"), /轉檔主機」關著/);
  assert.match(await spendStop(job(w), "ai"), /關著/);
  assert.equal((await w.as("secretary").put(at, { change: { box: true } })).status, 403);
  const { status, body } = await s.put(at, { change: { box: true }, text: "打開「轉檔主機」" });
  assert.equal(status, 200);
  assert.deepEqual([await spendStop(job(w), "box"), (await s.get(at)).body.value], ["", { box: true, ai: false, browser: false, mail: false }]);
  assert.equal(w.one<{ n: number }>("SELECT COUNT(*) n FROM setting_log WHERE key = 'spend' AND text = '打開「轉檔主機」'")!.n, 1);
  await s.post(`/undo/${body.undo.id}`);
  assert.match(await spendStop(job(w), "box"), /關著/);
});
test("雲端瀏覽器、寄信：免費的照常用，快用完就停；打開才會繼續；查不到用量時瀏覽器先停、信照寄", async () => {
  const with_ = async (hours: number, mails: number, more: object = {}) => {
    const x = await start({ items: [usage("browser", "雲端瀏覽器", { used: hours, included: 10, ...more }), usage("email", "寄出的信", { used: mails, included: 3000, ...more })] });
    Object.assign(x.w.env, { EMAIL: { send: async () => undefined }, EMAIL_FROM: "a@example.com", BROWSER: {} });
    return x.w;
  };
  const free = await with_(6.1, 322);
  assert.deepEqual([await spendStop(job(free), "browser"), await mailOpen(job(free))], ["", true]);
  const full = await with_(9.6, 2950);
  assert.match(await spendStop(job(full), "browser"), /快用完了/);
  await assert.rejects(new Shooter(job(full)).page("https://example.com"), NoBrowser);
  assert.equal(await mailOpen(job(full)), false);
  await full.as("super").put("/admin/settings/spend", { change: { browser: true, mail: true } });
  assert.deepEqual([await spendStop(job(full), "browser"), await mailOpen(job(full))], ["", true]);
  const dark = await with_(1, 1, { unknown: true });
  assert.match(await spendStop(job(dark), "browser"), /查不到/);
  assert.equal(await mailOpen(job(dark)), true);
});
test("每小時記下累計；每天多花的＝相減；信箱不存進資料庫", async () => {
  const { w } = await start();
  w.env.DB.raw.prepare("INSERT INTO cloud_days (day, item, used, usd) VALUES (?, 'd1Read', 1, 0), (?, 'd1Read', 1, 0.1), (?, 'mux', 9, 0)").run(cloudDay(Date.now() - 5 * DAY), cloudDay(Date.now() - DAY), cloudDay(Date.now() - DAY));
  assert.match((await noteCost(job(w))).note, /16 元/);
  assert.deepEqual(w.all("SELECT item, usd, now FROM cloud_days WHERE day = ? ORDER BY item", cloudDay(Date.now())), [{ item: "d1Read", usd: 0.4, now: null }, { item: "r2Size", usd: 0.1, now: 14 }]);
  const p = (await w.as("super").get("/admin/cost")).body as CostPage;
  assert.equal(p.problem, "");
  assert.equal(p.cycle.nth, 6);
  assert.equal(p.days.length, 6);
  assert.deepEqual(p.days.at(-1)!.top.map((x) => [x.name, Math.round(x.usd * 100)]), [["資料庫讀取", 30], ["檔案空間", 10]]);
  assert.deepEqual(p.items.map((i) => i.id), ["d1Read", "r2Size", "email"]);
  assert.match(p.items[1]!.note!, /現在一共 14\.0 GB/);
  assert.equal(p.mail, "owner@example.com");
  assert.equal(await costToday(job(w)), 13);
  assert.doesNotMatch(JSON.stringify(w.all("SELECT * FROM cloud_days")) + JSON.stringify(w.all("SELECT * FROM audit")), /example\.com/);
  assert.equal((await w.as("secretary").get("/admin/cost")).status, 403);
});
test("自動暫停：排進「今天」，按恢復就好；健康看板是紅燈", async () => {
  const { w, did } = await start({ apps: [{ id: "learn", name: "行動大學", connected: true, paused: { at: Date.now() - 60_000, reason: "資料庫讀取用得太快" } }] });
  const s = w.as("super");
  assert.equal((await costCheck(job(w))).state, "bad");
  const t = (await s.get("/admin/today")).body as TodayPage;
  const g = t.groups.find((x) => x.kind === "cost.paused")!;
  assert.match(g.items[0]!.lines![0]!, /用得太快/);
  assert.equal((await s.post(g.items[0]!.buttons![0]!.path, g.items[0]!.buttons![0]!.body)).status, 200);
  assert.deepEqual(did, [["resume", "learn"]]);
  assert.deepEqual(((await s.get("/admin/cost")).body as CostPage).paused, []);
  assert.equal((await costCheck(job(w))).state, "ok");
  assert.equal((await w.as("reviewer").post("/admin/cost/resume", { app: "learn" })).status, 403);
});
test("帳單日可以改、可以復原；金鑰不對說原因、不記下金鑰", async () => {
  const { w, did, state } = await start();
  const s = w.as("super");
  const { body } = await s.put("/admin/cost/day", { day: 5 });
  assert.equal(state.cycle_day, 5);
  await s.post(`/undo/${body.undo.id}`);
  assert.equal(state.cycle_day, 12);
  assert.equal((await s.put("/admin/cost/day", { day: 40 })).status, 400);
  const bad = await s.put("/admin/cost/key", { key: "短的" });
  assert.equal(bad.status, 400);
  assert.match(bad.body.message ?? bad.body.error?.message, /不像是/);
  const key = "k".repeat(40);
  assert.equal((await s.put("/admin/cost/key", { key })).status, 200);
  assert.deepEqual(did.filter((x) => (x as string[])[0] === "key"), [["key", "owner@example.com"], ["key", "owner@example.com"]]);
  assert.ok(!JSON.stringify(w.all("SELECT * FROM audit")).includes(key));
});
test("連不到用量保全：頁面照樣打開，說清楚；燈是不知道", async () => {
  const w = await world({ env: { GUARD_ADMIN: { ...guard().api, overview: async () => Promise.reject(new Error("不通")) } } });
  const p = (await w.as("super").get("/admin/cost")).body as CostPage;
  assert.equal(p.problem, "off");
  assert.equal(p.guess, null);
  assert.ok(p.days.every((d) => d.usd === null));
  const h = (await w.as("super").get("/admin/health")).body as { checks: { key: string; state: string }[] };
  assert.equal(h.checks.find((x) => x.key === "cost")!.state, "unknown");
  assert.equal(((await (await world()).as("super").get("/admin/cost")).body as CostPage).problem, "none");
});
test("1 TB 只講一次；資料庫快滿會講", async () => {
  const { w } = await start();
  const [tb, db] = ["files-1tb", "db-full"].map((k) => costWatches.find((x) => x.kind === k));
  assert.deepEqual(await tb!.run(job(w)), []);
  w.env.DB.raw.prepare("INSERT INTO cloud_days (day, item, used, usd, now) VALUES (?, 'r2Size', 1, 0, 1002)").run(cloudDay(Date.now()));
  assert.deepEqual((await tb!.run(job(w))).map((x) => x.k), ["1tb"]);
  assert.deepEqual(await db!.run(job(w)), []);
});
test("縮圖用到九成講一次；換了月份重新算", async () => {
  const { w } = await start();
  const thumbs = costWatches.find((x) => x.kind === "thumbs")!;
  const put = (month: string, n: number) => w.env.DB.raw.prepare("INSERT INTO thumb_use (month, kind, n) VALUES (?, 'cover', ?)").run(month, n);
  put("2026-01", 5000);
  assert.deepEqual(await thumbs.run(job(w)), []);
  const month = job(w).now.slice(0, 7);
  put(month, 4500);
  assert.deepEqual((await thumbs.run(job(w))).map((x) => x.k), [month]);
});
test("影片播放分鐘：一頁一頁加起來，Mux 不通就丟錯誤", async () => {
  const w = await world({ env: { MUX_TOKEN_ID: "a", MUX_TOKEN_SECRET: "b" } });
  const j = job(w);
  Object.defineProperty(j, "ms", { value: Date.UTC(2026, 11, 20) });
  const seen: string[] = [];
  net.fetch = async (url) => {
    seen.push(url);
    const page = Number(new URL(url).searchParams.get("page"));
    return Response.json({ data: Array.from({ length: page === 1 ? 100 : 3 }, () => ({ delivered_seconds: 60 })) });
  };
  assert.match((await noteMux(j)).note, /103 分鐘/);
  assert.equal(seen.length, 2);
  assert.equal(w.one("SELECT used FROM cloud_days WHERE item = 'mux'").used, 103);
  net.fetch = async () => new Response("", { status: 500 });
  await assert.rejects(() => noteMux(j), /Mux 沒有回答/);
});
