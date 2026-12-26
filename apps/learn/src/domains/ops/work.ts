/** 自動做的事：排程有沒有照時間做完、排隊的工作卡在哪、失敗的一鍵重試。 */
import type { Base } from "../../kernel/base.ts";
import { type Cron, cronList, minutesOf, runCron, slotOf } from "../../kernel/cron.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { audit } from "../../kernel/audit.ts";
import { jobLabel, send } from "../../kernel/jobs.ts";
import { undoable } from "../../kernel/undo.ts";
import { type CronState, everyText, iso, type JobState } from "../../shared.ts";

type CronRow = { name: string; last_run_at: string | null; last_ok_at: string | null; last_error: string | null; note: string; ms: number };
/** 多久沒做完算遲到：每天、每週的過一小時；幾分鐘一次的三輪沒做完（最少 15 分鐘）。 */
export function isLate(c: Pick<Cron, "every">, lastOk: string | null, now: number): boolean {
  if (!lastOk) return false;
  const wait = c.every.includes("@") ? 60 : Math.max(15, minutesOf(c.every) * 3);
  return Date.parse(lastOk) < slotOf(c.every, now - wait * 60_000);
}
export function cronState(c: Cron, r: CronRow | undefined, now: number): CronState {
  const late = isLate(c, r?.last_ok_at ?? null, now);
  const state = r?.last_error || late ? "bad" : r?.last_ok_at ? "ok" : "unknown";
  const note = r?.last_error ? `沒有做成：${r.last_error}` : late ? "該做的時間到了，還沒有做" : r?.last_ok_at ? r.note : "還沒到第一次的時間";
  return { name: c.name, label: c.label, every: everyText(c.every), lastOk: r?.last_ok_at ?? null, ms: r?.ms ?? 0, note, state };
}
const RANK = { bad: 0, warn: 1, unknown: 2, ok: 3 };
/** 排程：有問題的在前面，其他照登記的順序。 */
export async function cronStates(b: Base): Promise<CronState[]> {
  const had = new Map((await rows<CronRow>(b.db, "SELECT name, last_run_at, last_ok_at, last_error, note, ms FROM crons")).map((r) => [r.name, r]));
  const now = Date.now();
  return cronList().map((c) => cronState(c, had.get(c.name), now)).sort((a, z) => RANK[a.state] - RANK[z.state]);
}
export async function jobStates(b: Base): Promise<JobState[]> {
  type N = { kind: string; status: "wait" | "run" | "fail"; n: number; since: string };
  const [counts, notes] = await many<[N, { kind: string; note: string }]>(
    b.db,
    st(b.db, "SELECT kind, status, COUNT(*) AS n, MIN(created_at) AS since FROM jobs WHERE status IN ('wait', 'run', 'fail') GROUP BY kind, status"),
    st(b.db, "SELECT kind, note FROM jobs WHERE status = 'fail' ORDER BY run_at DESC LIMIT 200"),
  );
  const why = new Map(notes.reverse().map((x) => [x.kind, x.note]));
  const out = new Map<string, JobState>();
  for (const r of counts) {
    const x = out.get(r.kind) ?? { kind: r.kind, label: jobLabel(r.kind) || r.kind, wait: 0, run: 0, fail: 0, note: why.get(r.kind) ?? "", since: null };
    x[r.status] = r.n;
    if (r.status !== "fail" && (!x.since || r.since < x.since)) x.since = r.since;
    out.set(r.kind, x);
  }
  return [...out.values()].sort((a, z) => z.fail - a.fail || z.run + z.wait - (a.run + a.wait));
}

/** POST /admin/health/jobs/:kind { do: "again" | "drop" }：失敗的全部再試一次，或是不用做了。 */
export async function fixJobs(c: Ctx) {
  const kind = c.params.kind!;
  const { do: what } = await c.body<{ do?: string }>();
  const list = await rows<{ id: string }>(c.db, "SELECT id FROM jobs WHERE kind = ? AND status = 'fail' LIMIT 2000", kind);
  if (!list.length) return notFound("失敗的工作");
  const ids = JSON.stringify(list.map((x) => x.id));
  const IN = "(SELECT value FROM json_each(?))";
  const label = jobLabel(kind) || kind;
  if (what === "again") {
    // 每分鐘的巡邏會一批一批叫醒，不會一口氣全部擠進來。
    await write(c.db, [st(c.db, `UPDATE jobs SET status = 'wait', tries = 0, note = '', done_at = NULL, run_at = ? WHERE status = 'fail' AND id IN ${IN}`, c.now, ids), audit(c, "job.again", "job", kind, `${label} ${list.length} 件再試一次`)]);
    return { n: list.length };
  }
  if (what !== "drop") return fail(400, "bad_request", "不知道要做什麼");
  const { stmt, undo } = undoable(c, "ops.jobs", `${list.length} 件不做了`, list.map((x) => x.id));
  await write(c.db, [st(c.db, `UPDATE jobs SET status = 'done', done_at = ? WHERE status = 'fail' AND id IN ${IN}`, c.now, ids), stmt, audit(c, "job.drop", "job", kind, `${label} ${list.length} 件不做了`)]);
  return { n: list.length, undo };
}
export const undoJobs = async (c: Ctx, ids: string[]): Promise<void> => void (await write(c.db, [st(c.db, "UPDATE jobs SET status = 'fail', done_at = NULL WHERE status = 'done' AND id IN (SELECT value FROM json_each(?))", JSON.stringify(ids))]));

/** POST /admin/health/crons/:name：現在就做一次。 */
export async function runNow(c: Ctx) {
  const cron = cronList().find((x) => x.name === c.params.name);
  if (!cron) return notFound("這件自動做的事");
  const got = await write(c.db, [st(c.db, "UPDATE crons SET locked_until = ?, last_run_at = ? WHERE name = ? AND (locked_until IS NULL OR locked_until < ?)", iso(c.ms + (cron.minutes ?? 12) * 60_000), c.now, cron.name, c.now), audit(c, "cron.now", "cron", cron.name, cron.label)]);
  if (!got[0]) return fail(409, "busy", "正在做了，等一下再看");
  if (c.env.JOBS) await send(c.env, "heavy", { cron: cron.name });
  else c.after(runCron(c.env, c.exec, { roster: c.roster, id: c.id }, cron), cron.label);
  return { ok: true };
}
