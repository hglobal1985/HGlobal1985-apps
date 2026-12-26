/**
 * 背景工作：每一件都先寫進 jobs 表，再丟進佇列叫醒。
 * - 同一個 key 不會排兩次；正在做的時候又有人排，做完會再做一次。
 * - 失敗照 maxTries 重試，用完就停在「失敗」並留下原因；不會無限重試。
 * - 佇列漏掉、程式中途被關掉都不怕：每分鐘會把該做而沒做的再叫醒一次。
 */
import type { ExecutionContext } from "../shared.ts";
import { iso } from "../shared.ts";
import { Base, type Deps } from "./base.ts";
import { type Stmt, parse, row, rows, run, st } from "./db.ts";
import type { Env } from "./env.ts";
import { newId } from "./http.ts";
import { logError } from "./log.ts";
import { pausedBy } from "./guard.ts";

/** fast＝通知、推播（一次很多件）；heavy＝影片、AI、匯入（一次兩件）。 */
export type Lane = "fast" | "heavy";
export type JobMsg = { job?: string; cron?: string };
/** again＝還沒做完，幾秒後接著做（不算重試）；note＝給管理的人看的進度。 */
export type JobOut = void | { again?: number; note?: string };
export type JobDef = { label: string; lane: Lane; maxTries: number; /** 一次最多做幾分鐘（超過就當作中斷，會重來），預設 12。 */ minutes?: number; /** true＝會花錢的：用量保全喊停時先放著，恢復後自動接著做。 */ guard?: boolean; run: (j: Job, payload: never) => Promise<JobOut> };
export type Jobs = Record<string, JobDef>;

/** 用量保全喊停：這件工作先放回去，恢復後再做，不算失敗。工作自己接到時，把手上的東西放好再丟出來。 */
export class Hold extends Error {}

export class Job extends Base {
  readonly name: string;
  readonly tries: number;
  private readonly until: number;
  noted: string | undefined;
  constructor(env: Env, exec: ExecutionContext, deps: Deps, name: string, tries: number, minutes: number) {
    super(env, exec, deps);
    this.fresh = true;
    this.name = name;
    this.tries = tries;
    this.until = Date.now() + minutes * 60_000;
  }
  /** 還剩幾毫秒可以做：不夠了就回 { again: 1 } 讓下一輪接著做。 */
  left(): number {
    return this.until - Date.now();
  }
  /** 會花錢或用很多額度的工作，開始前和每一輪中間都要問一次。 */
  async guard(): Promise<void> {
    const p = await pausedBy(this);
    if (p) throw new Hold(p.reason || "用量保全暫停中");
  }
  note(text: string): void {
    this.noted = text;
  }
}

export type NewJob = { kind: string; /** 同一件事的代號；給了就不會重複排。 */ key?: string; payload?: unknown; /** 幾秒後才做。 */ delay?: number; lane?: Lane };
/** 排一件工作（自己的一趟資料庫）。 */
export async function enqueue(b: Base, j: NewJob): Promise<void> {
  const q = queued(b, j);
  await q.stmt.run();
  await q.wake();
}
/** 要和別的寫入一起成功時用：stmt 放進同一個 batch，成功後再叫 wake()。 */
export function queued(b: Base, j: NewJob): { stmt: Stmt; wake: () => Promise<void> } {
  const id = newId("j");
  const at = iso(Date.now() + (j.delay ?? 0) * 1000);
  const key = j.key ?? id;
  const lane = j.lane ?? laneOf(j.kind);
  return {
    stmt: st(
      b.db,
      `INSERT INTO jobs (id, kind, key, lane, payload_json, status, run_at, tries, created_at) VALUES (?, ?, ?, ?, ?, 'wait', ?, 0, ?)
       ON CONFLICT(key) DO UPDATE SET payload_json = excluded.payload_json, tries = 0, note = '', done_at = NULL, again = CASE WHEN jobs.status = 'run' THEN 1 ELSE 0 END,
         run_at = CASE WHEN jobs.status = 'wait' AND jobs.run_at < excluded.run_at THEN jobs.run_at ELSE excluded.run_at END, status = CASE WHEN jobs.status = 'run' THEN 'run' ELSE 'wait' END`,
      id, j.kind, key, lane, JSON.stringify(j.payload ?? null), at, b.now,
    ),
    wake: () => send(b.env, lane, { job: key }, j.delay ?? 0),
  };
}
let LANES: Record<string, Lane> = {};
const laneOf = (kind: string): Lane => LANES[kind] ?? "fast";
let LABELS: Record<string, string> = {};
/** 啟動時登記每一種工作走哪一條佇列、叫什麼名字。 */
export const knowLanes = (jobs: Jobs): void => {
  LANES = Object.fromEntries(Object.entries(jobs).map(([k, d]) => [k, d.lane]));
  LABELS = Object.fromEntries(Object.entries(jobs).map(([k, d]) => [k, d.label]));
};
/** 給人看的名字（「正在幫你做的事」）；已經拿掉的工作回空字串。 */
export const jobLabel = (kind: string): string => LABELS[kind] ?? "";
export async function send(env: Env, lane: Lane, msg: JobMsg, delay = 0): Promise<void> {
  const q = lane === "heavy" ? env.JOBS : env.PUSH_JOBS;
  // 佇列最多延後 12 小時；更久的交給每分鐘的巡邏。
  if (q && delay <= 43_000) await q.send(msg, delay ? { delaySeconds: Math.ceil(delay) } : undefined).catch((e) => console.error("叫醒工作失敗（一分鐘內會自動補上）：", e));
}

