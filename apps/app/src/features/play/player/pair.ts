/**
 * iPad、iPhone 看 YouTube：聲音由我們存的聲音檔出，YouTube 靜音只出畫面（杜杜龍 2027-01-02 用 iPad 試出來：縮小以後才叫聲音檔開始播，一聲都沒有）。
 * 聲音本來就在播，縮小、關螢幕不用再開始。這裡只算「聲音和畫面差多少、要怎麼追」。
 */
/** YouTube 多久沒往前走就當作停了（廣告、等網路、手機把它停掉）：聲音也停下來等它。 */
export const STILL_MS = 1200;
/** 差這麼多秒以內慢慢追（聽不出來），再多就直接跳過去。 */
const JUMP = 0.35;
/** 差這麼多秒以內就算對上了。 */
const SAME = 0.06;
const START = 0.12;
const KEEP = 8;

/** YouTube 報的秒數會晚到（最多約四分之一秒），不會早到：最近幾次裡面走得最前面的那一次最準。 */
export function guess() {
  let seen: number[] = [];
  return {
    reset: () => void (seen = []),
    /** now＝現在的毫秒。回傳 YouTube 現在真正播到第幾秒。 */
    at(sec: number, now: number, rate: number): number {
      const run = (now / 1000) * rate;
      const base = sec - run;
      if (seen.length && Math.abs(base - seen.at(-1)!) > 1) seen = [];
      seen = [...seen, base].slice(-KEEP);
      return Math.max(...seen) + run;
    },
  };
}
/** off＝聲音比畫面快幾秒；chasing＝正在追。回傳要跳過去，還是用幾倍的速度追。 */
export function chase(off: number, chasing: boolean): "jump" | number {
  const far = Math.abs(off);
  if (far > JUMP) return "jump";
  if (far < (chasing ? SAME : START)) return 1;
  return off > 0 ? 0.95 : 1.05;
}
