/**
 * 排程：Cloudflare 每分鐘叫一次。「每分鐘」的事很輕，沒事就只看一眼；比較重的自己看時間，
 * 用 job_runs 記「這一格做過了沒」：同一格只做一次，失敗最多再試兩次，不會一直重來。
 */
import type { ExecutionContext } from "../../../../packages/shared/src/cloud.ts";
import { backupStep } from "../backup/index.ts";
import { isClosed } from "../closed.ts";
import { type Ctx, type Deps, type Env, makeCtx, later } from "../env.ts";
import { sendHooks } from "../hooks.ts";
import { batch, drainOutbox, row, st } from "../lib/db.ts";
import { safeText } from "../lib/errors.ts";
import { keepLoginAvatars } from "../members/avatar.ts";
import { purgeDue } from "../members/leave.ts";
import { clean } from "./clean.ts";
import { watchSite } from "./watch.ts";

/** 台灣現在幾點。day＝幾號，weekday 0＝星期日。 */
export type Clock = { date: string; hour: number; minute: number; day: number; weekday: number };
export function taiwanClock(now: Date): Clock {
  const t = new Date(now.getTime() + 8 * 3_600_000);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours(), minute: t.getUTCMinutes(), day: t.getUTCDate(), weekday: t.getUTCDay() };
}
export type Job = { name: string; /** 這一刻屬於哪一格；null＝還沒到時間。 */ slot: (t: Clock) => string | null; run: (c: Ctx) => Promise<object> };
/** 每天幾點做一次：那個小時的前十分鐘都算，失敗才有時間再試。 */
export const daily = (hour: number, only: (t: Clock) => boolean = () => true) => (t: Clock): string | null => (t.hour === hour && t.minute < 10 && only(t) ? t.date : null);

/** 每分鐘（或每幾分鐘）看一眼的。 */
const LIGHT: { name: string; every: number; run: (c: Ctx, t: Clock) => Promise<unknown> }[] = [
  { name: "outbox", every: 1, run: (c) => drainOutbox(c) },
  { name: "hooks", every: 1, run: (c) => sendHooks(c) },
  { name: "avatars", every: 1, run: (c) => keepLoginAvatars(c) },
  { name: "backup", every: 1, run: (c, t) => backupStep(c, t) },
  { name: "watch", every: 5, run: (c) => (c.env.ENVIRONMENT === "production" ? watchSite(c) : Promise.resolve()) },
];
/** 看時間做的。 */
export const JOBS: Job[] = [{ name: "clean", slot: daily(3), run: clean }, { name: "purge", slot: daily(4), run: purgeDue }];

const TRIES = 3;
/** 搶這一格：搶到才做。上一次做到一半斷掉的，十分鐘後可以重搶。 */
async function claim(c: Ctx, name: string, slot: string): Promise<boolean> {
  const got = await row(
    c.vault,
    `INSERT INTO job_runs (name, slot, state, at, note_json) VALUES (?, ?, 'doing', ?, '{"tries":1}')
     ON CONFLICT (name, slot) DO UPDATE SET state = 'doing', at = excluded.at, note_json = json_object('tries', json_extract(note_json, '$.tries') + 1)
     WHERE (job_runs.state = 'failed' OR (job_runs.state = 'doing' AND job_runs.at < ?)) AND json_extract(job_runs.note_json, '$.tries') < ? RETURNING name`,
    name, slot, c.at, later(c, -600), TRIES,
  );
  return !!got;
}
/** 做一件看時間的事，結果記在 job_runs（後台「網站健康」看得到）。 */
export async function runJob(c: Ctx, job: Job, slot: string): Promise<"skipped" | "ok" | "failed"> {
  if (!(await claim(c, job.name, slot))) return "skipped";
  const done = (state: "ok" | "failed", note: object) => batch(c.vault, [st("UPDATE job_runs SET state = ?, done_at = ?, note_json = json_patch(note_json, ?) WHERE name = ? AND slot = ?", state, new Date().toISOString(), JSON.stringify(note), job.name, slot)]);
  try {
    await done("ok", await job.run(c));
    return "ok";
  } catch (e) {
    const why = safeText((e as Error)?.message);
    console.error(JSON.stringify({ event: "job_failed", job: job.name, slot, message: why }));
    await done("failed", { error: why });
    return "failed";
  }
}

export async function runJobs(env: Env, exec: ExecutionContext, deps?: Deps): Promise<void> {
  const c = makeCtx(env, exec, deps);
  const t = taiwanClock(c.now);
  // 停機時資料庫正在搬，什麼都不做；只有「從備份還原」要在停機的時候做得了
  const oops = (job: string) => (e: unknown) => console.error(JSON.stringify({ event: "job_failed", job, message: safeText((e as Error)?.message) }));
  if (isClosed(env)) return backupStep(c, t, undefined, "restore").catch(oops("backup"));
  await Promise.all(LIGHT.filter((x) => t.minute % x.every === 0).map((x) => x.run(c, t).catch(oops(x.name))));
  // 重的一件一件做，不要同時搶資料庫
  for (const job of JOBS) {
    const slot = job.slot(t);
    if (slot) await runJob(c, job, slot);
  }
}
