/** 到時間才發的：早上的待辦、每天一封、明天開課、課表、主動提醒、每週學習報告；還有別的 App 的通知。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeOutside } from "../dev/outside.ts";
import { dailyMail, digestAt } from "../src/domains/notices/mail-flush.ts";
import { incidents, runWatches } from "../src/domains/notices/owner.ts";
import { recordIncident } from "../src/domains/notices/incident.ts";
import { remindCourses, remindMonth, remindSchedules, scheduleTick } from "../src/domains/notices/remind.ts";
import { remindTodos } from "../src/domains/notices/todo.ts";
import { weeklyMoment, weeklyReports, weeklyTick, weekRange } from "../src/domains/notices/weekly.ts";
import type { Domain } from "../src/kernel/domain.ts";
import { Job } from "../src/kernel/jobs.ts";
import type { Watch } from "../src/kernel/sources.ts";
import { addDays, iso, shiftMonth, twDay } from "../src/shared.ts";
import { type WorldOptions, world } from "./world.ts";

const H = 3600_000;
const MAILS = { "mail/find": (b: any) => ({ emails: Object.fromEntries(b.members.map((m: string) => [m, `${m}@example.com`])) }) };
async function start(o: WorldOptions = {}) {
  const out = await fakeOutside();
  const w = await world({ id: MAILS, ...o, env: { ...(out.env as object), ...o.env } });
  const job = (minutes = 5) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, minutes);
  return Object.assign(w, { o: out, job, set: (key: string, v: unknown) => void w.env.DB.raw.prepare("INSERT OR REPLACE INTO settings (key, value_json, ver, updated_at) VALUES (?, ?, 1, '2026-01-01')").run(key, JSON.stringify(v)) });
}
const zone = (more: Partial<Domain>): Domain => ({ name: "try", tables: {}, ...more });

test("待辦：每一區各出一段，壞掉的那一段說出來、別段照常；放超過一天的早上提醒一次，同一批三天內不再提醒", async () => {
  let bad = false;
  const old = iso(Date.now() - 30 * H);
  const w = await start({
    more: [
      zone({
        todos: [
          { kind: "ask", label: "上台申請", unit: "位", mine: async (c) => (c.me.id === "president" ? { n: 1, items: [{ id: "ask:1", kind: "ask", title: "王範例想上台", at: old }] } : { n: 0, items: [] }), waiting: async () => [{ id: "1", at: old, to: ["president", "@secretary"] }] },
          { kind: "bad", label: "壞掉的", unit: "件", mine: async () => (bad ? Promise.reject(new Error("壞了")) : { n: 0, items: [] }), waiting: async () => Promise.reject(new Error("壞了")) },
        ],
      }),
    ],
  });
  const me = w.as("president");
  assert.deepEqual((await me.get("/todos")).body, { n: 1, groups: [{ kind: "ask", label: "上台申請", n: 1, items: [{ id: "ask:1", kind: "ask", title: "王範例想上台", at: old }] }], down: [] });
  bad = true;
  const half = (await me.get("/todos")).body;
  assert.deepEqual([half.n, half.down], [1, ["壞掉的"]]);
  const day = (n: number) => digestAt(Date.now() + n * 24 * H, 9) + 60_000;
  assert.equal(await remindTodos(w.job(), digestAt(Date.now(), 9) - 60_000), 0, "還沒到早上 9 點半");
  assert.equal(await remindTodos(w.job(), day(0)), 1);
  assert.equal(await remindTodos(w.job(), day(0) + 600_000), 0, "一天只做一次");
  const n = w.one("SELECT member_id AS m, type, title, body FROM notices");
  assert.deepEqual({ ...n }, { m: "president", type: "task", title: "有 1 件待辦等你處理", body: "1 位上台申請" });
  assert.deepEqual([await remindTodos(w.job(), day(1)), await remindTodos(w.job(), day(2))], [0, 0], "同一批三天內不再提醒");
  assert.equal(await remindTodos(w.job(), day(3)), 1);
  // 每天一封：待辦只用那一則總結
  w.env.DB.raw.prepare("UPDATE notices SET created_at = ? WHERE type = 'task'").run(iso(digestAt(Date.now(), 9) + 1000));
  w.env.DB.raw.prepare("UPDATE notices SET group_key = ? WHERE type = 'task'").run(`todo:${twDay()}`);
  assert.equal(await dailyMail(w.job(), digestAt(Date.now(), 9) + 5 * 60_000), 1);
  assert.deepEqual([w.o.mails.length, w.o.mails[0]!.to, w.o.mails[0]!.text.includes("1 位上台申請")], [1, "president@example.com", true]);
  assert.equal(await dailyMail(w.job(), digestAt(Date.now(), 9) + 20 * 60_000), 0, "同一天不寄第二封");
});
test("剛搬完家：舊網站留下來的待辦第一天只記著、不通知；開站以後才進來的照常；三天後還沒處理才提醒", async () => {
  const moved = iso(digestAt(Date.now(), 9) - 5 * H);
  const list = [{ id: "舊的", at: iso(Date.parse(moved) - 30 * H), to: ["president", "super"] }, { id: "停機前剛進來的", at: iso(Date.parse(moved) - H), to: ["president"] }];
  const w = await start({ more: [zone({ todos: [{ kind: "ask", label: "上台申請", unit: "位", mine: async () => ({ n: 0, items: [] }), waiting: async () => list }] })] });
  w.env.DB.raw.prepare("INSERT INTO day_marks (name, day) VALUES ('todo.moved', ?)").run(moved);
  w.env.DB.raw.exec("INSERT INTO push_devices (endpoint, id, member_id, p256dh, auth, ua, seen_at, created_at) VALUES ('https://push.example/1', 'd1', 'president', 'x', 'y', '', '2026-01-01', '2026-01-01')");
  const day = (n: number) => digestAt(Date.now() + n * 24 * H, 9) + 60_000;
  assert.equal(await remindTodos(w.job(), day(0)), 0);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM notices").n, 0);
  assert.equal(w.all("SELECT name FROM day_marks WHERE name = 'todo.moved'").length, 0, "記號只用一次");
  list.push({ id: "開站後的", at: iso(Date.parse(moved) + H), to: ["super"] });
  assert.equal(await remindTodos(w.job(), day(1)), 1, "只有新的那一件的負責人");
  assert.deepEqual(w.all("SELECT member_id AS m FROM notices").map((r) => r.m), ["super"]);
  assert.equal(await remindTodos(w.job(), day(3)), 1, "三天後還沒處理");
});
test("主動提醒：同一筆只講一次；額度好了又發生才再講；關掉的只記不發；查不到不可以當成沒有了", async () => {
  let dup: string[] = ["1", "2"];
  let full = true;
  let broken = false;
  const watch = (w: Partial<Watch> & Pick<Watch, "kind" | "group" | "run">): Watch => ({ label: w.kind, desc: "說明", link: "/admin/x", title: (n) => `${w.kind} ${n} 筆`, ...w });
  const w = await start({
    more: [
      zone({
        watches: [
          watch({ kind: "dup", group: "decide", run: async () => dup.map((k) => ({ k, label: `第 ${k} 組` })) }),
          watch({ kind: "space", group: "quota", run: async () => (broken ? Promise.reject(new Error("查不到")) : full ? [{ k: "2026-12", label: "八成" }] : []) }),
        ],
      }),
    ],
  });
  const boss = w.as("super");
  const told = () => w.all("SELECT title, body, link FROM notices WHERE member_id = 'super' ORDER BY created_at, id");
  const go = () => runWatches(w.job(), { only: ["dup", "space"] });
  assert.equal(await go(), 1, "要決定的第一次只記下來（搬家那天不可以一次倒一堆），額度的馬上講");
  assert.deepEqual(told(), [{ title: "space 1 筆", body: "八成", link: "/admin/x" }]);
  dup = ["1", "2", "3"];
  assert.equal(await go(), 1);
  assert.deepEqual(told()[1], { title: "dup 1 筆", body: "第 3 組", link: "/admin/x" }, "只講新的那一筆");
  assert.equal(await go(), 0, "講過就不再講");
  // 額度好了又發生：超過一天才算新的
  full = false;
  await go();
  full = true;
  assert.equal(await go(), 0, "剛好又壞、不到一天：不重複講");
  full = false;
  w.env.DB.raw.prepare("UPDATE owner_alerts SET seen_at = '2026-01-01T00:00:00.000Z' WHERE kind = 'space'").run();
  await go();
  full = true;
  dup = ["1", "2", "3", "4"];
  assert.equal(await go(), 2);
  assert.deepEqual(told().at(-1), { title: "有 2 件事要請你看一下", body: "・dup 1 筆\n・space 1 筆", link: "/admin/watches" }, "一次好幾種合成一則");
  // 查不到：保留上一次的結果
  broken = true;
  await go();
  const list = (await boss.get("/admin/watches")).body.items;
  assert.deepEqual(list.filter((x: any) => ["dup", "space"].includes(x.kind)).map((x: any) => [x.kind, x.n]), [["dup", 4], ["space", 1]]);
  // 關掉：只記不發，之後打開不會補發
  await boss.put("/admin/watches", { kind: "dup", off: true });
  dup.push("5");
  assert.equal(await go(), 0);
  await boss.put("/admin/watches", { kind: "dup", off: false });
  assert.equal(await go(), 0);
  assert.equal((await w.as("president").get("/admin/watches")).status, 403);
  // 剛發生的失敗：24 小時內累計夠多次才算
  for (let i = 0; i < 2; i++) await recordIncident(w.job(), "email", "寄信服務忙");
  assert.equal((await incidents(w.job(), "email", 3)).length, 0);
  await recordIncident(w.job(), "email", "寄信服務忙");
  assert.deepEqual(await incidents(w.job(), "email", 3), [{ k: "now", label: "寄信服務忙" }]);
});
test("繳作業來拿通知：密鑰不對一律拒絕；只給那位會員、那幾類；看過了寫回來", async () => {
  const secret = "s".repeat(32);
  const w = await start({ env: { APP_BRIDGE_SECRET: secret } });
  const { notify } = await import("../src/kernel/notify.ts");
  for (const [type, title] of [["comment", "有人回覆你"], ["order", "報名通過"], ["task", "待辦"]] as const) await notify(w.job(), { type, to: "partner", title, link: "/013/1" });
  const ask = async (body: unknown, key = secret) => {
    const r = await w.app.fetch(new Request("https://learn.test/api/v2/internal/notices", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(body) }), w.env, w.exec);
    return { status: r.status, body: (await r.json()) as any };
  };
  assert.equal((await ask({ member_id: "partner" }, "wrong".repeat(6))).status, 401);
  assert.equal((await ask({})).status, 400);
  const def = await ask({ member_id: "partner", action: "list" });
  assert.deepEqual([def.body.categories, def.body.notices.map((x: any) => [x.title, x.read])], [["comment"], [["有人回覆你", false]]]);
  const all = await ask({ member_id: "partner", categories: ["comment", "review", "hack"] });
  assert.equal(all.body.notices.length, 2);
  assert.deepEqual((await ask({ member_id: "partner", action: "read", id: def.body.notices[0].id })).body, { ok: true });
  assert.equal((await ask({ member_id: "partner" })).body.notices[0].read, true);
  await ask({ member_id: "partner", categories: ["review"], action: "read_all" });
  assert.deepEqual(w.all("SELECT type FROM notices WHERE read_at IS NULL"), [{ type: "task" }]);
});
test("繳作業的通知：即時去問；讀不到只說讀不到，不影響別的", async () => {
  const w = await start({ env: { APP_BRIDGE_SECRET: "k".repeat(32) } });
  let up = true;
  w.o.on((c) => (c.url.hostname !== "homework.hglobal1985.com" ? null : !up ? new Response("", { status: 500 }) : c.url.pathname.endsWith("/stats") ? Response.json({ activities: 12 }) : c.json.action === "list" ? Response.json({ notices: [{ id: 1, title: "老師回覆了", body: "", link: "https://evil.example", read: false, createdAt: "2026-12-01" }] }) : Response.json({ ok: true })));
  const me = w.as("partner");
  const got = (await me.get("/notices/homework")).body;
  assert.deepEqual([got.ok, got.items[0].title, got.items[0].link], [true, "老師回覆了", "/"], "連結只能是那個 App 自己的");
  assert.equal(w.o.calls[0]!.json.member_id, "partner");
  assert.deepEqual((await me.post("/notices/homework/read", { id: "1" })).body, { ok: true });
  assert.deepEqual((await w.as("guest").get("/homework/total")).body, { total: 12 });
  up = false;
  assert.deepEqual((await me.get("/notices/homework")).body, { ok: false, origin: "https://homework.hglobal1985.com", items: [] });
  assert.deepEqual((await w.as("guest").get("/homework/total")).body, { total: 12 }, "記著的還能用");
});
test("明天開課：前一天晚上通知已經報名的人，一門課只提醒一次；課表：只催還沒上傳的中心的會長、音控", async () => {
  const w = await start();
  const now = Date.parse(`${twDay()}T20:30:00+08:00`);
  w.env.DB.raw.prepare("UPDATE courses SET starts_on = ? WHERE id = 'c-class'").run(addDays(twDay(now), 1));
  w.env.DB.raw.prepare("DELETE FROM enrollments").run();
  w.env.DB.raw.prepare("INSERT INTO enrollments (member_id, course_id, state, at) VALUES ('partner', 'c-class', 'ok', '2026-12-01'), ('consumer', 'c-class', 'pending', '2026-12-01')").run();
  assert.equal(await remindCourses(w.job(), Date.parse(`${twDay()}T10:00:00+08:00`)), 0, "早上不發");
  assert.equal(await remindCourses(w.job(), now), 1);
  assert.equal(await remindCourses(w.job(), now + 600_000), 0);
  const n = w.one("SELECT member_id AS m, title, body, link FROM notices");
  assert.deepEqual([n.m, n.title, n.body.includes("明天開課")], ["partner", "明天開課提醒", true]);
  assert.deepEqual([remindMonth({ target: "this" }, now), remindMonth({ target: "next" }, Date.parse("2026-12-31T23:00:00+08:00"))], [twDay(now).slice(0, 7), "2027-01"]);
  w.set("schedule_remind", { on: true, target: "this", startDay: 1, everyDays: 1, hour: 8 });
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  assert.equal(await scheduleTick(w.job(), Date.parse(`${twDay()}T10:00:00+08:00`)), 2, "示範一中心的會長、音控");
  assert.equal(await scheduleTick(w.job(), Date.parse(`${twDay()}T11:00:00+08:00`)), 0, "同一天只催一次");
  w.env.DB.raw.prepare("INSERT INTO center_schedules (unit_id, ym, pic_key, at) VALUES ('u1', '2026-12', 'schedule/u1/a.jpg', '2026-12-01')").run();
  assert.deepEqual(await remindSchedules(w.job(), "2026-12"), { centers: 0, people: 0 });
});
test("每週學習報告：一人一週一封；數字來自學習紀錄；關掉的不寄；寄信忙就晚點再寄、不算次數", async () => {
  const w = await start({ more: [zone({ report: { quote: async () => "慢慢來，比較快。", hot: async () => ({ partner: ["l-n1", "l-n2", "l-new1"], consumer: ["l-new1"], outsider: [] }), reels: async (_b, { members }) => new Map(members.map((m) => [m, { seen: 4, picks: [{ lesson: "l-s1", why: "你最近常看這個系列" }] }])) } })] });
  assert.deepEqual([shiftMonth("2026-01", -1), shiftMonth("2026-12", 1)], ["2025-12", "2027-01"]);
  assert.deepEqual(weekRange("2026-11-09"), { from: "2026-11-08T16:00:00.000Z", to: "2026-11-15T16:00:00.000Z", firstDay: "2026-11-09", nextDay: "2026-11-16" });
  // 星期一早上 10 點，寄到星期日為止的七天
  const now = Date.parse("2026-11-16T10:05:00+08:00");
  const at = (t: string, day = 1) => weeklyMoment(Date.parse(`${t}+08:00`), { day, hour: 10 });
  assert.deepEqual(at("2026-11-16T10:05:00"), { at: Date.parse("2026-11-16T10:00:00+08:00"), week: "2026-11-09" });
  assert.deepEqual([at("2026-11-16T09:59:00").week, at("2026-11-22T23:59:00").week, at("2026-11-23T10:00:00").week], ["2026-11-02", "2026-11-09", "2026-11-16"]);
  assert.deepEqual([at("2026-11-22T10:00:00", 7).week, at("2026-11-24T10:00:00", 7).week, at("2026-11-18T10:00:00", 3).week], ["2026-11-15", "2026-11-15", "2026-11-11"], "星期幾寄，都是寄到前一天");
  const watch = w.env.WATCH.raw;
  watch.prepare("INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES ('partner', 'pl-1', 'l-n3', 'c-night', '', 40, 100, 360, NULL, '2026-11-10T02:00:00.000Z', '2026-11-10T02:10:00.000Z')").run();
  for (const d of ["2026-11-08", "2026-11-09", "2026-11-10", "2026-11-16"]) watch.prepare("INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES (?, 'partner', 'u1', 600, 1)").run(d);
  const r = (await weeklyReports(w.job(), "2026-11-09", ["partner"])).get("partner")!;
  assert.deepEqual([r.mine.days, r.mine.lessons, r.mine.minutes, r.mine.reels], [2, 1, 20, 4]);
  assert.deepEqual([r.resume?.percent, r.resume?.title], [40, "堅持的理由"]);
  assert.deepEqual([r.picks.length, r.hot.map((x) => x.title)], [1, ["從一個決定開始", "認識寰宇"]], "熱門一門課最多一支");
  await w.as("partner").put("/notices/settings", { weekly: false });
  await w.as("consumer").put("/notices/settings", { mail: false });
  assert.equal(await weeklyTick(w.job(), Date.parse("2026-11-16T08:59:00+08:00")), 0, "還沒到時間，上上週的也過了三天、不補");
  const sent = await weeklyTick(w.job(), now);
  const to = w.o.mails.map((m) => m.to);
  assert.ok(sent > 0 && to.length === sent && !to.includes("partner@example.com") && !to.includes("consumer@example.com"));
  const mail = w.o.mails[0]!;
  assert.match(mail.headers!["List-Unsubscribe"]!, /^<https:\/\/learn\.hglobal1985\.com\/api\/v2\/mail\/unsub\?t=[a-f0-9]{32}>$/);
  assert.ok(mail.html.includes("11 月 9 日～11 月 15 日") && mail.html.includes("慢慢來，比較快。") && mail.html.includes("/api/v2/mail/go?t="));
  assert.equal(await weeklyTick(w.job(), now + 60_000), 0, "同一週不寄第二封");
  // 後台把星期一改成星期三：這一週寄過了，等下一個星期三
  w.set("notices", { weekly: { on: true, day: 3, hour: 10 } });
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  assert.equal(await weeklyTick(w.job(), Date.parse("2026-11-18T10:05:00+08:00")), 0);
  assert.equal(w.o.mails.length, sent);
  // 下一次：寄信服務忙，這一批一小時後再來、不算次數
  const next = Date.parse("2026-11-25T10:05:00+08:00");
  w.o.mailError = "E_INTERNAL";
  assert.equal(await weeklyTick(w.job(), next), 0);
  assert.deepEqual(w.all("SELECT DISTINCT state, tries FROM weekly_reports WHERE week = '2026-11-18' AND state = 'wait' AND next_at > ?", iso(next + 30 * 60_000)).map((x) => x.tries).sort(), [0]);
  w.o.mailError = null;
  assert.equal(await weeklyTick(w.job(), next + 61 * 60_000), sent);
  const state = (await w.as("super").get("/admin/notices")).body.weekly;
  assert.deepEqual([state.week, state.sent, state.off], ["2026-11-18", sent, 1]);
  assert.ok((await w.as("super").get("/admin/notices/weekly?week=2026-11-09&kind=consumer")).body.html.includes("上週的學習報告"));
});
test("每週學習報告：一天寄到上限就停，剩下的隔天早上接著寄（留額度給報名、審核的信）", async () => {
  const w = await start();
  w.set("notices", { weekly: { on: true, day: 1, hour: 10, perDay: 20 } });
  const add = w.env.DB.raw.prepare("INSERT INTO weekly_reports (week, member_id, state, next_at, sent_at) VALUES ('2026-11-09', ?, 'sent', '2026-11-16T02:00:00.000Z', '2026-11-16T02:01:00.000Z')");
  for (let i = 0; i < 18; i++) add.run(`x${i}`);
  const go = (t: string) => weeklyTick(w.job(), Date.parse(`2026-11-${t}:00+08:00`));
  assert.equal(await go("16T10:05"), 2, "今天只剩兩封");
  assert.equal(await go("16T10:20"), 0);
  assert.deepEqual(w.all("SELECT DISTINCT next_at FROM weekly_reports WHERE state = 'wait'").map((x) => x.next_at), ["2026-11-17T01:00:00.000Z"]);
  assert.equal(await go("16T20:30"), 0);
  assert.ok((await go("17T09:01")) > 0, "隔天早上接著寄");
  assert.equal(w.all("SELECT 1 FROM weekly_reports WHERE state = 'wait'").length, 0);
});
test("後台通知設定：每一種的響法和寄信可以改、可以復原；別人改過要先重新整理；沒有權限的人看不到", async () => {
  const w = await start();
  const boss = w.as("super");
  const page = (await boss.get("/admin/notices")).body;
  assert.ok(page.rows.length > 15 && page.rows.every((r: any) => r.label && r.desc));
  const saved = (await boss.put("/admin/notices", { change: { push: { comment: "quiet" }, quietFrom: 21 }, ver: page.ver })).body;
  assert.deepEqual([saved.rules.push.comment, saved.rules.quietFrom, saved.rules.digestHour], ["quiet", 21, 9]);
  assert.equal((await boss.put("/admin/notices", { change: { quietFrom: 19 }, ver: page.ver })).status, 409);
  await boss.post(`/undo/${saved.undo.id}`);
  assert.equal((await boss.get("/admin/notices")).body.rules.quietFrom, page.rules.quietFrom);
  assert.equal((await w.as("secretary").get("/admin/notices")).status, 403);
  assert.deepEqual((await w.as("secretary").get("/admin/schedule-remind")).body.missing.map((x: any) => x.id), ["u1", "u2", "u3"], "還沒上傳課表的中心");
});
