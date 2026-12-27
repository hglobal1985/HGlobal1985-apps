/**
 * 會多花錢的功能能不能用（後台「雲端花費」的四個開關，預設全部關著）。
 * 要用轉檔主機、雲端瀏覽器、寄信、免費額度以外的 AI 以前都先問這裡；別的檔案不可以自己判斷。
 */
import { type SpendKey, spendWhy } from "../shared.ts";
import type { Base } from "./base.ts";

/** 用量保全回的東西（只寫這裡用到的）。時間是毫秒。 */
export type Overview = {
  ready: boolean; problem: "" | "key" | "blind"; ok_at: number; cycle_day: number; cycle_start: number; cycle_end: number; account_name: string; notify_email: string; plan_usd: number; extra_usd: number;
  items: { id: string; name: string; share: number; extra_usd: number; used: number; included: number; unit: string; period: string; now: number | null; unknown: boolean }[];
  apps: { id: string; name: string; paused: { at: number; reason: string } | null }[];
};
const KEPT = "usage";
/** null＝沒有接上用量保全（本機）；連不到會丟錯誤。一分鐘內重複問用同一份。 */
export async function askGuard(b: Base): Promise<Overview | null> {
  const had = b.mem.note<Overview>(KEPT);
  if (had) return had;
  if (!b.env.GUARD_ADMIN) return null;
  const o = (await Promise.race([b.env.GUARD_ADMIN.overview(), new Promise((_, no) => setTimeout(() => no(new Error("用量保全太久沒有回答")), 6000))])) as Overview;
  b.mem.keep(KEPT, o, 60_000);
  return o;
}
export const forgetUsage = (b: Base): void => b.mem.keep(KEPT, undefined, 0);

/** 免費的快用完就停：用到這裡為止（查到的用量會晚幾分鐘，留一點給正在做的）。 */
const LINE = { browser: 0.95, mail: 0.97 } as const;
const ITEM = { browser: "browser", mail: "email" } as const;
const BLIND = "現在查不到用掉多少，先停下來，查得到就自動接著做";
/** 回空白＝可以用；不然是停下來的原因。 */
export async function spendStop(b: Base, k: SpendKey): Promise<string> {
  if ((await b.settings("spend"))[k]) return "";
  if (k === "box" || k === "ai") return spendWhy(k);
  if (!b.env.GUARD_ADMIN) return ""; // 本機、測試
  const o = await askGuard(b).catch(() => null);
  const i = o?.items.find((x) => x.id === ITEM[k]);
  // 寄信一封的錢很少，查不到照寄，會員才不會漏信；雲端瀏覽器都是可以晚點再做的，先停。
  if (!i || i.unknown || !i.included) return k === "mail" ? "" : BLIND;
  return i.used < i.included * LINE[k] ? "" : `這個月免費的快用完了，先停下來。${spendWhy(k)}`;
}
