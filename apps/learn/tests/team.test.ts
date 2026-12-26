/** 陪伴夥伴：請他同意、同意、收回、看得到什麼、送花。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type MatePicks, type MateState, type MateView, type MePage, type MeTeam, type SearchMore, addDays, twDay } from "../src/shared.ts";
import { type World, world } from "./world.ts";

type Who = Parameters<World["as"]>[0];
const team = async (w: World, who: Who) => (await w.as(who).get<MeTeam>("/me/team")).body;
const states = (t: MeTeam) => Object.fromEntries([...t.mates.map((x) => [x.who.id, x.state]), ...t.leads.map((x) => [`↑${x.who.id}`, x.state])]) as Record<string, MateState>;
const notices = (w: World, who: string) => w.all<{ type: string; body: string; n: number }>(`SELECT type, body, n FROM notices WHERE member_id = '${who}' AND type IN ('team_ask', 'team_ok', 'flower') ORDER BY created_at`);

test("請他同意 → 同意 → 看得到；收回以後馬上看不到，也不會再被問第二次", async () => {
  const w = await world();
  const today = twDay();
  w.env.WATCH.raw.exec(`INSERT INTO watch (member_id, play_id, lesson_id, course_id, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES
      ('newbie', 'l-n1', 'l-n1', 'c-night', 40, 12, 60, NULL, '2026-12-01', '2026-12-05T01:00:00Z'), ('newbie', 'l-n2', 'l-n2', 'c-night', 97, 0, 60, '2026-12-04', '2026-12-01', '2026-12-04T01:00:00Z');
    INSERT INTO learn_totals (member_id, seconds, lessons, streak, last_day) VALUES ('newbie', 7200, 3, 5, '${addDays(today, -1)}');
    INSERT INTO watch_days (day, member_id, seconds) VALUES ('${addDays(today, -1)}', 'newbie', 600), ('${addDays(today, -9)}', 'newbie', 900)`);
  assert.deepEqual(states(await team(w, "partner")), { newbie: "none", partner2: "none", "↑president": "none" });
  assert.equal((await w.as("partner").get("/me/team/newbie")).status, 403, "還沒同意，看不到");
  assert.equal((await w.as("partner").post("/me/team/newbie/ask", {})).status, 200);
  await w.as("partner").post("/me/team/newbie/ask", {});
  assert.deepEqual((await notices(w, "newbie")).map((x) => x.type), ["team_ask"], "同一位只問一次");
  assert.equal((await w.as("newbie").get<MePage>("/me")).body.notes.team, "1 位想陪你");
  assert.equal(states(await team(w, "newbie"))["↑partner"], "ask");
  assert.equal((await w.as("partner").get("/me/team/newbie")).status, 403, "問了、他還沒回答，也看不到");

  assert.equal((await w.as("newbie").post("/me/team/partner/let", { on: true })).status, 200);
  assert.deepEqual((await notices(w, "newbie")).length, 0, "回答完，那一則就收掉");
  assert.deepEqual((await notices(w, "partner")).map((x) => x.type), ["team_ok"]);
  const t = await team(w, "partner");
  assert.deepEqual(t.mates[0], { ...t.mates[0]!, state: "ok", learn: { last: addDays(today, -1), week: 600, lessons: 3, streak: 5 } });
  const v = (await w.as("partner").get<MateView>("/me/team/newbie")).body;
  assert.deepEqual(v.items.map((x) => [x.tile.id, x.pct]), [["l-n1", 40], ["l-n2", 100]]);
  assert.deepEqual([v.days.length, v.days[5]!.seconds, v.learn.seconds], [7, 600, 7200]);

  await w.as("newbie").post("/me/team/partner/let", { on: false });
  assert.equal((await w.as("partner").get("/me/team/newbie")).status, 403);
  assert.equal((await team(w, "partner")).mates.find((x) => x.who.id === "newbie")!.learn, null);
  assert.equal(states(await team(w, "partner")).newbie, "ask", "收回以後，帶他的人看到的是「等他同意」");
  const again = await w.as("partner").post("/me/team/newbie/ask", {});
  assert.deepEqual([again.body, (await notices(w, "newbie")).length], [{ state: "ask" }, 0]);
});

test("不是我帶的人：不能問、不能看，也不能叫不相干的人看我", async () => {
  const w = await world();
  assert.equal((await w.as("partner").post("/me/team/president/ask", {})).status, 403);
  assert.equal((await w.as("newbie").post("/me/team/super/let", { on: true })).status, 403);
  // 同意過，但名冊上已經不是他帶的人：一樣看不到。
  w.env.DB.raw.exec("INSERT INTO companions (member_id, mate_id, state, at) VALUES ('consumer', 'partner', 'ok', '2026-12-01')");
  assert.equal((await w.as("partner").get("/me/team/consumer")).status, 403);
  assert.deepEqual(states(await team(w, "consumer")), { "↑partner": "ok" }, "本人看得到自己同意過誰，隨時收得回來");
  assert.equal((await w.as("consumer").post("/me/team/partner/let", { on: false })).status, 200);
});

test("送花：同一位一天一朵，兩邊都可以送；同一天好幾個人送只有一則通知", async () => {
  const w = await world();
  assert.deepEqual((await w.as("partner").post("/me/team/newbie/flower", {})).body, { n: 1 });
  assert.equal((await w.as("partner").post("/me/team/newbie/flower", {})).status, 409);
  assert.equal((await w.as("newbie").post("/me/team/partner/flower", {})).status, 200);
  assert.equal((await w.as("president").post("/me/team/partner/flower", {})).status, 200);
  assert.equal((await w.as("newbie").post("/me/team/consumer/flower", {})).status, 403);
  const [one, ...more] = await notices(w, "partner");
  assert.deepEqual([more.length, one!.n, one!.body.split("、").length], [0, 2, 2]);
  const t = await team(w, "newbie");
  assert.deepEqual(t.leads.map((x) => [x.who.id, x.flowers, x.flower]), [["partner", 1, true], ["president", 0, false]]);
  w.env.DB.raw.exec("UPDATE flowers SET day = '2026-01-01'");
  assert.deepEqual((await w.as("partner").post("/me/team/newbie/flower", {})).body, { n: 2 }, "隔天可以再送");
});

test("傳影片給他：只列兩個人都打得開的；不相干的人不能查", async () => {
  const w = await world();
  const picks = async (q: string) => (await w.as("partner").get<MatePicks>(`/me/team/newbie/picks?q=${encodeURIComponent(q)}`)).body.items.map((t) => t.id);
  const mine = (await w.as("partner").get<SearchMore>(`/search/more?kind=lesson&q=${encodeURIComponent("成功")}`)).body.items.map((t) => t.id);
  const his = (await w.as("newbie").get<SearchMore>(`/search/more?kind=lesson&q=${encodeURIComponent("成功")}`)).body.items.filter((t) => t.gate?.open).map((t) => t.id);
  assert.ok(his.length > 0);
  assert.deepEqual((await picks("成功")).sort(), mine.filter((id) => his.includes(id)).sort());
  assert.deepEqual(await picks(""), [], "沒打字＝我看完的，還沒看完任何一支");
  w.env.WATCH.raw.exec("INSERT INTO watch (member_id, play_id, lesson_id, course_id, pct, seconds, done_at, first_at, last_at) VALUES ('partner', 'l-n1', 'l-n1', 'c-night', 97, 60, '2026-12-04', '2026-12-01', '2026-12-04T01:00:00Z')");
  assert.deepEqual(await picks(""), ["l-n1"]);
  assert.equal((await w.as("partner").get("/me/team/consumer/picks")).status, 403);
});
