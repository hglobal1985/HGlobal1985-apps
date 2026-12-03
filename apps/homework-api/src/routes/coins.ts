/**
 * 金幣規則（杜杜龍 2026-12-03）：每完成一次作業繳交自動得到金幣（預設 +2），各任務的獎勵也能調整。
 * 規則存 D1 app_settings（key = coin_rules），只有超級管理員可改（後端驗證）；沒設定就用預設。已經入帳的金幣不會被改動。
 */
import { COIN_RULE_MAX, DEFAULT_SUBMIT_COIN, GLOBAL_TASKS, TASKS, type CoinRules, type CoinRulesView } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { type Row, body, fail, now, on, superAdmin } from "../core.ts";

const defaults = (): CoinRules => ({ submit: DEFAULT_SUBMIT_COIN, tasks: Object.fromEntries([...TASKS, ...GLOBAL_TASKS].map((t) => [t.id, t.reward])) });
const clean = (v: unknown, fb: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(COIN_RULE_MAX, Math.max(0, n)) : fb;
};
function merge(raw: Partial<CoinRules> | null): CoinRules {
  const d = defaults();
  const tasks: Record<string, number> = {};
  for (const t of [...TASKS, ...GLOBAL_TASKS]) tasks[t.id] = clean(raw?.tasks?.[t.id], d.tasks[t.id]!);
  return { submit: clean(raw?.submit, d.submit), tasks };
}
export async function readCoinRules(db: D1Database): Promise<CoinRules> {
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'coin_rules'").first<Row>();
  try {
    return merge(row ? (JSON.parse(String(row.value)) as Partial<CoinRules>) : null);
  } catch {
    return defaults();
  }
}
const view = async (db: D1Database, canEdit: boolean): Promise<CoinRulesView> => ({ rules: await readCoinRules(db), defaults: defaults(), canEdit, tasks: TASKS.map((t) => ({ id: t.id, title: t.title, note: t.note })), globalTasks: GLOBAL_TASKS.map((t) => ({ id: t.id, title: t.title, note: t.note })) });

on("GET", "/coin-rules", async (c) => view(c.env.DB, await superAdmin(c)));
on("PUT", "/admin/coin-rules", async (c, _p, req) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以修改金幣獎勵");
  const rules = merge((await body(req)) as Partial<CoinRules>);
  await c.env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('coin_rules', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify(rules), now()).run();
  return view(c.env.DB, true);
});
