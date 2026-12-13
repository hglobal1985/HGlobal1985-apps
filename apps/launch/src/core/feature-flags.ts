/** 功能開關（杜杜龍 2026-12-13）：讀寫 feature_flags、算出「這個人開著哪些功能」。清單在 contract/ui-config.ts 的 FEATURE_FLAGS。 */
import type { D1Database } from "../d1.ts";
import { FEATURE_FLAGS, type FeatureFlagMode } from "../contract.ts";
import type { Ctx } from "./base.ts";

let memo: { at: number; modes: Map<string, { mode: FeatureFlagMode; at: string }> } | null = null;
export const isFlagMode = (v: unknown): v is FeatureFlagMode => v === "off" || v === "super" || v === "all";

/** 目前每個開關的狀態（10 秒快取；存檔時清掉）。 */
export async function flagModes(db: D1Database): Promise<Map<string, { mode: FeatureFlagMode; at: string }>> {
  if (memo && Date.now() - memo.at < 10_000) return memo.modes;
  const rows = await db.prepare("SELECT key, mode, updated_at FROM feature_flags").all<{ key: string; mode: string; updated_at: string }>().catch(() => ({ results: [] as { key: string; mode: string; updated_at: string }[] }));
  const modes = new Map(rows.results.filter((r) => isFlagMode(r.mode)).map((r) => [r.key, { mode: r.mode as FeatureFlagMode, at: r.updated_at }]));
  memo = { at: Date.now(), modes };
  return modes;
}
export const forgetFlags = () => void (memo = null);

const isSuper = (ctx: Ctx) => !!ctx.session?.roles.includes("super_admin");

/** 這個人（含訪客）開著的功能代碼。只算登記在 FEATURE_FLAGS 裡的。 */
export async function featuresFor(ctx: Ctx): Promise<string[]> {
  const modes = await flagModes(ctx.db);
  return FEATURE_FLAGS.filter((f) => {
    const m = modes.get(f.key)?.mode ?? "off";
    return m === "all" || (m === "super" && isSuper(ctx));
  }).map((f) => f.key);
}

/** 後端判斷某個功能對這個人是否開著。 */
export async function featureOn(ctx: Ctx, key: string): Promise<boolean> {
  return (await featuresFor(ctx)).includes(key);
}
