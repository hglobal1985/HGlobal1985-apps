/** 現在的狀況：今天播幾次、送出多少、同時送幾支、硬碟剩多少。每次同步跟著告訴行動大學，後台「NAS 影片庫」看得到。 */
import { statfs } from "node:fs/promises";

const dayOf = (ms) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10);
/** 今天的計數（台灣時間半夜歸零；程式重開也會重算）。 */
export function tally(clock = Date.now) {
  const t = { day: dayOf(clock()), plays: 0, out: 0, peak: 0 };
  let busy = 0;
  let lines = 0;
  const turn = () => {
    const day = dayOf(clock());
    if (day !== t.day) Object.assign(t, { day, plays: 0, out: 0, peak: busy });
  };
  return {
    /** 同時最多送幾支；0＝不限。後台可以改。 */
    limit: (n) => void (lines = Number.isInteger(n) && n > 0 ? n : 0),
    full: () => lines > 0 && busy >= lines,
    /** 開始送一段；first＝影片的開頭（算播一次）。回「送完了」，只算一次。 */
    start(first) {
      turn();
      busy++;
      t.peak = Math.max(t.peak, busy);
      if (first) t.plays++;
      let ended = false;
      return (bytes) => {
        if (ended) return;
        ended = true;
        turn();
        busy--;
        t.out += bytes;
      };
    },
    now: () => (turn(), { plays: t.plays, out: t.out, peak: t.peak, busy }),
  };
}
/** 影片那顆硬碟：還剩多少、一共多大。 */
export async function disk(dir) {
  const s = await statfs(dir);
  return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
}
