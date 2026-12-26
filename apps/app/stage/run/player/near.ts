/** 播放器留幾個、哪幾支要留（純計算，測得到）。 */

/** 往他正在滑的那一邊，先準備幾支。 */
export const AHEAD = 2;
/** 準備的順序（1＝正在滑的那一邊的下一支，-1＝另一邊）。 */
export const ORDER = [1, 2, -1] as const;
/** 連續快滑時：剛離開的那一支先不留，多準備一支。 */
export const RUSH = [1, 2, 3] as const;
/** 這個數字以上＝不用留。 */
export const FAR = 9;
/** 離現在 d 頁的那一支有多要緊：越小越要留。dir＝他正往哪邊滑（1、-1）；rush＝他正在連續快滑。提早叫醒的 YouTube 只在後面。 */
export function rank(d: number, dir: number, yt: boolean, rush = false): number {
  const k = (rush ? RUSH : (ORDER as readonly number[])).indexOf(d * dir as 1);
  if (k >= 0) return k;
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
