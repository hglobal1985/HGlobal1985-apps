/**
 * 等級（杜杜龍 2026-12-02）：跨課程累積、無上限。經驗值＝所有課程已評分的分數 × pointXp ＋ 已繳交項目數 × submitXp；
 * 規則存 D1 app_settings（key = level_rules），超級管理員可改（後端驗證）；沒設定就用預設（容易升級）。
 */
import { DEFAULT_LEVEL_RULES, LEVEL_RULE_LIMITS, levelInfo, type LevelRules, type LevelView } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { type Row, body, fail, now, on, superAdmin } from "../core.ts";

export async function readLevelRules(db: D1Database): Promise<LevelRules> {
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'level_rules'").first<Row>();
  try {
    const v = row ? (JSON.parse(String(row.value)) as Partial<LevelRules>) : {};
    return cleanRules({ ...DEFAULT_LEVEL_RULES, ...v });
  } catch {
    return DEFAULT_LEVEL_RULES;
  }
}
function cleanRules(v: Partial<LevelRules>): LevelRules {
  const out = { ...DEFAULT_LEVEL_RULES };
  for (const k of Object.keys(LEVEL_RULE_LIMITS) as (keyof LevelRules)[]) {
    const [lo, hi] = LEVEL_RULE_LIMITS[k];
    const n = Math.floor(Number(v[k]));
    out[k] = Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : DEFAULT_LEVEL_RULES[k];
  }
  return out;
}

async function view(c: { env: { DB: D1Database }; sub: string }, canEdit: boolean): Promise<LevelView> {
  const db = c.env.DB;
  const rules = await readLevelRules(db);
  const pts = await db.prepare("SELECT COALESCE(SUM(s.points), 0) AS p FROM submissions s JOIN items i ON i.id = s.item_id WHERE s.member_id = ? AND s.status = 'graded' AND i.in_total = 1").bind(c.sub).first<Row>();
  const sub = await db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE member_id = ? AND status IN ('submitted','leader_ok','graded')").bind(c.sub).first<Row>();
  const points = Number(pts?.p ?? 0) || 0;
  const submitted = Number(sub?.n ?? 0) || 0;
  return { rules, mine: { ...levelInfo(points * rules.pointXp + submitted * rules.submitXp, rules), points, submitted }, canEdit };
}

on("GET", "/levels", async (c) => view(c, await superAdmin(c)));
on("PUT", "/admin/levels", async (c, _p, req) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以修改等級規則");
  const b = await body(req);
  const rules = cleanRules(b as Partial<LevelRules>);
  if (rules.pointXp === 0 && rules.submitXp === 0) fail(400, "分數和繳交至少要有一項能得經驗，不然沒有人能升級");
  await c.env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('level_rules', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify(rules), now()).run();
  return view(c, true);
});
