/**
 * Line儲存櫃容量（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「容量分級」）：
 * 特殊指定（locker_quota_overrides）＞依獎銜分級（設定 › 儲存櫃資格與容量的 app.lockerTiers，取會員獎銜達到的最高一級）。
 * 沒有對應任何一級＝不開放使用（source "none"，不能再存檔；杜杜龍 2026-12-16 取消「沒有對應一級時的預設容量」）。
 * 回傳 GB；0＝不限（source "none" 時 gb 沒有意義）。會員的獎銜用會員中心目前的資料（memberFacts），記憶體記 5 分鐘。
 */
import type { D1Database, Env } from "../d1.ts";
import { loadConfig } from "../ui-config.ts";
import { ranks } from "./base.ts";
import { isFounder } from "./founder.ts";
import { memberFacts } from "./locker.ts";

export type QuotaInfo = { gb: number; source: "override" | "tier" | "none"; rank?: string };
const memo = new Map<string, { at: number; code: string | null }>();
export const clearQuotaMemo = () => memo.clear();

export async function quotaFor(env: Env, db: D1Database, owner: string): Promise<QuotaInfo> {
  if (await isFounder(db, owner)) return { gb: 0, source: "override" }; // 創辦人：容量不限（杜杜龍 2026-12-12）
  const ov = await db.prepare("SELECT gb FROM locker_quota_overrides WHERE member_sub = ?").bind(owner).first<{ gb: number }>().catch(() => null);
  if (ov) return { gb: Math.max(0, ov.gb), source: "override" };
  const app = (await loadConfig(db)).app;
  let hit = memo.get(owner);
  if (!hit || Date.now() - hit.at > 300_000) {
    const code = (await memberFacts(env, owner).catch(() => null))?.rankCode ?? null;
    hit = { at: Date.now(), code };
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
    if (tier) return { gb: tier.gb, source: "tier", rank: tier.rank };
  }
  return { gb: 0, source: "none" };
}
