/** 排行榜：比學習時數（真的播放過的部分，和解鎖款式同一個算法）。每週一重新開始。 */
export const RANK_SPANS = { week: "本週", month: "本月", all: "累計" } as const;
export type RankSpan = keyof typeof RANK_SPANS;
export type RankRow = { place: number; id: string; name: string; sub: string; pic: string | null; path: string | null; /** 秒；平均榜是每人平均幾秒。 */ seconds: number; me: boolean };
/** 我（我的中心）排第幾；gap＝離前一名還差幾秒（第一名是 0）；還沒有時數是 null。 */
export type RankMe = { place: number; seconds: number; gap: number } | null;
export type RankBoard = { rows: RankRow[]; me: RankMe; /** 上榜的一共幾個。 */ total: number };
/** GET /rank?span=：一次給四張榜，換分頁不用再等。沒有中心的人 mine 是 null。 */
export type RankPage = { on: boolean; span: RankSpan; from: string; people: { mine: RankBoard | null; all: RankBoard }; centers: { total: RankBoard; avg: RankBoard }; center: { id: string; name: string } | null; /** 平均榜：未滿幾人的中心不排。 */ minPeople: number };

const SETTING = { on: true, top: 20, minPeople: 5 };
export type RankSetting = typeof SETTING;
export const RANK_SETTING: RankSetting = SETTING;

/** 排名次：時數一樣的同一名；0 秒的不上榜。 */
export function ranked<T extends { seconds: number }>(list: readonly T[]): (T & { place: number })[] {
  const sorted = list.filter((x) => x.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  let place = 0;
  return sorted.map((x, i) => {
    if (i === 0 || x.seconds !== sorted[i - 1]!.seconds) place = i + 1;
    return { ...x, place };
  });
}
/** 「3 小時 20 分」「45 分」：排行榜、學習時數用。 */
export function hoursText(seconds: number): string {
  const min = Math.floor(seconds / 60);
  if (min < 1) return seconds > 0 ? "不到 1 分" : "0 分";
  if (min < 60) return `${min} 分`;
  return min % 60 && min < 6000 ? `${Math.floor(min / 60)} 小時 ${min % 60} 分` : `${Math.floor(min / 60)} 小時`;
}
