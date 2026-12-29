/**
 * 扭蛋的音樂（自己寫的，輕快、一直繞）：十六小節，木琴唱主旋律，撥弦、貝斯、沙鈴、木魚打節奏（純計算，測試看 tests/gacha.test.ts）。
 * 一小節八格。數字＝C 大調第幾個音，a～g＝高八度的 1～7，「.」＝休息，「-」＝前一個音拉長。
 */
export type Hit = { by: "lead" | "pluck" | "bass" | "shake" | "wood"; m: number; /** 多用力。 */ g: number };
/** 一格幾秒（一分鐘 132 拍）。 */
export const BEAT = 60 / 132 / 2;
const LEAD = [
  "5.35a.5.", "6.46a.6.", "5.35.3.1", "2.4.7.5.",
  "5.35a.5.", "6.46a.b.", "b.a.7.6.", "a-..5.a.",
  "4.6.a.6.", "5.3.a.5.", "4.6.a.d.", "7.5.2.5.",
  "3.5.a.c.", "d.c.a.6.", "5.a.7.b.", "a-a.a-..",
];
const CHORDS = ["C", "F", "C", "G", "C", "F", "G", "C", "F", "C", "F", "G", "Am", "F", "G", "C"] as const;
const NOTES: Record<(typeof CHORDS)[number], readonly [bass: number, fifth: number, ...top: number[]]> = { C: [48, 43, 64, 67, 72], F: [41, 48, 65, 69, 72], G: [43, 50, 62, 67, 71], Am: [45, 52, 64, 69, 72] };
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const pitch = (x: string): number | null => {
  const low = "1234567".indexOf(x);
  const high = "abcdefg".indexOf(x);
  return low >= 0 ? 72 + SCALE[low]! : high >= 0 ? 84 + SCALE[high]! : null;
};
export const LOOP = LEAD.length * 8;
/** 第幾格有哪些音。 */
export function tuneAt(slot: number): Hit[] {
  const bar = Math.floor(slot / 8);
  const at = slot % 8;
  const out: Hit[] = [];
  const m = pitch(LEAD[bar]![at]!);
  if (m !== null) out.push({ by: "lead", m, g: at % 4 === 0 ? 1 : 0.8 });
  const [bass, fifth, ...top] = NOTES[CHORDS[bar]!];
  if (at === 0) out.push({ by: "bass", m: bass, g: 1 });
  if (at === 4) out.push({ by: "bass", m: fifth, g: 0.8 });
  if (at === 7 && bar % 4 === 3) out.push({ by: "bass", m: fifth + 2, g: 0.6 });
  if (at % 4 === 2) out.push(...top.map((x): Hit => ({ by: "pluck", m: x, g: 1 })));
  if (at % 2) out.push({ by: "shake", m: 0, g: at % 4 === 3 ? 1 : 0.6 });
  if (at === 3 || at === 6) out.push({ by: "wood", m: 0, g: bar % 2 ? 1 : 0.6 });
  return out;
}
