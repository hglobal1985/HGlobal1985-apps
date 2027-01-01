/** 扭蛋連點排行榜（杜杜龍 2027-01-01）：這一週誰點得最多，每週一重新開始。次數由伺服器算（apps/learn 的 domains/ask/tap-board.ts）。 */

/** n＝這一週點了幾下；best＝這一週最長連點幾下。 */
export type TapRow = { place: number; id: string; name: string; sub: string; pic: string | null; path: string | null; n: number; best: number; me: boolean; /** 上週的前三名：送了幾次問 AI。 */ prize?: number };
/** 我自己：place 0＝還沒點；gap＝離前一名還差幾下（第一名是 0）。 */
export type TapMe = { n: number; best: number; place: number; gap: number };
/** GET /tap-board。last＝上一週的前三名；prizes＝這一週前三名會各送幾次問 AI（沒開是空的）；won＝我上週得到的。 */
export type TapBoard = { on: boolean; rows: TapRow[]; last: TapRow[]; me: TapMe; top: number; prizes: number[]; won: { place: number; n: number } | null };
/** 一次最多報幾下、手指一下最快幾毫秒：報得比手指快的，多的不算。 */
export const TAP_MOST = 600;
export const TAP_FAST = 60;
/** 手機網路有快有慢，讓幾下。 */
const TAP_SLACK = 10;
/** 報上來的有幾下算數：since＝離上一次報隔了幾毫秒。 */
export function tapsCounted(said: unknown, since: number): number {
  const n = Number(said);
  return Number.isInteger(n) && n > 0 ? Math.min(n, TAP_MOST, Math.floor(Math.max(0, since) / TAP_FAST) + TAP_SLACK) : 0;
}
/** 扭蛋上面那一條寫什麼。more＝剛點的、還沒報上去的。 */
export function tapLine(me: TapMe, more: number, won?: TapBoard["won"]): string {
  const n = me.n + more;
  if (!n) return won ? `上週第 ${won.place} 名，已送你 ${won.n} 次問 AI` : "這週還沒點，點扭蛋就開始算";
  const mine = `這週點了 ${n.toLocaleString("en-US")} 下`;
  if (!me.place) return mine;
  const left = me.gap - more;
  return `${mine}，第 ${me.place} 名${left > 0 ? `，再 ${left.toLocaleString("en-US")} 下追上前一名` : ""}`;
}
/** 「前三名送問 AI 10、5、3 次」；都不送就是空的。 */
export const prizeLine = (prizes: readonly number[]): string => (prizes.some(Boolean) ? `前三名送問 AI ${prizes.join("、")} 次` : "");
