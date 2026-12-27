/** 通知、推播、Email、待辦與主動提醒（負責：5 說）。規則見 docs/old-rules/notices.md。 */
import type { Crons } from "../../kernel/cron.ts";
import { st, write } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import type { Job } from "../../kernel/jobs.ts";
import { iso } from "../../shared.ts";
import { adminRoutes } from "./admin.ts";
import { sweepDevices } from "./devices.ts";
import { dailyMail, flushMail } from "./mail-flush.ts";
import { runWatches, watches } from "./owner.ts";
import { flushPushes } from "./push.ts";
import { remindCourses, scheduleTick } from "./remind.ts";
import { compat, routes } from "./routes.ts";
import { scheduleTodo, undoSkip } from "./sched-todo.ts";
import { tables } from "./tables.ts";
import { remindTodos } from "./todo.ts";
import { weeklyTick } from "./weekly.ts";

const note = (n: number, what: string) => (n ? { note: `${what} ${n}` } : undefined);
const ago = (days: number) => iso(Date.now() - days * 86_400_000);

/** 每天清一次：通知留 90 天、待辦提醒 7 天、送達紀錄 14 天、寄信紀錄 60 天；停用會員的裝置一起清掉。 */
async function sweep(j: Job) {
  const n = await write(j.db, [
    st(j.db, "DELETE FROM notices WHERE created_at < ?1 OR (type = 'task' AND created_at < ?2)", ago(90), ago(7)),
    st(j.db, "DELETE FROM day_marks WHERE day < ?", ago(40).slice(0, 10)),
    st(j.db, "DELETE FROM weekly_reports WHERE week < ?", ago(400).slice(0, 10)),
    st(j.db, "DELETE FROM notice_sends WHERE at < ?", ago(400)),
    st(j.db, "DELETE FROM owner_incidents WHERE at < ?", ago(2)),
    st(j.db, "DELETE FROM owner_alerts WHERE seen_at < ?", ago(180)),
  ]);
  await write(j.events, [st(j.events, "DELETE FROM push_log WHERE at < ?", ago(14)), st(j.events, "DELETE FROM mail_log WHERE at < ?", ago(60))]);
  const devices = await sweepDevices(j);
  return { note: `清掉 ${n.reduce((a, b) => a + b, 0)} 筆紀錄、${devices} 支裝置` };
}

const crons: Crons = [
  // 平常是有新通知就馬上叫醒（kernel/notify.ts）；這裡撿漏掉的、和「晚上不響、早上補送」的。
  { name: "notices.push", label: "補送手機通知", every: "1m", lane: "fast", run: async (j) => note(await flushPushes(j), "送了") },
  { name: "notices.mail", label: "重要通知寄成信", every: "5m", run: async (j) => note(await flushMail(j), "寄了") },
  { name: "notices.morning", label: "早上的待辦提醒、每天一封的信", every: "10m", run: async (j) => note((await remindTodos(j)) + (await dailyMail(j)), "提醒了") },
  { name: "notices.course", label: "明天開課、課表還沒上傳的提醒", every: "10m", run: async (j) => note((await remindCourses(j)) + (await scheduleTick(j)), "提醒了") },
  { name: "notices.weekly", label: "每週學習報告（一分鐘 20 封）", every: "1m", minutes: 10, run: async (j) => note(await weeklyTick(j), "寄了") },
  { name: "notices.watch", label: "主動提醒：有狀況就通知超級管理員", every: "1h", run: async (j) => note(await runWatches(j), "通知了") },
  { name: "notices.sweep", label: "清掉舊的通知和送達紀錄", every: "daily@03:40", run: sweep },
];

export const notices: Domain = {
  name: "notices",
  routes: [...routes, ...adminRoutes],
  compat,
  jobs: { "notices.push": { label: "送手機通知", lane: "fast", maxTries: 3, run: async (j) => note(await flushPushes(j), "送了") } },
  crons,
  tables,
  watches,
  todos: [scheduleTodo],
  undos: { "schedule.skip": undoSkip },
};
