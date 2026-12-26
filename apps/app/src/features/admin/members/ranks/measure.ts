/**
 * 量獎章圖（純計算）：每一顆獎章在畫面上看起來要一樣大，所以量三樣——
 * art＝獎章本身的範圍、full＝連陰影的範圍、plate＝沿著斜邊量的真實寬度（斜著拍的不會被當成比較寬）。
 */
export type Measured = { art: [number, number, number, number]; full: [number, number, number, number]; plate: number };
type Point = [x: number, y: number];
/** 透明度超過這個才算獎章本身，淡淡的是陰影。 */
const SOLID = 64;

/** data＝一點四個數字（紅綠藍、透明度）。整張透明的回 null。 */
export function measure(width: number, height: number, data: ArrayLike<number>): Measured | null {
  const art = box(width);
  const full = box(width);
  const edge: Point[] = [];
  for (let y = 0; y < height; y++) {
    let [a, z] = [-1, -1];
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3]!;
      if (alpha > 0) grow(full, x, y);
      if (alpha <= SOLID) continue;
      grow(art, x, y);
      if (a < 0) a = x;
      z = x;
    }
    if (a >= 0) edge.push([a, y], [z, y]);
  }
  if (art[1] < 0) return null;
  return { art, full, plate: plateWidth(edge) || art[2] - art[0] };
}
const box = (width: number): [number, number, number, number] => [width, -1, 0, 0];
function grow(b: [number, number, number, number], x: number, y: number): void {
  if (b[1] < 0) b[1] = y;
  b[3] = y + 1;
  b[0] = Math.min(b[0], x);
  b[2] = Math.max(b[2], x + 1);
}
/** 把外圍的點包起來，沿每一條邊擺正量一次，面積最小的那次就是獎章真正的方向；回比較接近橫的那一邊。 */
function plateWidth(points: Point[]): number {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const x of list) {
      while (out.length >= 2 && turn(out[out.length - 2]!, out[out.length - 1]!, x) <= 0) out.pop();
      out.push(x);
    }
    return out.slice(0, -1);
  };
  const hull = [...half(p), ...half([...p].reverse())];
  let [best, area] = [0, Infinity];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!n) return;
    const [ux, uy] = [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
    const span = (f: (q: Point) => number) => Math.max(...hull.map(f)) - Math.min(...hull.map(f));
    const [wide, tall] = [span((q) => q[0] * ux + q[1] * uy), span((q) => q[1] * ux - q[0] * uy)];
    if (wide * tall < area) [area, best] = [wide * tall, Math.abs(ux) >= Math.abs(uy) ? wide : tall];
  });
  return Math.round(best) + 1;
}

/** 檔名是哪一個獎銜：代碼、英文名、中文名都認（Founders_Diamond.png、創辦人鑽石.png）。 */
export function rankOfFile<R extends { code: string; name: string; english: string | null }>(file: string, ranks: readonly R[]): R | null {
  const bare = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "");
  const key = bare(file.replace(/\.[a-z0-9]+$/i, ""));
  return ranks.find((r) => [r.code, r.name, r.english ?? ""].some((x) => bare(x) === key)) ?? null;
}

type Step = { code: string; level: number };
/** 現在在誰的上面一階。 */
export const under = (r: Step | null, all: readonly Step[]): string => (r ? (all.filter((x) => x.code !== r.code && x.level < r.level).at(-1)?.code ?? "") : (all.at(-1)?.code ?? ""));
/** 夾在這一個和它上面那一個的中間；中間沒有空位就緊接著（高低一樣時照代碼排）。 */
export function between(code: string, others: readonly Step[]): number {
  const i = others.findIndex((x) => x.code === code);
  const low = i < 0 ? 0 : others[i]!.level;
  const high = others[i + 1]?.level;
  return high === undefined ? low + 10 : Math.max(low, Math.floor((low + high) / 2));
}
