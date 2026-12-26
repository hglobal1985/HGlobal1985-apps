/** 跨年：台灣 12/31 → 2027/1/1 那一晚，學習時數、連續天數、排行榜、每日任務、中心的樹、排程都算在對的那一天。 */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { type HomePage, type PlayInfo, type RankPage, firstCells, twDay, twWeekday, weekStart } from "../src/shared.ts";
import { closeMonth } from "../src/domains/achieve/rank.ts";
import { weeklyMoment } from "../src/domains/notices/weekly.ts";
import { ticketOf } from "../src/domains/play/info.ts";
import { type Every, slotOf } from "../src/kernel/cron.ts";
import { Job } from "../src/kernel/jobs.ts";
import { type World, world } from "./world.ts";

const at = (clock: string) => Date.parse(`${clock}+08:00`);
test.beforeEach(() => mock.timers.enable({ apis: ["Date"], now: at("2026-12-31T23:50:00") }));
test.afterEach(() => mock.timers.reset());

async function watch(w: World, lesson: string, cells: number) {
  const l = (await w.as("partner").get<PlayInfo>(`/lessons/${lesson}/play`)).body;
  const key = await ticketOf(w.env, "partner", l.play, Date.now() - 3600_000);
  assert.equal((await w.as("partner").post("/watch", { list: [{ lesson, key, cells: firstCells(cells), pos: 10, long: 1000, sec: 3600 }] })).status, 200);
  await w.drain();
}

test("看到半夜：時數分在兩天、連續天數接得上；這個星期照算、這個月從零開始", async () => {
  const w = await world({ env: { MEDIA_URL_SECRET: "test-key" } });
  const rank = async (span: string) => (await w.as("partner").get<RankPage>(`/rank?span=${span}`)).body;
  const home = async () => (await w.as("partner").get<HomePage>("/home")).body;
  await watch(w, "l-n1", 60);
  await w.as("partner").post("/did", { what: "share" });
  await w.drain();
  const old = w.env.WATCH.raw.prepare("SELECT seconds FROM watch_days").get() as { seconds: number };

  mock.timers.setTime(at("2027-01-01T00:05:00"));
  w.env.MEMORY!.notes.clear();
  const [month, week] = [await rank("month"), await rank("week")];
  assert.deepEqual([month.from, month.people.all.total], ["2027-01-01", 0], "一月的排行榜從零開始");
  assert.deepEqual([week.from, week.people.all.me?.seconds], ["2026-12-28", old.seconds], "星期五還是同一個星期，不歸零");
  assert.equal((await home()).grove?.seconds, 0, "中心的新樹從零開始");

  await watch(w, "l-n2", 40);
  const days = w.env.WATCH.raw.prepare("SELECT day FROM watch_days ORDER BY day").all().map((r) => (r as { day: string }).day);
  const all = w.env.WATCH.raw.prepare("SELECT days, streak, last_day FROM learn_totals").get() as object;
  assert.deepEqual([days, { ...all }], [["2026-12-31", "2027-01-01"], { days: 2, streak: 2, last_day: "2027-01-01" }]);
  assert.equal((await home()).tree?.days, 2);

  // 1/1 半夜結算十二月；一月剛看的不算進去。
  const j = new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 1);
  await closeMonth(j);
  assert.deepEqual(w.all("SELECT ym, seconds FROM grove_months"), [{ ym: "2026-12", seconds: old.seconds }]);

  mock.timers.setTime(at("2027-01-04T00:05:00"));
  w.env.MEMORY!.notes.clear();
  const next = await rank("week");
  assert.deepEqual([next.from, next.people.all.total], ["2027-01-04", 0], "星期一零點歸零");
});

test("排程和日期：每天、每週、每月的時間點跨年不會跳掉或做兩次；跨年那一週的學習報告一月四號寄", () => {
  assert.deepEqual([twDay(at("2026-12-31T23:59:59")), twDay(at("2027-01-01T00:00:00")), twWeekday(at("2027-01-01T00:00:00"))], ["2026-12-31", "2027-01-01", 5]);
  assert.deepEqual(["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"].map(weekStart), ["2026-12-28", "2026-12-28", "2026-12-28", "2027-01-04"]);
  const slot = (every: Every, now: string) => new Date(slotOf(every, at(now)) + 8 * 3600_000).toISOString().slice(0, 16);
  assert.deepEqual([slot("daily@00:20", "2027-01-01T00:19:00"), slot("daily@00:20", "2027-01-01T00:20:00")], ["2026-12-31T00:20", "2027-01-01T00:20"]);
  assert.deepEqual([slot("weekly@0-03:20", "2027-01-01T12:00:00"), slot("weekly@0-03:20", "2027-01-03T03:20:00")], ["2026-12-27T03:20", "2027-01-03T03:20"]);
  assert.deepEqual([slot("monthly@1-05:10", "2027-01-01T05:09:00"), slot("monthly@1-05:10", "2027-01-01T05:10:00")], ["2026-12-01T05:10", "2027-01-01T05:10"]);
  const m = weeklyMoment(at("2027-01-04T10:00:00"), { on: true, day: 1, hour: 10 });
  assert.deepEqual([new Date(m.at).toISOString(), m.week], ["2027-01-04T02:00:00.000Z", "2026-12-28"]);
});
