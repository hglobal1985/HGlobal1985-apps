/** 徽章：用過功能就發、後台增刪改可以復原、抽選影片不重複；排行榜的名次、差多少、中心平均、每月種的樹。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AdminBadge, type HomePage, type MyBadges, type RankPage, addDays, ranked, streakOf, treeStage, twDay, weekStart } from "../src/shared.ts";
import { closeMonth } from "../src/domains/achieve/rank.ts";
import { check } from "../src/domains/achieve/uses.ts";
import { Job } from "../src/kernel/jobs.ts";
import { type World, world } from "./world.ts";

const jobOf = (w: World) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 1);
const due = (w: World, kind: string) => {
  w.env.DB.raw.exec(`UPDATE jobs SET run_at = '2000-01-01T00:00:00.000Z' WHERE kind = '${kind}'`);
  return w.drain(true);
};
const badge = (w: World, x: Partial<AdminBadge>) => w.as("super").post<{ id: string; undo: { id: string } }>("/admin/badges", { kind: "feature", target: "subscribe", goal: 1, title: "第一次訂閱", icon: "🌱", ...x });

test("訂閱一次就拿到徽章，通知只有一則；還沒做到的寫目前做到多少", async () => {
  const w = await world();
  const a = (await badge(w, {})).body;
  await badge(w, { title: "訂閱兩個", kind: "follows", target: "", goal: 2 });
  assert.equal((await w.as("partner").get<MyBadges>("/badges")).body.got, 0);
  await w.as("partner").post("/follow", { kind: "series", id: "s-night" });
  await w.drain();
  await due(w, "achieve.check");
  const mine = (await w.as("partner").get<MyBadges>("/badges")).body;
  assert.equal(mine.got, 1);
  assert.equal(mine.latest[0]!.id, a.id);
  assert.deepEqual(mine.items.filter((x) => !x.at).map((x) => [x.title, x.now, x.goal]), [["訂閱兩個", 1, 2]]);
  assert.deepEqual(w.all<{ title: string; link: string }>("SELECT title, link FROM notices WHERE type = 'badge'").map((r) => [r.title, r.link]), [["獲得徽章「第一次訂閱」", "/me/achievements"]]);
  // 再訂閱別的：到兩個，拿到第二枚；同一天的合成一則。
  await w.as("partner").post("/follow", { kind: "center", id: "u2" });
  await w.drain();
  await due(w, "achieve.check");
  assert.equal((await w.as("partner").get<MyBadges>("/badges")).body.got, 2);
  assert.equal(w.one<{ n: number }>("SELECT COUNT(*) AS n FROM notices WHERE type = 'badge' AND read_at IS NULL")!.n, 1);
});

test("前台只能回報認得的功能；看課表、任務網址記在今天", async () => {
  const w = await world();
  assert.equal((await w.as("partner").post("/did", { what: "center_page" })).status, 400);
  assert.equal((await w.as("partner").post("/did", { what: "亂寫" })).status, 400);
  await w.as("partner").post("/did", { what: "share" });
  await w.as("partner").post("/did", { what: "schedule" });
  await w.as("partner").post("/did", { what: "task:t-homework" });
  await w.drain();
  assert.deepEqual(w.all<{ what: string }>("SELECT what FROM day_done WHERE member_id = 'partner' ORDER BY what").map((r) => r.what), ["schedule", "share", "task:t-homework"]);
  assert.equal((await w.as("guest").post("/did", { what: "share" })).status, 401);
});

test("後台：新增、修改、停用、刪除都能復原；會長進不來", async () => {
  const w = await world();
  assert.equal((await w.as("president").get("/admin/badges")).status, 403);
  assert.equal((await badge(w, { kind: "lesson", target: "沒有這一支" })).status, 400);
  const { id } = (await badge(w, {})).body;
  const two = (await badge(w, { title: "", kind: "days", target: "", goal: 3 })).body.id;
  const list = async () => (await w.as("super").get<{ items: AdminBadge[]; people: number }>("/admin/badges")).body;
  assert.deepEqual((await list()).items.map((x) => [x.id, x.active, x.got]), [[id, true, 0], [two, true, 0]]);
  assert.ok((await list()).items[1]!.title.includes("3"));
  assert.ok((await list()).people > 5);
  const u = await w.as("super").put<{ undo: { id: string } }>(`/admin/badges/${id}`, { active: false, title: "改名" });
  assert.deepEqual((await list()).items[0]!.title, "改名");
  assert.equal((await w.as("partner").get<MyBadges>("/badges")).body.items.length, 1);
  await w.as("super").post(`/undo/${u.body.undo.id}`, {});
  assert.deepEqual((await list()).items[0]!.title, "第一次訂閱");
  w.env.DB.raw.exec(`INSERT INTO member_badges (member_id, badge_id, at) VALUES ('partner', '${id}', '2026-12-01T00:00:00.000Z')`);
  const del = await w.as("super").del<{ undo: { id: string } }>(`/admin/badges/${id}`);
  assert.deepEqual((await list()).items.map((x) => x.id), [two]);
  await w.as("super").post(`/undo/${del.body.undo.id}`, {});
  assert.deepEqual((await list()).items.map((x) => [x.id, x.got]), [[id, 1], [two, 0]]);
});

test("抽選影片：只抽官方資源和品牌館，重複按不重抽；看完那支就拿到", async () => {
  const w = await world();
  const a = (await w.as("super").post<{ added: number; undo: { id: string } }>("/admin/badges/draw", {})).body;
  const items = (await w.as("super").get<{ items: AdminBadge[] }>("/admin/badges")).body.items;
  assert.ok(a.added > 0);
  assert.equal(items.length, a.added);
  assert.ok(items.every((x) => x.kind === "lesson" && x.icon === "@amway" && x.targetName));
  assert.equal((await w.as("super").post<{ added: number }>("/admin/badges/draw", {})).body.added, 0);
  w.env.WATCH.raw.exec(`INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES ('newbie', '${items[0]!.target}', 'x', 'x', '', 100, 0, 60, '2026-12-20T02:00:00.000Z', '2026-12-20T01:00:00.000Z', '2026-12-20T02:00:00.000Z')`);
  await check(jobOf(w), { member: "newbie" });
  assert.equal((await w.as("newbie").get<MyBadges>("/badges")).body.latest[0]!.id, items[0]!.id);
});

test("排行榜：我的中心和全站、離前一名差多少；未滿人數的中心不排平均；沒登入看不到", async () => {
  const w = await world();
  const today = twDay();
  const put = (id: string, unit: string, sec: number, day = today) => w.env.WATCH.raw.exec(`INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES ('${day}', '${id}', '${unit}', ${sec}, 1)`);
  put("partner", "u1", 3600);
  put("president", "u1", 7200);
  put("newbie", "u2", 9000);
  put("partner", "u1", 100000, addDays(weekStart(today), -40));
  assert.equal((await w.as("guest").get("/rank")).status, 401);
  const r = (await w.as("partner").get<RankPage>("/rank")).body;
  assert.equal(r.span, "week");
  assert.deepEqual(r.people.all.rows.map((x) => [x.place, x.id, x.me]), [[1, "newbie", false], [2, "president", false], [3, "partner", true]]);
  assert.deepEqual(r.people.mine!.rows.map((x) => x.id), ["president", "partner"]);
  assert.deepEqual(r.people.mine!.me, { place: 2, seconds: 3600, gap: 3600 });
  assert.deepEqual(r.centers.total.rows.map((x) => [x.id, x.seconds]), [["u1", 10800], ["u2", 9000]]);
  assert.equal(r.minPeople, 5);
  await w.as("super").put("/admin/settings/rank", { change: { on: true, top: 3, minPeople: 100 } });
  const r2 = (await w.as("super").get<RankPage>("/rank")).body;
  assert.equal(r2.centers.avg.rows.length, 0);
  await w.as("super").put("/admin/settings/rank", { change: { on: false, top: 3, minPeople: 1 } });
  assert.equal((await w.as("super").get<RankPage>("/rank")).body.on, false);
});

test("中心的樹：這個月大家加起來；月初結算上個月，重做只寫一次", async () => {
  const w = await world();
  const today = twDay();
  w.env.WATCH.raw.exec(`INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES ('${today}', 'partner', 'u1', 7200, 1), ('${today}', 'president', 'u1', 3600, 1)`);
  const g = (await w.as("partner").get<HomePage>("/home")).body.grove!;
  assert.deepEqual([g.unit, g.seconds, g.people, g.stage, g.grown], ["u1", 10800, 2, 1, 0]);
  assert.equal(g.next, 5 * 3600 - 10800);
  const last = addDays(`${today.slice(0, 7)}-01`, -3);
  w.env.WATCH.raw.exec(`INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES ('${last}', 'partner', 'u1', 400000, 1)`);
  const j = jobOf(w);
  Object.defineProperty(j, "ms", { value: Date.parse(`${today.slice(0, 7)}-02T00:00:00Z`) });
  await closeMonth(j);
  await closeMonth(j);
  assert.deepEqual(w.all("SELECT unit_id, ym, seconds, people FROM grove_months"), [{ unit_id: "u1", ym: last.slice(0, 7), seconds: 400000, people: 1 }]);
});

test("名次、連續天數、小樹階段的算法", () => {
  assert.deepEqual(ranked([{ id: "a", seconds: 5 }, { id: "b", seconds: 9 }, { id: "c", seconds: 9 }, { id: "d", seconds: 0 }]).map((x) => [x.id, x.place]), [["b", 1], ["c", 1], ["a", 3]]);
  assert.equal(streakOf(new Set(["2026-12-24", "2026-12-23", "2026-12-21"]), "2026-12-25"), 2);
  assert.equal(streakOf(new Set(["2026-12-25"]), "2026-12-25"), 1);
  assert.equal(streakOf(new Set(["2026-12-20"]), "2026-12-25"), 0);
  assert.deepEqual([0, 600, 720, 3600, 72000, 999999].map((s) => treeStage(s)), [0, 0, 1, 2, 5, 5]);
});

test("指定教材、課的徽章：看得到的寫去哪裡看，看不到的不列；已經拿到的照樣留著", async () => {
  const w = await world();
  const a = (await badge(w, { kind: "course", target: "c-good", title: "學完精選" })).body.id;
  const b = (await badge(w, { kind: "course", target: "c-brand", title: "學完品牌" })).body.id;
  const mine = async (who: string) => (await w.as(who).get<MyBadges>("/badges")).body.items.map((x) => [x.id, x.path]);
  assert.deepEqual((await mine("super")).map((x) => x[0]), [a, b]);
  assert.ok((await mine("super")).every((x) => String(x[1]).startsWith("/")));
  const hidden = (await mine("outsider")).map((x) => x[0]);
  assert.ok(!hidden.includes(b));
  w.env.DB.raw.exec(`INSERT INTO member_badges (member_id, badge_id, at) VALUES ('outsider', '${b}', '2026-12-01T00:00:00.000Z')`);
  assert.deepEqual((await mine("outsider")).filter((x) => x[0] === b), [[b, null]]);
});

test("開站：以前就做到、舊網站沒發的徽章靜靜補上，不通知；以後新做到的照樣通知", async () => {
  const w = await world();
  const old = (await badge(w, { title: "一個", kind: "follows", target: "", goal: 1 })).body.id;
  await badge(w, { title: "兩個", kind: "follows", target: "", goal: 2 });
  w.env.DB.raw.exec("INSERT INTO follows (member_id, kind, target_id, at) VALUES ('newbie', 'series', 's-night', '2026-01-01T00:00:00.000Z')");
  // 搬家時放好的工作（tools/move/domains/badges.mjs）：每分鐘巡一次的會撿起來。
  w.env.DB.raw.exec("INSERT INTO jobs (id, kind, key, lane, payload_json, status, run_at, tries, created_at) VALUES ('moved-badges', 'achieve.fill', 'achieve.fill', 'fast', '{}', 'wait', '2026-12-26T00:00:00.000Z', 0, '2026-12-26T00:00:00.000Z')");
  await w.app.scheduled(w.env, w.exec);
  await w.drain(true);
  const got = () => w.all<{ b: string }>("SELECT badge_id AS b FROM member_badges WHERE member_id = 'newbie'").map((r) => r.b);
  const told = () => w.one<{ n: number }>("SELECT COUNT(*) AS n FROM notices WHERE type = 'badge'")!.n;
  assert.deepEqual([w.one<{ s: string }>("SELECT status AS s FROM jobs WHERE id = 'moved-badges'")!.s, got(), told()], ["done", [old], 0]);
  await w.as("newbie").post("/follow", { kind: "center", id: "u2" });
  await w.drain();
  await due(w, "achieve.check");
  assert.deepEqual([got().length, told()], [2, 1]);
});
