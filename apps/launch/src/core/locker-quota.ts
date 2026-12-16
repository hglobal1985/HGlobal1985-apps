/**
 * Line儲存櫃容量（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「容量分級」）：
 * 特殊指定（locker_quota_overrides）＞依獎銜分級（設定 › 儲存櫃資格與容量的 app.lockerTiers，取會員獎銜達到的最高一級）。
 * 沒有對應任何一級＝不開放使用（source "none"，不能再存檔；杜杜龍 2026-12-16 取消「沒有對應一級時的預設容量」）。
 * 依獎銜的容量再加「年資等級獎勵」（杜杜龍 2026-12-16，app.lockerLevelBonus：首次達到每一級各加多少 GB，加總到目前等級；不限容量不加）。
 * 回傳 GB（已含獎勵）；0＝不限（source "none" 時 gb 沒有意義）。會員的獎銜與加入日期用會員中心目前的資料，記憶體記 5 分鐘。
 */
import type { D1Database, Env } from "../d1.ts";
import { loadConfig } from "../ui-config.ts";
import { lookupJoinDate } from "../central-lookups.ts";
import { ranks } from "./base.ts";
import { isFounder } from "./founder.ts";
import { memberFacts } from "./locker.ts";

export type QuotaInfo = { gb: number; source: "override" | "tier" | "none"; rank?: string; /** 依獎銜的基本容量（GB，不含獎勵）。 */ baseGb?: number; /** 年資等級（加入安麗的整數年資；查不到＝0）。 */ level?: number; /** 年資等級獎勵合計（GB）。 */ bonusGb?: number };
const memo = new Map<string, { at: number; code: string | null; join: string }>();

/** 加入日期 YYYY-MM-DD → 年資等級（整數年，台灣時間；和頭像右下角的等級泡泡 `seniorityYears` 同一個算法）。查不到＝0。 */
export function levelFromJoin(join: string | null | undefined, now = Date.now()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(join ?? "");
  if (!m) return 0;
  const today = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const y = Number(today.slice(0, 4)) - Number(m[1]) - (today.slice(5) < `${m[2]}-${m[3]}` ? 1 : 0);
  return Math.max(0, y);
}
/** 年資等級獎勵合計：等級 1 到 level，每一級「首次達到」的 GB 加起來。 */
export const levelBonusGb = (bonus: number[], level: number): number => Math.round(bonus.slice(0, Math.max(0, level)).reduce((n, x) => n + (x || 0), 0) * 1024) / 1024; // 精確到 MB（杜杜龍 2026-12-16 容量可用 MB／GB／TB）
export const clearQuotaMemo = () => memo.clear();

export async function quotaFor(env: Env, db: D1Database, owner: string): Promise<QuotaInfo> {
  if (await isFounder(db, owner)) return { gb: 0, source: "override" }; // 創辦人：容量不限（杜杜龍 2026-12-12）
  const ov = await db.prepare("SELECT gb FROM locker_quota_overrides WHERE member_sub = ?").bind(owner).first<{ gb: number }>().catch(() => null);
  if (ov) return { gb: Math.max(0, ov.gb), source: "override" };
  return tierQuota(env, db, owner);
}

/** 只看獎銜分級＋年資等級算出的容量（不管特殊指定、創辦人；LINE「容量統計」的容量來源要另外列出來用）。myRank＝會員目前的獎銜代碼。 */
export async function tierQuota(env: Env, db: D1Database, owner: string): Promise<QuotaInfo & { myRank?: string }> {
  const app = (await loadConfig(db)).app;
  let hit = memo.get(owner);
  if (!hit || Date.now() - hit.at > 300_000) {
    const [facts, join] = await Promise.all([memberFacts(env, owner).catch(() => null), lookupJoinDate(env.CENTRAL_SERVICE_SECRET, owner).catch(() => "")]);
    const code = facts?.rankCode ?? null;
    hit = { at: Date.now(), code, join };
    if (code) memo.set(owner, hit); // 會員中心暫時查不到獎銜時不記，下一次再問
    if (memo.size > 2000) memo.delete(memo.keys().next().value as string);
  }
  const rankMap = await ranks(db);
  const mine = hit.code ? rankMap.get(hit.code)?.order : undefined;
  if (mine !== undefined) {
    const tier = app.lockerTiers
      .map((t) => ({ ...t, order: rankMap.get(t.rank)?.order }))
      .filter((t): t is typeof t & { order: number } => t.order !== undefined && mine >= t.order)
      .sort((a, b) => b.order - a.order)[0];
    if (tier) {
      const level = levelFromJoin(hit.join);
      const bonusGb = tier.gb > 0 ? levelBonusGb(app.lockerLevelBonus, level) : 0; // 不限容量就不用加
      return { gb: tier.gb > 0 ? Math.round((tier.gb + bonusGb) * 1024) / 1024 : 0, source: "tier", rank: tier.rank, baseGb: tier.gb, level, bonusGb, myRank: hit.code ?? undefined };
    }
  }
  return { gb: 0, source: "none", level: levelFromJoin(hit.join), myRank: hit.code ?? undefined };
}
