/**
 * 每一類（訂閱、推薦、營養…）看到哪裡：換走時收在這裡，換回來接著看同一支、同一秒；隔壁那一類先準備好的第一批也放這裡。
 * 只記在這一頁，關掉就沒了。
 */
import type { Reel, ReelEntry, ReelFeed, ReelTab } from "../../../../packages/shared/src/stage.ts";
import { STALE_MS } from "./memory.ts";

/** i、sec＝看到第幾項、第幾秒；seen＝他看過的（不是先準備好、還沒看的）。 */
export type Kept = { feed: ReelFeed; i: number; sec: number; at: number; seen: boolean };
/** 先準備好還沒看的，放超過十分鐘就重新抓：中間他可能又看了別的。 */
export const READY_MS = 10 * 60_000;

export function shelf(clock: () => number = Date.now) {
  const all = new Map<ReelTab, Kept>();
  const s = {
    get(t: ReelTab): Kept | null {
      const k = all.get(t);
      if (k && clock() - k.at < (k.seen ? STALE_MS : READY_MS)) return k;
      all.delete(t);
      return null;
    },
    put: (t: ReelTab, k: Omit<Kept, "at">) => void all.set(t, { ...k, at: clock() }),
    take(t: ReelTab): Kept | null {
      const k = s.get(t);
      all.delete(t);
      return k;
    },
    drop: (t?: ReelTab) => (t ? void all.delete(t) : all.clear()),
    /** 收著的每一支：讚、訂閱改了，這裡的也要一起改。 */
    each: (f: (r: Reel) => void) => all.forEach((k) => k.feed.items.forEach((e: ReelEntry) => "insert" in e || f(e))),
  };
  return s;
}
