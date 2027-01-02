/** 通知、手機推播、寄信：同一件事只通知一次、晚上不吵人、別人看不到我的通知、退訂按了才算。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { IdError } from "../../../packages/member-kit/src/index.ts";
import { fakeOutside } from "../dev/outside.ts";
import { deviceId, flushPushes } from "../src/domains/notices/push.ts";
import { flushMail } from "../src/domains/notices/mail-flush.ts";
import { logSent } from "../src/domains/notices/list.ts";
import { ringAt } from "../src/domains/notices/ring.ts";
import { announceFollow } from "../src/domains/notices/subs.ts";
import { appsRound, nasWatches } from "../src/domains/ops/nas.ts";
import { Ctx } from "../src/kernel/ctx.ts";
import { write } from "../src/kernel/db.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { type Notice, notify } from "../src/kernel/notify.ts";
import { type WorldOptions, world } from "./world.ts";

const MIN = 60_000;
const at = (s: string) => Date.parse(s);
async function start(more: WorldOptions = {}) {
  const o = await fakeOutside();
  const w = await world({ ...more, env: { ...(o.env as object), ...more.env } });
  const deps = { roster: w.roster, id: w.id };
  const job = (minutes = 5) => new Job(w.env, w.exec, deps, "test", 1, minutes);
  /** 以某個人的身分呼叫伺服器裡的函式。 */
  const ctx = (who: string) => {
    const c = new Ctx(new Request("https://learn.test/"), w.env, w.exec, deps);
    c.viewer = { ...w.cards.find((x) => x.id === who)!, unsure: false } as never;
    return c;
  };
  const send = (n: Partial<Notice> & Pick<Notice, "to">) => notify(job(), { type: "course_new", title: "新課程上架", body: "內容", link: "/013/1", ...n });
  // 全天都可以響：測試在任何時間跑都一樣（晚上不響另外測）。
  w.env.DB.raw.prepare("INSERT INTO settings (key, value_json, ver, updated_at) VALUES ('notices', ?, 1, '2026-01-01')").run(JSON.stringify({ quietFrom: 0, quietTo: 0, nightFrom: 0 }));
  return Object.assign(w, { o, job, ctx, send });
}

