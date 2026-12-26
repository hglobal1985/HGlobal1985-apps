/** 播放器留幾個、哪幾支要留（純計算，測得到）。 */

/** 後面先準備幾支。 */
export const AHEAD = 2;
/** 這個數字以上＝不用留。 */
export const FAR = 9;
/** 離現在 d 頁的那一支有多要緊：越小越要留。下一支 ＞ 再下一支 ＞ 剛離開的 ＞ 提早叫醒的 YouTube。 */
export function rank(d: number, yt: boolean): number {
  if (d >= 1 && d <= AHEAD) return d - 1;
  if (d === -1) return AHEAD;
  return yt && d > AHEAD && d < 7 ? d : FAR;
}

export type Phone = {
  ios: boolean;
  /** iOS 17.1 以後才有的影片接口：有它的 iPhone 記憶體都在 3 GB 以上。 */
  modern: boolean;
  /** 記憶體幾 GB（安卓、電腦的 Chrome 才會說）。 */
  gb?: number;
  /** 他打開了省流量。 */
  save?: boolean;
};
/** 每一種播放器最多留幾個：前一支、這一支、後面兩支＝4；記憶體小的少留，留太多瀏覽器會把整頁收掉。 */
export function roomOf(p: Phone): number {
  if (p.save) return 2;
  if (p.ios) return p.modern ? 4 : 2;
  const gb = p.gb ?? 4;
  return gb >= 8 ? 4 : gb >= 4 ? 3 : 2;
}
