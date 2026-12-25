/**
 * Line儲存櫃容量（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「容量分級」）：
 * 特殊指定（locker_quota_overrides）＞依獎銜分級（設定 › 儲存櫃資格與容量的 app.lockerTiers，取會員獎銜達到的最高一級）。
 * 沒有對應任何一級＝不開放使用（source "none"，不能再存檔；杜杜龍 2026-12-16 取消「沒有對應一級時的預設容量」）。
 * 會員中心這次沒有回答＝source "unknown"：暫時不知道，不可以說成「獎銜不能用」；要存檔時請他稍後再試，畫面寫「暫時查不到」。
 * 獎銜知道、只有加入日期沒有回答＝unsure：至少有獎銜的基本容量（gb），年資獎勵還不知道；放得下照樣存，放不下才請他稍後再試，不可以說成「空間已滿」。
 * 依獎銜的容量再加「年資等級獎勵」（杜杜龍 2026-12-16，app.lockerLevelBonus：首次達到每一級各加多少 GB，加總到目前等級；不限容量不加）。
 * 回傳 GB（已含獎勵）；0＝不限（source "none"／"unknown" 時 gb 沒有意義）。會員的獎銜與加入日期用會員中心目前的資料，記憶體記 5 分鐘。
 * **一次整批問**（杜杜龍 2026-12-25）：以前一位會員要問會員中心 4 次，後台打開「會員空間統計」會拖慢全站查名字和獎銜。
 * 現在一位一次、清單每 100 位一次；列很多位時一定用 quotasFor，不可以自己跑迴圈叫 quotaFor。
 */
import { DEMO_MEMBERS } from "../contract.ts";
import type { D1Database, Env } from "../d1.ts";
import { loadConfig } from "../ui-config.ts";
import { lookupRankJoin } from "../central-lookups.ts";
import { ranks } from "./base.ts";
import { founderSubs, isFounder } from "./founder.ts";

export type QuotaInfo = { gb: number; source: "override" | "tier" | "none" | "unknown"; /** 總容量不確定（會員中心這次沒有回答）："unknown"＝完全不知道；"tier"＝至少有 gb。 */ unsure?: true; rank?: string; /** 依獎銜的基本容量（GB，不含獎勵）。 */ baseGb?: number; /** 年資等級（加入安麗的整數年資；查不到＝0）。 */ level?: number; /** 年資等級獎勵合計（GB）。 */ bonusGb?: number; /** 加入日期這次沒有回答：level 不能用，畫面寫「暫時查不到」。 */ levelUnsure?: true };
/** join：""＝沒填；null＝會員中心這次沒有回答。 */
type Facts = { at: number; code: string | null; join: string | null };
const memo = new Map<string, Facts>();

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

/** 一批會員的獎銜與加入日期：記憶體有就用，其餘一次整批問。結果裡沒有的會員＝會員中心這次沒有回答。 */
async function factsOf(env: Env, owners: string[]): Promise<Map<string, Facts>> {
  const out = new Map<string, Facts>();
  const now = Date.now();
  const need: string[] = [];
  for (const o of new Set(owners)) {
    const hit = memo.get(o);
    if (hit && now - hit.at <= 300_000) out.set(o, hit);
    else need.push(o);
  }
  if (!need.length) return out;
  const got = await lookupRankJoin(env.CENTRAL_SERVICE_SECRET, need);
  for (const o of need) {
    const demo = DEMO_MEMBERS.find((m) => m.sub === o); // 示範會員直接用內建的獎銜
    const r = got.get(o);
    const real = !demo && !!env.CENTRAL_SERVICE_SECRET; // 沒有接會員中心的環境（本機、測試）照舊當成沒有獎銜
    if (real && r?.rank === undefined) continue;
    const f: Facts = { at: now, code: demo ? demo.rankCode : (r?.rank?.rankCode ?? null), join: r?.joinDate ?? (real ? null : "") };
    out.set(o, f);
    if (f.code && f.join !== null) memo.set(o, f); // 沒有獎銜的不記，剛補好獎銜的人不用等；「不知道」也不記
  }
  while (memo.size > 2000) memo.delete(memo.keys().next().value as string);
  return out;
}

