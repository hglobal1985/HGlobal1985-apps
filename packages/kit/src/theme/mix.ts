/** 兩個顏色調在一起：t＝0 是 base、1 是 ink。蓋在會捲動的東西上面的淡色底要不透明，不能只用半透明。純計算，測試看 tests/ui-core.test.ts。 */
const parts = (hex: string): number[] | null => {
  const m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(hex)?.[1];
  return m ? (m.length === 3 ? [...m].map((x) => parseInt(x + x, 16)) : [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16))) : null;
};
export function mix(base: string, ink: string, t: number): string {
  const [a, b] = [parts(base), parts(ink)];
  if (!a || !b) return base;
  return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(",")})`;
}
/** 同一個顏色變成半透明（疊在封面上的光）。 */
export function fade(ink: string, t: number): string {
  const a = parts(ink);
  return a ? `rgba(${a.join(",")},${t})` : ink;
}
