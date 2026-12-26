/**
 * 排程：Cloudflare 每分鐘叫一次，這裡決定這一分鐘該做哪些。
 * 每個排程各自上鎖、各自記錄成敗：上一輪沒做完就跳過，一個壞掉不影響別的。
 */
import type { ExecutionContext } from "../shared.ts";
import { iso } from "../shared.ts";
import type { Deps } from "./base.ts";
import { rows, run, st, write } from "./db.ts";
import type { Env } from "./env.ts";
import { Job, type JobOut, type Lane, send } from "./jobs.ts";
import { logError } from "./log.ts";
import { pausedBy } from "./guard.ts";

/** 台灣時間；例 "10m"、"daily@04:10"、"weekly@0-03:00"（0＝星期日）、"monthly@1-04:00"。 */
export type Every = "1m" | "5m" | "10m" | "30m" | "1h" | `daily@${number}:${number}` | `weekly@${number}-${number}:${number}` | `monthly@${number}-${number}:${number}`;
export type Cron = {
  name: string;
  /** 給管理的人看的名稱（壞掉時「今天」會寫這個）。 */
  label: string;
  every: Every;
  /** 會做很久的（影片、AI、匯入）寫 "heavy"：放進佇列慢慢做，不佔住每分鐘的巡邏。 */
  lane?: Lane;
  /** true＝用量保全喊停時就不做。 */
  guard?: boolean;
  minutes?: number;
  run: (j: Job) => Promise<JobOut>;
};
export type Crons = Cron[];

let all: readonly Cron[] = [];
/** 全部的排程（App 啟動時登記）：健康看板和主動提醒要看哪一個遲到。 */
export const knowCrons = (list: readonly Cron[]): void => void (all = list);
export const cronList = (): readonly Cron[] => all;

const TW = 8 * 3600_000;
const MIN: Record<string, number> = { "1m": 1, "5m": 5, "10m": 10, "30m": 30, "1h": 60 };
/** 幾分鐘一次；每天、每週、每月的算一天。 */
export const minutesOf = (every: Every): number => MIN[every] ?? 1440;
/** 最近一個「應該要做」的時間點（毫秒）。 */
export function slotOf(every: Every, now: number): number {
  const m = MIN[every];
  if (m) return Math.floor(now / (m * 60_000)) * m * 60_000;
  const [kind, spec = ""] = every.split("@");
  const tw = new Date(now + TW);
  const [day, clock] = spec.includes("-") ? spec.split("-") : ["", spec];
  const [h, mi] = clock!.split(":").map(Number);
  let at = Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate(), h, mi) - TW;
  if (kind === "daily") return at <= now ? at : at - 86_400_000;
  if (kind === "weekly") {
    at -= ((tw.getUTCDay() - Number(day) + 7) % 7) * 86_400_000;
    return at <= now ? at : at - 7 * 86_400_000;
  }
  const month = (back: number) => Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth() - back, Number(day), h, mi) - TW;
  return month(0) <= now ? month(0) : month(1);
}

/** 每分鐘：挑出該做的，佔住，做（重的丟進佇列）。 */
export async function tick(env: Env, exec: ExecutionContext, deps: Deps, list: Crons, now = Date.now()): Promise<string[]> {
  const known = new Map((await rows<{ name: string; last_run_at: string | null; locked_until: string | null }>(env.DB, "SELECT name, last_run_at, locked_until FROM crons")).map((r) => [r.name, r]));
  // 新加的：每天、每週的從下一個時間點開始，不要一上線全部一起跑。
  const fresh = list.filter((c) => !known.has(c.name));
  if (fresh.length) await write(env.DB, fresh.map((c) => st(env.DB, "INSERT OR IGNORE INTO crons (name, last_run_at) VALUES (?, ?)", c.name, c.every.includes("@") ? iso(slotOf(c.every, now)) : null)));
  const due = list.filter((c) => {
    const k = known.get(c.name);
    if (!k) return !c.every.includes("@");
    return (!k.last_run_at || Date.parse(k.last_run_at) < slotOf(c.every, now)) && (!k.locked_until || k.locked_until < iso(now));
  });
  const did: string[] = [];
  const light: Cron[] = [];
  for (const c of due) {
    const mine = await run(env.DB, "UPDATE crons SET locked_until = ?, last_run_at = ? WHERE name = ? AND (locked_until IS NULL OR locked_until < ?) AND (last_run_at IS NULL OR last_run_at < ?)", iso(now + ((c.minutes ?? 12) + 3) * 60_000), iso(slotOf(c.every, now)), c.name, iso(now), iso(slotOf(c.every, now)));
    if (!mine) continue;
    did.push(c.name);
    if (c.lane && (c.lane === "heavy" ? env.JOBS : env.PUSH_JOBS)) await send(env, c.lane, { cron: c.name });
    else light.push(c);
  }
  // 輕的三個三個一起做：全部排隊會拖太久，全部一起做又會擠爆資料庫。
  const next = async (): Promise<void> => {
    for (let c = light.shift(); c; c = light.shift()) await runCron(env, exec, deps, c);
  };
  await Promise.all([next(), next(), next()]);
  return did;
}
export async function runCron(env: Env, exec: ExecutionContext, deps: Deps, c: Cron): Promise<void> {
  const from = Date.now();
  const j = new Job(env, exec, deps, c.name, 1, c.minutes ?? 12);
  const done = (error: string | null, note = "") =>
    run(env.DB, "UPDATE crons SET locked_until = NULL, ms = ?, last_ok_at = CASE WHEN ? IS NULL THEN ? ELSE last_ok_at END, last_error = ?, note = ? WHERE name = ?", Date.now() - from, error, iso(), error, note.slice(0, 500), c.name);
  try {
    if (c.guard && (await pausedBy(j))) return void (await done(null, "用量保全暫停中，這一輪先不做"));
    const out = await c.run(j);
    await done(null, out?.note ?? j.noted ?? "");
  } catch (e) {
    await logError(j, `排程 ${c.name}`, e);
    await done((e instanceof Error ? e.message : String(e)).slice(0, 500)).catch(() => undefined);
  }
}