type JobRow = { id: string; kind: string; key: string; payload_json: string; tries: number };
/** 做一件工作。沒佔到（別人在做、還沒到時間、已經做完）就直接結束。 */
export async function runJob(env: Env, exec: ExecutionContext, deps: Deps, key: string, jobs: Jobs): Promise<"done" | "wait" | "fail" | "skip"> {
  const now = Date.now();
  const head = await row<JobRow>(env.DB, "SELECT id, kind, key, payload_json, tries FROM jobs WHERE key = ?", key);
  if (!head) return "skip";
  const def = jobs[head.kind];
  const minutes = def?.minutes ?? 12;
  const mine = await run(env.DB, "UPDATE jobs SET status = 'run', tries = tries + 1, again = 0, locked_until = ? WHERE id = ? AND ((status = 'wait' AND run_at <= ?) OR (status = 'run' AND locked_until < ?))", iso(now + minutes * 60_000 + 30_000), head.id, iso(now + 3000), iso(now));
  if (!mine) return "skip";
  // 佔到以後才讀內容：排隊的時候內容可能又換過。
  const job = (await row<JobRow>(env.DB, "SELECT id, kind, key, payload_json, tries FROM jobs WHERE id = ?", head.id))!;
  const j = new Job(env, exec, deps, job.kind, job.tries, minutes);
  const close = async (status: "wait" | "done" | "fail", o: { note?: string; at?: number; tries?: number }) => {
    // 做的時候又有人排同一件：不管成功失敗都再做一次。
    await run(
      env.DB,
      `UPDATE jobs SET locked_until = NULL, note = ?, tries = CASE WHEN again = 1 THEN 0 ELSE ? END, run_at = CASE WHEN again = 1 THEN ? ELSE ? END, done_at = CASE WHEN again = 1 THEN NULL ELSE ? END, status = CASE WHEN again = 1 THEN 'wait' ELSE ? END, again = 0 WHERE id = ?`,
      (o.note ?? "").slice(0, 500), o.tries ?? job.tries, iso(), iso(o.at ?? Date.now()), status === "wait" ? null : iso(), status, job.id,
    );
    if (status === "wait") await send(env, def?.lane ?? "fast", { job: job.key }, Math.max(1, ((o.at ?? 0) - Date.now()) / 1000));
    return status;
  };
  if (!def) return close("fail", { note: "沒有這一種工作（程式已經拿掉）" });
  try {
    if (def.guard) await j.guard();
    const out = await def.run(j, parse(job.payload_json, null) as never);
    if (out?.again) return await close("wait", { note: out.note ?? j.noted, at: Date.now() + out.again * 1000, tries: 0 });
    return await close("done", { note: out?.note ?? j.noted });
  } catch (e) {
    if (e instanceof Hold) return close("wait", { note: `先暫停：${e.message}`, at: Date.now() + 600_000, tries: job.tries - 1 });
    const message = e instanceof Error ? e.message : String(e);
    const last = job.tries >= def.maxTries;
    if (last) await logError(j, `工作 ${job.kind}`, e, { key: job.key });
    return close(last ? "fail" : "wait", { note: message, at: Date.now() + Math.min(3600, 30 * 4 ** (job.tries - 1)) * 1000 });
  }
}
/** 該做而沒做的（佇列漏掉、做到一半被關掉）再叫醒一次。 */
export async function wakeLate(env: Env): Promise<{ key: string; lane: Lane }[]> {
  const late = iso(Date.now() - 40_000);
  return rows(env.DB, "SELECT key, lane FROM jobs WHERE (status = 'wait' AND run_at < ?) OR (status = 'run' AND locked_until < ?) ORDER BY run_at LIMIT 40", late, iso());
}
