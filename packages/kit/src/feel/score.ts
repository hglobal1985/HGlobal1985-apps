/** 背景音樂的譜怎麼寫：一首歌的格式、和弦名字怎麼變成音。歌在 songs.ts 和 songs-xmas.ts。 */
export type Instrument = "mallet" | "keys" | "pluck" | "whistle" | "bell" | "bass" | "shaker" | "wood" | "jingle";
/** t、len 是秒；f 是頻率（打擊樂器用不到）；g 是大小聲 0～1。 */
export type Note = { by: Instrument; t: number; f: number; len: number; g: number };
export type Section = { chords: string; tune: string };
export type Song = {
  bpm: number;
  /** 一小節幾格（一格＝半拍）。 */
  grid: 6 | 8;
  /** 主音（MIDI 編號，60＝中央 C）。 */
  key: number;
  lead: Instrument;
  parts: Record<string, Section>;
  /** 順序；加 + 的那一段多一層高音伴奏。 */
  form: string;
  /** 伴奏：這一小節的和弦怎麼彈。 */
  backing: (b: Bar) => void;
};
export type Bar = { chord: number[]; add: (by: Instrument, slot: number, midi: number, slots: number, g: number, late?: number) => void; rich: boolean; no: number };

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 和弦名 → 從低到高的半音（以 C 為 0）。 */
export function chordOf(name: string): number[] {
  const m = /^([A-G])([b#]?)(m?)(7?)$/.exec(name)!;
  const root = (LETTER[m[1]!]! + (m[2] === "b" ? 11 : m[2] === "#" ? 1 : 0)) % 12;
  return [root, root + (m[3] ? 3 : 4), root + 7, ...(m[4] ? [root + 10] : [])];
}
/** 把和弦的每個音移到 low 以上最近的那個八度，伴奏才不會忽高忽低。 */
export const near = (chord: number[], low: number) => chord.map((n) => low + ((((n - low) % 12) + 12) % 12)).sort((a, b) => a - b);
/** 和弦最下面那個音，放到低音的位置。 */
export const root = (chord: number[]): number => 36 + ((((chord[0]! - 36) % 12) + 12) % 12);
