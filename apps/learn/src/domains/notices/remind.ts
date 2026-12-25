/** 到時間才發的提醒：明天開課、課表還沒上傳。 */
import { rows, run } from "../../kernel/db.ts";
import type { Base } from "../../kernel/base.ts";
import type { Job } from "../../kernel/jobs.ts";
import { notify } from "../../kernel/notify.ts";
import { holders, unitsList } from "../../kernel/org.ts";
import { type ScheduleRemind, addDays, twDay, twHour } from "../../shared.ts";
import { uploadedSchedules } from "../centers/schedules.ts";
import { reminderHour } from "./ring.ts";

const once = async (b: Base, name: string, day: string): Promise<boolean> => (await run(b.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES (?, ?)", name, day)) > 0;

/** 前一天晚上 8 點，通知已經報名的人「明天開課」；同一門課同一天只發一次。回通知了幾位。 */
export async function remindCourses(j: Job, now = Date.now()): Promise<number> {
  if (twHour(now) < reminderHour(await j.settings("notices"))) return 0;
  const today = twDay(now);
  const tomorrow = addDays(today, 1);
  let n = 0;
  for (const x of (await j.catalog()).list) {
    if (x.status !== "published" || x.kind !== "course" || x.starts?.slice(0, 10) !== tomorrow || !(await once(j, `course:${x.id}`, today))) continue;
    const to = (await rows<{ m: string }>(j.db, "SELECT member_id AS m FROM enrollments WHERE course_id = ? AND state = 'ok'", x.id)).map((r) => r.m);
    n += await notify(j, { type: "reminder", to, group: `reminder:${x.id}:${tomorrow}`, once: true, title: "明天開課提醒", body: `「${x.title.replace(/\s+/g, " ").trim()}」明天開課，別忘了準時參加！`, link: x.path });
  }
  return n;
}

/** 要催哪個月的課表。 */
export function remindMonth(s: Pick<ScheduleRemind, "target">, now: number): string {
  const [y, m] = twDay(now).split("-").map(Number) as [number, number];
  const n = y * 12 + (m - 1) + (s.target === "next" ? 1 : 0);
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}
/** 還沒上傳那個月課表的中心，和會收到提醒的人（會長、音控）；null＝現在查不到。 */
export async function schedulesMissing(b: Base, ym: string): Promise<{ id: string; name: string; staff: string[] }[] | null> {
  const [done, units] = await Promise.all([uploadedSchedules(b, ym), unitsList(b)]);
  if (!done) return null;
  return Promise.all(units.filter((u) => u.kind === "center" && u.active && !done.has(u.id)).map(async (u) => ({ id: u.id, name: u.name, staff: await holders(b, ["president", "sound"], u.id) })));
}
/** 提醒一次：每個中心每個月只留一則，再催就更新它、再響一次。 */
export async function remindSchedules(b: Base, ym: string): Promise<{ centers: number; people: number }> {
  const list = ((await schedulesMissing(b, ym)) ?? []).filter((x) => x.staff.length);
  const cat = await b.catalog();
  const month = `${ym.slice(0, 4)} 年 ${Number(ym.slice(5))} 月`;
  for (const x of list)
    await notify(b, {
      type: "schedule_remind", to: x.staff, group: `sched:${ym}:${x.id}`, hours: 24 * 62, again: true, title: `請上傳${x.name}的 ${month}課表`,
      body: `${x.name}還沒上傳 ${month}的課表。到中心頁按「＋」選「上傳課表」，上傳後學員就看得到。`, link: `/${cat.slugOf.get(`center:${x.id}`) ?? `center/${x.id}`}`,
    });
  return { centers: list.length, people: new Set(list.flatMap((x) => x.staff)).size };
}
/** 排程：到了後台設定的日子和時間就催一次。 */
export async function scheduleTick(j: Job, now = Date.now()): Promise<number> {
  const s = await j.settings("schedule_remind");
  const day = Number(twDay(now).slice(8));
  const due = s.everyDays === 0 ? day === s.startDay : day >= s.startDay && (day - s.startDay) % s.everyDays === 0;
  if (!s.on || !due || twHour(now) < s.hour || twHour(now) >= 21 || !(await once(j, "schedule_remind", twDay(now)))) return 0;
  return (await remindSchedules(j, remindMonth(s, now))).people;
}
