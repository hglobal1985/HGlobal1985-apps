import { notifyMerged } from "./core/base.ts";
import { centerKey } from "./central.ts";
import type { D1Database, Env } from "./d1.ts";

/**
 * 課表上傳提醒（杜杜龍 2026-12-08，超級管理員與總部秘書設定）：
 * 還沒上傳課表的中心，提醒該中心的管理員（會長、音控；名單是登入過行動大學的人，`member_contacts.staff_center_key`）。
 * 通知種類 schedule_remind：推播＋Email（立即寄，可在「通知寄送設定」改）。每個中心每個月只留一則，每次提醒更新它、重新推播與寄信。
 * 設定存在 ui_settings 的 schedule_remind：
 * - on：開關（預設關，杜杜龍打開才會發）
 * - target：提醒哪個月的課表（this＝這個月、next＝下個月）
 * - startDay：每月幾號開始提醒（1～28）
 * - everyDays：之後每隔幾天再提醒一次，直到上傳（0＝只提醒一次）
 * - hour：台灣時間幾點發（8～20）
 */
export type ScheduleRemind = { on: boolean; target: "this" | "next"; startDay: number; everyDays: number; hour: number };
export const REMIND_DEFAULT: ScheduleRemind = { on: false, target: "this", startDay: 1, everyDays: 3, hour: 10 };
const KEY = "schedule_remind";
const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);

export function cleanRemind(v: unknown): ScheduleRemind {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    on: o.on === true,
    target: o.target === "next" ? "next" : "this",
    startDay: int(o.startDay, 1, 28, REMIND_DEFAULT.startDay),
    everyDays: int(o.everyDays, 0, 31, REMIND_DEFAULT.everyDays),
    hour: int(o.hour, 8, 20, REMIND_DEFAULT.hour),
  };
}

export async function getRemind(db: D1Database): Promise<ScheduleRemind> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>();
  try {
    return cleanRemind(row ? JSON.parse(row.value) : {});
  } catch {
    return { ...REMIND_DEFAULT };
  }
}

export async function setRemind(db: D1Database, v: ScheduleRemind): Promise<void> {
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(KEY, JSON.stringify(v)).run();
}

const twNow = (now: number) => new Date(now + 8 * 3600_000);
const ymOf = (d: Date, add: number) => {
  const n = d.getUTCFullYear() * 12 + d.getUTCMonth() + add;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
export const targetYm = (s: ScheduleRemind, now = Date.now()) => ymOf(twNow(now), s.target === "next" ? 1 : 0);

/** 中央的中心清單（最近一次成功的副本）。 */
async function centerLabels(db: D1Database): Promise<string[]> {
  const snap = await db.prepare("SELECT value FROM central_snapshots WHERE key = 'centers'").first<{ value: string }>();
  try {
    const v = JSON.parse(snap?.value ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** 某個月還沒上傳課表的中心，各自有幾位管理員會收到（給設定頁看）。 */
export async function remindPreview(db: D1Database, ym: string): Promise<{ ym: string; centers: { label: string; staff: number }[] }> {
  const [labels, done, staff] = await Promise.all([
    centerLabels(db),
    db.prepare("SELECT center_key AS k FROM center_schedules WHERE ym = ?").bind(ym).all<{ k: string }>(),
    db.prepare("SELECT staff_center_key AS k, COUNT(*) AS n FROM member_contacts WHERE staff_center_key IS NOT NULL GROUP BY staff_center_key").all<{ k: string; n: number }>(),
  ]);
  const have = new Set(done.results.map((r) => r.k));
  const cnt = new Map(staff.results.map((r) => [r.k, r.n]));
  return { ym, centers: labels.filter((l) => !have.has(centerKey(l))).map((label) => ({ label, staff: cnt.get(centerKey(label)) ?? 0 })) };
}

/** 發一次提醒給「這個月份還沒上傳課表」的中心管理員。回傳提醒了幾個中心、幾個人。 */
export async function sendScheduleReminders(db: D1Database, ym: string): Promise<{ centers: number; people: number }> {
  const todo = (await remindPreview(db, ym)).centers;
  if (!todo.length) return { centers: 0, people: 0 };
  const keys = todo.map((c) => centerKey(c.label));
  const { results } = await db
    .prepare(`SELECT member_sub AS sub, staff_center_key AS k FROM member_contacts WHERE staff_center_key IN (${keys.map(() => "?").join(",")})`)
    .bind(...keys)
    .all<{ sub: string; k: string }>();
  const label = new Map(todo.map((c) => [centerKey(c.label), c.label]));
  const month = `${ym.slice(0, 4)} 年 ${Number(ym.slice(5))} 月`;
  const stmts = results.flatMap((r) => {
    const name = label.get(r.k) ?? r.k;
    return notifyMerged(db, r.sub, "schedule_remind", `sched:${ym}:${r.k}`, 60 * 24 * 62, `請上傳${name}的 ${month}課表`, `${name}還沒上傳 ${month}的課表。請到中心頁右下角「＋」→「上傳課表」，上傳後學員就看得到。`, `/courses?center=${encodeURIComponent(name)}`, false, true);
  });
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return { centers: new Set(results.map((r) => r.k)).size, people: new Set(results.map((r) => r.sub)).size };
}

/** 排程（每 10 分鐘）：到了設定的日子與時間就發一次（每天最多一次，用 daily_jobs 佔位）。 */
export async function scheduleReminders(env: Env, now = Date.now()): Promise<number> {
  const s = await getRemind(env.DB);
  if (!s.on) return 0;
  const tw = twNow(now);
  const day = tw.getUTCDate();
  if (tw.getUTCHours() < s.hour || tw.getUTCHours() >= 21 || day < s.startDay) return 0;
  if (s.everyDays === 0 ? day !== s.startDay : (day - s.startDay) % s.everyDays !== 0) return 0;
  const today = tw.toISOString().slice(0, 10);
  const claim = await env.DB.prepare("INSERT OR IGNORE INTO daily_jobs (name, day) VALUES ('schedule_remind', ?)").bind(today).run();
  if (!claim.meta?.changes) return 0;
  return (await sendScheduleReminders(env.DB, targetYm(s, now))).people;
}
