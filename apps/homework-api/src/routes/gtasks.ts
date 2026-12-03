/**
 * 全站任務（杜杜龍 2026-12-03）：沒有加入任何課程也能做的任務（觀摩別人的花園、觀摩優秀作品…），每個任務整個 App 只能領一次。
 * 行為記在 member_events（每人每種行為＋對象只記一次）；金幣記在 coin_ledger（activity_id 空白，不算進任何課程的總成績）。
 */
import { GLOBAL_TASKS, type FarmTask } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { type Row, fail, on } from "../core.ts";
import { readCoinRules } from "./coins.ts";
import { wallet } from "./farm.ts";

const n = (v: unknown) => Number(v ?? 0) || 0;

/** 記一次行為（同一個對象只算一次；失敗不影響主流程）。 */
export async function noteEvent(db: D1Database, member: string, kind: string, ref = ""): Promise<void> {
  try {
    await db.prepare("INSERT OR IGNORE INTO member_events (member_id, kind, ref) VALUES (?, ?, ?)").bind(member, kind, ref).run();
  } catch {
    /* 紀錄失敗不影響使用 */
  }
}

async function progress(db: D1Database, sub: string): Promise<Record<string, number>> {
  const cnt = async (kind: string) => n((await db.prepare("SELECT COUNT(*) AS c FROM member_events WHERE member_id = ? AND kind = ?").bind(sub, kind).first<Row>())?.c);
  const [visit, pick, garden, shop, join] = await Promise.all([
    cnt("visit"),
    cnt("pick"),
    cnt("garden"),
    db.prepare("SELECT COUNT(*) AS c FROM cosmetics WHERE member_id = ?").bind(sub).first<Row>().then((r) => n(r?.c)),
    db.prepare("SELECT COUNT(*) AS c FROM members WHERE member_id = ? AND status = 'active'").bind(sub).first<Row>().then((r) => n(r?.c)),
  ]);
  return { g_garden: garden, g_visit1: visit, g_visit5: visit, g_visit10: visit, g_pick1: pick, g_pick5: pick, g_shop1: shop, g_join: join };
}

on("GET", "/farm/tasks", async (c): Promise<{ tasks: FarmTask[] }> => {
  const db = c.env.DB;
  const [pr, rules, claimed] = await Promise.all([progress(db, c.sub), readCoinRules(db), db.prepare("SELECT reason FROM coin_ledger WHERE member_id = ? AND reason LIKE 'gtask:%'").bind(c.sub).all<Row>()]);
  const got = new Set(claimed.results.map((r) => String(r.reason).slice(6)));
  return {
    tasks: GLOBAL_TASKS.map((t) => {
      const p = Math.min(t.goal, pr[t.id] ?? 0);
      return { ...t, reward: rules.tasks[t.id] ?? t.reward, progress: p, done: p >= t.goal, claimed: got.has(t.id) };
    }),
  };
});

on("POST", "/farm/tasks/:task/claim", async (c, [task]) => {
  const t = GLOBAL_TASKS.find((x) => x.id === task);
  if (!t) return fail(404, "沒有這個任務");
  if (((await progress(c.env.DB, c.sub))[t.id] ?? 0) < t.goal) fail(400, "任務還沒完成");
  const reward = (await readCoinRules(c.env.DB)).tasks[t.id] ?? t.reward;
  try {
    await c.env.DB.prepare("INSERT INTO coin_ledger (id, member_id, activity_id, delta, reason, ref) VALUES (?, ?, '', ?, ?, '')").bind(crypto.randomUUID().replace(/-/g, "").slice(0, 12), c.sub, reward, `gtask:${t.id}`).run();
  } catch {
    fail(400, "這個獎勵已經領過了");
  }
  return wallet(c.env.DB, c.sub);
});
