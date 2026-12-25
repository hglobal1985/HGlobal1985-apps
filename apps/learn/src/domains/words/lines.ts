/**
 * 一段影片的逐字稿，一句一筆：開始秒、結束秒、文字。關鍵字只用已經做好的逐字稿，不會主動叫人重做。
 * 逐字稿那一區（幫手 5）做好後，把 lines.of 換成真的，並在每一支做完時排一件工作：
 *   enqueue(b, { kind: "words.play", key: `words:${播放編號}`, payload: { play: 播放編號 } })
 */
import type { Base } from "../../kernel/base.ts";
import type { Lesson } from "../catalog/types.ts";

export type Line = readonly [from: number, to: number, text: string];
export const lines = { of: async (_b: Base, _l: Lesson): Promise<Line[]> => [] };

const BLOCKS = 8;
/** 太長的只取幾段：開頭、中間、結尾都有，總字數不超過 max。 */
export function sampleLines(all: readonly Line[], max = 5000): Line[] {
  if (all.reduce((n, x) => n + x[2].length, 0) <= max) return [...all];
  const size = Math.ceil(all.length / BLOCKS);
  const out: Line[] = [];
  for (let k = 0; k < BLOCKS; k++) {
    let n = 0;
    for (const x of all.slice(k * size, (k + 1) * size)) {
      if ((n += x[2].length) > max / BLOCKS) break;
      out.push(x);
    }
  }
  return out;
}
