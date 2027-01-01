/** 過年的聲音：古箏一樣撥一下的弦、大鼓、鑼、劈哩啪啦的鞭炮、小羊咩一聲。全部自己合成的。 */
import type { SoundNote, SoundSet } from "../../../kit/src/skin/types.ts";

/** 撥弦：一開始稍微往上勾，很快變小。 */
const pluck = (from: number, at = 0, gain = 0.05, len = 0.6): SoundNote[] => [
  { from: from * 1.012, to: from, at, len, type: "triangle", gain },
  { from: from * 2, at, len: len * 0.5, gain: gain * 0.34 },
  { from: from * 3.01, at, len: len * 0.22, gain: gain * 0.18 },
];
const boom = (at = 0, gain = 0.13): SoundNote[] => [
  { from: 128, to: 58, at, len: 0.34, gain },
  { from: 210, to: 120, at, len: 0.07, type: "triangle", gain: gain * 0.5 },
];
/** 鑼：好幾個不和諧的高音疊在一起，慢慢散掉。 */
const gong = (at = 0, gain = 0.03): SoundNote[] => [1, 1.47, 2.09, 2.56, 3.2].map((k, i) => ({ from: 318 * k, to: 300 * k, at, len: 1.1 - i * 0.16, gain: gain * (1 - i * 0.16) }));
const snap = (n: number, from = 0, gain = 0.05): SoundNote[] => Array.from({ length: n }, (_, i): SoundNote => ({ from: 900 + ((i * 977) % 2300), to: 260, at: from + i * 0.052 + ((i * 37) % 11) / 300, len: 0.035, type: "square", gain: gain * (0.5 + ((i * 53) % 10) / 20) * 0.5 }));
const A = 440;
/** 從 A 算起的半音。 */
const step = (n: number): number => A * 2 ** (n / 12);

/** 一直按就會奏出《恭喜恭喜》（陳歌辛，公有領域）的第一段：「每條大街小巷…」。 */
const SONG = "0 2 3 5 8 7 7 7 12 12 7 7 5 5 5 8 7 5 5 3 3 3 2 0 -1 0 0";
export const TUNE = SONG.split(" ").map((n) => step(Number(n)));

export const SOUND: SoundSet = {
  tap: pluck(TUNE[0]!, 0, 0.046, 0.4),
  open: [0, 3, 7].flatMap((n, i) => pluck(step(n), i * 0.06, 0.036, 0.4)),
  close: [...pluck(step(7), 0, 0.032, 0.28), ...pluck(step(0), 0.07, 0.032, 0.36)],
  like: [...pluck(step(7), 0, 0.05), ...pluck(step(12), 0.1, 0.055, 0.7), ...boom(0.02, 0.05)],
  done: [...boom(0, 0.1), ...boom(0.18, 0.1), ...gong(0.36, 0.022), ...[0, 3, 7, 12].flatMap((n, i) => pluck(step(n), 0.36 + i * 0.12, 0.05, i === 3 ? 1.1 : 0.5)), ...snap(10, 0.5, 0.022)],
  error: [{ from: 330, to: 300, len: 0.09, type: "triangle", gain: 0.07 }, { from: 262, to: 235, at: 0.12, len: 0.16, type: "triangle", gain: 0.07 }],
};
/** 年街上的玩意：燈籠、大鼓、鞭炮、舞龍、舞獅、小羊。 */
export const CHIMES: SoundNote[] = [12, 15, 19, 24, 19].flatMap((n, i) => pluck(step(n), i * 0.09, 0.034, 0.6));
export const DRUMS: SoundNote[] = [0, 0.2, 0.4, 0.5, 0.6].flatMap((at, i) => boom(at, i === 4 ? 0.16 : 0.11));
export const CRACKERS: SoundNote[] = snap(26, 0, 0.055);
export const DRAGON_DANCE: SoundNote[] = [...gong(0), ...[0, 0.22, 0.44, 0.66, 0.77, 0.88].flatMap((at) => boom(at, 0.1)), ...[0, 3, 5, 7, 12].flatMap((n, i) => pluck(step(n), 0.2 + i * 0.13, 0.04, 0.6))];
export const LION_DANCE: SoundNote[] = [...[0, 0.14, 0.28, 0.5, 0.64, 0.78].flatMap((at) => boom(at, 0.11)), ...gong(0.28, 0.022), ...gong(0.78, 0.026)];
/** 咩：喉嚨抖一抖。三隻一隻比一隻高。 */
export const BAA: SoundNote[] = [392, 440, 523].flatMap((f, k) => Array.from({ length: 7 }, (_, i): SoundNote => ({ from: f * (i % 2 ? 1.05 : 0.97), to: f * (i % 2 ? 0.97 : 1.04), at: k * 0.24 + i * 0.05, len: 0.055, type: "sawtooth", gain: 0.016 * (1 - i / 11) })));
