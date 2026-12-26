/**
 * 一段影片的逐字稿，一句一筆：開始秒、結束秒、文字（影片原始的秒數）。關鍵字只用已經做好的逐字稿，不會主動叫人重做；
 * 每一支轉好時，逐字稿那一區會替每個播放編號排一件 words.play（domains/speech/after.ts），關鍵字就再讀一次。
 */
import type { Base } from "../../kernel/base.ts";
import type { Lesson } from "../catalog/types.ts";
import { lessonLines } from "../speech/store.ts";

export type Line = readonly [from: number, to: number, text: string];
/** 測試會換掉它。 */
export const lines = { of: async (b: Base, l: Lesson): Promise<Line[]> => (await lessonLines(b, l)).map(([from, to, text]) => [from, to, text]) };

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
