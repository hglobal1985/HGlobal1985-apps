/** 全站統計：記下誰打開哪一頁、杜杜龍自己的不算、每天算好、排行。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Job } from "../src/kernel/jobs.ts";
import { rollStats } from "../src/domains/stats/numbers.ts";
import { cleanSeen } from "../src/domains/stats/track.ts";
import { addDays, type LearnPeople, type OwnDevice, type StatsPage, type SuccessBoard, type TopPage, twDay, twHour } from "../src/shared.ts";
import { world } from "./world.ts";

const IPHONE = "390x844@3:ios:mobile";
const PC = "900x1440@2:other:desktop";
const GUEST = { "x-guest-id": "guest-aaaaaaaa" };
const today = twDay();
const line = (p: StatsPage, key: string) => p.lines.find((l) => l.key === key)!;

test("打開網站、打開哪一頁都記得起來；格式不對的、機器人的不收", async () => {
  assert.deepEqual(cleanSeen([["course", "c-1", 2], ["course", "c-1", 1], ["open", "", 1], ["Course", "x", 1], ["course", "a b", 1], ["admin", "/admin/cost", 1], ["admin", "../etc", 1], ["me/orders", "", 999], null, "x"]), [["course", "c-1", 3], ["admin", "/admin/cost", 1], ["me/orders", "", 50]]);
  const w = await world();
  const course = w.one<{ id: string }>("SELECT id FROM courses WHERE status = 'published' LIMIT 1")!.id;
  await w.as("partner").post("/track", { fp: IPHONE, src: "line", open: 1, list: [["course", course, 1], ["home", "", 2]] });
  await w.as("guest").post("/track", { fp: PC, open: 1, list: [["course", course, 1]] }, GUEST);
  await w.as("guest").post("/track", { fp: PC, open: 1 }, { "x-guest-id": "guest-robot-1", "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" });
  await w.drain();
  const seen = w.env.EVENTS.raw.prepare("SELECT substr(who, 1, 2) = 'g:' AS g, page, n, device, self FROM views ORDER BY g, page").all() as Record<string, unknown>[];
  assert.deepEqual(seen.map((x) => Object.values(x).join(",")), ["0,course,1,iphone,0", "0,home,2,iphone,0", "0,open,1,iphone,0", "1,course,1,computer,0", "1,open,1,computer,0"]);
  const p = (await w.as("super").get<StatsPage>("/admin/stats?days=1")).body;
  assert.deepEqual([p.members, p.guests, line(p, "people").n, line(p, "visits").n, line(p, "joined").n], [1, 1, 2, 2, 1]);
  assert.equal(line(p, "people").was, null, "昨天還沒開始記，不拿 0 來比");
  assert.equal(p.hours.iphone?.[twHour()], 1);
  assert.deepEqual(p.sources.map((x) => x.key).sort(), ["", "line"]);
  assert.equal(p.regulars.length, 1);
  assert.ok(p.library.courses > 0 && p.library.bySeries.length > 0);
  const top = async (q: string) => (await w.as("super").get<TopPage>(`/admin/stats/top?${q}`)).body.items;
  assert.deepEqual((await top("kind=course&days=7")).map((x) => [x.id, x.n, x.note]), [[`course:${course}`, 2, "打開 2 次"]]);
  assert.equal((await top("kind=course&days=7&device=iphone"))[0]!.n, 1);
  assert.deepEqual((await top("kind=page&days=1")).map((x) => [x.title, x.n]), [["課程頁", 2], ["首頁", 1]]);
});

test("杜杜龍自己的不算：登入的、做過記號的、無痕但裝置和網路都對的", async () => {
  const w = await world();
  const home = { "cf-connecting-ip": "203.0.113.7" };
  const away = { "cf-connecting-ip": "198.51.100.9" };
  await w.as("super").post("/track", { fp: IPHONE, open: 1, list: [["admin", "/admin/cost", 1], ["admin", "/admin/nope", 1]] }, home);
  await w.drain();
  assert.equal(w.one<{ n: number }>("SELECT n FROM page_uses WHERE code = 'cost'")?.n, 1);
  assert.equal(w.all("SELECT 1 FROM page_uses").length, 1);
  const guest = async (h: Record<string, string>, body: object) => {
    await w.as("guest").post("/track", { open: 1, ...body }, h);
    await w.drain();
  };
  await guest({ ...home, "x-guest-id": "guest-bbbbbbbb" }, { fp: IPHONE }); // 同一個家、同一款手機、沒登入：是他
  await guest({ ...away, "x-guest-id": "guest-cccccccc" }, { fp: IPHONE }); // 同一款手機、別的地方：不是
  await guest({ ...home, "x-guest-id": "guest-dddddddd" }, { fp: PC }); // 同一個家、別的裝置：不是
  await guest({ ...away, "x-guest-id": "guest-eeeeeeee" }, { fp: PC, mine: 1 }); // 這個瀏覽器登入過：是他
  await w.as("partner").post("/track", { fp: IPHONE, open: 1 }, home); // 登入的是別人，同一款、同一個地方也是別人
  await w.drain();
  const p = (await w.as("super").get<StatsPage>("/admin/stats?days=7")).body;
  assert.deepEqual([p.members, p.guests, line(p, "visits").n], [1, 2, 3]);
  const all = (await w.as("super").get<StatsPage>("/admin/stats?days=7&self=1")).body;
  assert.deepEqual([all.members, all.guests, line(all, "visits").n], [2, 4, 6]);

  // 登記另一台、拿掉、復原。
  const own = (fp: string) => w.as("super").get<{ list: OwnDevice[] }>(`/admin/stats/own?fp=${encodeURIComponent(fp)}`).then((r) => r.body.list);
  await w.as("super").post("/admin/stats/own", { fp: PC, label: "辦公室" }, away);
  assert.deepEqual((await own(IPHONE)).map((x) => [x.label, x.fixed, x.nets, x.here]), [["iPhone・390×844", false, 1, true], ["辦公室", true, 1, false]]);
  const off = await w.as("super").post<{ undo: { id: string } }>("/admin/stats/own/off", { fp: PC });
  assert.equal((await own(IPHONE)).length, 1);
  assert.equal((await w.as("super").post(`/undo/${off.body.undo.id}`)).status, 200);
  assert.equal((await own(IPHONE)).length, 2);
  assert.equal((await w.as("secretary").get("/admin/stats")).status, 200);
  assert.equal((await w.as("secretary").get("/admin/stats/own")).status, 403);
  assert.equal((await w.as("president").get("/admin/stats")).status, 403);
});

test("每天凌晨算好前一天的：第一次把以前的補齊，看的時候只要現數今天", async () => {
  const w = await world();
  const day = (n: number) => addDays(today, -n);
  const at = (n: number) => `${day(n)}T04:00:00.000Z`;
  const ev = w.env.EVENTS.raw;
  for (const n of [1, 2, 20]) {
    ev.prepare("INSERT INTO views (day, who, page, target_id, n, first_at, last_at) VALUES (?, ?, 'open', '', 1, ?, ?)").run(day(n), "partner", at(n), at(n));
    ev.prepare("INSERT INTO visits (day, hour, device, src, country, self, n) VALUES (?, 12, 'iphone', '', 'TW', 0, 3)").run(day(n));
    w.env.DB.raw.prepare("INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play', ?, ?, ?)").run(`p-${n}`, "partner", at(n));
    w.env.WATCH.raw.prepare("INSERT INTO watch_days (day, member_id, seconds, lessons) VALUES (?, ?, 5400, 2)").run(day(n), "partner");
  }
  ev.prepare("INSERT INTO reel_days (day, reel, who, views, secs) VALUES (?, 'r1', 'guest', 7, 1800), (?, 'r1', 'super', 99, 9999)").run(day(1), day(1));
  const roll = () => rollStats(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5));
  assert.match((await roll()).note, / 到 /);
  const of = (k: string, n: number) => (ev.prepare("SELECT n FROM stat_days WHERE k = ? AND day = ?").get(k, day(n)) as { n: number } | undefined)?.n;
  assert.deepEqual([of("members", 1), of("visits", 1), of("views", 1), of("secs", 1), of("done", 1), of("likes", 1), of("visits", 20)], [1, 3, 7, 7200, 2, 1, 3], "超級管理員自己滑的短影音不算");
  assert.equal((await roll()).note, `算好 ${day(1)}`, "算過的不重算");
  const p = (await w.as("super").get<StatsPage>("/admin/stats?days=7")).body;
  assert.deepEqual([line(p, "visits").n, line(p, "hours").n, line(p, "likes").days.length, line(p, "visits").was], [6, 3.5, 14, 0]);
  assert.deepEqual([p.since, p.regulars[0]!.days], [day(20), 2]);
});

test("統計不會整張表掃過去", async () => {
  const w = await world();
  await w.as("partner").post("/track", { fp: IPHONE, open: 1, list: [["course", "c1", 1]] });
  await w.drain();
  const dbs = [w.env.DB, w.env.EVENTS, w.env.WATCH];
  for (const db of dbs) db.scans.clear();
  await w.as("super").get("/admin/stats?days=30");
  for (const kind of ["course", "lesson", "series", "center", "brand", "person", "likes", "follows", "page"]) assert.equal((await w.as("super").get(`/admin/stats/top?kind=${kind}&days=30`)).status, 200);
  const big = ["views", "visits", "stat_days", "first_days", "likes", "follows", "comments", "orders", "watch_days", "reel_days", "counts"];
  assert.deepEqual(dbs.flatMap((db) => [...db.scans]).filter(([, t]) => big.some((x) => String(t).split(/[ ,]/).includes(x))), []);
});

test("給其他 App 讀的窗口：只走內部連線、一次查很多位、看不到的不回、成功榜固定格式", async () => {
  const w = await world();
  const lessons = w.all<{ course_id: string; play_id: string }>("SELECT course_id, play_id FROM lessons WHERE play_id <> '' LIMIT 3");
  const raw = w.env.WATCH.raw;
  raw.exec("DELETE FROM learn_totals; DELETE FROM watch_days; DELETE FROM watch");
  const add = (m: string, seconds: number, last: string, streak: number) => {
    raw.prepare("INSERT INTO learn_totals (member_id, seconds, lessons, days, streak, best_streak, last_day) VALUES (?, ?, 2, 5, ?, 9, ?)").run(m, seconds, streak, last);
    raw.prepare("INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES (?, ?, 'u-x', ?, 1)").run(today, m, seconds);
  };
  add("partner", 3600, today, 4);
  add("founder", 7200, addDays(today, -3), 6);
  for (const l of lessons) raw.prepare("INSERT OR IGNORE INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES ('partner', ?, '', ?, '', 100, 0, 60, '2026-01-01', '2026-01-01', '2026-01-01')").run(l.play_id, l.course_id);
  const inside = async (path: string, body?: unknown) => {
    const r = await w.app.fetch(new Request(`https://learn/api/v3${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}), w.env, w.exec, { internal: true });
    return { status: r.status, body: (await r.json()) as never };
  };
  const ask = async (viewer: string) => ((await inside("/learning/people", { viewer, ids: ["partner", "founder", "newbie"] })).body as LearnPeople).people;
  const hq = await ask("super");
  assert.deepEqual(hq.map((x) => [x.id, x.seconds, x.streak, x.best]), [["partner", 3600, 4, 9], ["founder", 7200, 0, 9], ["newbie", 0, 0, 0]], "三天沒看，連續天數歸零");
  assert.deepEqual((await ask("partner")).map((x) => x.id), ["partner"], "自己只看得到自己的");
  assert.equal((await inside("/learning/people", { ids: ["partner"] })).status, 403);
  const top = (await inside("/learning/boards/member?span=all&viewer=partner")).body as SuccessBoard;
  assert.deepEqual(top.rows, [{ place: 1, id: "founder", score: 7200 }, { place: 2, id: "partner", score: 3600 }]);
  assert.deepEqual(((await inside("/learning/boards/center?span=week&viewer=partner")).body as SuccessBoard).rows, [{ place: 1, id: "u-x", score: 10800 }]);
  assert.equal((await inside("/learning/boards/nothing?viewer=partner")).status, 404);
  assert.equal((await w.as("super").get("/learning/boards/member?viewer=super")).status, 404, "從外面叫不到");
});