test("同一件事併成一則：次數加一、變回未讀、排到最上面；標題說出幾次", async () => {
  const w = await start();
  assert.equal(await w.send({ to: ["partner", "partner", "@secretary", ""], type: "course_update", title: "「新人第一課」有更新", group: "up:c-new" }), 1, "重複的、不是人的會自動拿掉");
  await w.send({ to: "partner", title: "另一件事" });
  const me = w.as("partner");
  const first = (await me.get("/notices")).body;
  assert.deepEqual([first.unread, first.items.map((x: any) => x.title)], [2, ["另一件事", "「新人第一課」有更新"]]);
  assert.equal((await me.post("/notices/read", { ids: [first.items[1].id] })).body.unread, 1);
  await w.send({ to: "partner", type: "course_update", title: "「新人第一課」有更新", group: "up:c-new" });
  const now = (await me.get("/notices")).body;
  assert.deepEqual([now.unread, now.items[0].title, now.items[0].n, now.items[0].read, now.items.length], [2, "「新人第一課」有更新（共 2 次更新）", 2, false, 2]);
  // 名字接在後面、同一個名字不重複
  for (const body of ["王範例", "林示範", "王範例"]) await w.send({ to: "founder", type: "sub_new", title: "你的頻道有新的訂閱者", group: "sub-new:channel:founder:1", add: true, body });
  const f = (await w.as("founder").get("/notices")).body.items[0];
  assert.deepEqual([f.title, f.body], ["你的頻道有新的訂閱者（3 位）", "王範例、林示範"]);
  // once：發過就不再發，就算已經讀了
  assert.equal(await w.send({ to: "partner", group: "g1", once: true }), 1);
  await me.post("/notices/read", {});
  assert.equal(await w.send({ to: "partner", group: "g1", once: true }), 0);
  assert.equal((await me.get("/notices/pulse")).body.n, 0);
});
test("清單：一次 30 則接著拿；待辦提醒不列在清單、只在小查詢裡；別人看不到我的", async () => {
  const w = await start();
  for (let i = 0; i < 35; i++) await w.send({ to: "partner", title: `第 ${i} 則` });
  w.env.DB.raw.prepare("UPDATE notices SET created_at = '2026-12-01T00:00:00.000Z'").run(); // 同一毫秒的也不可以漏
  await w.send({ to: "partner", type: "order", title: "報名通過" });
  await new Promise((r) => setTimeout(r, 3));
  await w.send({ to: "partner", type: "task", title: "有 1 件待辦" });
  const me = w.as("partner");
  const a = (await me.get("/notices")).body;
  assert.deepEqual([a.items.length, a.unread, a.items[0].title], [30, 36, "報名通過"]);
  const b = (await me.get(`/notices?after=${encodeURIComponent(a.next)}`)).body;
  assert.deepEqual([b.items.length, b.next], [6, null]);
  assert.equal(new Set([...a.items, ...b.items].map((x: any) => x.id)).size, 36, "接著拿不重複、不漏");
  assert.equal((await me.get("/notices?helper=abc")).status, 400);
  assert.equal((await me.get("/notices/pulse")).body.last.title, "有 1 件待辦", "小查詢看得到待辦提醒");
  // 別人拿不到、也標不到我的
  const other = w.as("consumer");
  assert.equal((await other.get("/notices")).body.items.length, 0);
  await other.post("/notices/read", { ids: [a.items[0].id] });
  assert.equal((await me.get("/notices")).body.unread, 36);
  assert.equal((await w.as("guest").get("/notices")).status, 401);
  const c = w.ctx("partner");
  c.viewing = true;
  assert.throws(() => c.self, { status: 403 }, "用別人的身分看時，看不到他的私人內容");
});
test("手機通知：登記、收到的內容、三則合成一則、失效的裝置拿掉、對方忙就晚點再送", async () => {
  const w = await start();
  const me = w.as("partner");
  assert.match((await me.get("/push/key")).body.key, /^[\w-]{87}$/);
  const sub = await w.o.device(1);
  assert.equal((await me.post("/push/devices", { ...sub, keys: { p256dh: "x", auth: "y" } })).status, 400);
  const saved = (await me.post("/push/devices", sub, { "user-agent": "Mozilla/5.0 (Linux; Android 15) Chrome/130" })).body;
  assert.deepEqual(saved, { ok: true, dead: false, id: await deviceId(sub.endpoint) });
  await w.send({ to: ["partner", "consumer"], title: "報名通過", body: "可以上課了", type: "order", link: "/013/1" });
  await w.drain(true);
  assert.equal(w.o.pushes.length, 1, "沒有登記裝置的人不送");
  assert.deepEqual([w.o.pushes[0]!.title, w.o.pushes[0]!.body, w.o.pushes[0]!.link, w.o.pushes[0]!.unread], ["報名通過", "可以上課了", "/013/1", 1]);
  // 併進去的不再響
  await w.send({ to: "partner", group: "a", title: "甲" });
  await w.drain(true);
  await w.send({ to: "partner", group: "a", title: "甲" });
  await w.drain(true);
  assert.equal(w.o.pushes.length, 2);
  // 一次好幾則：合成一則
  for (const t of ["一", "二", "三"]) await w.send({ to: "partner", title: t });
  await w.drain(true);
  assert.deepEqual([w.o.pushes.length, w.o.pushes[2]!.title, w.o.pushes[2]!.body], [3, "你有 3 則新通知", "三、二、一"]);
  // 對方忙：這一則留著，兩分鐘後重送
  w.o.pushStatus = () => 503;
  await w.send({ to: "partner", title: "忙線中" });
  await w.drain(true);
  assert.equal(w.one("SELECT push_state AS s FROM notices WHERE title = '忙線中'").s, "wait");
  w.o.pushStatus = () => 201;
  await flushPushes(w.job(), Date.now() + 3 * MIN);
  assert.equal(w.o.pushes.at(-1)!.title, "忙線中");
  // 測試通知：每一台回報真正的結果；失效的當場拿掉，同一個網址再登記會說「作廢了」
  w.o.pushStatus = () => 410;
  const t = (await me.post("/push/test")).body;
  assert.deepEqual([t.devices, t.ok, t.results[0].ok, t.results[0].reason.includes("已經關掉")], [1, 0, false, true]);
  assert.equal((await me.get("/push/devices")).body.items.length, 0);
  w.o.pushStatus = () => 201;
  assert.deepEqual((await me.post("/push/devices", sub)).body, { ok: false, dead: true, id: saved.id });
  // 自己剛按的（訂閱成功）不響
  await me.post("/push/devices", await w.o.device(2));
  const had = w.o.pushes.length;
  await w.send({ to: "partner", type: "sub_ok", title: "你訂閱了" });
  await w.drain(true);
  assert.equal(w.o.pushes.length, had);
});
test("同一支手機換人登入就歸新的人；手機自己換網址時不用登入，但只能換同一筆", async () => {
  const w = await start();
  const sub = await w.o.device(1);
  await w.as("partner").post("/push/devices", sub);
  await w.as("consumer").post("/push/devices", sub);
  assert.deepEqual(w.all("SELECT member_id FROM push_devices"), [{ member_id: "consumer" }]);
  const next = await w.o.device(9);
  const renew = (old: string) => w.as("guest").raw("/api/v2/push/renew", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ old, sub: next }) }).then((r) => r.status);
  assert.equal(await renew("https://fcm.googleapis.com/fcm/send/not-mine"), 204, "認不出來就安靜回 204");
  assert.equal(await renew(sub.endpoint), 200);
  assert.deepEqual(w.all("SELECT endpoint, member_id FROM push_devices"), [{ endpoint: next.endpoint, member_id: "consumer" }]);
  const list = (await w.as("consumer").get("/push/devices")).body.items;
  assert.ok(!JSON.stringify(list).includes("fcm.googleapis.com"), "畫面拿不到推播網址");
  assert.equal((await w.as("partner").del(`/push/devices/${list[0].id}`)).body.items.length, 0);
  assert.equal(w.all("SELECT 1 FROM push_devices").length, 1, "別人移除不了我的裝置");
  await w.as("consumer").del(`/push/devices/${list[0].id}`);
  assert.equal(w.all("SELECT 1 FROM push_devices").length, 0);
});
test("晚上不響、早上補送：一般的晚上 8 點起、重要的晚上 10 點起，早上 8 點一起響", async () => {
  const h = { quietFrom: 20, quietTo: 8, nightFrom: 22 };
  const tw = (s: string) => at(`${s}:00+08:00`);
  assert.equal(ringAt(h, "quiet", tw("2026-12-25T19:59")), tw("2026-12-25T19:59"));
  assert.equal(ringAt(h, "quiet", tw("2026-12-25T21:00")), tw("2026-12-26T08:00"));
  assert.equal(ringAt(h, "ring", tw("2026-12-25T21:00")), tw("2026-12-25T21:00"));
  assert.equal(ringAt(h, "ring", tw("2026-12-25T23:30")), tw("2026-12-26T08:00"));
  assert.equal(ringAt(h, "ring", tw("2026-12-26T03:00")), tw("2026-12-26T08:00"));
  assert.equal(ringAt(h, "none", tw("2026-12-25T12:00")), null);
});
test("寄信：十分鐘內看過就不寄、一小時最多一封、關掉的不寄、會員中心沒回答就晚點再寄", async () => {
  const mails: Record<string, string> = { partner: "partner@example.com", consumer: "consumer@example.com", founder: "founder@example.com" };
  let busy = false;
  const w = await start({ id: { "mail/find": (b: any) => (busy ? Promise.reject(new IdError(503, "busy", "忙")) : { emails: Object.fromEntries(b.members.filter((m: string) => mails[m]).map((m: string) => [m, mails[m]])) }) } });
  const later = () => Date.now() + 11 * MIN;
  await w.send({ to: ["partner", "consumer", "founder", "newbie"], type: "order", title: "報名通過", body: "可以上課了", link: "/013/1" });
  await w.send({ to: "partner", title: "新課程（不寄信）" });
  assert.equal(await flushMail(w.job()), 0, "還不到十分鐘");
  await w.as("consumer").post("/notices/read", {});
  await w.as("founder").put("/notices/settings", { mail: false });
  busy = true;
  assert.equal(await flushMail(w.job(), later()), 0, "會員中心沒有回答：不可以當成沒有信箱");
  busy = false;
  await flushMail(w.job(), later());
  assert.deepEqual(w.o.mails.map((m) => [m.to, m.subject.includes("報名通過")]), [["partner@example.com", true]], "看過的、關掉的、沒信箱的都不寄");
  assert.ok(w.o.mails[0]!.html.includes("https://learn.hglobal1985.com/013/1"));
  // 一小時內第二件：先不寄，過了一小時才寄
  await w.send({ to: "partner", type: "order", title: "另一門通過" });
  assert.equal(await flushMail(w.job(), later()), 0);
  assert.equal(await flushMail(w.job(), Date.now() + 61 * MIN), 1);
  // 今天能寄的量用完：這一輪停手，隔天之前都不再試
  w.o.mailError = "E_DAILY_LIMIT_EXCEEDED";
  await w.send({ to: "partner", type: "order", title: "第三門通過" });
  assert.equal(await flushMail(w.job(), Date.now() + 3 * 60 * MIN), 0);
  w.o.mailError = null;
  assert.equal(await flushMail(w.job(), Date.now() + 3 * 60 * MIN), 0, "今天不再寄");
  assert.equal(w.one("SELECT mailed_at AS m FROM notices WHERE title = '第三門通過'").m, null, "還沒寄出去的留著明天寄");
});
const NAS = { env: { NAS_URL: "https://films.test", NAS_SECRET: "k" }, id: { "mail/find": (b: any) => ({ emails: Object.fromEntries(b.members.map((m: string) => [m, `${m}@example.com`])) }) } };
/** 假的 NAS：up 可以關掉；其他 App 都好好的。 */
async function withNas(run: (o: { up: boolean }) => Promise<void>): Promise<void> {
  const was = net.fetch;
  const o = { up: true };
  net.fetch = async (u) => (u === "https://films.test/ok" ? (o.up ? new Response(null, { status: 204 }) : Promise.reject(new Error("連不到"))) : Response.json({ sha: "abcdef1" }));
  try {
    await run(o);
  } finally {
    net.fetch = was;
  }
}
test("連不到 NAS：連續兩次沒回應才講，站內和 Email 都有，只給超級管理員、只講一次；恢復了說一聲，再斷才再講", async () => {
  const w = await start(NAS);
  const told = (type = "nas_down") => w.all("SELECT member_id AS m, title, body FROM notices WHERE type = ?", type);
  await withNas(async (nas) => {
    const round = async (n: number) => {
      for (let i = 0; i < n; i++) await appsRound(w.job());
    };
    await round(1);
    nas.up = false;
    await round(1);
    assert.equal(told().length, 0, "只有一次：可能是網路抖一下");
    await round(3);
    assert.deepEqual(told().map((x: any) => x.m), ["super"]);
    assert.ok(told()[0].title.includes("連不到 NAS") && told()[0].body.includes("停電"));
    assert.equal(w.all("SELECT 1 FROM notices WHERE type = 'watch' AND title LIKE '%沒有回答%'").length, 0, "不和其他 App 的提醒重複");
    await flushMail(w.job(), Date.now() + 11 * MIN);
    assert.deepEqual(w.o.mails.map((m) => [m.to, m.subject.includes("連不到 NAS")]), [["super@example.com", true]]);
    const page = async () => (await w.as("super").get("/admin/nas")).body;
    assert.deepEqual([(await page()).state, (await page()).outages.map((x: any) => x.until)], ["bad", [""]]);
    nas.up = true;
    await round(2);
    assert.deepEqual(told("nas_back").map((x: any) => x.m), ["super"], "恢復只講一次");
    assert.match(told("nas_back")[0].body, /斷了大約 1 分鐘/);
    await flushMail(w.job(), Date.now() + 90 * MIN);
    assert.equal(w.o.mails.length, 1, "恢復不寄 Email");
    assert.equal(w.one("SELECT n FROM owner_watch WHERE kind = 'nas-down'").n, 0, "「今天」那裡馬上歸零");
    const now = await page();
    assert.ok(now.state === "ok" && now.outages.length === 1 && now.outages[0].until);
    w.env.DB.raw.exec("UPDATE owner_watch SET notified_at = '2026-01-01T00:00:00.000Z' WHERE kind = 'nas-down'");
    nas.up = false;
    await round(2);
    assert.equal(told().length, 2, "下一次斷線再講一次");
  });
});
test("NAS 的通知聽後台：幾次才講、恢復要不要講；只斷一下的恢復了也不用講", async () => {
  const w = await start(NAS);
  const count = (type: string) => w.all("SELECT 1 FROM notices WHERE type = ?", type).length;
  await withNas(async (nas) => {
    await w.as("super").put("/admin/settings/nas", { change: { downTimes: 3, backTell: false } });
    nas.up = false;
    for (let i = 0; i < 2; i++) await appsRound(w.job());
    assert.equal(count("nas_down"), 0);
    await appsRound(w.job());
    assert.equal(count("nas_down"), 1);
    nas.up = true;
    await appsRound(w.job());
    assert.equal(count("nas_back"), 0, "關掉了");
    await w.as("super").put("/admin/settings/nas", { change: { downTimes: 3, backTell: true } });
    nas.up = false;
    await appsRound(w.job());
    nas.up = true;
    await appsRound(w.job());
    assert.equal(count("nas_back"), 0, "沒說過斷了，就不用說恢復");
  });
});
test("NAS 太久沒同步、硬碟快滿：聽後台的數字；0 就是不提醒；連不到時不重複講", async () => {
  const w = await start(NAS);
  const hit = async (kind: string) => (await nasWatches.find((x) => x.kind === kind)!.run(w.job())).map((x) => x.label);
  const set = (change: object) => w.as("super").put("/admin/settings/nas", { change });
  assert.deepEqual([await hit("nas-sync"), await hit("nas-space")], [[], []], "還沒同步過：沒有東西好講");
  const G = 1024 ** 3;
  w.env.DB.raw.exec(`INSERT INTO nas_pulse (id, at, now_json) VALUES (1, '${new Date(Date.now() - 3 * 60 * MIN).toISOString()}', '{"free":${8 * G},"total":${100 * G},"bin":4}')`);
  assert.match((await hit("nas-sync"))[0]!, /3 小時前/);
  assert.match((await hit("nas-space"))[0]!, /只剩 8.0 GB（8%）.*4 支/);
  await set({ syncHours: 5, freePct: 5 });
  assert.deepEqual([await hit("nas-sync"), await hit("nas-space")], [[], []]);
  await set({ syncHours: 0, freePct: 0 });
  assert.deepEqual([await hit("nas-sync"), await hit("nas-space")], [[], []]);
  await set({ syncHours: 2 });
  await withNas(async (nas) => {
    nas.up = false;
    await appsRound(w.job());
    assert.deepEqual(await hit("nas-sync"), [], "連不到已經講過了");
  });
});
test("退訂連結：打開只看到按鈕，按了才退訂；從信裡點回來只能到本站", async () => {
  const w = await start();
  await w.as("partner").put("/notices/settings", { weekly: true });
  const token = w.one("SELECT token FROM mail_prefs WHERE member_id = 'partner'").token as string;
  const g = w.as("guest");
  const see = await g.raw(`/api/v2/mail/unsub?t=${token}`);
  assert.ok((await see.text()).includes("<button>取消每週學習報告</button>"));
  assert.equal((await w.as("partner").get("/notices/settings")).body.weekly, true, "信箱服務自動先點一次連結，不可以就退訂");
  // 信箱軟體的一鍵退訂：直接 POST，沒有來源標頭
  const off = await w.app.fetch(new Request(`https://learn.test/api/v2/mail/unsub?t=${token}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" }), w.env, w.exec);
  assert.ok((await off.text()).includes("已經取消"));
  assert.equal((await w.as("partner").get("/notices/settings")).body.weekly, false);
  await g.raw(`/api/v2/mail/unsub?t=${token}&on=1`, { method: "POST" });
  assert.equal((await w.as("partner").get("/notices/settings")).body.weekly, true);
  assert.ok((await (await g.raw("/api/v2/mail/unsub?t=abc")).text()).includes("已經失效"));
  const go = async (to: string) => (await g.raw(`/api/v2/mail/go?t=${token}&w=2026-11-09&to=${encodeURIComponent(to)}`)).headers.get("location");
  assert.deepEqual([await go("/013/1"), await go("https://evil.example"), await go("//evil.example"), await go("/\\evil")], ["/013/1", "/", "/", "/"]);
});
test("訂閱通知雙方：第一次才通知；訂自己的、訂自己負責的不說「有新的訂閱者」", async () => {
  const w = await start();
  await announceFollow(w.ctx("consumer"), "channel", "partner");
  await announceFollow(w.ctx("consumer"), "channel", "partner");
  await announceFollow(w.ctx("newbie"), "channel", "partner");
  await announceFollow(w.ctx("partner"), "channel", "partner");
  const mine = w.all("SELECT member_id AS m, type, title, body, link, n FROM notices ORDER BY member_id, type");
  assert.deepEqual(mine.map((x) => [x.m, x.type, x.n]), [["consumer", "sub_ok", 1], ["newbie", "sub_ok", 1], ["partner", "sub_new", 2]]);
  const [a, b] = ["consumer", "newbie"].map((m) => w.cards.find((x) => x.id === m)!.name);
  assert.equal(mine[2].body, `${a}、${b}`);
  assert.equal(mine[2].link, "/me/space?subs=1");
  // 中心：會長收到；會長自己訂自己的中心，只有「你訂閱了」
  await announceFollow(w.ctx("partner"), "center", "u1");
  await announceFollow(w.ctx("president"), "center", "u1");
  const c = w.all("SELECT member_id AS m, type, n FROM notices WHERE group_key LIKE '%center:u1%' ORDER BY type, member_id");
  assert.deepEqual(c.map((x) => [x.m, x.type, x.n]), [["president", "sub_new", 1], ["partner", "sub_ok", 1], ["president", "sub_ok", 1]]);
  for (const [k, id] of [["series", "s-night"], ["course", "c-class"], ["brand", "b-food"]] as const) await announceFollow(w.ctx("outsider"), k, id);
  assert.equal(w.all("SELECT 1 FROM notices WHERE member_id = 'outsider' AND type = 'sub_ok'").length, 3);
  assert.ok(w.all("SELECT 1 FROM notices WHERE type = 'sub_new' AND group_key LIKE 'sub-new:brand:%'").length >= 1, "品牌的訂閱者通知總部");
});
test("發送紀錄：六小時內同一件事併成一筆；自己看自己的，超級管理員看全部", async () => {
  const w = await start();
  for (const n of [5, 8]) {
    const c = w.ctx("president");
    await write(c.db, logSent(c, "「新人第一課」有更新", "/new/1", n));
  }
  const mine = (await w.as("president").get("/notices/log")).body.items;
  assert.deepEqual(mine.map((x: any) => [x.sent, x.more]), [[8, 1]]);
  assert.equal((await w.as("partner").get("/notices/log")).body.items.length, 0);
  assert.equal((await w.as("super").get("/notices/log")).body.items[0].by, w.cards.find((x) => x.id === "president")!.name);
});
test("查詢都用得到索引（通知清單、未讀數、等著推播、等著寄信）", async () => {
  const w = await start();
  const plan = (sql: string) => w.all(`EXPLAIN QUERY PLAN ${sql}`).map((x) => x.detail).join("；");
  assert.match(plan("SELECT id FROM notices WHERE member_id = 'a' AND (created_at, id) < ('9', '') AND type NOT IN (SELECT value FROM json_each('[]')) ORDER BY created_at DESC, id DESC LIMIT 31"), /SEARCH notices USING INDEX notices_member/);
  assert.match(plan("SELECT COUNT(*) AS n FROM notices WHERE member_id = 'a' AND read_at IS NULL AND type <> 'task'"), /SEARCH notices USING INDEX notices_unread/);
  assert.match(plan("SELECT id FROM notices WHERE push_state = 'wait' AND push_at <= '9' ORDER BY push_at LIMIT 500"), /SEARCH notices USING INDEX notices_push/);
  assert.match(plan("SELECT id FROM notices WHERE mailed_at IS NULL AND read_at IS NULL AND type IN ('a', 'b') AND created_at >= '1' AND created_at <= '9' AND member_id NOT IN (SELECT value FROM json_each('[]')) ORDER BY created_at LIMIT 400"), /SEARCH notices USING INDEX notices_mail/);
});
