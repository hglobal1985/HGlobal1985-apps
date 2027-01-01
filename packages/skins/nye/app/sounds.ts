/** 跨年夜的聲音：很輕的鋼片琴（主音加兩個泛音）、煙火（咻——砰、劈哩啪啦）、大家歡呼。全部自己合成的。 */
import type { SoundNote, SoundSet } from "../../../kit/src/skin/types.ts";

const ting = (from: number, at = 0, gain = 0.05, len = 0.55): SoundNote[] => [
  { from, at, len, gain },
  { from: from * 3, at, len: len * 0.3, gain: gain * 0.2 },
  { from: from * 5.02, at, len: len * 0.12, gain: gain * 0.09 },
];
/** 砰：很低、一下子就沉下去；後面跟著細細碎碎的劈哩啪啦。 */
const bang = (at = 0, gain = 0.1): SoundNote[] => [
  { from: 150, to: 42, at, len: 0.34, gain },
  { from: 88, to: 34, at, len: 0.5, type: "triangle", gain: gain * 0.6 },
  ...Array.from({ length: 9 }, (_, i): SoundNote => ({ from: 2400 + ((i * 977) % 2600), at: at + 0.09 + i * 0.043 + ((i * 37) % 11) / 400, len: 0.03, gain: gain * 0.1 * (1 - i / 12) })),
];
const whiz = (at = 0, len = 0.26, gain = 0.016): SoundNote[] => [{ from: 620, to: 1750, at, len, gain }];
const C = 1046.5;
const step = (n: number): number => C * 2 ** (n / 12);

/** 一直按就會奏出「清晨」開頭的那一段（和第一首背景音樂同一首曲子）：從 C 算起的半音。 */
const SONG = "7 4 2 0 2 4 7 4 2 0 2 4 2 4 7 4 7 9 4 9 7 4 2 0";
export const TUNE = SONG.split(" ").map((n) => step(Number(n)));

export const SOUND: SoundSet = {
  tap: ting(TUNE[0]!, 0, 0.042, 0.36),
  open: [0, 4, 7].flatMap((n, i) => ting(step(n), i * 0.06, 0.034, 0.36)),
  close: [...ting(step(7), 0, 0.03, 0.26), ...ting(step(0), 0.07, 0.03, 0.34)],
  like: [...ting(step(7), 0, 0.05), ...ting(step(12), 0.1, 0.055, 0.6), ...bang(0.06, 0.03)],
  done: [...whiz(0), ...bang(0.24, 0.09), ...[0, 4, 7, 12].flatMap((n, i) => ting(step(n), 0.34 + i * 0.12, 0.055, i === 3 ? 1.1 : 0.45)), ...bang(0.86, 0.07)],
  error: [{ from: 330, to: 300, len: 0.09, type: "triangle", gain: 0.07 }, { from: 262, to: 235, at: 0.12, len: 0.16, type: "triangle", gain: 0.07 }],
};
/** 台北跨年夜裡的玩意：一朵煙火、101 整座放、摩天輪、歡呼。 */
export const SHELL: SoundNote[] = [...whiz(), ...bang(0.24)];
export const FANFARE: SoundNote[] = [...whiz(0, 0.24, 0.014), ...[0.24, 0.4, 0.58, 0.74, 0.92, 1.1].flatMap((at, i) => bang(at, i ? 0.06 : 0.11)), ...[0, 4, 7, 12, 16].flatMap((n, i) => ting(step(n), 0.3 + i * 0.13, 0.045, i === 4 ? 1.2 : 0.5))];
export const WHEEL: SoundNote[] = [0, 4, 7, 12, 16, 12, 7, 4].flatMap((n, i) => ting(step(n), i * 0.085, 0.036, 0.34));
/** 歡呼：好幾個人不一樣高的「喔——」疊在一起，往上滑。 */
export const CHEERS: SoundNote[] = [262, 311, 349, 415, 494, 587].flatMap((from, i) => [{ from, to: from * 1.34, at: i * 0.035, len: 0.52, type: "triangle" as const, gain: 0.02 }, { from: from * 1.2, to: from * 1.5, at: 0.5 + i * 0.03, len: 0.46, type: "triangle" as const, gain: 0.016 }]);
