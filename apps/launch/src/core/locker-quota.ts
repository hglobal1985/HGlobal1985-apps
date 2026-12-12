/**
 * Line儲存櫃容量（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「容量分級」）：
 * 特殊指定（locker_quota_overrides）＞依獎銜分級（設定 › Line儲存櫃設定的 app.lockerTiers，取會員獎銜達到的最高一級）＞舊的統一上限 app.lockerQuotaGb。
 * 回傳 GB；0＝不限。會員的獎銜用會員中心目前的資料（memberFacts），記憶體記 5 分鐘。
 */
import type { D1Database, Env } from "../d1.ts";
import { loadConfig } from "../ui-config.ts";
import { ranks } from "./base.ts";
import { isFounder } from "./founder.ts";
import { memberFacts } from "./locker.ts";

export type QuotaInfo = { gb: number; source: "override" | "tier" | "default"; rank?: string };
const memo = new Map<string, { at: number; code: string | null }>();
export const clearQuotaMemo = () => memo.clear();

export async function quotaFor(env: Env, db: D1Database, owner: string): Promise<QuotaInfo> {
  if (await isFounder(db, owner)) return { gb: 0, source: "override" }; // 創辦人：容量不限（杜杜龍 2026-12-12）
  const ov = await db.prepare("SELECT gb FROM locker_quota_overrides WHERE member_sub = ?").bind(owner).first<{ gb: number }>().catch(() => null);
  if (ov) return { gb: Math.max(0, ov.gb), source: "override" };
  const app = (await loadConfig(db)).app;
  let hit = memo.get(owner);
  if (!hit || Date.now() - hit.at > 300_000) {
    hit = { at: Date.now(), code: (await memberFacts(env, owner).catch(() => null))?.rankCode ?? null };
    memo.set(owner, hit);
    if (memo.size > 2000) memo.delete(memo.keys().next().value as string);
  }
  const rankMap = await ranks(db);
  const mine = hit.code ? rankMap.get(hit.code)?.order : undefined;
  if (mine !== undefined) {
    const tier = app.lockerTiers
      .map((t) => ({ ...t, order: rankMap.get(t.rank)?.order }))
      .filter((t): t is typeof t & { order: number } => t.order !== undefined && mine >= t.order)
      .sort((a, b) => b.order - a.order)[0];
    if (tier) return { gb: tier.gb, source: "tier", rank: tier.rank };
  }
  return { gb: app.lockerQuotaGb, source: "default" };
}
