/** 風景款的聲音：每一款選一種樂器，按按鈕會奏出那一款的旋律。全部自己合成的（杜杜龍：音效由 AI 自己做）。 */
import type { SoundNote, SoundSet } from "../../../kit/src/skin/types.ts";

const C = 523.25;
/** 從中央 C 高八度算起的半音 → 頻率。 */
export const step = (n: number): number => C * 2 ** (n / 12);
type Voice = (from: number, at?: number, gain?: number, len?: number) => SoundNote[];
/** 樂器：拇指琴、木琴、豎琴、笛子、古箏、鋼片琴。 */
export const VOICES = {
  kalimba: (from, at = 0, gain = 0.05, len = 0.42) => [{ from, at, len, type: "triangle", gain }, { from: from * 2.76, at, len: len * 0.16, gain: gain * 0.28 }],
  marimba: (from, at = 0, gain = 0.06, len = 0.3) => [{ from: from / 2, at, len, gain }, { from: from * 2, at, len: len * 0.28, gain: gain * 0.3 }, { from: from * 5, at, len: len * 0.1, gain: gain * 0.1 }],
  harp: (from, at = 0, gain = 0.048, len = 0.7) => [{ from, at, len, type: "triangle", gain }, { from: from * 2, at, len: len * 0.5, gain: gain * 0.34 }, { from: from * 3, at, len: len * 0.25, gain: gain * 0.14 }],
  flute: (from, at = 0, gain = 0.045, len = 0.4) => [{ from: from * 0.985, to: from, at, len, gain }, { from: from * 2, at: at + 0.02, len: len * 0.8, gain: gain * 0.16 }, { from: from * 3, at: at + 0.02, len: len * 0.5, type: "triangle", gain: gain * 0.05 }],
  zheng: (from, at = 0, gain = 0.045, len = 0.75) => [{ from: from * 1.012, to: from, at, len, type: "triangle", gain }, { from: from * 2.003, at, len: len * 0.55, type: "triangle", gain: gain * 0.4 }, { from: from * 4.01, at, len: len * 0.16, gain: gain * 0.2 }],
  bells: (from, at = 0, gain = 0.045, len = 0.6) => [{ from, at, len, gain }, { from: from * 3, at, len: len * 0.3, gain: gain * 0.2 }, { from: from * 5.02, at, len: len * 0.12, gain: gain * 0.09 }],
} satisfies Record<string, Voice>;
export type VoiceName = keyof typeof VOICES;

/** 一串音：半音用空白隔開。 */
export const tune = (notes: string): number[] => notes.split(" ").map((n) => step(Number(n)));
/** 一個接一個。 */
export const run = (voice: VoiceName, notes: string, gap = 0.1, gain = 0.045, len?: number): SoundNote[] => notes.split(" ").flatMap((n, i) => VOICES[voice](step(Number(n)), i * gap, gain, len));
/** 嘩：水聲、風聲（很多很短、不一樣高的聲音疊在一起）。 */
export const whoosh = (from = 900, to = 320, len = 0.5, gain = 0.01): SoundNote[] => Array.from({ length: 12 }, (_, i): SoundNote => ({ from: from * (0.7 + ((i * 37) % 11) / 14), to: to * (0.7 + ((i * 53) % 13) / 16), at: i * 0.022, len: len * (0.6 + ((i * 29) % 7) / 14), type: "triangle", gain: gain * (1 - i / 16) }));
/** 噗通：泡泡、水滴。 */
export const plop = (at = 0, gain = 0.06): SoundNote[] => [{ from: 340, to: 980, at, len: 0.09, gain }, { from: 520, to: 1400, at: at + 0.09, len: 0.07, gain: gain * 0.7 }];

export function soundsOf(voice: VoiceName, first: number): SoundSet {
  const v = VOICES[voice];
  return {
    tap: v(first, 0, 0.044, 0.34),
    open: [0, 4, 7].flatMap((n, i) => v(step(n), i * 0.06, 0.034, 0.34)),
    close: [...v(step(7), 0, 0.03, 0.26), ...v(step(0), 0.07, 0.03, 0.32)],
    like: [...v(step(7), 0, 0.05), ...v(step(12), 0.1, 0.055), ...v(step(16), 0.2, 0.04)],
    done: [0, 4, 7, 12, 16].flatMap((n, i) => v(step(n), i * 0.11, 0.052, i === 4 ? 1.1 : 0.45)),
    error: [{ from: 330, to: 300, len: 0.09, type: "triangle", gain: 0.07 }, { from: 262, to: 235, at: 0.12, len: 0.16, type: "triangle", gain: 0.07 }],
  };
}