type AppRules = Awaited<ReturnType<typeof loadConfig>>["app"];
type RankMap = Awaited<ReturnType<typeof ranks>>;
function tierOf(app: AppRules, rankMap: RankMap, f: Facts | undefined): QuotaInfo & { myRank?: string } {
  if (!f) return { gb: 0, source: "unknown", unsure: true };
  const mine = f.code ? rankMap.get(f.code)?.order : undefined;
  const me = { level: levelFromJoin(f.join), myRank: f.code ?? undefined, ...(f.join === null ? { levelUnsure: true as const } : {}) };
  if (mine !== undefined) {
    const tier = app.lockerTiers
      .map((t) => ({ ...t, order: rankMap.get(t.rank)?.order }))
      .filter((t): t is typeof t & { order: number } => t.order !== undefined && mine >= t.order)
      .sort((a, b) => b.order - a.order)[0];
    if (tier) {
      const bonusGb = tier.gb > 0 ? levelBonusGb(app.lockerLevelBonus, me.level) : 0; // 不限容量就不用加
      const unsure = f.join === null && tier.gb > 0 && app.lockerLevelBonus.some((x) => x > 0);
      return { gb: tier.gb > 0 ? Math.round((tier.gb + bonusGb) * 1024) / 1024 : 0, source: "tier", rank: tier.rank, baseGb: tier.gb, bonusGb, ...me, ...(unsure ? { unsure: true as const } : {}) };
    }
  }
  return { gb: 0, source: "none", ...me };
}

export async function quotaFor(env: Env, db: D1Database, owner: string): Promise<QuotaInfo> {
  if (await isFounder(db, owner)) return { gb: 0, source: "override" }; // 創辦人：容量不限（杜杜龍 2026-12-12）
  const ov = await db.prepare("SELECT gb FROM locker_quota_overrides WHERE member_sub = ?").bind(owner).first<{ gb: number }>().catch(() => null);
  if (ov) return { gb: Math.max(0, ov.gb), source: "override" };
  return tierQuota(env, db, owner);
}

/** 很多位會員的容量（後台「會員空間統計」）：規則和 quotaFor 完全一樣，資料庫與會員中心都只整批問。 */
export async function quotasFor(env: Env, db: D1Database, owners: string[]): Promise<Map<string, QuotaInfo & { note?: string }>> {
  const [founders, ovs, cfg, rankMap] = await Promise.all([
    founderSubs(db),
    db.prepare("SELECT member_sub AS s, gb, note FROM locker_quota_overrides").all<{ s: string; gb: number; note: string }>().then((r) => new Map(r.results.map((x) => [x.s, x])), () => new Map<string, { s: string; gb: number; note: string }>()),
    loadConfig(db),
    ranks(db),
  ]);
  const facts = await factsOf(env, owners.filter((o) => !founders.has(o) && !ovs.has(o)));
  return new Map(
    owners.map((o) => {
      const ov = ovs.get(o);
      const q: QuotaInfo = founders.has(o) ? { gb: 0, source: "override" } : ov ? { gb: Math.max(0, ov.gb), source: "override" } : tierOf(cfg.app, rankMap, facts.get(o));
      return [o, { ...q, ...(ov?.note ? { note: ov.note } : {}) }] as const;
    }),
  );
}

/** 只看獎銜分級＋年資等級算出的容量（不管特殊指定、創辦人；LINE「容量統計」的容量來源要另外列出來用）。myRank＝會員目前的獎銜代碼。 */
export async function tierQuota(env: Env, db: D1Database, owner: string): Promise<QuotaInfo & { myRank?: string }> {
  const [facts, cfg, rankMap] = await Promise.all([factsOf(env, [owner]), loadConfig(db), ranks(db)]);
  return tierOf(cfg.app, rankMap, facts.get(owner));
}
